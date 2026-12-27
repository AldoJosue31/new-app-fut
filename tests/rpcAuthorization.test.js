import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const sql = (path) => readFileSync(path, "utf8").replaceAll("\r", "");
const migration = (version) => {
  const dir = "supabase/migrations/";
  return sql(dir + readdirSync(dir).find((name) => name.startsWith(version)));
};

const MGR_L1 = "00000000-0000-4000-8000-000000000001";
const DEL_T17 = "00000000-0000-4000-8000-000000000002";
const GLOBAL_ADMIN = "00000000-0000-4000-8000-000000000003";
const MGR_L2 = "00000000-0000-4000-8000-000000000004";
const DEL_T19 = "00000000-0000-4000-8000-000000000006";
const UNASSIGNED = "00000000-0000-4000-8000-000000000007";

async function setAuth(db, sub) {
  await db.exec("reset role;");
  if (sub === null) {
    await db.exec("set role authenticated; set request.jwt.claim.sub = '';");
  } else {
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${sub}';`);
  }
}

async function saveRpc(db, matchId, expectedRevision, updates, events = null) {
  const res = await db.query(
    "select public.save_match_result_atomic($1, $2, $3::jsonb, $4::jsonb) as result",
    [matchId, expectedRevision, JSON.stringify(updates), events === null ? null : JSON.stringify(events)],
  );
  return res.rows[0].result;
}

async function clearRpc(db, tournamentId) {
  const res = await db.query(
    "select public.clear_tournament_results_atomic($1) as result",
    [tournamentId],
  );
  return res.rows[0].result;
}

test("I5-A atomic result RPC authorization matrix, integrity, approval flow and rollback", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());

  await db.exec(sql("tests/fixtures/security-schema.sql"));
  await db.exec(`
    alter table public.referees add column league_id bigint not null default 1;
    alter table public.matches alter column date type timestamptz using date::timestamptz;
    create sequence if not exists public.match_events_id_seq;
    alter table public.match_events alter column id set default nextval('public.match_events_id_seq');
  `);

  // Load security prerequisites matching tests/securitySql.test.js.
  await db.exec(migration("20260711210720").split("create or replace function app_private.can_manage_logo_path")[0]);
  await db.exec(migration("20260711211801").split("\n").slice(0, 21).join("\n"));
  await db.exec(migration("20260711211528"));
  const limiter = migration("20260731233143");
  await db.exec("begin;\n" + limiter.slice(limiter.indexOf("create table if not exists app_private.edge_rate_limit_windows")));
  for (const version of [
    "20260801040740",
    "20260919205300",
    "20260927212647",
    "20261213004000",
    "20261215234233",
    "20261223090000",
    "20261226120000",
    "20261227215804",
  ]) {
    await db.exec(migration(version));
  }

  // Seed two leagues, tournaments, jornadas, matches, referees, and players.
  await db.exec(`
    insert into public.tournaments(id, division_id, status, config, is_public, is_goleadores_public)
    values (2, 2, 'Activo', '{}'::jsonb, false, false);
    select setval(pg_get_serial_sequence('public.tournaments', 'id'), 2, true);

    insert into public.jornadas(id, tournament_id, name, status) values
      (2, 1, 'Jornada 2', 'Confirmada'),
      (3, 2, 'Jornada 1', 'Confirmada');

    insert into public.teams(id, division_id, name, status) values
      (20, 1, 'Team A3', 'Activo');

    insert into public.referees(id, league_id) values
      (10, 1),
      (20, 2);

    insert into public.players(id, team_id, first_name, last_name, dorsal, is_active) values
      (101, 17, 'Ana', 'Uno', 9, true),
      (102, 19, 'Beto', 'Dos', 10, true),
      (201, 18, 'Carlos', 'Tres', 7, true);

    insert into public.matches(id, jornada_id, team1_id, team2_id, date, status, goals1, goals2, puntos1, puntos2, result_revision) values
      (2, 2, 17, 20, null, 'Programado', null, null, 0, 0, 0),
      (3, 3, 18, 18, '2026-10-01T10:00:00Z', 'Finalizado', 2, 1, 3, 0, 4);

    update public.matches set goals1 = 1, goals2 = 0, puntos1 = 3, puntos2 = 0, date = '2026-10-01T12:00:00Z', result_revision = 1 where id = 1;
    update public.jornadas set status = 'Confirmada' where id = 1;
    insert into public.match_events(match_id, player_id, event_type) values
      (1, 101, 'participation'),
      (1, 101, 'goal'),
      (3, 201, 'participation');
  `);

  await t.test("1. Lint 0029 invariant and exact ACL matrix across roles", async () => {
    const lint0029 = await db.query(`
      select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as args
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.prosecdef is true
        and (
          has_function_privilege('authenticated', p.oid, 'EXECUTE')
          or has_function_privilege('anon', p.oid, 'EXECUTE')
        )
    `);
    assert.equal(lint0029.rows.length, 0, `Unexpected public SECURITY DEFINER RPCs: ${JSON.stringify(lint0029.rows)}`);

    const fns = [
      ["public.save_match_result_atomic(bigint,bigint,jsonb,jsonb)", false, false, true, false],
      ["public.clear_tournament_results_atomic(bigint)", false, false, true, false],
      ["result_approval.save_match_result_atomic_gated(bigint,bigint,jsonb,jsonb)", true, false, true, false],
      ["result_approval.clear_tournament_results_atomic_gated(bigint)", true, false, true, false],
      ["result_approval.save_match_result_atomic(bigint,bigint,jsonb,jsonb)", true, false, false, false],
      ["result_approval.clear_tournament_results_atomic(bigint)", true, false, false, false],
    ];
    for (const [sig, secdef, anonOk, authOk, svcOk] of fns) {
      const { rows: [r] } = await db.query(`
        select
          p.prosecdef,
          p.proconfig,
          has_function_privilege('anon', p.oid, 'EXECUTE') as anon_ok,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_ok,
          has_function_privilege('service_role', p.oid, 'EXECUTE') as svc_ok
        from pg_proc p
        where p.oid = $1::regprocedure
      `, [sig]);
      assert.equal(r.prosecdef, secdef, `${sig} prosecdef`);
      assert.ok(Array.isArray(r.proconfig) && r.proconfig.includes('search_path=""'), `${sig} search_path`);
      assert.equal(r.anon_ok, anonOk, `${sig} anon`);
      assert.equal(r.auth_ok, authOk, `${sig} authenticated`);
      assert.equal(r.svc_ok, svcOk, `${sig} service_role`);
    }

    // Direct execution blocks for anon, service_role, and authenticated on raw internals/tables.
    await db.exec("reset role; set role anon;");
    await assert.rejects(() => saveRpc(db, 1, 1, { goals1: 2 }), { code: "42501" });
    await assert.rejects(() => clearRpc(db, 1), { code: "42501" });
    await assert.rejects(
      db.query("select result_approval.save_match_result_atomic(1, 1, '{}'::jsonb, null)"),
      { code: "42501" },
    );
    await assert.rejects(
      db.query("select result_approval.clear_tournament_results_atomic(1)"),
      { code: "42501" },
    );

    await db.exec("reset role; set role service_role;");
    await assert.rejects(() => saveRpc(db, 1, 1, { goals1: 2 }), { code: "42501" });
    await assert.rejects(() => clearRpc(db, 1), { code: "42501" });
    await assert.rejects(
      db.query("select result_approval.save_match_result_atomic(1, 1, '{}'::jsonb, null)"),
      { code: "42501" },
    );
    await assert.rejects(
      db.query("select result_approval.clear_tournament_results_atomic(1)"),
      { code: "42501" },
    );

    await setAuth(db, MGR_L1);
    await assert.rejects(
      db.query("select result_approval.save_match_result_atomic(1, 1, '{}'::jsonb, null)"),
      { code: "42501" },
    );
    await assert.rejects(
      db.query("select result_approval.clear_tournament_results_atomic(1)"),
      { code: "42501" },
    );
    await assert.rejects(db.exec("update public.matches set goals1 = 9 where id = 1"), { code: "42501" });
    await assert.rejects(db.exec("insert into public.match_events(match_id, player_id, event_type) values (1, 101, 'goal')"), { code: "42501" });
    await assert.rejects(db.exec("update public.match_events set event_type = 'red_card' where match_id = 1"), { code: "42501" });
    await assert.rejects(db.exec("delete from public.match_events where match_id = 1"), { code: "42501" });
    await db.exec("reset role;");
  });

  await t.test("2. Negative authorization matrix (unassigned, delegates, global admin, empty uid, cross-league, suspended, deleted)", async () => {
    const deniedSubjects = [
      ["unassigned user", UNASSIGNED],
      ["team 17 delegate", DEL_T17],
      ["team 19 delegate", DEL_T19],
      ["global admin without league_admins", GLOBAL_ADMIN],
      ["empty auth.uid()", null],
      ["cross-league manager (L2 -> L1)", MGR_L2],
    ];
    for (const [label, sub] of deniedSubjects) {
      await setAuth(db, sub);
      await assert.rejects(
        () => saveRpc(db, 1, 1, { goals1: 5 }),
        (err) => err.message === "RESULT_FORBIDDEN",
        `save_match_result_atomic should reject ${label}`,
      );
      await assert.rejects(
        () => clearRpc(db, 1),
        (err) => err.message === "RESULT_FORBIDDEN",
        `clear_tournament_results_atomic should reject ${label}`,
      );
    }

    // Suspended League 1 manager
    await db.exec(`reset role; update public.profiles set is_suspended = true where id = '${MGR_L1}';`);
    await setAuth(db, MGR_L1);
    await assert.rejects(() => saveRpc(db, 1, 1, { goals1: 5 }), { message: "RESULT_FORBIDDEN" });
    await assert.rejects(() => clearRpc(db, 1), { message: "RESULT_FORBIDDEN" });

    // Deleted League 1 manager
    await db.exec(`reset role; update public.profiles set is_suspended = false, is_deleted = true where id = '${MGR_L1}';`);
    await setAuth(db, MGR_L1);
    await assert.rejects(() => saveRpc(db, 1, 1, { goals1: 5 }), { message: "RESULT_FORBIDDEN" });
    await assert.rejects(() => clearRpc(db, 1), { message: "RESULT_FORBIDDEN" });

    await db.exec(`reset role; update public.profiles set is_deleted = false where id = '${MGR_L1}';`);
  });

  await t.test("3. Anti-oracle and manipulated identifier checks", async () => {
    // Cross-league manager sees identical RESULT_FORBIDDEN for existing (1) vs non-existent (999999).
    await setAuth(db, MGR_L2);
    await assert.rejects(() => clearRpc(db, 1), { message: "RESULT_FORBIDDEN" });
    await assert.rejects(() => clearRpc(db, 999999), { message: "RESULT_FORBIDDEN" });
    await assert.rejects(() => saveRpc(db, 1, 1, { goals1: 1 }), { message: "RESULT_FORBIDDEN" });
    await assert.rejects(() => saveRpc(db, 999999, 0, { goals1: 1 }), { message: "RESULT_FORBIDDEN" });

    // Syntactic invalid IDs.
    await setAuth(db, MGR_L1);
    await assert.rejects(() => saveRpc(db, 0, 0, { goals1: 1 }), { message: "RESULT_INVALID_MATCH" });
    await assert.rejects(() => saveRpc(db, null, 0, { goals1: 1 }), { message: "RESULT_INVALID_MATCH" });
    await assert.rejects(() => clearRpc(db, 0), { message: "RESULT_INVALID_TOURNAMENT" });
    await assert.rejects(() => clearRpc(db, null), { message: "RESULT_INVALID_TOURNAMENT" });

    // Disallowed fields.
    await assert.rejects(() => saveRpc(db, 1, 1, { result_revision: 99 }), { message: "RESULT_INVALID_FIELD" });
    await assert.rejects(() => saveRpc(db, 1, 1, { mvp_player_id: 101 }), { message: "RESULT_INVALID_FIELD" });

    // Cross-league referee, cross-tournament jornada, cross-division teams, duplicate teams, changing played teams.
    await assert.rejects(() => saveRpc(db, 1, 1, { referee_id: 20 }), { message: "RESULT_INVALID_REFEREE" });
    await assert.rejects(() => saveRpc(db, 1, 1, { jornada_id: 3 }), { message: "RESULT_INVALID_JORNADA" });
    await assert.rejects(() => saveRpc(db, 2, 0, { team1_id: 18 }), { message: "RESULT_INVALID_TEAM1" });
    await assert.rejects(() => saveRpc(db, 2, 0, { team2_id: 18 }), { message: "RESULT_INVALID_TEAM2" });
    await assert.rejects(() => saveRpc(db, 2, 0, { team2_id: 17 }), { message: "RESULT_DUPLICATE_TEAMS" });
    await assert.rejects(() => saveRpc(db, 1, 1, { team2_id: 20 }), { message: "RESULT_CANNOT_CHANGE_TEAMS" });

    // Cross-league player event, missing participation, duplicate participation.
    await assert.rejects(
      () => saveRpc(db, 1, 1, { goals1: 2 }, [
        { player_id: 201, event_type: "participation" },
      ]),
      { message: "RESULT_EVENT_PLAYER_OUTSIDE_MATCH" },
    );
    await assert.rejects(
      () => saveRpc(db, 1, 1, { goals1: 2 }, [
        { player_id: 101, event_type: "goal" },
      ]),
      { message: "RESULT_EVENT_WITHOUT_PARTICIPATION" },
    );
    await assert.rejects(
      () => saveRpc(db, 1, 1, { goals1: 2 }, [
        { player_id: 101, event_type: "participation" },
        { player_id: 101, event_type: "participation" },
      ]),
      { message: "RESULT_DUPLICATE_PARTICIPATION" },
    );

    await db.exec("reset role;");
  });

  await t.test("4. Positive saves, event_type trimming, null vs empty events, concurrency and atomic rollback", async () => {
    await setAuth(db, MGR_L1);

    // Stale revision fails without mutation.
    await assert.rejects(
      () => saveRpc(db, 1, 0, { goals1: 9 }),
      { message: "RESULT_STALE" },
    );

    // Valid save with padded event_type stores canonical trimmed value.
    const saved = await saveRpc(
      db,
      1,
      1,
      { goals1: 3, goals2: 2, puntos1: 3, puntos2: 0, referee_id: 10, status: "Finalizado", observations: "OK" },
      [
        { player_id: 101, event_type: "  participation  " },
        { player_id: 101, event_type: " goal " },
        { player_id: 102, event_type: "participation" },
      ],
    );
    assert.equal(saved.match.goals1, 3);
    assert.equal(saved.match.goals2, 2);
    assert.equal(saved.match.result_revision, 2);

    await db.exec("reset role;");
    const eventsAfterSave = await db.query(
      "select player_id, event_type from public.match_events where match_id = 1 order by player_id, event_type",
    );
    assert.deepEqual(eventsAfterSave.rows, [
      { player_id: 101, event_type: "goal" },
      { player_id: 101, event_type: "participation" },
      { player_id: 102, event_type: "participation" },
    ]);

    // p_events = null preserves existing events.
    await setAuth(db, MGR_L1);
    const metaUpdate = await saveRpc(db, 1, 2, { observations: "Updated note" }, null);
    assert.equal(metaUpdate.match.result_revision, 3);
    assert.equal(metaUpdate.match.observations, "Updated note");
    await db.exec("reset role;");
    const preserved = await db.query("select count(*)::int as c from public.match_events where match_id = 1");
    assert.equal(preserved.rows[0].c, 3);

    // Atomic rollback: 1 valid event + 1 cross-league player leaves match & events unchanged.
    await setAuth(db, MGR_L1);
    await assert.rejects(
      () => saveRpc(
        db,
        1,
        3,
        { goals1: 9, goals2: 9 },
        [
          { player_id: 101, event_type: "participation" },
          { player_id: 201, event_type: "participation" },
        ],
      ),
      { message: "RESULT_EVENT_PLAYER_OUTSIDE_MATCH" },
    );
    await db.exec("reset role;");
    const { rows: [unchangedMatch] } = await db.query(
      "select goals1, goals2, result_revision from public.matches where id = 1",
    );
    assert.deepEqual(unchangedMatch, { goals1: 3, goals2: 2, result_revision: 3 });
    const unchangedEvents = await db.query("select count(*)::int as c from public.match_events where match_id = 1");
    assert.equal(unchangedEvents.rows[0].c, 3);

    // p_events = [] clears events cleanly.
    await setAuth(db, MGR_L1);
    const clearedEventsSave = await saveRpc(db, 1, 3, { goals1: 1, goals2: 0 }, []);
    assert.equal(clearedEventsSave.match.result_revision, 4);
    await db.exec("reset role;");
    const emptyEvents = await db.query("select count(*)::int as c from public.match_events where match_id = 1");
    assert.equal(emptyEvents.rows[0].c, 0);
  });

  await t.test("5. clear_tournament_results_atomic isolates League 1 from League 2", async () => {
    await db.exec(`
      insert into public.match_events(match_id, player_id, event_type) values (1, 101, 'participation');
    `);
    await setAuth(db, MGR_L1);
    const cleared = await clearRpc(db, 1);
    assert.deepEqual(cleared, { match_count: 2, jornada_count: 2 });

    await db.exec("reset role;");
    const l1Matches = await db.query(`
      select m.id, m.goals1, m.goals2, m.puntos1, m.puntos2, m.referee_id, m.observations, m.status, m.result_revision
      from public.matches m join public.jornadas j on j.id = m.jornada_id
      where j.tournament_id = 1 order by m.id
    `);
    assert.deepEqual(l1Matches.rows, [
      { id: 1, goals1: null, goals2: null, puntos1: null, puntos2: null, referee_id: null, observations: null, status: "Programado", result_revision: 5 },
      { id: 2, goals1: null, goals2: null, puntos1: null, puntos2: null, referee_id: null, observations: null, status: "Pendiente", result_revision: 1 },
    ]);
    const l1Events = await db.query("select count(*)::int as c from public.match_events where match_id in (1, 2)");
    assert.equal(l1Events.rows[0].c, 0);
    const l1Jornadas = await db.query("select status from public.jornadas where tournament_id = 1 order by id");
    assert.deepEqual(l1Jornadas.rows, [{ status: "Pendiente" }, { status: "Pendiente" }]);

    // League 2 must remain completely untouched.
    const { rows: [l2Match] } = await db.query(
      "select goals1, goals2, status, result_revision from public.matches where id = 3",
    );
    assert.deepEqual(l2Match, { goals1: 2, goals2: 1, status: "Finalizado", result_revision: 4 });
    const l2Events = await db.query("select count(*)::int as c from public.match_events where match_id = 3");
    assert.equal(l2Events.rows[0].c, 1);
    const { rows: [l2Jornada] } = await db.query("select status from public.jornadas where id = 3");
    assert.equal(l2Jornada.status, "Confirmada");
  });

  await t.test("6. Result approval workflow compatibility and pre-lock authorization", async () => {
    await db.exec("reset role; select result_approval.set_enabled(1, true);");

    // Unauthorized caller gets RESULT_FORBIDDEN, NOT RESULT_APPROVAL_REQUIRED.
    await setAuth(db, MGR_L2);
    await assert.rejects(() => saveRpc(db, 1, 5, { goals1: 1 }), { message: "RESULT_FORBIDDEN" });
    await assert.rejects(() => clearRpc(db, 1), { message: "RESULT_FORBIDDEN" });

    await setAuth(db, DEL_T17);
    await assert.rejects(() => saveRpc(db, 1, 5, { goals1: 1 }), { message: "RESULT_FORBIDDEN" });
    await assert.rejects(() => clearRpc(db, 1), { message: "RESULT_FORBIDDEN" });

    // Authorized League 1 manager gets RESULT_APPROVAL_REQUIRED.
    await setAuth(db, MGR_L1);
    await assert.rejects(() => saveRpc(db, 1, 5, { goals1: 1 }), { message: "RESULT_APPROVAL_REQUIRED" });
    await assert.rejects(() => clearRpc(db, 1), { message: "RESULT_APPROVAL_REQUIRED" });

    // Full approval lifecycle commits via internal result_approval.save_match_result_atomic.
    await db.query("select public.set_referee_pin(10, '123456')");
    const assigned = await db.query("select public.assign_result_referee(1, 10, 5) as res");
    assert.equal(assigned.rows[0].res.success, true);
    const revAfterRef = assigned.rows[0].res.match.result_revision;
    assert.equal(revAfterRef, 6);

    await setAuth(db, DEL_T17);
    const proposal = await db.query(
      "select public.submit_result_proposal(1, $1::jsonb, $2::jsonb, 'Acta OK', $3) as res",
      [
        JSON.stringify({ goals1: 2, goals2: 1 }),
        JSON.stringify([
          { player_id: 101, event_type: "participation" },
          { player_id: 101, event_type: "goal" },
        ]),
        revAfterRef,
      ],
    );
    const proposalId = proposal.rows[0].res.proposal_id;
    assert.ok(proposalId);

    await setAuth(db, DEL_T19);
    const responded = await db.query(
      "select public.respond_result_proposal($1, 'confirm', 'De acuerdo') as res",
      [proposalId],
    );
    assert.equal(responded.rows[0].res.success, true);

    const validated = await db.query(
      "select public.referee_validate_result_proposal($1, '123456', 'confirm') as res",
      [proposalId],
    );
    assert.equal(validated.rows[0].res.success, true);

    await setAuth(db, MGR_L1);
    const resolved = await db.query(
      "select public.resolve_result_proposal($1, 'approve', 'Aprobado') as res",
      [proposalId],
    );
    assert.equal(resolved.rows[0].res.status, "approved");
    assert.equal(resolved.rows[0].res.match.goals1, 2);
    assert.equal(resolved.rows[0].res.match.goals2, 1);

    await db.exec("reset role; select result_approval.set_enabled(1, false);");
  });

  await t.test("7. Idempotency, rollback restoration, and clean re-application", async () => {
    await db.exec("reset role;");
    // Re-apply migration twice.
    await db.exec(migration("20261226120000"));
    await db.exec(migration("20261226120000"));

    // Rollback restores pre-I5 prosecdef=true and removes gated helpers.
    await db.exec(sql("supabase/rollback/20261226120000_harden_atomic_result_rpcs.sql"));
    const afterRollback = await db.query(`
      select p.proname, p.prosecdef,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as svc_ok
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname in ('save_match_result_atomic', 'clear_tournament_results_atomic')
      order by p.proname
    `);
    assert.deepEqual(afterRollback.rows, [
      { proname: "clear_tournament_results_atomic", prosecdef: true, svc_ok: true },
      { proname: "save_match_result_atomic", prosecdef: true, svc_ok: true },
    ]);
    const gatedCount = await db.query(`
      select count(*)::int as c
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'result_approval'
        and p.proname in ('save_match_result_atomic_gated', 'clear_tournament_results_atomic_gated')
    `);
    assert.equal(gatedCount.rows[0].c, 0);

    // Re-apply migration and verify security_access_matrix passes.
    await db.exec(migration("20261226120000"));
    try {
      await db.exec(sql("supabase/tests/security_access_matrix.sql"));
    } finally {
      await db.exec("rollback;");
    }
  });
});
