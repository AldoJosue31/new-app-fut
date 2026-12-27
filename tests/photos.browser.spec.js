import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import sharp from "sharp";

const id = "01234567-0000-4000-8000-000000000000";
const managerUser = "00000000-0000-4000-8000-000000000001";
const otherTeamUser = "00000000-0000-4000-8000-000000000099";
let server, approved, downloads, originalDownloads, avatarDownloads, rateLimitBlocked;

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
    user: {
      id: token === "mgr-token" ? managerUser : otherTeamUser,
      email: token === "mgr-token" ? "mgr@synthetic.invalid" : "other@synthetic.invalid",
      role: "authenticated",
    },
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
      profiles:{id:token === "mgr-token" ? managerUser : otherTeamUser,role:"manager",active:true,full_name:"Manager Sintetico"},
      player_photo_assets:{id,team_id:17,league_id:1,player_id:42,state:"bound",crop_sha:hash,
        original_sha:origHash,original_mime:"image/png",
        approved_by:approved ? "fixture" : null,published_for:approved ? 3 : null},
      teams:{division_id:2},divisions:{league_id:1},
      players:{photo_url:"/api/player-photos/avatar/"+id,is_active:true},tournaments:{id:3},
    };
    if (req.method==="GET" && path==="/auth/v1/user") {
      if (token === "mgr-token" || token === "other-token") {
        res.writeHead(200,{"Content-Type":"application/json"});
        res.end(JSON.stringify({
          id: token === "mgr-token" ? managerUser : otherTeamUser,
          email: token === "mgr-token" ? "mgr@synthetic.invalid" : "other@synthetic.invalid",
          role: "authenticated",
        }));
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
      const single = String(req.headers.accept || "").includes("application/vnd.pgrst.object+json");
      res.writeHead(200,{"Content-Type":"application/json"});
      res.end(JSON.stringify(single ? (row || null) : (row ? [row] : [])));
    } else if (req.method==="GET" && path==="/storage/v1/object/player-photos/derivatives/"+id) {
      downloads++;
      avatarDownloads++;
      res.writeHead(200,{"Content-Type":"image/webp"});
      res.end(bytes);
    } else if (req.method==="GET" && path==="/storage/v1/object/player-photos/originals/"+id) {
      downloads++;
      originalDownloads++;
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
  originalDownloads=0;
  avatarDownloads=0;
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

test("real Goleadores PNG and Tournament Summary PDF exports render mediated avatar, block original URLs, and produce valid downloads", async ({ page, context }) => {
  approved = false;
  downloads = 0;
  originalDownloads = 0;
  avatarDownloads = 0;
  rateLimitBlocked = false;

  const division = { id: 94, name: "Primera Sintetica", league_id: 1 };
  const league = { id: 1, name: "Liga Sintetica", owner_id: managerUser, logo_url: null, original_logo_url: null };
  const teams = [
    { id: 17, name: "Halcones", color: "#10b981", logo_url: null, status: "Activo", division_id: 94 },
    { id: 18, name: "Leones", color: "#3b82f6", logo_url: null, status: "Activo", division_id: 94 },
  ];
  const jornadas = [
    { id: 456, tournament_id: 123, name: "Jornada 1", status: "Confirmada", start_date: "2026-10-26", end_date: "2026-11-01" },
    { id: 457, tournament_id: 123, name: "Final", status: "Confirmada", start_date: "2026-11-02", end_date: "2026-11-08" },
  ];
  const matches = [
    { id: 91, jornada_id: 456, team1_id: 17, team2_id: 18, goals1: 3, goals2: 1, date: "2026-10-26T10:00:00", status: "Finalizado", jornadas: jornadas[0] },
    { id: 92, jornada_id: 457, team1_id: 17, team2_id: 18, goals1: 2, goals2: 1, date: "2026-11-02T10:00:00", status: "Finalizado", jornadas: jornadas[1] },
  ];
  const players = [
    { id: 42, first_name: "Ana", last_name: "Mediada", dorsal: 9, team_id: 17, photo_url: "/api/player-photos/avatar/" + id, is_active: true },
    { id: 43, first_name: "Luis", last_name: "Bloqueado", dorsal: 10, team_id: 18, photo_url: "/api/player-photos/original/" + id, is_active: true },
  ];
  const matchEvents = [
    { id: 501, match_id: 91, player_id: 42, event_type: "Gol" },
    { id: 502, match_id: 91, player_id: 42, event_type: "Gol" },
    { id: 503, match_id: 91, player_id: 43, event_type: "Gol" },
  ];
  const tournament = {
    id: 123,
    division_id: 94,
    division: { ...division, league },
    season: "Apertura Sintetica",
    status: "Activo",
    start_date: "2026-10-26",
    config: {
      participatingIds: [17, 18],
      jornadaDurationDays: 7,
      vueltas: "1",
      zonaLiguilla: true,
      clasificados: 2,
      playoffState: {
        currentPhaseKey: "final",
        stages: [{
          phaseKey: "final",
          pairs: [{
            home: { teamId: 17, id: 17, name: "Halcones", seed: 1 },
            away: { teamId: 18, id: 18, name: "Leones", seed: 2 },
          }],
        }],
      },
    },
    jornadas,
  };
  const standings = [
    { id: 17, team_id: 17, name: "Halcones", team_name: "Halcones", pj: 1, pg: 1, pe: 0, pp: 0, gf: 3, gc: 1, dg: 2, pts: 3, tournament_id: 123 },
    { id: 18, team_id: 18, name: "Leones", team_name: "Leones", pj: 1, pg: 0, pe: 0, pp: 1, gf: 1, gc: 3, dg: -2, pts: 0, tournament_id: 123 },
  ];

  await context.addCookies([{
    name: "sb-127-auth-token",
    value: makeSessionCookieValue("mgr-token"),
    url: "http://127.0.0.1:4197",
  }]);
  await page.addInitScript((selectedDivision) => {
    window.localStorage.setItem("division-storage", JSON.stringify({ state: { selectedDivision }, version: 0 }));
  }, division);

  const originalRequests = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/player-photos/original/")) originalRequests.push(req.url());
  });

  await page.routeWebSocket("**/realtime/v1/**", (socket) => socket.close());
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === "http://127.0.0.1:4197" || url.origin === "http://127.0.0.1:54379") {
      return route.continue();
    }
    return route.abort();
  });
  await page.route("**/auth/v1/**", (route) => route.fulfill({
    status: new URL(route.request().url()).pathname === "/auth/v1/user" ? 200 : 400,
    json: { id: managerUser, email: "mgr@synthetic.invalid", role: "authenticated" },
  }));
  await page.route("**/rest/v1/**", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const table = url.pathname.split("/").at(-1);
    const object = req.headers().accept?.includes("application/vnd.pgrst.object+json");
    const data = {
      profiles: { id: managerUser, role: "manager", active: true, full_name: "Manager Sintetico" },
      leagues: object ? league : [league],
      divisions: [division],
      teams,
      jornadas,
      matches,
      match_events: matchEvents,
      players,
      league_sponsors: [],
      league_sponsor_export_settings: [],
      tournaments: url.searchParams.has("id") && url.searchParams.get("id").startsWith("neq.")
        ? []
        : (object ? tournament : [tournament]),
    };
    return route.fulfill({ json: data[table] ?? [] });
  });
  await page.route("**/api/divisions/94/workspace", (route) => route.fulfill({
    json: { division, league, activeTournament: tournament, teams, matches, standings },
  }));

  // 1. Real GoleadoresTab + GoleadoresExportModal PNG export
  await page.goto("/division/94/torneos/123/goleadores");
  await expect(page.getByText("Ana Mediada")).toBeVisible();
  await expect(page.getByText("Luis Bloqueado")).toBeVisible();
  const tabAvatar = page.locator(`img[src="/api/player-photos/avatar/${id}"]`).first();
  await expect(tabAvatar).toBeVisible();
  await expect(tabAvatar).toHaveJSProperty("complete", true);
  expect(await tabAvatar.evaluate((el) => el.naturalWidth)).toBeGreaterThan(0);
  expect(await tabAvatar.getAttribute("crossorigin")).toBeNull();
  await expect(page.locator('img[src*="/api/player-photos/original/"]')).toHaveCount(0);

  await page.getByTitle("Exportar tabla de goleo", { exact: true }).click();
  const currentSlide = page.locator('[data-standings-slide][data-current="true"]');
  const exportAvatar = currentSlide.locator(`img[src="/api/player-photos/avatar/${id}"]`).first();
  await expect(exportAvatar).toBeVisible();
  await expect(exportAvatar).toHaveJSProperty("complete", true);
  expect(await exportAvatar.getAttribute("crossorigin")).toBeNull();
  await expect(currentSlide.locator('img[src*="/api/player-photos/original/"]')).toHaveCount(0);

  const [pngDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Descargar", exact: true }).click(),
  ]);
  const pngPath = await pngDownload.path();
  const pngBytes = await readFile(pngPath);
  expect(pngBytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
  const pngMeta = await sharp(pngBytes).metadata();
  expect(pngMeta.format).toBe("png");
  expect(pngMeta.width).toBeGreaterThanOrEqual(1080);
  expect(pngMeta.height).toBeGreaterThanOrEqual(1350);
  expect(avatarDownloads).toBeGreaterThanOrEqual(1);
  expect(originalDownloads).toBe(0);
  expect(originalRequests).toHaveLength(0);

  // 2. Real TorneoDefinicionTab + TournamentSummaryModal PDF export
  await page.goto("/division/94/torneos/123/definir");
  await expect(page.getByRole("button", { name: "Exportar resumen" })).toBeVisible();
  await page.getByRole("button", { name: "Exportar resumen" }).click();
  await expect(page.locator("#print-portal-root .print-page").first()).toBeAttached();
  const pdfButton = page.getByRole("button", { name: "Descargar PDF" });
  await expect(pdfButton).toBeEnabled();

  const [pdfDownload] = await Promise.all([
    page.waitForEvent("download", { timeout: 30000 }),
    pdfButton.click(),
  ]);
  const pdfPath = await pdfDownload.path();
  const pdfBytes = await readFile(pdfPath);
  expect(pdfBytes.subarray(0, 7).toString("ascii")).toBe("%PDF-1.");
  expect(pdfBytes.length).toBeGreaterThan(5000);
  expect(pdfBytes.includes(Buffer.from("/Type /Page"))).toBe(true);
  expect(originalDownloads).toBe(0);
  expect(originalRequests).toHaveLength(0);
});
