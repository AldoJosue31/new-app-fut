import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const sql = (filePath) => readFileSync(filePath, "utf8").replaceAll("\r", "");
const findMigration = (needle) => {
  const dir = "supabase/migrations/";
  const match = readdirSync(dir).find((name) => name.includes(needle));
  return match ? dir + match : null;
};
const migration = (version) => {
  const found = findMigration(version);
  assert.ok(found, `Migration matching ${version} not found`);
  return sql(found);
};

const MGR_L1 = "00000000-0000-4000-8000-000000000001";
const DEL_T17 = "00000000-0000-4000-8000-000000000002";
const GLOBAL_ADMIN = "00000000-0000-4000-8000-000000000003";
const MGR_L2 = "00000000-0000-4000-8000-000000000004";
const DEL_T19 = "00000000-0000-4000-8000-000000000006";
const UNASSIGNED = "00000000-0000-4000-8000-000000000007";

const PRE_FIX = process.env.SEC_RPC_01_PRE_FIX === "1";

async function setRole(db, role, sub = null) {
  await db.exec("reset role;");
  if (role === "authenticated") {
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${sub ?? ""}';`);
  } else if (role === "anon") {
    await db.exec("set role anon; set request.jwt.claim.sub = '';");
  } else if (role === "service_role") {
    await db.exec("set role service_role; set request.jwt.claim.sub = '';");
  }
}

async function callBundle(db, tournamentId, schema = "public") {
  const res = await db.query(
    `select ${schema}.get_public_tournament_bundle($1::bigint) as result`,
    [tournamentId],
  );
  return res.rows[0].result;
}

async function inspectFunctionPrivileges(db, regproc) {
  const { rows: [row] } = await db.query(`
    select
      p.prosecdef,
      p.proconfig,
      pg_get_functiondef(p.oid) as definition,
      has_function_privilege('public', p.oid, 'EXECUTE') as public_exec,
      has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
      has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec,
      has_function_privilege('service_role', p.oid, 'EXECUTE') as service_exec
    from pg_proc p
    where p.oid = $1::regprocedure
  `, [regproc]);
  return row;
}

test("SEC-RPC-01: public tournament bundle enumeration neutralization, ACLs, photo privacy and rollback", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());

  // Mirror Supabase default public schema GRANT EXECUTE to PUBLIC/service_role before migrations run.
  await db.exec(sql("tests/fixtures/security-schema.sql"));
  await db.exec(`
    alter table public.referees add column league_id bigint not null default 1;
    alter table public.matches alter column date type timestamptz using date::timestamptz;
    create sequence if not exists public.match_events_id_seq;
    alter table public.match_events alter column id set default nextval('public.match_events_id_seq');
  `);

  await db.exec(migration("20260711210720").split("create or replace function app_private.can_manage_logo_path")[0]);
  await db.exec(migration("20260711211801").split("\n").slice(0, 21).join("\n"));
  await db.exec(migration("20260711211528"));
  // Reproduce live production ACL where Supabase default privileges left service_role=X on public wrapper.
  await db.exec("grant execute on function public.get_public_tournament_bundle(bigint) to service_role;");

  const limiter = migration("20260731233143");
  await db.exec("begin;\n" + limiter.slice(limiter.indexOf("create table if not exists app_private.edge_rate_limit_windows")));
  // Apply scoped_authenticated_read RLS on tournaments matching production (20260731233143)
  // so TM-07..TM-11 validate real cross-tenant and suspended-user RLS enforcement.
  await db.exec(`
    alter table public.tournaments enable row level security;
    drop policy if exists scoped_authenticated_read on public.tournaments;
    create policy scoped_authenticated_read on public.tournaments
    for select to authenticated
    using (
      exists (
        select 1 from public.divisions d
        where d.id = tournaments.division_id
          and (app_private.is_league_admin(d.league_id) or app_private.is_league_delegate(d.league_id))
      )
    );
  `);
  for (const version of [
    "20260801040740",
    "20260919205300",
    "20260927212647",
    "20261213004000",
    "20261215234233",
    "20261223090000",
    "20261226120000",
  ]) {
    await db.exec(migration(version));
  }

  // Apply the SEC-RPC-01 migration unless running in explicit PRE_FIX fail-before proof mode.
  const fixPath = findMigration("neutralize_public_tournament_bundle_enum");
  if (!PRE_FIX) {
    assert.ok(fixPath, "Expected neutralize_public_tournament_bundle_enum migration to exist");
    await db.exec(sql(fixPath));
  }

  // Synthetic fixtures ONLY (zero production records or PII).
  // Tournament 1 (from security-schema.sql): League 1, Activo, private (is_public=false)
  // Tournament 2: League 1, Activo, public + goleadores public
  // Tournament 3: League 1, Finalizado, public
  // Tournament 4: League 1, Finalizado, private
  // Tournament 5: League 2, Activo, private
  await db.exec(`
    insert into public.tournaments(id, division_id, season, status, config, is_public, is_goleadores_public) values
      (2, 1, '2026-Pub-Active', 'Activo', '{}'::jsonb, true, true),
      (3, 1, '2026-Pub-Final', 'Finalizado', '{}'::jsonb, true, false),
      (4, 1, '2026-Priv-Final', 'Finalizado', '{}'::jsonb, false, false),
      (5, 2, '2026-L2-Priv', 'Activo', '{}'::jsonb, false, false);
    select setval(pg_get_serial_sequence('public.tournaments', 'id'), 5, true);

    insert into public.jornadas(id, tournament_id, name, status) values
      (2, 2, 'Jornada 1', 'Confirmada'),
      (3, 3, 'Final', 'Confirmada');

    insert into public.matches(id, jornada_id, team1_id, team2_id, status, goals1, goals2) values
      (2, 2, 17, 19, 'Finalizado', 2, 0),
      (3, 3, 17, 19, 'Finalizado', 1, 1);

    insert into public.players(id, team_id, first_name, last_name, dorsal, photo_url, original_photo_url, is_active) values
      (44, 17, 'Ana', 'Sintetica', 9, 'https://legacy.invalid/private.webp', 'https://legacy.invalid/raw.png', true),
      (45, 17, 'Luis', 'Aprobado', 10, 'https://legacy.invalid/legacy-45.webp', 'https://legacy.invalid/raw2.png', true);

    insert into public.match_events(id, match_id, player_id, event_type) values
      (10, 2, 44, 'gol'),
      (11, 2, 45, 'gol');

    set role service_role;
    insert into public.player_photo_assets(
      id, team_id, league_id, player_id, created_by, state, expected_avatar,
      crop_sha, original_sha, original_mime
    ) values (
      'a0000000-0000-4000-8000-000000000045', 17, 1, 45, null, 'staged',
      'https://legacy.invalid/legacy-45.webp',
      repeat('a', 64), repeat('b', 64), 'image/webp'
    );
    update public.players
      set photo_url = '/api/player-photos/avatar/a0000000-0000-4000-8000-000000000045',
          original_photo_url = null
      where id = 45;
    update public.player_photo_assets
      set published_for = 2, approved_by = '${MGR_L1}', approved_at = now()
      where id = 'a0000000-0000-4000-8000-000000000045';
    reset role;
  `);

  const expectedNeutral = { success: false, message: "Torneo no encontrado." };

  await t.test("REG-01: anon receives byte-identical neutral JSON for private, missing and invalid IDs (no 'locked')", async () => {
    await setRole(db, "anon");
    const privActive = await callBundle(db, 1);
    const privFinal = await callBundle(db, 4);
    const privL2 = await callBundle(db, 5);
    const missing = await callBundle(db, 999999999);
    const zero = await callBundle(db, 0);
    const neg = await callBundle(db, -1);
    const nil = await callBundle(db, null);

    assert.deepEqual(privActive, expectedNeutral, `private active returned ${JSON.stringify(privActive)}`);
    assert.deepEqual(privFinal, expectedNeutral, `private final returned ${JSON.stringify(privFinal)}`);
    assert.deepEqual(privL2, expectedNeutral, `private L2 returned ${JSON.stringify(privL2)}`);
    assert.deepEqual(missing, expectedNeutral, `missing returned ${JSON.stringify(missing)}`);
    assert.deepEqual(zero, expectedNeutral);
    assert.deepEqual(neg, expectedNeutral);
    assert.deepEqual(nil, expectedNeutral);
    assert.equal(Object.hasOwn(privActive, "locked"), false);
    assert.equal(Object.hasOwn(missing, "locked"), false);
    assert.equal(JSON.stringify(privActive), JSON.stringify(missing));
  });

  await t.test("REG-02: authenticated actors (cross-tenant, delegate, admin, unassigned, suspended, deleted) get neutral RPC output", async () => {
    // Prepare synthetic suspended and deleted users.
    await db.exec(`
      reset role;
      insert into public.profiles(id, role, is_deleted, is_suspended) values
        ('00000000-0000-4000-8000-000000000008', 'manager', false, true),
        ('00000000-0000-4000-8000-000000000009', 'manager', true, false)
      on conflict (id) do nothing;
      insert into public.league_admins(league_id, user_id) values
        (1, '00000000-0000-4000-8000-000000000008'),
        (1, '00000000-0000-4000-8000-000000000009')
      on conflict do nothing;
    `);
    const actors = [
      ["mgr_l1", MGR_L1],
      ["mgr_l2", MGR_L2],
      ["del_t17", DEL_T17],
      ["del_t19", DEL_T19],
      ["global_admin", GLOBAL_ADMIN],
      ["unassigned", UNASSIGNED],
      ["suspended", "00000000-0000-4000-8000-000000000008"],
      ["deleted", "00000000-0000-4000-8000-000000000009"],
    ];
    for (const [label, sub] of actors) {
      await setRole(db, "authenticated", sub);
      const privRes = await callBundle(db, 1);
      const missRes = await callBundle(db, 999999999);
      assert.deepEqual(privRes, expectedNeutral, `${label} private returned ${JSON.stringify(privRes)}`);
      assert.deepEqual(missRes, expectedNeutral, `${label} missing returned ${JSON.stringify(missRes)}`);
      assert.equal(JSON.stringify(privRes), JSON.stringify(missRes), `${label} parity`);
    }
  });

  await t.test("REG-03 & REG-04: effective PostgreSQL privileges, SECURITY DEFINER/INVOKER, search_path and source invariants", async () => {
    await db.exec("reset role;");
    const pub = await inspectFunctionPrivileges(db, "public.get_public_tournament_bundle(bigint)");
    const priv = await inspectFunctionPrivileges(db, "app_private.get_public_tournament_bundle(bigint)");
    const photo = await inspectFunctionPrivileges(db, "app_private.published_player_photo_url(bigint,bigint)");

    assert.equal(pub.prosecdef, false, "public wrapper must remain SECURITY INVOKER");
    assert.ok(Array.isArray(pub.proconfig) && pub.proconfig.includes('search_path=""'), `public wrapper search_path=${JSON.stringify(pub.proconfig)}`);
    assert.equal(pub.public_exec, false, "public wrapper PUBLIC EXECUTE must be false");
    assert.equal(pub.anon_exec, true, "public wrapper anon EXECUTE must be true");
    assert.equal(pub.auth_exec, true, "public wrapper authenticated EXECUTE must be true");
    assert.equal(pub.service_exec, false, "public wrapper service_role EXECUTE must be false");

    assert.equal(priv.prosecdef, true, "app_private function must be SECURITY DEFINER");
    assert.ok(Array.isArray(priv.proconfig) && priv.proconfig.includes('search_path=""'), `app_private search_path=${JSON.stringify(priv.proconfig)}`);
    assert.equal(priv.public_exec, false);
    assert.equal(priv.anon_exec, true);
    assert.equal(priv.auth_exec, true);
    assert.equal(priv.service_exec, false);
    assert.match(priv.definition.toLowerCase(), /is_public\s+is\s+true/);
    assert.equal(/el acceso publico esta desactivado/i.test(priv.definition), false);
    assert.equal(/'locked'/i.test(priv.definition), false);

    assert.equal(photo.prosecdef, true);
    assert.ok(Array.isArray(photo.proconfig) && photo.proconfig.includes('search_path=""'));
    assert.equal(photo.public_exec, false);
    assert.equal(photo.anon_exec, false);
    assert.equal(photo.auth_exec, false);
    assert.equal(photo.service_exec, false);

    // Runtime EXECUTE denial checks.
    await setRole(db, "service_role");
    await assert.rejects(() => callBundle(db, 2, "public"), { code: "42501" });
    await assert.rejects(() => callBundle(db, 2, "app_private"), { code: "42501" });
    await assert.rejects(db.query("select app_private.published_player_photo_url(45, 2)"), { code: "42501" });

    await setRole(db, "anon");
    await assert.rejects(db.query("select app_private.published_player_photo_url(45, 2)"), { code: "42501" });

    // Direct call to app_private.get_public_tournament_bundle returns identical neutral output.
    const directPriv = await callBundle(db, 1, "app_private");
    const directMiss = await callBundle(db, 999999999, "app_private");
    assert.deepEqual(directPriv, expectedNeutral);
    assert.deepEqual(directMiss, expectedNeutral);
  });

  await t.test("TM-01 & TM-05: public active and Finalizado tournaments keep legitimate data and strict photo privacy", async () => {
    await setRole(db, "anon");
    const pubActive = await callBundle(db, 2);
    assert.equal(pubActive.success, true);
    assert.equal(Object.hasOwn(pubActive, "locked"), false);
    assert.equal(pubActive.tournament.id, 2);
    assert.equal(pubActive.teams.length, 2);
    assert.equal(pubActive.matches.length, 1);
    const s44 = pubActive.scorers.find((s) => s.player_id === 44);
    const s45 = pubActive.scorers.find((s) => s.player_id === 45);
    assert.equal(s44.photo_url, null, "unapproved legacy photo must NOT be exposed");
    assert.equal(s45.photo_url, "/api/player-photos/published/a0000000-0000-4000-8000-000000000045");
    assert.equal(JSON.stringify(pubActive).includes("raw.png"), false);
    assert.equal(JSON.stringify(pubActive).includes("raw2.png"), false);
    assert.equal(JSON.stringify(pubActive).includes("/api/player-photos/avatar/"), false);

    const pubFinal = await callBundle(db, 3);
    assert.equal(pubFinal.success, true);
    assert.equal(pubFinal.tournament.status, "Finalizado");
    assert.equal(pubFinal.scorers.length, 0);
  });

  await t.test("TM-07..TM-11: authorized RLS reads on public.tournaments stay intact while cross-tenant/suspended are blocked", async () => {
    // Manager L1 sees L1 tournaments (including private id=1), NOT L2 (id=5).
    await setRole(db, "authenticated", MGR_L1);
    const l1Rows = (await db.query("select id from public.tournaments order by id")).rows.map((r) => Number(r.id));
    assert.deepEqual(l1Rows, [1, 2, 3, 4]);

    // Manager L2 sees ONLY L2 tournament (id=5).
    await setRole(db, "authenticated", MGR_L2);
    const l2Rows = (await db.query("select id from public.tournaments order by id")).rows.map((r) => Number(r.id));
    assert.deepEqual(l2Rows, [5]);

    // Delegate T17 sees L1 tournaments under league-scoped read policy, NOT L2.
    await setRole(db, "authenticated", DEL_T17);
    const delRows = (await db.query("select id from public.tournaments order by id")).rows.map((r) => Number(r.id));
    assert.deepEqual(delRows, [1, 2, 3, 4]);

    // Suspended & deleted users see 0 rows despite holding JWT.
    await setRole(db, "authenticated", "00000000-0000-4000-8000-000000000008");
    assert.equal((await db.query("select id from public.tournaments")).rows.length, 0);
    await setRole(db, "authenticated", "00000000-0000-4000-8000-000000000009");
    assert.equal((await db.query("select id from public.tournaments")).rows.length, 0);
  });

  if (!PRE_FIX) {
    await t.test("Idempotency, emergency rollback (20261223090000 base) and re-apply trial", async () => {
      await db.exec("reset role;");
      const rbDir = "supabase/rollback/";
      const rbName = readdirSync(rbDir).find((n) => n.includes("neutralize_public_tournament_bundle_enum"));
      assert.ok(rbName && existsSync(rbDir + rbName), "Emergency rollback SQL file must exist");

      // Idempotent re-apply
      await db.exec(sql(fixPath));
      await setRole(db, "anon");
      assert.deepEqual(await callBundle(db, 1), expectedNeutral);

      // Emergency rollback -> confirms photo safety preserved (no legacy raw URLs) even though oracle temporarily returns
      await db.exec("reset role;");
      await db.exec(sql(rbDir + rbName));
      await setRole(db, "anon");
      const rbPriv = await callBundle(db, 1);
      assert.equal(rbPriv.locked, true);
      const rbPub = await callBundle(db, 2);
      assert.equal(rbPub.scorers.find((s) => s.player_id === 44).photo_url, null);
      assert.equal(rbPub.scorers.find((s) => s.player_id === 45).photo_url, "/api/player-photos/published/a0000000-0000-4000-8000-000000000045");

      // Re-apply fix -> oracle closed again + security_access_matrix passes
      await db.exec("reset role;");
      await db.exec(sql(fixPath));
      await setRole(db, "anon");
      assert.deepEqual(await callBundle(db, 1), expectedNeutral);
      assert.deepEqual(await callBundle(db, 999999999), expectedNeutral);
      await db.exec("reset role;");
      await db.exec(sql("supabase/tests/security_access_matrix.sql"));
      await db.exec("rollback;");
    });

    await t.test("TM-15: exception when others returns generic TEMPORARY_ERROR message distinct from NOT_FOUND", async () => {
      await db.exec("reset role;");
      const priv = await inspectFunctionPrivileges(db, "app_private.get_public_tournament_bundle(bigint)");
      assert.match(priv.definition, /exception when others then/i);
      assert.match(priv.definition, /raise log 'get_public_tournament_bundle failed \(sqlstate=%\)', sqlstate;/i);
      assert.match(priv.definition, /No se pudo cargar el torneo\./);
      // Confirm RAISE LOG does not print tournament IDs, secrets, emails or payloads.
      assert.equal(/raise log .*p_tournament_id/i.test(priv.definition), false);
    });
  }
});
