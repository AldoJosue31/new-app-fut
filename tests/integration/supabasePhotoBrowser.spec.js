// Browser end-to-end verification against the live ephemeral local Supabase stack
// + built Next.js server running in PLAYER_PHOTO_MODE=recovery.
import { test, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_INTEGRATION_URL;
const PUBLISHABLE_KEY = process.env.SUPABASE_INTEGRATION_PUBLISHABLE_KEY;
const SECRET_KEY = process.env.SUPABASE_INTEGRATION_SECRET_KEY;
const APP_URL = process.env.INTEGRATION_APP_URL || "http://127.0.0.1:4199";
const REPORT_PATH = process.env.INTEGRATION_REPORT_PATH || "test-results/i4c2a-integration-report.json";

const admin = createClient(SUPABASE_URL, SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function makeBrowserCookie(label, role, leagueId) {
  const email = `i4c2a-browser-${label}-${randomBytes(4).toString("hex")}@synthetic.invalid`;
  const password = "Synth!" + randomBytes(12).toString("hex");
  const { data: created, error: cErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (cErr) throw cErr;
  const id = created.user.id;
  await admin.from("profiles").insert({ id, role });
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
