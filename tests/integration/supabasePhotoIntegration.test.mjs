// Full-stack integration suite against a live disposable local Supabase stack
// (PostgreSQL 17, GoTrue Auth, PostgREST, Storage API) and built Next.js server.
// Uses synthetic data only. Requires SUPABASE_INTEGRATION_* env vars.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { digest } from "../../src/server/api/photoBytes.js";
import {
  inventory, copyBatch, linkBatch, recoverPrivate, saveManifest, loadManifest,
} from "../../scripts/migrate-player-photos.mjs";

const SUPABASE_URL = process.env.SUPABASE_INTEGRATION_URL;
const PUBLISHABLE_KEY = process.env.SUPABASE_INTEGRATION_PUBLISHABLE_KEY;
const SECRET_KEY = process.env.SUPABASE_INTEGRATION_SECRET_KEY;
const APP_URL = process.env.INTEGRATION_APP_URL || "http://127.0.0.1:4199";
const REPORT_PATH = process.env.INTEGRATION_REPORT_PATH || "test-results/i4c2a-integration-report.json";

if (!SUPABASE_URL || !PUBLISHABLE_KEY || !SECRET_KEY) {
  throw new Error("Missing SUPABASE_INTEGRATION_URL / PUBLISHABLE_KEY / SECRET_KEY.");
}
if (!SUPABASE_URL.startsWith("http://127.0.0.1:")) {
  throw new Error("Integration tests are strictly restricted to loopback Supabase stacks.");
}

const admin = createClient(SUPABASE_URL, SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const anonClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const evidence = {
  executedAt: new Date().toISOString(),
  stackUrl: SUPABASE_URL,
  appUrl: APP_URL,
  services: ["PostgreSQL", "GoTrue Auth", "PostgREST", "Supabase Storage API", "Next.js App Router"],
  checks: {},
  migration: {},
};

const syntheticPassword = () => "Synth!" + randomBytes(12).toString("hex");

function sessionCookieHeader(session) {
  const payload = "base64-" + Buffer.from(JSON.stringify({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    token_type: session.token_type || "bearer",
    expires_in: session.expires_in || 3600,
    expires_at: session.expires_at,
    user: { id: session.user.id, email: session.user.email, role: session.user.role },
  })).toString("base64url");
  return `sb-127-auth-token=${payload}`;
}

const DB_CONTAINER = process.env.SUPABASE_DB_CONTAINER || "supabase_db_bracket-unity-i4c2a";

function execLocalDbSql(sql) {
  execFileSync("docker", ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], {
    input: sql,
    stdio: ["pipe", "pipe", "inherit"],
  });
}

async function createSyntheticUser(label, role) {
  const email = `i4c2a-${label}-${randomBytes(4).toString("hex")}@synthetic.invalid`;
  const password = syntheticPassword();
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
  });
  assert.ifError(createErr);
  const id = created.user.id;
  assert.match(id, /^[0-9a-f-]{36}$/i);
  assert.ok(["admin", "manager", "delegate", "user"].includes(role));
  execLocalDbSql(`insert into public.profiles (id, email, role) values ('${id}', '${email}', '${role}') on conflict (id) do update set role = excluded.role;`);

  const client = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: signedIn, error: signInErr } = await client.auth.signInWithPassword({ email, password });
  assert.ifError(signInErr);
  assert.ok(signedIn.session?.access_token);

  const authedClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${signedIn.session.access_token}` } },
  });
  return { id, role, client: authedClient, cookie: sessionCookieHeader(signedIn.session) };
}

async function makeSyntheticImage(seed, size = 0, png = false) {
  const img = sharp({
    create: { width: 12, height: 12, channels: 3, background: { r: seed % 255, g: (seed * 7) % 255, b: (seed * 13) % 255 } },
  });
  if (png) return img.withMetadata().png().toBuffer();
  const data = await img.webp({ lossless: true }).toBuffer();
  if (!size) return data;
  const padded = Buffer.alloc(size);
  data.copy(padded);
  padded.writeUInt32LE(size - 8, 4);
  padded.write("JUNK", data.length);
  padded.writeUInt32LE(size - data.length - 8, data.length + 4);
  return padded;
}

const actors = {};
let boundAssetId = null;

test("I4-C2A real Supabase stack: setup, RLS, Storage, GoTrue, Next.js API, rate limits & 262-object migration", async (t) => {
  await t.test("1. Seed two leagues, 14 teams, 7 real GoTrue users & verify private bucket metadata", async () => {
    actors.managerA = await createSyntheticUser("mgr-a", "manager");
    actors.managerB = await createSyntheticUser("mgr-b", "manager");
    actors.delegateA1a = await createSyntheticUser("del-a1a", "delegate");
    actors.delegateB = await createSyntheticUser("del-b", "delegate");
    actors.delegateA2 = await createSyntheticUser("del-a2", "delegate");
    actors.globalAdmin = await createSyntheticUser("admin", "admin");
    actors.unassigned = await createSyntheticUser("unassigned", "manager");

    // 2 leagues, 2 categories, 2 divisions, 14 teams (teams 1..9 carry originals across 2 leagues; 1..14 carry crops)
    assert.ifError((await admin.from("leagues").insert([
      { id: 1, name: "Liga Sintetica A", owner_id: actors.managerA.id },
      { id: 2, name: "Liga Sintetica B", owner_id: actors.managerB.id },
    ])).error);
    assert.ifError((await admin.from("league_admins").insert([
      { league_id: 1, user_id: actors.managerA.id },
      { league_id: 2, user_id: actors.managerB.id },
    ])).error);
    assert.ifError((await admin.from("categories").insert([
      { id: 1, league_id: 1, name: "Categoria A", tier: 1 },
      { id: 2, league_id: 2, name: "Categoria B", tier: 1 },
    ])).error);
    assert.ifError((await admin.from("divisions").insert([
      { id: 1, league_id: 1, category_id: 1, name: "Division A", tier: 1 },
      { id: 2, league_id: 2, category_id: 2, name: "Division B", tier: 1 },
    ])).error);

    const teamRows = [];
    for (let teamId = 1; teamId <= 14; teamId++) {
      const leagueId = teamId % 2 === 1 ? 1 : 2;
      teamRows.push({
        id: teamId,
        division_id: leagueId,
        name: `Equipo ${teamId}`,
        logo_url: teamId === 1 ? `${SUPABASE_URL}/storage/v1/object/public/logos/teams/1/1/logo.webp` : null,
      });
    }
    assert.ifError((await admin.from("teams").insert(teamRows)).error);
    assert.ifError((await admin.from("team_delegates").insert([
      { team_id: 1, delegate_profile_id: actors.delegateA1a.id, assigned_by: actors.managerA.id },
      { team_id: 2, delegate_profile_id: actors.delegateB.id, assigned_by: actors.managerB.id },
      { team_id: 3, delegate_profile_id: actors.delegateA2.id, assigned_by: actors.managerA.id },
    ])).error);
    assert.ifError((await admin.from("tournaments").insert([
      { id: 1, division_id: 1, season: "2026", is_public: true, is_goleadores_public: true },
      { id: 2, division_id: 2, season: "2026", is_public: false, is_goleadores_public: false },
    ])).error);
    assert.ifError((await admin.from("jornadas").insert([
      { id: 1, tournament_id: 1, name: "Jornada 1", status: "Finalizada" },
    ])).error);
    assert.ifError((await admin.from("matches").insert([
      { id: 1, jornada_id: 1, team1_id: 1, team2_id: 3, status: "Finalizado", goals1: 2, goals2: 1 },
    ])).error);
    assert.ifError((await admin.from("players").insert([
      { id: 9001, team_id: 1, first_name: "Ana", last_name: "Sintetica", dorsal: 9,
        photo_url: `${SUPABASE_URL}/storage/v1/object/public/logos/players/1/1/9001/legacy.webp` },
    ])).error);
    assert.ifError((await admin.from("match_events").insert([
      { id: 1, match_id: 1, player_id: 9001, event_type: "gol" },
    ])).error);

    const { data: bucket, error: bErr } = await admin.storage.getBucket("player-photos");
    assert.ifError(bErr);
    assert.equal(bucket.public, false);
    assert.equal(bucket.file_size_limit, 8388608);
    assert.deepEqual([...bucket.allowed_mime_types].sort(), ["image/jpeg", "image/png", "image/webp"]);
    // Direct RPC sanity checks against real PostgREST before invoking Next.js routes.
    const canMgr = await actors.managerA.client.rpc("can_access_player_photos", { p_team_id: 1, p_manage: true });
    assert.ifError(canMgr.error);
    assert.equal(canMgr.data, true);
    const rlOk = await admin.rpc("consume_photo_rate_limit", { p_subject_key: "user:sanity-check", p_scope: "photo-avatar" });
    assert.ifError(rlOk.error);
    assert.equal(rlOk.data[0].allowed, true);
    evidence.checks.bucketConfig = "PASS";
  });

  await t.test("2. Real Storage API & PostgREST block direct client access to player-photos & assets while preserving C1 logos", async () => {
    const sample = await makeSyntheticImage(1, 0, true);
    for (const [name, client] of [
      ["anon", anonClient],
      ["managerA", actors.managerA.client],
      ["delegateA1a", actors.delegateA1a.client],
      ["globalAdmin", actors.globalAdmin.client],
      ["unassigned", actors.unassigned.client],
    ]) {
      const up = await client.storage.from("player-photos").upload(`direct/${name}.png`, sample, { contentType: "image/png" });
      assert.ok(up.error, `${name} must not upload directly to player-photos`);

      const tbl = await client.from("player_photo_assets").select("id").limit(1);
      assert.ok(tbl.error, `${name} must not read player_photo_assets via PostgREST`);

      const rl = await client.rpc("consume_photo_rate_limit", { p_subject_key: "user:test", p_scope: "photo-upload" });
      assert.ok(rl.error, `${name} must not execute consume_photo_rate_limit`);
    }

    // C1 compatibility: all 5 legitimate C1 logos upload path patterns continue working for authorized managers & delegates.
    const c1Paths = [
      ["managerA player", actors.managerA.client, "players/1/1/c1-compat/crop.webp"],
      ["delegateA1a player req", actors.delegateA1a.client, "players/1/1/delegate-requests/c1-req/crop.webp"],
      ["managerA team", actors.managerA.client, "teams/1/1/logo.webp"],
      ["delegateA1a team req", actors.delegateA1a.client, "teams/1/1/delegate-requests/c1-req/crop.webp"],
      ["managerA league", actors.managerA.client, "leagues/1/c1-logo.webp"],
    ];
    for (let idx = 0; idx < c1Paths.length; idx++) {
      const [label, client, objPath] = c1Paths[idx];
      const up = await client.storage.from("logos").upload(
        objPath, await makeSyntheticImage(2 + idx), { contentType: "image/webp", upsert: true },
      );
      assert.ifError(up.error, `C1 path must remain writable for ${label}: ${objPath}`);
    }

    // Hardened logos_insert_scoped (20261223090500): cross-league, cross-team, and flat unscoped INSERTs are now DENIED.
    for (const [label, client, objPath] of [
      ["managerB cross-league player INSERT", actors.managerB.client, "players/1/1/cross-league/evil.webp"],
      ["managerB cross-league team INSERT", actors.managerB.client, "teams/1/1/cross-league-evil.webp"],
      ["managerB cross-league league INSERT", actors.managerB.client, "leagues/1/cross-league-evil.webp"],
      ["managerB flat unscoped INSERT", actors.managerB.client, "flat-unscoped-evil.webp"],
      ["delegateA2 cross-team delegate-requests INSERT", actors.delegateA2.client, "players/1/1/delegate-requests/evil/crop.webp"],
      ["delegateA1a direct players path INSERT", actors.delegateA1a.client, "players/1/1/9001/crop.webp"],
    ]) {
      const badInsert = await client.storage.from("logos").upload(
        objPath, await makeSyntheticImage(20), { contentType: "image/webp" },
      );
      assert.ok(badInsert.error, `${label} must be blocked by logos_insert_scoped`);
    }

    // Verify managerB still cannot overwrite managerA's existing legacy logos object.
    const c1CrossUpdate = await actors.managerB.client.storage.from("logos").update(
      "players/1/1/c1-compat/crop.webp", await makeSyntheticImage(5), { contentType: "image/webp" },
    );
    assert.ok(c1CrossUpdate.error, "managerB must not overwrite managerA's League 1 logos object");
    evidence.checks.directStorageAndC1Compat = "PASS";
    evidence.checks.legacyLogosCrossLeagueInsertFixed = "PASS";
  });

  await t.test("3. Real Next.js route: Origin hardening, 4 MiB upload, trigger bind, role isolation, publication & revocation", async () => {
    const rawPng = await makeSyntheticImage(10, 0, true);
    const cropPng = await makeSyntheticImage(11, 0, true);

    const api = (p, { method = "GET", cookie = null, body = undefined, headers = {} } = {}) =>
      fetch(`${APP_URL}/api/player-photos/${p}`, {
        method,
        body,
        headers: {
          ...(method !== "GET" ? { Origin: APP_URL } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
          ...headers,
        },
      });

    // Spoofed Origin + X-Forwarded-Host must be rejected with 403.
    const spoofed = await api("upload/1", {
      method: "POST", cookie: actors.managerA.cookie,
      headers: { Origin: "https://evil.invalid", "X-Forwarded-Host": "evil.invalid", "X-Forwarded-Proto": "https" },
    });
    assert.equal(spoofed.status, 403);

    // Oversized (> 4 MiB) upload fails closed with 413.
    const tooBig = new FormData();
    tooBig.set("crop", new Blob([cropPng], { type: "image/png" }), "crop.png");
    tooBig.set("original", new Blob([Buffer.alloc(4 * 1024 * 1024 + 1024)], { type: "image/png" }), "big.png");
    assert.equal((await api("upload/1", { method: "POST", cookie: actors.managerA.cookie, body: tooBig })).status, 413);

    // Public tournament alone must NOT leak legacy photo_url via direct anon PostgREST RPC.
    const prePub = await anonClient.rpc("get_public_tournament_bundle", { p_tournament_id: 1 });
    assert.ifError(prePub.error);
    assert.equal(prePub.data.success, true);
    assert.equal(prePub.data.scorers[0].photo_url, null);
    assert.equal(prePub.data.goal_events[0].players.photo_url, null);

    // Manager A uploads private photo for player 9001.
    const form = new FormData();
    form.set("crop", new Blob([cropPng], { type: "image/png" }), "crop.png");
    form.set("original", new Blob([rawPng], { type: "image/png" }), "original.png");
    form.set("player", "9001");
    const upRes = await api("upload/1", { method: "POST", cookie: actors.managerA.cookie, body: form });
    assert.equal(upRes.status, 201);
    const upBody = await upRes.json();
    assert.equal(upBody.originalUrl, null);
    assert.match(upBody.url, /^\/api\/player-photos\/avatar\/[a-f0-9-]{36}$/);
    boundAssetId = upBody.url.split("/").at(-1);

    // Bind via real PostgREST players UPDATE as authenticated managerA -> triggers bind_player_photo().
    const { data: boundRows, error: bindErr } = await actors.managerA.client.from("players")
      .update({ photo_url: upBody.url, original_photo_url: null }).eq("id", 9001).select("id");
    assert.ifError(bindErr);
    assert.equal(boundRows?.length, 1, "players UPDATE must actually bind 1 row");

    // Verify private downgrade back to legacy URL is blocked by trigger in real PostgreSQL.
    const { error: downErr } = await actors.managerA.client.from("players")
      .update({ photo_url: `${SUPABASE_URL}/storage/v1/object/public/logos/players/legacy.webp` }).eq("id", 9001);
    assert.ok(downErr, "private downgrade must be rejected");

    // Verify byte-for-byte original retrieval + no-store headers for managerA & globalAdmin.
    const origRes = await api(`original/${boundAssetId}`, { cookie: actors.managerA.cookie });
    assert.equal(origRes.status, 200);
    assert.match(origRes.headers.get("cache-control"), /private, no-store/);
    assert.equal(origRes.headers.get("cdn-cache-control"), "no-store");
    assert.equal(digest(Buffer.from(await origRes.arrayBuffer())), digest(rawPng));
    assert.equal((await api(`original/${boundAssetId}`, { cookie: actors.globalAdmin.cookie })).status, 200);

    // Delegate A1a can view avatar (200) but NOT bound original (404).
    const delAv = await api(`avatar/${boundAssetId}`, { cookie: actors.delegateA1a.cookie });
    assert.equal(delAv.status, 200);
    const avMeta = await sharp(Buffer.from(await delAv.arrayBuffer())).metadata();
    assert.equal(avMeta.format, "webp");
    assert.equal(avMeta.exif, undefined);
    assert.equal((await api(`original/${boundAssetId}`, { cookie: actors.delegateA1a.cookie })).status, 404);

    // Cross-league, cross-team, unassigned, and anon are all denied (404).
    for (const cookie of [actors.managerB.cookie, actors.delegateA2.cookie, actors.unassigned.cookie, null]) {
      assert.equal((await api(`avatar/${boundAssetId}`, { cookie })).status, 404);
      assert.equal((await api(`original/${boundAssetId}`, { cookie })).status, 404);
    }

    // Direct storage download by authenticated managerA is still rejected by real Storage RLS.
    const directDl = await actors.managerA.client.storage.from("player-photos").download(`originals/${boundAssetId}`);
    assert.ok(directDl.error, "Direct Storage download must fail even for authorized manager");

    // Delegate proposal isolation + real production submit/review RPC flow (apply_delegate_change -> bind_player_photo):
    const propForm = new FormData();
    propForm.set("crop", new Blob([cropPng], { type: "image/png" }), "crop.png");
    propForm.set("original", new Blob([rawPng], { type: "image/png" }), "orig.png");
    propForm.set("player", "9001");
    const propUp = await api("upload/1", { method: "POST", cookie: actors.delegateA1a.cookie, body: propForm });
    assert.equal(propUp.status, 201);
    const propUrl = (await propUp.json()).url;
    const propId = propUrl.split("/").at(-1);
    const submitRes = await actors.delegateA1a.client.rpc("submit_delegate_change_request", {
      p_team_id: 1,
      p_entity_type: "player",
      p_action_type: "update",
      p_player_id: 9001,
      p_payload: {
        first_name: "Ana",
        last_name: "Sintetica",
        dorsal: 9,
        photo_url: propUrl,
        original_photo_url: null,
      },
    });
    assert.ifError(submitRes.error);
    assert.equal(submitRes.data.success, true);
    assert.equal(submitRes.data.status, "pending");
    assert.equal((await api(`original/${propId}`, { cookie: actors.delegateA1a.cookie })).status, 200);
    assert.equal((await api(`original/${propId}`, { cookie: actors.managerA.cookie })).status, 200);
    assert.equal((await api(`original/${propId}`, { cookie: actors.delegateA2.cookie })).status, 404);
    assert.equal((await api(`original/${propId}`, { cookie: actors.delegateB.cookie })).status, 404);

    // Manager A approves via real review_delegate_change_request -> triggers bind_player_photo() & retires previous asset.
    const reviewRes = await actors.managerA.client.rpc("review_delegate_change_request", {
      p_request_id: submitRes.data.request_id,
      p_decision: "approve",
      p_review_notes: "I4-C3A full-replay verification",
    });
    assert.ifError(reviewRes.error);
    assert.equal(reviewRes.data.success, true, JSON.stringify(reviewRes.data));
    assert.equal(reviewRes.data.status, "applied");
    boundAssetId = propId;

    // Real production prepare_delegate_storage (dry-run) & division board/team-players RPCs coexist cleanly without leaking originals.
    const prepRes = await admin.rpc("prepare_delegate_storage", {
      p_team_id: 1, p_delegate_id: actors.delegateA1a.id, p_apply: false,
    });
    assert.ifError(prepRes.error);
    assert.ok(Array.isArray(prepRes.data.files), JSON.stringify(prepRes.data));
    const boardRes = await actors.delegateA2.client.rpc("get_division_board", { p_tournament_id: 1 });
    assert.ifError(boardRes.error);
    assert.equal(JSON.stringify(boardRes.data).includes("/api/player-photos/original/"), false);
    const teamPlayersRes = await actors.delegateA2.client.rpc("get_division_team_players", { p_team_id: 1 });
    assert.ifError(teamPlayersRes.error);
    assert.equal(teamPlayersRes.data.some((p) => "original_photo_url" in p), false);
    // Even if delegateA2 learns /api/player-photos/avatar/<boundAssetId> from division board, server-mediated route denies 404.
    assert.equal((await api(`avatar/${boundAssetId}`, { cookie: actors.delegateA2.cookie })).status, 404);
    evidence.checks.productionRpcParityAndDelegateApproval = "PASS";
    evidence.replayedMigrations = Number(process.env.REPLAYED_MIGRATIONS || 0);

    // Explicit publication approval & immediate revocation.
    assert.equal((await api(`published/${boundAssetId}`)).status, 404);
    assert.equal((await api(`publication/${boundAssetId}/1`, {
      method: "POST", cookie: actors.delegateA1a.cookie, headers: { "x-photo-consent": "confirmed" },
    })).status, 403);
    assert.equal((await api(`publication/${boundAssetId}/1`, {
      method: "POST", cookie: actors.managerA.cookie, headers: { "x-photo-consent": "confirmed" },
    })).status, 204);

    const postPub = await anonClient.rpc("get_public_tournament_bundle", { p_tournament_id: 1 });
    assert.ifError(postPub.error);
    assert.equal(postPub.data.scorers[0].photo_url, `/api/player-photos/published/${boundAssetId}`);
    assert.equal((await api(`published/${boundAssetId}`)).status, 200);

    assert.equal((await api(`publication/${boundAssetId}`, { method: "DELETE", cookie: actors.managerA.cookie })).status, 204);
    assert.equal((await api(`published/${boundAssetId}`)).status, 404);
    const postRevoke = await anonClient.rpc("get_public_tournament_bundle", { p_tournament_id: 1 });
    assert.equal(postRevoke.data.scorers[0].photo_url, null);

    // Suspended delegate & deleted global admin immediately lose access despite still-valid GoTrue JWTs.
    execLocalDbSql(`update public.profiles set is_suspended = true where id = '${actors.delegateA1a.id}';`);
    assert.equal((await api(`avatar/${boundAssetId}`, { cookie: actors.delegateA1a.cookie })).status, 404);
    execLocalDbSql(`update public.profiles set is_deleted = true where id = '${actors.globalAdmin.id}';`);
    assert.equal((await api(`original/${boundAssetId}`, { cookie: actors.globalAdmin.cookie })).status, 404);

    // Real PostgreSQL distributed rate limit: exhaust photo-original (30) -> 31st returns 429 + Retry-After,
    // while isolated photo-revoke remains allowed (204).
    let hit429 = false;
    for (let i = 0; i < 35; i++) {
      const r = await api(`original/${boundAssetId}`, { cookie: actors.managerA.cookie });
      if (r.status === 429) {
        assert.ok(Number(r.headers.get("retry-after")) >= 1);
        assert.equal(r.headers.get("x-ratelimit-remaining"), "0");
        hit429 = true;
        break;
      }
      assert.equal(r.status, 200);
    }
    assert.equal(hit429, true, "Must hit real Postgres 429 limit on photo-original");
    assert.equal((await api(`publication/${boundAssetId}`, { method: "DELETE", cookie: actors.managerA.cookie })).status, 204);

    // Restore delegateA1a active state after suspension check.
    execLocalDbSql(`update public.profiles set is_suspended = false where id = '${actors.delegateA1a.id}';`);
    evidence.checks.apiAuthzRateLimitAndLifecycle = "PASS";
  });

  await t.test("4. Real Supabase Storage 262-object migration, 197 external refs, 5,023,188 B original & 396-object recovery", async () => {
    const objects = [];
    const playerRows = [];
    const baseUrl = `${SUPABASE_URL}/storage/v1/object/public/logos/`;
    const localBackup = new Map();
    const manifestDir = path.join(tmpdir(), `i4c2a-live-manifest-${randomBytes(4).toString("hex")}`);
    await mkdir(manifestDir, { recursive: true });
    const manifestPath = path.join(manifestDir, "manifest.json");

    async function seedLegacyObject(key, png, big = false) {
      const data = await makeSyntheticImage(objects.length + 1, big ? 5023188 : 0, png);
      const mime = png ? "image/png" : "image/webp";
      const { error } = await admin.storage.from("logos").upload(key, data, { contentType: mime, upsert: true });
      assert.ifError(error);
      objects.push({ key, mime, size: data.length, version: digest(data), metadata: { cacheControl: "max-age=3600" } });
      return { url: `${baseUrl}${key}?v=1`, sha: digest(data), size: data.length };
    }

    let bigOriginalSha = null;
    for (let i = 0; i < 134; i++) {
      const team = (i % (i < 99 ? 9 : 14)) + 1;
      const league = team % 2 === 1 ? 1 : 2;
      const root = i < 97 ? `players/${league}/${team}/delegate-requests/${i}/` : "players/";
      const crop = await seedLegacyObject(root + (i < 97 ? "x.webp" : `${i}_crop.${i === 97 ? "webp" : "png"}`), i > 97);
      const orig = i < 99
        ? await seedLegacyObject(root + (i < 97 ? "y.webp" : `${i}_original.${i === 97 ? "webp" : "png"}`), i > 97, i === 0)
        : null;
      if (i === 0) bigOriginalSha = orig.sha;
      playerRows.push({
        id: 1000 + i, team_id: team, league_id: league,
        first_name: "Jugador", last_name: "Migracion", dorsal: (i % 99) + 1,
        photo_url: crop.url, original_photo_url: orig?.url ?? null,
      });
    }
    for (let i = 99; i < 127; i++) await seedLegacyObject(`players/${i}_original.png`, true);
    await seedLegacyObject("players/lost_crop.png", true);

    // Seed 134 local rows + 197 external rows (never fetched) into real PostgreSQL players table.
    const externalRows = [];
    for (let i = 0; i < 197; i++) {
      const extUrl = i < 60
        ? "https://avatars.external.invalid/generic.png"
        : i < 120
          ? `https://avatars.external.invalid/u/${i - 59}`
          : `https://cdn.external.invalid/p/${i === 196 ? 120 : i - 59}`;
      externalRows.push({
        id: 2000 + i, team_id: 1, league_id: 1,
        first_name: "Externo", last_name: "Ref", dorsal: (i % 99) + 1,
        photo_url: extUrl, original_photo_url: null,
      });
    }
    const dbInsert = [...playerRows, ...externalRows].map(({ league_id: _l, ...r }) => r);
    assert.ifError((await admin.from("players").insert(dbInsert)).error);

    const rowsForInventory = [...playerRows, ...externalRows].map(r => ({
      id: r.id, team_id: r.team_id, league_id: r.league_id, photo_url: r.photo_url, original_photo_url: r.original_photo_url,
    }));
    const liveObjects = new Map(objects.map(o => [o.key, o]));

    const realStore = {
      stat: key => liveObjects.get(key),
      async readSource(key) {
        const { data, error } = await admin.storage.from("logos").download(key);
        assert.ifError(error);
        return Buffer.from(await data.arrayBuffer());
      },
      async createOnly(key, bytes) {
        const mime = key.startsWith("derivatives/") ? "image/webp" : (bytes[0] === 0x89 ? "image/png" : "image/webp");
        const { error } = await admin.storage.from("player-photos").upload(key, bytes, { contentType: mime, upsert: false, cacheControl: "0" });
        if (error && !/already exists|Duplicate/i.test(error.message)) throw error;
        localBackup.set(key, Buffer.from(bytes));
      },
      async readPrivate(key) {
        const { data, error } = await admin.storage.from("player-photos").download(key);
        if (error) return null;
        return Buffer.from(await data.arrayBuffer());
      },
      async checkpoint(m) {
        await saveManifest(manifestPath, m);
      },
      async commitPrivate(expected, _sources, asset, changes) {
        const { data: current, error: qErr } = await admin.from("players")
          .select("id, team_id, photo_url, original_photo_url").eq("id", expected.id).single();
        if (qErr || !current) return false;
        if (current.photo_url === changes.photo_url) return true;
        if (current.team_id !== expected.team_id || current.photo_url !== expected.photo_url ||
            current.original_photo_url !== expected.original_photo_url) return false;
        const { error: insErr } = await admin.from("player_photo_assets").insert(asset);
        if (insErr) throw insErr;
        const { error: updErr } = await admin.from("players")
          .update(changes).eq("id", expected.id).eq("team_id", expected.team_id).eq("photo_url", expected.photo_url);
        if (updErr) throw updErr;
        return true;
      },
    };

    let manifest = inventory({ rows: rowsForInventory, objects, origin: SUPABASE_URL });
    assert.equal(manifest.records.length, 262);
    assert.equal(manifest.groups.length, 134);
    assert.equal(manifest.external.length, 197);
    assert.equal(new Set(manifest.external.map(e => e.fingerprint)).size, 137);
    assert.equal(Math.max(...manifest.records.map(r => r.size)), 5023188);

    // Dry-run writes nothing; then batched real Storage copy + reload manifest from disk between batches.
    assert.equal((await copyBatch(manifest, realStore, { apply: false })).copied, 0);
    while ((await copyBatch(manifest, realStore, { apply: true, batch: 50 })).copied > 0) {
      manifest = await loadManifest(manifestPath);
    }
    assert.equal(localBackup.size, 396);
    assert.equal(manifest.records.every(r => r.state === "verified"), true);

    // Batched real PostgreSQL cutover via linkBatch -> bind_player_photo() as service_role.
    while (await linkBatch(manifest, realStore, { approved: true, batch: 45 }) > 0) {
      manifest = await loadManifest(manifestPath);
    }
    assert.equal(manifest.groups.every(g => g.state === "linked"), true);

    // Verify 134 linked rows & 197 untouched external rows in real PostgreSQL.
    const { data: migratedRows, error: migErr } = await admin.from("players")
      .select("id, photo_url, original_photo_url").gte("id", 1000).lt("id", 1134);
    assert.ifError(migErr);
    assert.equal(migratedRows.filter(r => r.photo_url.startsWith("/api/player-photos/avatar/") && r.original_photo_url === null).length, 134);

    // Stream the real 5,023,188-byte migrated original through Next.js using a fresh managerB/admin? Use player 1000 (team 1, league 1 -> managerA? Wait: managerA exhausted photo-original quota in test 3, so create a second League 1 manager!).
    const managerA2 = await createSyntheticUser("mgr-a2", "manager");
    assert.ifError((await admin.from("league_admins").insert({ league_id: 1, user_id: managerA2.id })).error);
    const bigGroup = manifest.groups.find(g => g.row.id === 1000);
    const bigRes = await fetch(`${APP_URL}/api/player-photos/original/${bigGroup.id}`, {
      headers: { Cookie: managerA2.cookie },
    });
    assert.equal(bigRes.status, 200);
    const bigReceived = Buffer.from(await bigRes.arrayBuffer());
    assert.equal(bigReceived.length, 5023188);
    assert.equal(digest(bigReceived), bigOriginalSha);

    // Private recovery against real Supabase Storage: remove 10 private objects (including big original),
    // verify recoverPrivate restores exactly those 10 byte-for-byte without touching logos.
    const toRemove = [
      `originals/${bigGroup.id}`,
      `derivatives/${bigGroup.id}`,
      ...manifest.records.slice(2, 10).map(r => r.destination),
    ];
    assert.ifError((await admin.storage.from("player-photos").remove(toRemove)).error);
    const restored = await recoverPrivate(manifest, realStore, key => localBackup.get(key));
    assert.equal(restored, toRemove.length);
    assert.equal(await recoverPrivate(manifest, realStore, key => localBackup.get(key)), 0);
    assert.equal(digest(await realStore.readPrivate(`originals/${bigGroup.id}`)), bigOriginalSha);

    // Persist target ID + sanitized session marker for subsequent browser recovery test.
    evidence.migration = {
      totalLegacyObjects: 262,
      linkedOriginals: 99,
      linkedCrops: 134,
      possibleUnlinkedOriginals: 28,
      possibleUnlinkedCrops: 1,
      externalReferences: 197,
      externalDistinctFingerprints: 137,
      externalHosts: 2,
      privateVaultObjects: localBackup.size,
      streamedOriginalBytes: bigReceived.length,
      recoveredDeletedObjects: restored,
      idempotentSecondRecovery: 0,
    };
    evidence.browserTarget = { assetId: boundAssetId, tournamentId: 1 };
    await mkdir(path.dirname(REPORT_PATH), { recursive: true });
    await writeFile(REPORT_PATH, JSON.stringify(evidence, null, 2), "utf8");
    await rm(manifestDir, { recursive: true, force: true });
  });
});
