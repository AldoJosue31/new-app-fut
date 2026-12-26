// Ephemeral Supabase integration suite for I5-A RPC authorization hardening.
// Targets a disposable loopback Supabase stack (PostgreSQL + GoTrue + PostgREST).
// Uses synthetic data only. Requires SUPABASE_INTEGRATION_* env vars.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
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

async function callRpcHttp(name, body, apiKey, bearerToken) {
  const headers = {
    "Content-Type": "application/json",
    apikey: apiKey,
  };
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: response.status, json };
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
  assert.ok(["manager", "delegate", "user"].includes(role));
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
      insert into public.team_delegates (team_id, delegate_profile_id) values
        (${seedIds.team1}, '${users.delT1.id}');
      insert into public.players (id, team_id, first_name, last_name, dorsal, is_active) values
        (${seedIds.player1}, ${seedIds.team1}, 'Player', 'One', 1, true),
        (${seedIds.player2}, ${seedIds.team2}, 'Player', 'Two', 2, true),
        (${seedIds.player3}, ${seedIds.team3}, 'Player', 'Three', 3, true);
      insert into public.matches (id, jornada_id, team1_id, team2_id, status, result_revision) values
        (${seedIds.match1}, ${seedIds.jornada1}, ${seedIds.team1}, ${seedIds.team2}, 'Programado', 0),
        (${seedIds.match2}, ${seedIds.jornada2}, ${seedIds.team3}, ${seedIds.team3}, 'Finalizado', 0);
    `);
  });

  await t.test("anon and service_role are denied at privilege layer", async () => {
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
  });

  await t.test("unauthorized authenticated callers receive RESULT_FORBIDDEN and no oracle", async () => {
    for (const user of [users.mgrL2, users.delT1, users.suspendedMgr]) {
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

  await t.test("authorized manager saves, hits RESULT_STALE, clears, and sees RESULT_APPROVAL_REQUIRED when enabled", async () => {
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

    execLocalDbSql(`select result_approval.set_enabled(${seedIds.tourn1}, false);`);
  });
});
