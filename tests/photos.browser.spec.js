import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { once } from "node:events";
import { createHash } from "node:crypto";
import sharp from "sharp";

const id = "01234567-0000-4000-8000-000000000000";
const managerUser = "00000000-0000-4000-8000-000000000001";
const otherTeamUser = "00000000-0000-4000-8000-000000000099";
let server, approved, downloads, rateLimitBlocked;

function parseAuthToken(header) {
  const match = /^Bearer\s+(.+)$/i.exec(header || "");
  return match ? match[1] : null;
}

function makeSessionCookieValue(token) {
  return "base64-" + Buffer.from(JSON.stringify({
    access_token: token,
    refresh_token: "synthetic-refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: token === "mgr-token" ? managerUser : otherTeamUser },
  })).toString("base64url");
}

test.beforeAll(async () => {
  const bytes = await sharp({create:{width:12,height:10,channels:3,background:"green"}}).webp().toBuffer();
  const origBytes = await sharp({create:{width:24,height:20,channels:3,background:"navy"}}).png().toBuffer();
  const hash = createHash("sha256").update(bytes).digest("hex");
  const origHash = createHash("sha256").update(origBytes).digest("hex");
  server = createServer(async (req,res)=>{
    const path = new URL(req.url,"http://127.0.0.1").pathname;
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const bodyText = Buffer.concat(chunks).toString("utf8");
    const token = parseAuthToken(req.headers.authorization);
    const rows = {
      player_photo_assets:{id,team_id:17,league_id:1,player_id:42,state:"bound",crop_sha:hash,
        original_sha:origHash,original_mime:"image/png",
        approved_by:approved ? "fixture" : null,published_for:approved ? 3 : null},
      teams:{division_id:2},divisions:{league_id:1},
      players:{photo_url:"/api/player-photos/avatar/"+id,is_active:true},tournaments:{id:3},
    };
    if (req.method==="GET" && path==="/auth/v1/user") {
      if (token === "mgr-token" || token === "other-token") {
        res.writeHead(200,{"Content-Type":"application/json"});
        res.end(JSON.stringify({ id: token === "mgr-token" ? managerUser : otherTeamUser, role: "authenticated" }));
      } else {
        res.writeHead(401,{"Content-Type":"application/json"});
        res.end(JSON.stringify({ message: "unauthorized" }));
      }
    } else if (req.method==="POST" && path==="/rest/v1/rpc/can_access_player_photos") {
      const ok = token === "mgr-token";
      res.writeHead(200,{"Content-Type":"application/json"});
      res.end(JSON.stringify(ok));
    } else if (req.method==="POST" && path==="/rest/v1/rpc/consume_photo_rate_limit") {
      res.writeHead(200,{"Content-Type":"application/json"});
      res.end(JSON.stringify([{
        allowed: !rateLimitBlocked,
        remaining: rateLimitBlocked ? 0 : 10,
        retry_after_seconds: rateLimitBlocked ? 42 : 0,
      }]));
    } else if (req.method==="PATCH" && path==="/rest/v1/player_photo_assets") {
      const patch = JSON.parse(bodyText || "{}");
      approved = Boolean(patch.published_for);
      res.writeHead(200,{"Content-Type":"application/json"});
      res.end(JSON.stringify([{ id }]));
    } else if (req.method==="POST" && path==="/rest/v1/rpc/get_public_tournament_bundle") {
      res.writeHead(200,{"Content-Type":"application/json"});
      res.end(JSON.stringify({
        success:true,locked:false,
        tournament:{id:3,season:"2026",status:"Activo",division_id:2,is_public:true,is_goleadores_public:true,config:{}},
        matches:[],jornadas:[],teams:[{id:17,name:"Equipo Sintetico",color:"#112233",logo_url:null,status:"Activo",division_id:2}],
        scorers:[
          {player_id:42,first_name:"Ana",last_name:"Test",dorsal:9,team_id:17,team_name:"Equipo Sintetico",
            photo_url:"/api/player-photos/avatar/"+id,original_photo_url:"https://secret-original.invalid/raw.png",goals:4},
          {player_id:43,first_name:"Luis",last_name:"Legacy",dorsal:10,team_id:17,team_name:"Equipo Sintetico",
            photo_url:"https://legacy-bucket.invalid/storage/v1/object/public/logos/players/legacy.webp",goals:2},
        ],
        goal_events:[],
      }));
    } else if (req.method==="GET" && path.startsWith("/rest/v1/")) {
      const row=rows[path.split("/").at(-1)];
      res.writeHead(200,{"Content-Type":"application/json"});
      res.end(JSON.stringify(row ? [row] : []));
    } else if (req.method==="GET" && path==="/storage/v1/object/player-photos/derivatives/"+id) {
      downloads++;
      res.writeHead(200,{"Content-Type":"image/webp"});
      res.end(bytes);
    } else if (req.method==="GET" && path==="/storage/v1/object/player-photos/originals/"+id) {
      downloads++;
      res.writeHead(200,{"Content-Type":"image/png"});
      res.end(origBytes);
    } else {res.writeHead(403);res.end();}
  });
  server.listen(54379,"127.0.0.1");
  await once(server,"listening");
});
test.afterAll(async()=>{ server.closeAllConnections();server.close(); });

test("built route denies original and uploads, enforces rate limits/CSRF, serves authenticated & revoked crops",async({page,context,request})=>{
  await page.route("**/*",r=>new URL(r.request().url()).origin==="http://127.0.0.1:4197" ? r.continue() : r.abort());
  approved=false;
  downloads=0;
  rateLimitBlocked=false;
  await page.goto("/login");
  const read=async (action,method="GET")=>page.evaluate(async ({action,method})=>{
    const r=await fetch("/api/player-photos/"+action,{method});
    return [r.status,r.headers.get("cache-control"),r.headers.get("content-type"),r.headers.get("retry-after")];
  },{action,method});
  // Recovery mode blocks uploads with 503 for same-origin requests; spoofed Origin/forwarded headers fail closed with 403.
  expect((await read("upload/17","POST"))[0]).toBe(503);
  const crossOrigin=await request.post("/api/player-photos/upload/17",{
    headers:{origin:"https://evil.invalid","x-forwarded-host":"evil.invalid","x-forwarded-proto":"https"},
  });
  expect(crossOrigin.status()).toBe(403);
  expect((await read("original/"+id))[0]).toBe(404);
  expect((await read("avatar/"+id))[0]).toBe(404);
  expect((await read("published/"+id))[0]).toBe(404);
  expect(downloads).toBe(0);

  // Authenticated manager session renders private <img> avatar and reads immutable original; recovery still allows revoke.
  await context.addCookies([{
    name:"sb-127-auth-token",
    value:makeSessionCookieValue("mgr-token"),
    url:"http://127.0.0.1:4197",
  }]);
  const imgDims = await page.evaluate((assetId) => new Promise((resolve, reject) => {
    const img = document.createElement("img");
    img.onload = () => resolve([img.naturalWidth, img.naturalHeight]);
    img.onerror = () => reject(new Error("private avatar failed to load"));
    img.src = "/api/player-photos/avatar/" + assetId;
  }), id);
  expect(imgDims).toEqual([12, 10]);
  const [origStatus, origCache, origType] = await read("original/" + id);
  expect(origStatus).toBe(200);
  expect(origCache).toContain("no-store");
  expect(origType).toBe("image/png");
  expect(downloads).toBe(2);

  // Cross-team authenticated user is denied both avatar and original with 0 additional storage reads.
  await context.addCookies([{
    name:"sb-127-auth-token",
    value:makeSessionCookieValue("other-token"),
    url:"http://127.0.0.1:4197",
  }]);
  expect((await read("avatar/" + id))[0]).toBe(404);
  expect((await read("original/" + id))[0]).toBe(404);
  expect(downloads).toBe(2);

  // Clear cookies (anonymous), approve publication, verify /_next/image blocked, rate limit 429, serve & revoke.
  await context.clearCookies();
  approved=true;
  const optimized=await request.get("/_next/image?url="+encodeURIComponent("/api/player-photos/published/"+id)+"&w=640&q=75");
  expect(optimized.status()).toBeGreaterThanOrEqual(400);
  expect(downloads).toBe(2);

  rateLimitBlocked=true;
  const [rlStatus,,,rlRetry]=await read("published/"+id);
  expect(rlStatus).toBe(429);
  expect(rlRetry).toBe("42");
  expect(downloads).toBe(2);
  rateLimitBlocked=false;

  const [status,cache,type]=await read("published/"+id);
  expect(status).toBe(200);
  expect(cache).toContain("no-store");
  expect(type).toBe("image/webp");
  expect(downloads).toBe(3);

  // Authenticated manager revokes publication even in recovery mode -> anonymous immediately receives 404.
  await context.addCookies([{
    name:"sb-127-auth-token",
    value:makeSessionCookieValue("mgr-token"),
    url:"http://127.0.0.1:4197",
  }]);
  expect((await read("publication/"+id,"DELETE"))[0]).toBe(204);
  await context.clearCookies();
  expect((await read("published/"+id))[0]).toBe(404);
  expect(downloads).toBe(3);

  // Public SSR hydration strips originals, legacy storage URLs, and private avatar routes.
  const html=await (await request.get("/share/standings/3")).text();
  expect(html).not.toContain("secret-original.invalid");
  expect(html).not.toContain("legacy-bucket.invalid");
  expect(html).not.toContain("/api/player-photos/avatar/");
  expect(html).toContain("/api/player-photos/published/"+id);
});
