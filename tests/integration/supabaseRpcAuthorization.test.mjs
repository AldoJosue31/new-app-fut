// Ephemeral Supabase integration suite for I5-A RPC authorization hardening.
// Targets a disposable loopback Supabase stack (PostgreSQL + GoTrue + PostgREST).
// Uses synthetic data only. Requires SUPABASE_INTEGRATION_* env vars.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_INTEGRATION_URL;
const PUBLISHABLE_KEY = process.env.SUPABASE_INTEGRATION_PUBLISHABLE_KEY;
const SECRET_KEY = process.env.SUPABASE_INTEGRATION_SECRET_KEY;
const DB_CONTAINER = process.env.SUPABASE_DB_CONTAINER || "supabase_db_bracket-unity-i5";

if (!SUPABASE_URL || !PUBLISHABLE_KEY || !SECRET_KEY) {
  throw new Error("Missing SUPABASE_INTEGRATION_URL / PUBLISHABLE_KEY / SECRET_KEY.");
}
if (!SUPABASE_URL.startsWith("http://127.0.0.1:")) {
  throw new Error("Integration tests are strictly restricted to loopback Supabase stacks.");
}

const admin = createClient(SUPABASE_URL, SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function execLocalDbSql(sqlText) {
  execFileSync(
    "docker",
    ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
    { input: sqlText, stdio: ["pipe", "pipe", "inherit"] },
  );
}

function queryLocalDbValue(sqlText) {
  return execFileSync(
    "docker",
    ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-tAc", sqlText],
    { encoding: "utf8" },
  ).trim();
}

async function callRpcHttp(name, body, apiKey, bearerToken, extraHeaders = {}) {
  const headers = {
    "Content-Type": "application/json",
    apikey: apiKey,
    ...extraHeaders,
  };
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }
  const t0 = performance.now();
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const text = await response.text();
  const durationMs = performance.now() - t0;
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return {
    status: response.status,
    json,
    text,
    headers: Object.fromEntries(response.headers.entries()),
    durationMs,
  };
}

async function createSyntheticUser(label, role) {
  const email = `i5-${label}-${randomBytes(4).toString("hex")}@synthetic.invalid`;
  const password = "Synth!" + randomBytes(12).toString("hex");
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.ifError(createErr);
  const id = created.user.id;
  assert.match(id, /^[0-9a-f-]{36}$/i);
  assert.ok(["admin", "manager", "delegate", "user"].includes(role));
  execLocalDbSql(
    `insert into public.profiles (id, email, role) values ('${id}', '${email}', '${role}') on conflict (id) do update set role = excluded.role;`,
  );

  const client = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: signedIn, error: signInErr } = await client.auth.signInWithPassword({ email, password });
  assert.ifError(signInErr);
  return { id, token: signedIn.session.access_token };
}

const seedIds = {
  league1: 95001,
  league2: 95002,
  cat1: 95001,
  cat2: 95002,
  div1: 95001,
  div2: 95002,
  tourn1: 95001,
  tourn2: 95002,
  jornada1: 95001,
  jornada2: 95002,
  team1: 95001,
  team2: 95002,
  team3: 95003,
  ref1: 95001,
  player1: 95001,
  player2: 95002,
  player3: 95003,
  match1: 95001,
  match2: 95002,
};

test("I5-A real Supabase PostgREST + GoTrue RPC authorization matrix", async (t) => {
  const users = {};

  t.after(async () => {
    execLocalDbSql(`
      delete from result_approval.enabled_tournaments where tournament_id in (${seedIds.tourn1}, ${seedIds.tourn2});
      delete from public.match_events where match_id in (${seedIds.match1}, ${seedIds.match2});
      delete from public.tournaments where id in (${seedIds.tourn1}, ${seedIds.tourn2});
      delete from public.leagues where id in (${seedIds.league1}, ${seedIds.league2});
    `);
    for (const user of Object.values(users)) {
      if (user?.id) {
        await admin.auth.admin.deleteUser(user.id).catch(() => {});
      }
    }
  });

  await t.test("seed synthetic users and two isolated leagues", async () => {
    users.mgrL1 = await createSyntheticUser("mgr-l1", "manager");
    users.mgrL2 = await createSyntheticUser("mgr-l2", "manager");
    users.delT1 = await createSyntheticUser("del-t1", "delegate");
    users.delT2 = await createSyntheticUser("del-t2", "delegate");
    users.globalAdmin = await createSyntheticUser("global-admin", "admin");
    users.suspendedMgr = await createSyntheticUser("susp-mgr", "manager");

    execLocalDbSql(`
      update public.profiles set is_suspended = true where id = '${users.suspendedMgr.id}';
      insert into public.leagues (id, owner_id, name) values
        (${seedIds.league1}, '${users.mgrL1.id}', 'Synthetic I5 League 1'),
        (${seedIds.league2}, '${users.mgrL2.id}', 'Synthetic I5 League 2');
      insert into public.league_admins (league_id, user_id) values
        (${seedIds.league1}, '${users.mgrL1.id}'),
        (${seedIds.league1}, '${users.suspendedMgr.id}'),
        (${seedIds.league2}, '${users.mgrL2.id}');
      insert into public.categories (id, league_id, name, tier) values
        (${seedIds.cat1}, ${seedIds.league1}, 'Cat 1', 1),
        (${seedIds.cat2}, ${seedIds.league2}, 'Cat 2', 1);
      insert into public.divisions (id, league_id, category_id, name, tier) values
        (${seedIds.div1}, ${seedIds.league1}, ${seedIds.cat1}, 'Div 1', 1),
        (${seedIds.div2}, ${seedIds.league2}, ${seedIds.cat2}, 'Div 2', 1);
      insert into public.referees (id, league_id, full_name) values
        (${seedIds.ref1}, ${seedIds.league1}, 'Ref One');
      insert into public.tournaments (id, division_id, season, status, is_public, is_goleadores_public) values
        (${seedIds.tourn1}, ${seedIds.div1}, '2026-I5-1', 'Activo', false, false),
        (${seedIds.tourn2}, ${seedIds.div2}, '2026-I5-2', 'Activo', false, false);
      insert into public.jornadas (id, tournament_id, name, status) values
        (${seedIds.jornada1}, ${seedIds.tourn1}, 'Jornada 1', 'Pendiente'),
        (${seedIds.jornada2}, ${seedIds.tourn2}, 'Jornada 1', 'Confirmada');
      insert into public.teams (id, division_id, name, status) values
        (${seedIds.team1}, ${seedIds.div1}, 'Team One', 'Activo'),
        (${seedIds.team2}, ${seedIds.div1}, 'Team Two', 'Activo'),
        (${seedIds.team3}, ${seedIds.div2}, 'Team Three', 'Activo');
      insert into public.team_delegates (team_id, delegate_profile_id, assigned_by) values
        (${seedIds.team1}, '${users.delT1.id}', '${users.mgrL1.id}'),
        (${seedIds.team2}, '${users.delT2.id}', '${users.mgrL1.id}');
      insert into public.players (id, team_id, first_name, last_name, dorsal, is_active) values
        (${seedIds.player1}, ${seedIds.team1}, 'Player', 'One', 1, true),
        (${seedIds.player2}, ${seedIds.team2}, 'Player', 'Two', 2, true),
        (${seedIds.player3}, ${seedIds.team3}, 'Player', 'Three', 3, true);
      insert into public.matches (id, jornada_id, team1_id, team2_id, status, result_revision) values
        (${seedIds.match1}, ${seedIds.jornada1}, ${seedIds.team1}, ${seedIds.team2}, 'Programado', 0),
        (${seedIds.match2}, ${seedIds.jornada2}, ${seedIds.team3}, ${seedIds.team3}, 'Finalizado', 0);
    `);
  });

  await t.test("anon, service_role, and non-exposed schema/gated functions are isolated", async () => {
    const anonSave = await callRpcHttp(
      "save_match_result_atomic",
      { p_match_id: seedIds.match1, p_expected_revision: 0, p_updates: { goals1: 1 } },
      PUBLISHABLE_KEY,
      null,
    );
    assert.ok([401, 403].includes(anonSave.status), `Expected 401/403 for anon save, got ${anonSave.status}`);

    const anonClear = await callRpcHttp(
      "clear_tournament_results_atomic",
      { p_tournament_id: seedIds.tourn1 },
      PUBLISHABLE_KEY,
      null,
    );
    assert.ok([401, 403].includes(anonClear.status), `Expected 401/403 for anon clear, got ${anonClear.status}`);

    const svcSave = await callRpcHttp(
      "save_match_result_atomic",
      { p_match_id: seedIds.match1, p_expected_revision: 0, p_updates: { goals1: 1 } },
      SECRET_KEY,
      SECRET_KEY,
    );
    assert.ok([401, 403].includes(svcSave.status), `Expected 401/403 for service_role save, got ${svcSave.status}`);

    const svcClear = await callRpcHttp(
      "clear_tournament_results_atomic",
      { p_tournament_id: seedIds.tourn1 },
      SECRET_KEY,
      SECRET_KEY,
    );
    assert.ok([401, 403].includes(svcClear.status), `Expected 401/403 for service_role clear, got ${svcClear.status}`);

    const profileHeaders = { "Content-Profile": "result_approval", "Accept-Profile": "result_approval" };
    const gatedCalls = [
      ["save_match_result_atomic", { p_match_id: seedIds.match1, p_expected_revision: 0, p_updates: { goals1: 1 } }],
      ["clear_tournament_results_atomic", { p_tournament_id: seedIds.tourn1 }],
      ["save_match_result_atomic_gated", { p_match_id: seedIds.match1, p_expected_revision: 0, p_updates: { goals1: 1 } }],
      ["clear_tournament_results_atomic_gated", { p_tournament_id: seedIds.tourn1 }],
    ];
    for (const [fnName, payload] of gatedCalls) {
      const res = await callRpcHttp(fnName, payload, PUBLISHABLE_KEY, users.mgrL1.token, profileHeaders);
      assert.ok(res.status >= 400, `Expected result_approval.${fnName} to be unexposed, got ${res.status}`);
    }

    assert.equal(
      queryLocalDbValue("select has_function_privilege('authenticated', 'result_approval.save_match_result_atomic(bigint,bigint,jsonb,jsonb)', 'EXECUTE')"),
      "f",
    );
    assert.equal(
      queryLocalDbValue("select has_function_privilege('authenticated', 'result_approval.clear_tournament_results_atomic(bigint)', 'EXECUTE')"),
      "f",
    );
  });

  await t.test("unauthorized authenticated callers receive RESULT_FORBIDDEN and no oracle", async () => {
    for (const user of [users.mgrL2, users.delT1, users.delT2, users.globalAdmin, users.suspendedMgr]) {
      const saveRes = await callRpcHttp(
        "save_match_result_atomic",
        { p_match_id: seedIds.match1, p_expected_revision: 0, p_updates: { goals1: 1 } },
        PUBLISHABLE_KEY,
        user.token,
      );
      assert.equal(saveRes.status, 400);
      assert.equal(saveRes.json?.message, "RESULT_FORBIDDEN");

      const clearExisting = await callRpcHttp(
        "clear_tournament_results_atomic",
        { p_tournament_id: seedIds.tourn1 },
        PUBLISHABLE_KEY,
        user.token,
      );
      assert.equal(clearExisting.status, 400);
      assert.equal(clearExisting.json?.message, "RESULT_FORBIDDEN");
    }

    const clearMissing = await callRpcHttp(
      "clear_tournament_results_atomic",
      { p_tournament_id: 999999999 },
      PUBLISHABLE_KEY,
      users.mgrL2.token,
    );
    assert.equal(clearMissing.status, 400);
    assert.equal(clearMissing.json?.message, "RESULT_FORBIDDEN");
  });

  await t.test("authorized manager saves, rolls back atomically, hits RESULT_STALE, clears, and runs full approval flow", async () => {
    const saveOk = await callRpcHttp(
      "save_match_result_atomic",
      {
        p_match_id: seedIds.match1,
        p_expected_revision: 0,
        p_updates: { goals1: 2, goals2: 1, puntos1: 3, puntos2: 0, status: "Finalizado" },
        p_events: [
          { player_id: seedIds.player1, event_type: " participation " },
          { player_id: seedIds.player1, event_type: "goal" },
        ],
      },
      PUBLISHABLE_KEY,
      users.mgrL1.token,
    );
    assert.equal(saveOk.status, 200);
    assert.equal(saveOk.json?.match?.result_revision, 1);

    // Atomic rollback over real PostgREST: 1 valid + 1 cross-league player leaves match & events untouched.
    const rollbackRes = await callRpcHttp(
      "save_match_result_atomic",
      {
        p_match_id: seedIds.match1,
        p_expected_revision: 1,
        p_updates: { goals1: 9, goals2: 9 },
        p_events: [
          { player_id: seedIds.player1, event_type: "participation" },
          { player_id: seedIds.player3, event_type: "participation" },
        ],
      },
      PUBLISHABLE_KEY,
      users.mgrL1.token,
    );
    assert.equal(rollbackRes.status, 400);
    assert.equal(rollbackRes.json?.message, "RESULT_EVENT_PLAYER_OUTSIDE_MATCH");
    assert.equal(
      queryLocalDbValue(`select goals1 || ':' || goals2 || ':' || result_revision from public.matches where id = ${seedIds.match1}`),
      "2:1:1",
    );
    assert.equal(
      queryLocalDbValue(`select string_agg(event_type, ',' order by event_type) from public.match_events where match_id = ${seedIds.match1}`),
      "goal,participation",
    );

    const stale = await callRpcHttp(
      "save_match_result_atomic",
      { p_match_id: seedIds.match1, p_expected_revision: 0, p_updates: { goals1: 9 } },
      PUBLISHABLE_KEY,
      users.mgrL1.token,
    );
    assert.equal(stale.status, 400);
    assert.equal(stale.json?.message, "RESULT_STALE");

    const clearOk = await callRpcHttp(
      "clear_tournament_results_atomic",
      { p_tournament_id: seedIds.tourn1 },
      PUBLISHABLE_KEY,
      users.mgrL1.token,
    );
    assert.equal(clearOk.status, 200);
    assert.deepEqual(clearOk.json, { match_count: 1, jornada_count: 1 });

    // League 2 must remain completely untouched.
    assert.equal(
      queryLocalDbValue(`select status from public.jornadas where id = ${seedIds.jornada2}`),
      "Confirmada",
    );

    execLocalDbSql(`select result_approval.set_enabled(${seedIds.tourn1}, true);`);

    const blockedL2 = await callRpcHttp(
      "save_match_result_atomic",
      { p_match_id: seedIds.match1, p_expected_revision: 2, p_updates: { goals1: 1 } },
      PUBLISHABLE_KEY,
      users.mgrL2.token,
    );
    assert.equal(blockedL2.status, 400);
    assert.equal(blockedL2.json?.message, "RESULT_FORBIDDEN");

    const approvalRequired = await callRpcHttp(
      "save_match_result_atomic",
      { p_match_id: seedIds.match1, p_expected_revision: 2, p_updates: { goals1: 1 } },
      PUBLISHABLE_KEY,
      users.mgrL1.token,
    );
    assert.equal(approvalRequired.status, 400);
    assert.equal(approvalRequired.json?.message, "RESULT_APPROVAL_REQUIRED");

    const clearApprovalRequired = await callRpcHttp(
      "clear_tournament_results_atomic",
      { p_tournament_id: seedIds.tourn1 },
      PUBLISHABLE_KEY,
      users.mgrL1.token,
    );
    assert.equal(clearApprovalRequired.status, 400);
    assert.equal(clearApprovalRequired.json?.message, "RESULT_APPROVAL_REQUIRED");

    // Full 6-step Result Approval workflow over real PostgREST.
    const setPin = await callRpcHttp(
      "set_referee_pin",
      { p_referee_id: seedIds.ref1, p_pin: "123456" },
      PUBLISHABLE_KEY,
      users.mgrL1.token,
    );
    assert.equal(setPin.status, 200);
    assert.equal(setPin.json?.success, true);

    const assignRef = await callRpcHttp(
      "assign_result_referee",
      { p_match_id: seedIds.match1, p_referee_id: seedIds.ref1, p_expected_revision: 2 },
      PUBLISHABLE_KEY,
      users.mgrL1.token,
    );
    assert.equal(assignRef.status, 200);
    assert.equal(assignRef.json?.success, true);
    const revAfterRef = assignRef.json?.match?.result_revision;
    assert.equal(revAfterRef, 3);

    const submitProp = await callRpcHttp(
      "submit_result_proposal",
      {
        p_match_id: seedIds.match1,
        p_updates: { goals1: 3, goals2: 1 },
        p_events: [
          { player_id: seedIds.player1, event_type: "participation" },
          { player_id: seedIds.player1, event_type: "goal" },
        ],
        p_note: "Acta OK",
        p_expected_revision: revAfterRef,
      },
      PUBLISHABLE_KEY,
      users.delT1.token,
    );
    assert.equal(submitProp.status, 200);
    const proposalId = submitProp.json?.proposal_id;
    assert.ok(proposalId);

    const respondProp = await callRpcHttp(
      "respond_result_proposal",
      { p_proposal_id: proposalId, p_decision: "confirm", p_note: "OK" },
      PUBLISHABLE_KEY,
      users.delT2.token,
    );
    assert.equal(respondProp.status, 200);
    assert.equal(respondProp.json?.success, true);

    const refValidate = await callRpcHttp(
      "referee_validate_result_proposal",
      { p_proposal_id: proposalId, p_pin: "123456", p_decision: "confirm" },
      PUBLISHABLE_KEY,
      users.delT2.token,
    );
    assert.equal(refValidate.status, 200);
    assert.equal(refValidate.json?.success, true);

    const resolveProp = await callRpcHttp(
      "resolve_result_proposal",
      { p_proposal_id: proposalId, p_decision: "approve", p_note: "Aprobado" },
      PUBLISHABLE_KEY,
      users.mgrL1.token,
    );
    assert.equal(resolveProp.status, 200);
    assert.equal(resolveProp.json?.status, "approved");
    assert.equal(resolveProp.json?.match?.goals1, 3);
    assert.equal(resolveProp.json?.match?.goals2, 1);

    execLocalDbSql(`select result_approval.set_enabled(${seedIds.tourn1}, false);`);
  });

  await t.test("SEC-RPC-01: get_public_tournament_bundle neutralizes private vs missing tournaments across roles", async () => {
    const expectedNeutral = { success: false, message: "Torneo no encontrado." };

    const anonPrivate = await callRpcHttp(
      "get_public_tournament_bundle",
      { p_tournament_id: seedIds.tourn1 },
      PUBLISHABLE_KEY,
      null,
    );
    const anonMissing = await callRpcHttp(
      "get_public_tournament_bundle",
      { p_tournament_id: 999999999 },
      PUBLISHABLE_KEY,
      null,
    );
    const anonInvalid = await callRpcHttp(
      "get_public_tournament_bundle",
      { p_tournament_id: 0 },
      PUBLISHABLE_KEY,
      null,
    );
    assert.equal(anonPrivate.status, 200);
    assert.equal(anonMissing.status, 200);
    assert.equal(anonInvalid.status, 200);
    assert.deepEqual(anonPrivate.json, expectedNeutral);
    assert.deepEqual(anonMissing.json, expectedNeutral);
    assert.deepEqual(anonInvalid.json, expectedNeutral);
    assert.equal(Object.hasOwn(anonPrivate.json, "locked"), false);
    assert.equal(anonPrivate.text, anonMissing.text);
    assert.equal(anonPrivate.headers["content-type"], anonMissing.headers["content-type"]);
    if ("content-length" in anonPrivate.headers || "content-length" in anonMissing.headers) {
      assert.equal(anonPrivate.headers["content-length"], anonMissing.headers["content-length"]);
    }
    assert.equal(anonPrivate.headers["cache-control"], anonMissing.headers["cache-control"]);

    // Synthetic timing side-channel evaluation (n=20 alternating pairs as anon over real PostgREST).
    const calcStats = (arr) => {
      const sorted = [...arr].sort((a, b) => a - b);
      const sum = sorted.reduce((acc, v) => acc + v, 0);
      const mid = Math.floor(sorted.length / 2);
      const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
      const round = (n) => Number(n.toFixed(3));
      return {
        min: round(sorted[0]),
        median: round(median),
        mean: round(sum / sorted.length),
        max: round(sorted[sorted.length - 1]),
      };
    };
    const privTimes = [];
    const missTimes = [];
    for (let i = 0; i < 20; i += 1) {
      const p = await callRpcHttp("get_public_tournament_bundle", { p_tournament_id: seedIds.tourn1 }, PUBLISHABLE_KEY, null);
      assert.equal(p.status, 200);
      assert.deepEqual(p.json, expectedNeutral);
      privTimes.push(p.durationMs);

      const m = await callRpcHttp("get_public_tournament_bundle", { p_tournament_id: 999999999 }, PUBLISHABLE_KEY, null);
      assert.equal(m.status, 200);
      assert.deepEqual(m.json, expectedNeutral);
      missTimes.push(m.durationMs);
    }
    const privateStats = calcStats(privTimes);
    const missingStats = calcStats(missTimes);
    const timingSummary = {
      source: "ci-docker-postgrest",
      samples: 20,
      privateMs: privateStats,
      missingMs: missingStats,
      deltaMedianMs: Number((privateStats.median - missingStats.median).toFixed(3)),
      deltaMeanMs: Number((privateStats.mean - missingStats.mean).toFixed(3)),
    };
    console.log(`SEC_RPC_01_TIMING_JSON=${JSON.stringify(timingSummary)}`);

    for (const user of [users.mgrL1, users.mgrL2, users.delT1, users.globalAdmin, users.suspendedMgr]) {
      const privRes = await callRpcHttp(
        "get_public_tournament_bundle",
        { p_tournament_id: seedIds.tourn1 },
        PUBLISHABLE_KEY,
        user.token,
      );
      const missRes = await callRpcHttp(
        "get_public_tournament_bundle",
        { p_tournament_id: 999999999 },
        PUBLISHABLE_KEY,
        user.token,
      );
      assert.equal(privRes.status, 200);
      assert.deepEqual(privRes.json, expectedNeutral);
      assert.deepEqual(missRes.json, expectedNeutral);
      assert.equal(JSON.stringify(privRes.json), JSON.stringify(missRes.json));
    }

    // service_role must no longer have EXECUTE on public or app_private bundle RPCs.
    const svcBundle = await callRpcHttp(
      "get_public_tournament_bundle",
      { p_tournament_id: seedIds.tourn1 },
      SECRET_KEY,
      SECRET_KEY,
    );
    assert.ok([401, 403].includes(svcBundle.status), `Expected 401/403 for service_role bundle, got ${svcBundle.status}`);

    // Unexposed app_private schema must reject PostgREST access.
    const appPrivHeaders = { "Content-Profile": "app_private", "Accept-Profile": "app_private" };
    const appPrivRes = await callRpcHttp(
      "get_public_tournament_bundle",
      { p_tournament_id: seedIds.tourn1 },
      PUBLISHABLE_KEY,
      null,
      appPrivHeaders,
    );
    assert.ok(appPrivRes.status >= 400, `Expected app_private to be unexposed, got ${appPrivRes.status}`);

    // Public tournament remains readable for anon and never exposes raw player photo URLs.
    execLocalDbSql(`
      update public.tournaments set is_public = true, is_goleadores_public = true where id = ${seedIds.tourn1};
      update public.players set photo_url = 'https://example.invalid/raw-storage-object.jpg' where id = ${seedIds.player1};
    `);
    try {
      const pubRes = await callRpcHttp(
        "get_public_tournament_bundle",
        { p_tournament_id: seedIds.tourn1 },
        PUBLISHABLE_KEY,
        null,
      );
      assert.equal(pubRes.status, 200);
      assert.equal(pubRes.json?.success, true);
      assert.equal(Object.hasOwn(pubRes.json, "locked"), false);
      assert.equal(pubRes.json?.tournament?.id, seedIds.tourn1);
      const serialized = JSON.stringify(pubRes.json);
      assert.equal(serialized.includes("example.invalid"), false);
      assert.equal(serialized.includes("raw-storage-object"), false);

      // Verify idempotent re-apply, emergency rollback photo privacy, re-apply, and matrix SQL on real PostgreSQL 17.
      const migrationSql = readFileSync(
        resolve("supabase/migrations/20261227215804_neutralize_public_tournament_bundle_enum.sql"),
        "utf8",
      );
      const rollbackSql = readFileSync(
        resolve("supabase/rollback/20261227215804_neutralize_public_tournament_bundle_enum.sql"),
        "utf8",
      );
      const matrixSql = readFileSync(resolve("supabase/tests/security_access_matrix.sql"), "utf8");

      execLocalDbSql(migrationSql);
      execLocalDbSql(rollbackSql);

      const rollbackDef = queryLocalDbValue(
        "select pg_get_functiondef('app_private.get_public_tournament_bundle(bigint)'::regprocedure);",
      );
      assert.equal(rollbackDef.includes("published_player_photo_url"), true);
      assert.equal(rollbackDef.includes("20260711211528"), false);

      const pubAfterRollback = await callRpcHttp(
        "get_public_tournament_bundle",
        { p_tournament_id: seedIds.tourn1 },
        PUBLISHABLE_KEY,
        null,
      );
      assert.equal(pubAfterRollback.status, 200);
      assert.equal(pubAfterRollback.json?.success, true);
      const rollbackSerialized = JSON.stringify(pubAfterRollback.json);
      assert.equal(rollbackSerialized.includes("example.invalid"), false);
      assert.equal(rollbackSerialized.includes("raw-storage-object"), false);

      execLocalDbSql(migrationSql);
      execLocalDbSql(matrixSql);
    } finally {
      execLocalDbSql(`
        update public.players set photo_url = null where id = ${seedIds.player1};
        update public.tournaments set is_public = false, is_goleadores_public = false where id = ${seedIds.tourn1};
      `);
    }

    // Confirm final neutralized response after re-applying migration.
    const postReapplyPrivate = await callRpcHttp(
      "get_public_tournament_bundle",
      { p_tournament_id: seedIds.tourn1 },
      PUBLISHABLE_KEY,
      null,
    );
    assert.equal(postReapplyPrivate.status, 200);
    assert.deepEqual(postReapplyPrivate.json, expectedNeutral);
    assert.equal(Object.hasOwn(postReapplyPrivate.json, "locked"), false);
  });
});
