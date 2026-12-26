import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { once } from "node:events";
import { createHash } from "node:crypto";
import sharp from "sharp";

const id = "01234567-0000-4000-8000-000000000000";
let server, approved, downloads;
test.beforeAll(async () => {
  const bytes = await sharp({create:{width:12,height:10,channels:3,background:"green"}}).webp().toBuffer();
  const hash = createHash("sha256").update(bytes).digest("hex");
  server = createServer((req,res)=>{
    const path = new URL(req.url,"http://127.0.0.1").pathname;
    const rows = {
      player_photo_assets:{id,team_id:17,league_id:1,player_id:42,state:"bound",crop_sha:hash,
        approved_by:approved ? "fixture" : null,published_for:approved ? 3 : null},
      teams:{division_id:2},divisions:{league_id:1},
      players:{photo_url:"/api/player-photos/avatar/"+id,is_active:true},tournaments:{id:3},
    };
    if (req.method==="POST" && path==="/rest/v1/rpc/get_public_tournament_bundle") {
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
    } else {res.writeHead(403);res.end();}
  });
  server.listen(54379,"127.0.0.1");
  await once(server,"listening");
});
test.afterAll(async()=>{ server.closeAllConnections();server.close(); });

test("built route denies original and uploads, serves then revokes approved crop",async({page,request})=>{
  await page.route("**/*",r=>new URL(r.request().url()).origin==="http://127.0.0.1:4197" ? r.continue() : r.abort());
  approved=false;
  downloads=0;
  await page.goto("/login");
  const read=async (action,method="GET")=>page.evaluate(async ({action,method})=>{
    const r=await fetch("/api/player-photos/"+action,{method});
    return [r.status,r.headers.get("cache-control"),r.headers.get("content-type")];
  },{action,method});
  // Recovery mode blocks uploads with 503 for same-origin requests, while cross-origin fails closed with 403.
  expect((await read("upload/17","POST"))[0]).toBe(503);
  const crossOrigin=await request.post("/api/player-photos/upload/17",{headers:{origin:"https://evil.invalid"}});
  expect(crossOrigin.status()).toBe(403);
  expect((await read("original/"+id))[0]).toBe(404);
  expect((await read("avatar/"+id))[0]).toBe(404);
  expect((await read("published/"+id))[0]).toBe(404);
  expect(downloads).toBe(0);
  approved=true;
  // Next.js image optimizer must not proxy or cache private/published photo routes.
  const optimized=await request.get("/_next/image?url="+encodeURIComponent("/api/player-photos/published/"+id)+"&w=640&q=75");
  expect(optimized.status()).toBeGreaterThanOrEqual(400);
  expect(downloads).toBe(0);
  const [status,cache,type]=await read("published/"+id);
  expect(status).toBe(200);
  expect(cache).toContain("no-store");
  expect(type).toBe("image/webp");
  expect(downloads).toBe(1);
  approved=false;
  expect((await read("published/"+id))[0]).toBe(404);
  expect(downloads).toBe(1);
  // Public SSR hydration must strip originals, legacy storage URLs, and private avatar routes.
  const html=await (await request.get("/share/standings/3")).text();
  expect(html).not.toContain("secret-original.invalid");
  expect(html).not.toContain("legacy-bucket.invalid");
  expect(html).not.toContain("/api/player-photos/avatar/");
  expect(html).toContain("/api/player-photos/published/"+id);
});
