import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { createPhotoHandler, PHOTO_RATE_LIMITS, sameOrigin } from "../../src/server/api/playerPhotos.js";
import { publicPhotoBundle } from "../../src/utils/publicPhotoBundle.js";

const origin = "http://127.0.0.1";
const original = await sharp({ create: { width:640,height:100,channels:3,background:"red" } })
  .withMetadata().png().toBuffer();

function setup(env = {}) {
  const files=new Map(), assets=new Map(), quota=new Map();
  const state={ role:"manager", user:"one", mode:"write", pending:false, visible:false,
    player:{ photo_url:"legacy",is_active:true }, league_id:3 };
  const store={
    asset:id=>assets.get(id),
    player:(id,team)=>id===7 && team===17 ? state.player : null,
    scope:team=>team===17 ? {league_id:state.league_id,division_id:5} : null,
    visible:(id,division)=>id===12 && division===5 && state.visible,
    pending:()=>state.pending,
    insert:row=>assets.set(row.id,row),
    approve:(id,values)=>Object.assign(assets.get(id),values),
    read:key=>files.get(key),
    write(key,bytes){assert.ok(!files.has(key));files.set(key,bytes);},
    rateLimit(subjectKey, scope) {
      const limit = PHOTO_RATE_LIMITS[scope];
      const key = `${subjectKey}|${scope}`;
      const count = (quota.get(key) || 0) + 1;
      quota.set(key, count);
      return { allowed: count <= limit, remaining: Math.max(limit - count, 0), retry_after_seconds: count <= limit ? 0 : 120 };
    },
  };
  const handler=createPhotoHandler({store,mode:()=>state.mode,env:()=>env,createClient:async()=>({
    auth:{getUser:async()=>({data:{user:state.user && {id:state.user}}})},
    rpc:async(_,args)=>({data:args.p_team_id===17 && (["manager","admin"].includes(state.role) ||
      (state.role==="delegate" && !args.p_manage))}),
  })});
  const run=(path,method="GET",body,headers={})=>handler(new Request(origin+"/api/player-photos/"+path,
    {method,body,headers:{origin,...headers}}),{params:Promise.resolve({path:path.split("/")})});
  const send=async(file=original,team=17,size=original.length*2+500)=>{
    const data = new FormData();
    data.set("crop",new File([original],"cropped.png",{type:"image/png"}));
    data.set("original",new File([file],"original.png",{type:"image/png"}));
    data.set("player","7");
    return run("upload/"+team,"POST",data,{"content-length":String(size)});
  };
  const bind=async()=>{
    const r=await send();
    assert.equal(r.status,201);
    const body=await r.json();
    assert.equal(body.originalUrl,null);
    assert.deepEqual(Object.keys(body),["url","originalUrl"]);
    state.player.photo_url=body.url;
    const id=body.url.split("/").at(-1);
    assets.get(id).state="bound";
    return id;
  };
  return {files,assets,quota,state,store,run,send,bind};
}
const consent={"x-photo-consent":"confirmed"};

test("lossless source and sanitized derivative, default private, active manager only",async()=>{
  const {state,run,bind}=setup();
  const id=await bind();
  const source=await run("original/"+id);
  assert.deepEqual(Buffer.from(await source.arrayBuffer()),original);
  assert.match(source.headers.get("cache-control"),/private, no-store/);
  const meta=await sharp(Buffer.from(await (await run("avatar/"+id)).arrayBuffer())).metadata();
  assert.equal(meta.format,"webp");
  assert.equal(meta.width,600);
  assert.equal(meta.exif,undefined);
  state.role="delegate";
  assert.equal((await run("avatar/"+id)).status,200);
  assert.equal((await run("original/"+id)).status,404);
  for(const role of ["otherTeam","otherLeague","deleted","suspended"]){
    state.role=role;
    assert.equal((await run("avatar/"+id)).status,404);
  }
  state.role="admin";
  assert.equal((await run("original/"+id)).status,200);
  state.league_id++;
  assert.equal((await run("original/"+id)).status,404);
});

test("publish requires explicit approval and context, revocation survives recovery mode",async()=>{
  const {state,run,bind}=setup();
  const id=await bind();
  const grant="publication/"+id+"/12", published="published/"+id;
  assert.equal((await run(grant,"POST",null,consent)).status,403);
  state.visible=true;
  assert.equal((await run(published)).status,404);
  assert.equal((await run(grant,"POST")).status,403);
  assert.equal((await run(grant,"POST",null,{...consent,origin:"https://else.invalid"})).status,403);
  state.role="delegate";
  assert.equal((await run(grant,"POST",null,consent)).status,403);
  state.role="manager";
  assert.equal((await run(grant,"POST",null,consent)).status,204);
  state.user=null;
  for (const action of ["original","avatar"]) assert.equal((await run(action+"/"+id)).status,404);
  const res=await run(published);
  assert.equal(res.status,200);
  assert.equal(res.headers.get("cdn-cache-control"),"no-store");
  assert.equal(res.headers.get("content-type"),"image/webp");
  state.visible=false;
  assert.equal((await run(published)).status,404);
  state.visible=true;
  state.player.is_active=false;
  assert.equal((await run(published)).status,404);
  state.player.is_active=true;
  state.user="one";
  state.mode="recovery";
  assert.equal((await run("publication/"+id,"DELETE")).status,204);
  assert.equal((await run(published)).status,404);
  assert.equal((await run(grant,"POST",null,consent)).status,503);
  assert.equal((await run("original/"+id)).status,200);
  state.player.photo_url="replaced";
  assert.equal((await run("original/"+id)).status,404);
});

test("delegate proposal is readable only while pending by author and manager",async()=>{
  const {state,run,assets,send}=setup();
  state.role="delegate";
  assert.equal((await send()).status,201);
  const [asset]=assets.values();
  assert.equal(asset.state,"proposal");
  const path="original/"+asset.id;
  assert.equal((await run(path)).status,404);
  state.pending=true;
  assert.equal((await run(path)).status,200);
  state.user="two";
  assert.equal((await run(path)).status,404);
  state.role="manager";
  assert.equal((await run(path)).status,200);
  assert.equal((await run("published/"+asset.id)).status,404);
  state.pending=false;
  assert.equal((await run(path)).status,404);
});

test("parallel uploads do not overwrite, invalid inputs and failures cannot publish",async()=>{
  const {send,store,assets,files,state,run}=setup();
  assert.equal((await send(original,18)).status,403);
  assert.equal((await send(original,17,4194305)).status,413);
  assert.equal((await send(Buffer.from("invalid"))).status,422);
  const results=await Promise.all([send(),send()]);
  assert.deepEqual(results.map(r=>r.status),[201,201]);
  assert.equal(assets.size,2);
  assert.equal(files.size,4);
  assert.equal((await run("original/"+[...assets.keys()][0],"DELETE")).status,404);
  store.read=()=>Buffer.from("wrong");
  assert.equal((await send()).status,503);
  assert.equal(assets.size,2);
  state.mode="recovery";
  assert.equal((await send()).status,503);
  state.mode="write";
  state.user=null;
  assert.equal((await send()).status,403);
});

test("public hydration strips originals, legacy URLs and private routes recursively",async()=>{
  const {state,bind}=setup();
  const id=await bind();
  const result=publicPhotoBundle({
    teams:[{logo_url:"https://old.invalid/logos/teams/1/17/logo.webp"}],
    scorers:[
      {photo_url:"https://old.invalid/photo"},
      {photo_url:"/api/player-photos/original/"+id},
      {photo_url:"/api/player-photos/published/"+id},
      {photo_url:"/api/player-photos/avatar/not-a-valid-uuid-at-all-000000000000"},
    ],
    goal_events:[{players:{original_photo_url:"sensitive",photo_url:state.player.photo_url}}],
  });
  assert.equal(result.teams[0].logo_url,"https://old.invalid/logos/teams/1/17/logo.webp");
  assert.equal(result.scorers[0].photo_url,null);
  assert.equal(result.scorers[1].photo_url,null);
  assert.equal(result.scorers[2].photo_url,"/api/player-photos/published/"+id);
  assert.equal(result.scorers[3].photo_url,null);
  assert.deepEqual(result.goal_events[0].players,{photo_url:"/api/player-photos/published/"+id});
});

test("origin validation prefers canonical config, rejects spoofed forwarded headers, supports loopback/Vercel",async()=>{
  // 1. Direct Node runtime (no VERCEL / TRUST_PROXY_HEADERS): loopback Host works, spoofed x-forwarded-* is ignored.
  const loopbackReq = new Request("http://localhost:4197/api/player-photos/upload/17",{
    method:"POST",headers:{host:"127.0.0.1:4197",origin:"http://127.0.0.1:4197","sec-fetch-site":"same-origin"},
  });
  assert.equal(sameOrigin(loopbackReq, {}), true);
  const spoofedFwd = new Request("http://127.0.0.1:4197/api/player-photos/upload/17",{
    method:"POST",headers:{host:"127.0.0.1:4197",origin:"https://evil.invalid","x-forwarded-host":"evil.invalid","x-forwarded-proto":"https"},
  });
  assert.equal(sameOrigin(spoofedFwd, {}), false);

  // 2. Explicit canonical server allowlist overrides Host, request.url, and forwarded headers completely.
  const canonicalEnv = { PLAYER_PHOTO_ALLOWED_ORIGINS: "https://futbolapp.vercel.app" };
  assert.equal(sameOrigin(new Request("http://localhost:3000/api/player-photos/upload/17",{
    method:"POST",headers:{host:"internal.local",origin:"https://futbolapp.vercel.app"},
  }), canonicalEnv), true);
  assert.equal(sameOrigin(new Request("https://evil.invalid/api/player-photos/upload/17",{
    method:"POST",headers:{host:"evil.invalid",origin:"https://evil.invalid","x-forwarded-host":"evil.invalid","x-forwarded-proto":"https"},
  }), canonicalEnv), false);

  // 3. Vercel runtime trusts platform-injected HTTPS hostnames and matching https host; rejects mismatch or http.
  const vercelEnv = { VERCEL: "1", VERCEL_PROJECT_PRODUCTION_URL: "futbolapp.vercel.app" };
  assert.equal(sameOrigin(new Request("https://futbolapp.vercel.app/api/player-photos/upload/17",{
    method:"POST",headers:{host:"futbolapp.vercel.app",origin:"https://futbolapp.vercel.app","x-forwarded-proto":"https","x-forwarded-host":"futbolapp.vercel.app"},
  }), vercelEnv), true);
  assert.equal(sameOrigin(new Request("https://futbolapp.vercel.app/api/player-photos/upload/17",{
    method:"POST",headers:{host:"futbolapp.vercel.app",origin:"https://evil.invalid","x-forwarded-proto":"https","x-forwarded-host":"evil.invalid"},
  }), vercelEnv), false);

  // 4. Explicit TRUST_PROXY_HEADERS=1 reverse proxy works, while CSRF headers still fail closed.
  const {state,run,bind}=setup({ TRUST_PROXY_HEADERS: "1" });
  const id=await bind();
  state.visible=true;
  const grant="publication/"+id+"/12";
  const proxied=await run(grant,"POST",null,{
    ...consent,origin:"https://futbolapp.example","x-forwarded-proto":"https","x-forwarded-host":"futbolapp.example",
  });
  assert.equal(proxied.status,204);
  assert.equal((await run(grant,"POST",null,{...consent,"sec-fetch-site":"cross-site"})).status,403);
  assert.equal((await run(grant,"POST",null,{...consent,origin:"null"})).status,403);
  assert.equal((await run(grant,"POST",null,{...consent,origin:""})).status,403);
});

test("distributed rate limits enforce 429 + Retry-After, isolate revoke quota, and fail closed on backend error",async()=>{
  const {state,store,quota,files,run,send,bind}=setup();
  const id=await bind();
  state.visible=true;

  // Exhaust upload quota (20) -> 21st returns 429 without touching storage.
  quota.set("user:one|photo-upload", PHOTO_RATE_LIMITS["photo-upload"]);
  const beforeFiles = files.size;
  const upLimited = await send();
  assert.equal(upLimited.status, 429);
  assert.equal(upLimited.headers.get("retry-after"), "120");
  assert.equal(upLimited.headers.get("x-ratelimit-remaining"), "0");
  assert.equal(files.size, beforeFiles);

  // Exhaust publication grant quota (30) -> grant gets 429, but DELETE revoke remains allowed (isolated quota).
  assert.equal((await run("publication/"+id+"/12","POST",null,consent)).status, 204);
  quota.set("user:one|photo-publication", PHOTO_RATE_LIMITS["photo-publication"]);
  assert.equal((await run("publication/"+id+"/12","POST",null,consent)).status, 429);
  assert.equal((await run("publication/"+id,"DELETE")).status, 204);

  // Exhaust expensive original read quota (30) -> 429 without reading storage.
  let readCalls = 0;
  const origRead = store.read;
  store.read = (k) => { readCalls++; return origRead(k); };
  quota.set("user:one|photo-original", PHOTO_RATE_LIMITS["photo-original"]);
  assert.equal((await run("original/"+id)).status, 429);
  assert.equal(readCalls, 0);

  // Anonymous published read quota uses hashed subject (never raw IP) and returns 429 when exhausted.
  quota.set("user:one|photo-publication", 0);
  assert.equal((await run("publication/"+id+"/12","POST",null,consent)).status, 204);
  state.user = null;
  let seenSubject = null;
  const origRL = store.rateLimit;
  store.rateLimit = (subject, scope) => {
    seenSubject = subject;
    return scope === "photo-published"
      ? { allowed: false, remaining: 0, retry_after_seconds: 45 }
      : origRL(subject, scope);
  };
  const pubLimited = await run("published/"+id);
  assert.equal(pubLimited.status, 429);
  assert.equal(pubLimited.headers.get("retry-after"), "45");
  assert.match(seenSubject, /^anon:[a-f0-9]{32}$/);
  assert.equal(readCalls, 0);

  // Rate-limit backend failure fails closed with 503 and 0 storage reads.
  store.rateLimit = () => { throw Error("db down"); };
  assert.equal((await run("published/"+id)).status, 503);
  assert.equal(readCalls, 0);
});

test("streams 5,023,188-byte migrated original byte-for-byte without recompression",async()=>{
  const {files,assets,state,run}=setup();
  const base=await sharp({create:{width:16,height:16,channels:3,background:"blue"}}).webp({lossless:true}).toBuffer();
  const big=Buffer.alloc(5023188);
  base.copy(big);
  big.writeUInt32LE(5023188-8,4);
  big.write("JUNK",base.length);
  big.writeUInt32LE(5023188-base.length-8,base.length+4);
  const { digest } = await import("../../src/server/api/photoBytes.js");
  const id="11111111-1111-4111-8111-111111111111";
  const sha=digest(big);
  files.set("originals/"+id,big);
  assets.set(id,{id,team_id:17,league_id:3,player_id:7,state:"bound",crop_sha:sha,original_sha:sha,original_mime:"image/webp"});
  state.player.photo_url="/api/player-photos/avatar/"+id;
  const res=await run("original/"+id);
  assert.equal(res.status,200);
  assert.equal(res.headers.get("content-type"),"image/webp");
  const received=Buffer.from(await res.arrayBuffer());
  assert.equal(received.length,5023188);
  assert.equal(digest(received),sha);
});
