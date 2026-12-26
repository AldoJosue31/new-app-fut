// Browser end-to-end verification against the live ephemeral local Supabase stack
// + built Next.js server running in PLAYER_PHOTO_MODE=recovery.
import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_INTEGRATION_URL;
const PUBLISHABLE_KEY = process.env.SUPABASE_INTEGRATION_PUBLISHABLE_KEY;
const SECRET_KEY = process.env.SUPABASE_INTEGRATION_SECRET_KEY;
const APP_URL = process.env.INTEGRATION_APP_URL || "http://127.0.0.1:4199";
const REPORT_PATH = process.env.INTEGRATION_REPORT_PATH || "test-results/i4c2a-integration-report.json";
const DB_CONTAINER = process.env.SUPABASE_DB_CONTAINER || "supabase_db_bracket-unity-i4c2a";

const admin = createClient(SUPABASE_URL, SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function makeBrowserCookie(label, role, leagueId) {
  const email = `i4c2a-browser-${label}-${randomBytes(4).toString("hex")}@synthetic.invalid`;
  const password = "Synth!" + randomBytes(12).toString("hex");
  const { data: created, error: cErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (cErr) throw cErr;
  const id = created.user.id;
  execFileSync("docker", ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], {
    input: `insert into public.profiles (id, email, role) values ('${id}', '${email}', '${role}') on conflict (id) do update set role = excluded.role;`,
    stdio: ["pipe", "pipe", "inherit"],
  });
  if (leagueId) await admin.from("league_admins").insert({ league_id: leagueId, user_id: id });
  const client = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: signed, error: sErr } = await client.auth.signInWithPassword({ email, password });
  if (sErr) throw sErr;
  const value = "base64-" + Buffer.from(JSON.stringify({
    access_token: signed.session.access_token,
    refresh_token: signed.session.refresh_token,
    token_type: "bearer",
    expires_in: signed.session.expires_in,
    expires_at: signed.session.expires_at,
    user: { id, email, role: "authenticated" },
  })).toString("base64url");
  return { name: "sb-127-auth-token", value, url: APP_URL };
}

test("real Supabase + Next.js recovery build: authenticated render, cross-league denial, revoke, /_next/image & SSR", async ({ page, context, request }) => {
  const report = JSON.parse(readFileSync(REPORT_PATH, "utf8"));
  const { assetId, tournamentId } = report.browserTarget;

  // Approve publication via service_role to verify live public serve + browser recovery-mode revocation.
  const mgrA = await makeBrowserCookie("mgra", "manager", 1);
  const mgrB = await makeBrowserCookie("mgrb", "manager", 2);
  const { data: mgrUser } = await admin.from("league_admins").select("user_id").eq("league_id", 1).limit(1).single();
  await admin.from("player_photo_assets").update({
    published_for: tournamentId, approved_by: mgrUser.user_id, approved_at: new Date().toISOString(),
  }).eq("id", assetId);

  await page.goto(`${APP_URL}/login`);
  const fetchStatus = (action, method = "GET") => page.evaluate(async ({ action, method }) => {
    const r = await fetch(`/api/player-photos/${action}`, { method });
    return [r.status, r.headers.get("cache-control"), r.headers.get("content-type")];
  }, { action, method });

  // Recovery mode blocks uploads (503) for same-origin and blocks spoofed Origin (403).
  expect((await fetchStatus("upload/1", "POST"))[0]).toBe(503);
  const spoofed = await request.post(`${APP_URL}/api/player-photos/upload/1`, {
    headers: { Origin: "https://evil.invalid", "X-Forwarded-Host": "evil.invalid", "X-Forwarded-Proto": "https" },
  });
  expect(spoofed.status()).toBe(403);

  // Anonymous: private routes 404, /_next/image blocked, approved /published/ serves 200 WebP no-store.
  expect((await fetchStatus(`avatar/${assetId}`))[0]).toBe(404);
  expect((await fetchStatus(`original/${assetId}`))[0]).toBe(404);
  const opt = await request.get(`${APP_URL}/_next/image?url=${encodeURIComponent(`/api/player-photos/published/${assetId}`)}&w=640&q=75`);
  expect(opt.status()).toBeGreaterThanOrEqual(400);
  const [pubStatus, pubCache, pubType] = await fetchStatus(`published/${assetId}`);
  expect(pubStatus).toBe(200);
  expect(pubCache).toContain("no-store");
  expect(pubType).toBe("image/webp");

  // SSR public tournament page contains only /published/<id>, never /avatar/ or legacy storage paths.
  const html = await (await request.get(`${APP_URL}/share/standings/${tournamentId}`)).text();
  expect(html).toContain(`/api/player-photos/published/${assetId}`);
  expect(html).not.toContain("/api/player-photos/avatar/");
  expect(html).not.toContain("/storage/v1/object/public/logos/players/");

  // Manager A (real GoTrue JWT cookie) renders private <img> avatar and reads immutable original.
  await context.addCookies([mgrA]);
  const dims = await page.evaluate((id) => new Promise((resolve, reject) => {
    const img = document.createElement("img");
    img.onload = () => resolve([img.naturalWidth, img.naturalHeight]);
    img.onerror = () => reject(new Error("real private avatar failed to load"));
    img.src = `/api/player-photos/avatar/${id}`;
  }), assetId);
  expect(dims).toEqual([12, 12]);
  expect((await fetchStatus(`original/${assetId}`))[0]).toBe(200);

  expect((await fetchStatus(`avatar/${report.migratedTarget}`))[0]).toBe(200);
  expect((await fetchStatus(`original/${report.migratedTarget}`))[0]).toBe(200);
  // Manager B (League 2 real GoTrue JWT cookie) is denied League 1 photo (404).
  await context.clearCookies();
  await context.addCookies([mgrB]);
  expect((await fetchStatus(`avatar/${assetId}`))[0]).toBe(404);
  expect((await fetchStatus(`original/${assetId}`))[0]).toBe(404);

  // Manager A revokes publication even in recovery mode -> anonymous immediately receives 404.
  await context.clearCookies();
  await context.addCookies([mgrA]);
  expect((await fetchStatus(`publication/${assetId}`, "DELETE"))[0]).toBe(204);
  await context.clearCookies();
  expect((await fetchStatus(`published/${assetId}`))[0]).toBe(404);

  report.checks.browserRecoveryVerification = "PASS";
  writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), "utf8");
});

test("real Supabase Auth + Storage + Next.js recovery build: Goleadores PNG and Tournament Summary PDF exports", async ({ page, context }) => {
  const report = JSON.parse(readFileSync(REPORT_PATH, "utf8"));
  const { assetId } = report.browserTarget;
  const mgrA = await makeBrowserCookie("mgra-export", "manager", 1);
  const parsedCookie = JSON.parse(Buffer.from(mgrA.value.slice("base64-".length), "base64url").toString("utf8"));
  const mgrUserId = parsedCookie.user.id;

  const division = { id: 94, name: "Primera CI", league_id: 1 };
  const league = { id: 1, name: "Liga CI Sintetica", owner_id: mgrUserId, logo_url: null, original_logo_url: null };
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
    { id: 42, first_name: "Ana", last_name: "Mediada", dorsal: 9, team_id: 17, photo_url: `/api/player-photos/avatar/${assetId}`, is_active: true },
    { id: 43, first_name: "Luis", last_name: "Bloqueado", dorsal: 10, team_id: 18, photo_url: `/api/player-photos/original/${assetId}`, is_active: true },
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
    season: "Apertura CI",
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

  await context.addCookies([mgrA]);
  await page.addInitScript((selectedDivision) => {
    window.localStorage.setItem("division-storage", JSON.stringify({ state: { selectedDivision }, version: 0 }));
  }, division);

  const originalRequests = [];
  const avatarResponses = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/player-photos/original/")) originalRequests.push(req.url());
  });
  page.on("response", (res) => {
    if (res.url().includes(`/api/player-photos/avatar/${assetId}`)) {
      avatarResponses.push({
        status: res.status(),
        contentType: res.headers()["content-type"] || "",
        cacheControl: res.headers()["cache-control"] || "",
      });
    }
  });

  // Keep /api/player-photos/* and real GoTrue /auth/v1/* unmocked; only stub unrelated dashboard tables omitted from ephemeral-base-schema.sql.
  await page.routeWebSocket("**/realtime/v1/**", (socket) => socket.close());
  await page.route("**/rest/v1/**", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const table = url.pathname.split("/").at(-1);
    const object = req.headers().accept?.includes("application/vnd.pgrst.object+json");
    const data = {
      profiles: { id: mgrUserId, role: "manager", active: true, full_name: "Manager CI" },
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

  // 1. Real Goleadores PNG export with live Supabase Storage mediated avatar
  await page.goto(`${APP_URL}/division/94/torneos/123/goleadores`);
  await expect(page.getByText("Ana Mediada")).toBeVisible();
  const tabAvatar = page.locator(`img[src="/api/player-photos/avatar/${assetId}"]`).first();
  await expect(tabAvatar).toBeVisible();
  await expect(tabAvatar).toHaveJSProperty("complete", true);
  expect(await tabAvatar.evaluate((el) => el.naturalWidth)).toBeGreaterThan(0);
  expect(await tabAvatar.getAttribute("crossorigin")).toBeNull();
  await expect(page.locator('img[src*="/api/player-photos/original/"]')).toHaveCount(0);

  await page.getByTitle("Exportar tabla de goleo", { exact: true }).click();
  const currentSlide = page.locator('[data-standings-slide][data-current="true"]');
  const exportAvatar = currentSlide.locator(`img[src="/api/player-photos/avatar/${assetId}"]`).first();
  await expect(exportAvatar).toBeVisible();
  await expect(exportAvatar).toHaveJSProperty("complete", true);
  expect(await exportAvatar.getAttribute("crossorigin")).toBeNull();
  await expect(currentSlide.locator('img[src*="/api/player-photos/original/"]')).toHaveCount(0);

  const [pngDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Descargar", exact: true }).click(),
  ]);
  const pngBytes = await readFile(await pngDownload.path());
  expect(pngBytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
  const pngMeta = await sharp(pngBytes).metadata();
  expect(pngMeta.format).toBe("png");
  expect(pngMeta.width).toBeGreaterThanOrEqual(1080);
  expect(pngMeta.height).toBeGreaterThanOrEqual(1350);
  expect(avatarResponses.length).toBeGreaterThanOrEqual(1);
  expect(avatarResponses.every((r) => r.status === 200 && r.contentType.includes("image/webp") && r.cacheControl.includes("no-store"))).toBe(true);
  expect(originalRequests).toHaveLength(0);

  // 2. Real Tournament Summary PDF export
  await page.goto(`${APP_URL}/division/94/torneos/123/definir`);
  await expect(page.getByRole("button", { name: "Exportar resumen" })).toBeVisible();
  await page.getByRole("button", { name: "Exportar resumen" }).click();
  await expect(page.locator("#print-portal-root .print-page").first()).toBeAttached();
  const pdfButton = page.getByRole("button", { name: "Descargar PDF" });
  await expect(pdfButton).toBeEnabled();

  const [pdfDownload] = await Promise.all([
    page.waitForEvent("download", { timeout: 30000 }),
    pdfButton.click(),
  ]);
  const pdfBytes = await readFile(await pdfDownload.path());
  expect(pdfBytes.subarray(0, 7).toString("ascii")).toBe("%PDF-1.");
  expect(pdfBytes.length).toBeGreaterThan(5000);
  expect(pdfBytes.includes(Buffer.from("/Type /Page"))).toBe(true);
  expect(originalRequests).toHaveLength(0);

  report.checks.realExportsPngAndPdf = {
    status: "PASS",
    pngBytes: pngBytes.length,
    pngWidth: pngMeta.width,
    pngHeight: pngMeta.height,
    pdfBytes: pdfBytes.length,
    avatarResponses: avatarResponses.length,
    originalRequests: originalRequests.length,
  };
  writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), "utf8");
});
