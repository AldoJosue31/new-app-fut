import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const sql = path => readFileSync(path, "utf8").replaceAll("\r", "");
const migration = version => {
  const dir = "supabase/migrations/";
  return sql(dir + readdirSync(dir).find(name => name.startsWith(version)));
};

test("PostgreSQL aislado con las migraciones de seguridad y dos ligas", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(sql("tests/fixtures/security-schema.sql"));
  // Load only the relevant definitions from migrations that also touch unrelated legacy tables.
  await db.exec(migration("20260711210720").split("create or replace function app_private.can_manage_logo_path")[0]);
  await db.exec(migration("20260711211801").split("\n").slice(0,21).join("\n"));
  await db.exec(migration("20260711211528"));
  const limiter = migration("20260731233143");
  await db.exec("begin;\n" + limiter.slice(limiter.indexOf("create table if not exists app_private.edge_rate_limit_windows")));
  await db.exec(migration("20261230235428"));
  await t.test("roles de juego autorizan el recurso antes de gastar cuota", async () => {
    const scan = (tournament, division, jornada, targets = []) => db.query(
      "select * from public.authorize_role_game_scan($1, $2, $3, $4)",
      [tournament, division, jornada, targets],
    );
    const switchActor = suffix => db.exec(
      `set role authenticated; set request.jwt.claim.sub='00000000-0000-4000-8000-00000000000${suffix}';`,
    );
    try {
      await db.exec(`
        insert into public.divisions(id, league_id, name) values (91,1,'Hermana');
        insert into public.tournaments(id,division_id) values (91,91),(92,2);
        insert into public.jornadas(id,tournament_id) values (91,91),(92,92);
      `);
      await switchActor(2);
      await assert.rejects(scan(1, null, 1), { code: "42501" });
      await switchActor(4);
      await assert.rejects(scan(1, null, 1), { code: "42501" });
      await switchActor(1);
      await assert.rejects(scan(1, null, 92), { code: "42501" });
      await assert.rejects(scan(1, null, 1, [92]), { code: "42501" });
      await db.exec("reset role");
      assert.equal((await db.query("select count(*) as n from app_private.edge_rate_limit_windows where scope='procesar-rol-juego'")).rows[0].n, 0);
      await switchActor(1);
      assert.equal((await scan(null, 1, null)).rows[0].allowed, true);
      assert.equal((await scan(1, null, 1, [91])).rows[0].remaining, 8);
      await db.exec("reset role; update profiles set is_suspended=true where id=auth.uid();");
      await switchActor(1);
      await assert.rejects(scan(null, 1, null), { code: "42501" });
    } finally {
      await db.exec(`
        reset role;
        update profiles set is_suspended=false where id='00000000-0000-4000-8000-000000000001';
        delete from app_private.edge_rate_limit_windows where scope='procesar-rol-juego';
        delete from public.jornadas where id in (91,92);
        delete from public.tournaments where id in (91,92);
        delete from public.divisions where id=91;
      `);
    }
  });
  for (const version of ["20260801040740", "20260919205300", "20260927212647",
    "20261213004000", "20261215234233", "20261223090000", "20261226120000", "20261227215804"]) {
    await db.exec(migration(version));
  }
  await db.exec(migration("20261230030750"));
  await t.test("escaneo idempotente y recuperación aislada por cuenta", async () => {
    const actor = "00000000-0000-4000-8000-000000000001";
    const other = "00000000-0000-4000-8000-000000000004";
    const delegate = "00000000-0000-4000-8000-000000000002";
    const unassigned = "00000000-0000-4000-8000-000000000007";
    const id = "a0000000-0000-4000-8000-000000000001";
    const fingerprint = "a".repeat(64);
    const nextId = "a0000000-0000-4000-8000-000000000002";
    const retryId = "a0000000-0000-4000-8000-000000000003";
    const delegateId = "a0000000-0000-4000-8000-000000000004";
    const ephemeralId = "a0000000-0000-4000-8000-000000000005";
    const claim = async (scanId, hash, matchId = 1, persist = true) => (await db.query(
      "select public.claim_cedula_scan($1, $2, $3, $4) as result", [scanId, hash, matchId, persist],
    )).rows[0].result.state;
    const read = async (scanId = id) => (await db.query("select public.read_cedula_scan($1) as result", [scanId])).rows[0].result;
    const finish = (scanId = id, status = 200, body = { scan: { localTeam: { score: null } } }, targetActor = actor) => db.query(
      "select public.finish_cedula_scan($1, $2, $3, $4, $5::jsonb) as ok",
      [targetActor, scanId, fingerprint, status, JSON.stringify(body)],
    );
    try {
      await db.exec(`set role authenticated; set request.jwt.claim.sub='${actor}';`);
      assert.equal(await claim(id, fingerprint, 1), "claimed");
      assert.equal(await claim(id, fingerprint, 1), "pending");
      assert.equal(await claim(id, "b".repeat(64), 1), "conflict");
      assert.equal(await claim(nextId, fingerprint, null), "claimed", "permite un escaneo intencional nuevo sin matchId");
      assert.equal(await claim(ephemeralId, fingerprint, 1, false), "claimed", "permite modo efimero");
      assert.equal((await read(ephemeralId)).state, "missing", "modo efimero no persiste fila");
      await assert.rejects(() => finish(), { code: "42501" });
      await db.exec("reset role; set role service_role;");
      assert.equal((await finish()).rows[0].ok, true);
      assert.equal((await finish()).rows[0].ok, false, "el resultado terminal es inmutable");
      const oversized = { pad: Array.from({ length: 12000 }, (_, i) => {
        const a = (Math.imul(i + 1, 2654435761) >>> 0).toString(16).padStart(8, "0");
        const b = (Math.imul(i + 7, 2246822519) >>> 0).toString(16).padStart(8, "0");
        const c = (Math.imul(i + 13, 3266489917) >>> 0).toString(16).padStart(8, "0");
        return `${a}${b}${c}`;
      }) };
      await assert.rejects(() => finish(nextId, 200, oversized), { code: "22023" });
      await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${other}';`);
      assert.equal((await read()).state, "missing");
      assert.equal(await claim(retryId, fingerprint, 1), "forbidden", "manager de otra liga no escanea este partido");
      await db.exec(`set request.jwt.claim.sub='${unassigned}';`);
      assert.equal(await claim(retryId, fingerprint, 1), "forbidden", "usuario sin ligas no escanea partido");
      assert.equal(await claim(retryId, fingerprint, null), "forbidden", "usuario sin ligas no escanea sin partido");
      await db.exec(`set request.jwt.claim.sub='${delegate}';`);
      assert.equal(await claim(delegateId, fingerprint, null), "forbidden", "delegado no escanea sin partido");
      assert.equal(await claim(delegateId, fingerprint, 1), "forbidden", "delegado no escanea sin aprobacion habilitada");
      await db.exec("reset role; select result_approval.set_enabled(1, true); set role authenticated;");
      assert.equal(await claim(delegateId, fingerprint, 1), "claimed", "delegado escanea cuando aprobacion esta habilitada");
      await db.exec("reset role; select result_approval.set_enabled(1, false); set role authenticated;");
      await db.exec(`set request.jwt.claim.sub='${actor}';`);
      assert.deepEqual(await read(), { state: "finished", status: 200, body: { scan: { localTeam: { score: null } } } });
      assert.equal(await claim(retryId, fingerprint, 1), "claimed");
      await db.exec("reset role; set role service_role;");
      assert.equal((await finish(retryId, 503, { code: "SCAN_TEMPORARY_ERROR" })).rows[0].ok, true);
      await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${actor}';`);
      assert.deepEqual(await read(retryId), { state: "finished", status: 503, body: { code: "SCAN_TEMPORARY_ERROR" } });
      await db.exec("reset role;");
      const beforeRetry = (await db.query("select request_count from app_private.edge_rate_limit_windows where subject_id=$1 and scope='procesar-cedula'", [actor])).rows[0].request_count;
      assert.equal(beforeRetry, 4);
      await db.exec(`set role authenticated; set request.jwt.claim.sub='${actor}';`);
      assert.equal(await claim(retryId, fingerprint, 1), "claimed", "5xx se reabre sin volver a cobrar cuota");
      await db.exec("reset role;");
      const afterRetry = (await db.query("select request_count from app_private.edge_rate_limit_windows where subject_id=$1 and scope='procesar-cedula'", [actor])).rows[0].request_count;
      assert.equal(afterRetry, beforeRetry);
      await db.exec(`update app_private.cedula_scan_requests set expires_at=clock_timestamp() - interval '1 second' where scan_id='${id}'; set role authenticated;`);
      assert.equal((await read()).state, "missing");
    } finally {
      await db.exec("reset role; delete from app_private.cedula_scan_requests; delete from app_private.edge_rate_limit_windows;");
    }
  });
  for (const file of ["security_access_matrix", "match_cedula_storage", "league_structure_deletes"]) {
    await t.test(file, async () => {
      try { await db.exec(sql("supabase/tests/" + file + ".sql")); }
      finally { await db.exec("rollback;"); }
    });
  }
  await t.test("immutable binding, stale write, delegate approval and rollback boundary", async () => {
    try { await db.exec(sql("tests/fixtures/player-photo-bindings.sql")); }
    finally { await db.exec("rollback;"); }
  });
  await t.test("fotografías privadas, aislamiento y suspensión", async () => {
    const access = async (team, manage) => (await db.query(
      "select public.can_access_player_photos($1,$2) as ok", [team,manage])).rows[0].ok;
    // Manager of League 1 (team 17, 19), denied League 2 (team 18)
    await db.exec("set role authenticated; set request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';");
    assert.equal(await access(17,true),true);
    assert.equal(await access(19,true),true);
    assert.equal(await access(18,false),false);
    // Manager of League 2 (team 18), denied League 1 (team 17)
    await db.exec("set request.jwt.claim.sub='00000000-0000-4000-8000-000000000004';");
    assert.equal(await access(18,true),true);
    assert.equal(await access(17,false),false);
    // Global active admin can manage both leagues, denied when deleted/suspended
    await db.exec("set request.jwt.claim.sub='00000000-0000-4000-8000-000000000003';");
    assert.equal(await access(17,true),true);
    assert.equal(await access(18,true),true);
    await db.exec("reset role; update profiles set is_deleted=true where id='00000000-0000-4000-8000-000000000003'; set role authenticated;");
    assert.equal(await access(17,false),false);
    await db.exec("reset role; update profiles set is_deleted=false where id='00000000-0000-4000-8000-000000000003'; set role authenticated;");
    // Unassigned active authenticated user denied all teams
    await db.exec("set request.jwt.claim.sub='00000000-0000-4000-8000-000000000007';");
    assert.equal(await access(17,false),false);
    assert.equal(await access(18,false),false);
    // Delegate of team 17: read/propose on 17, never manage, denied 19 (same league) and 18 (other league)
    await db.exec("set request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';");
    assert.equal(await access(17,false),true);
    assert.equal(await access(17,true),false);
    assert.equal(await access(19,false),false);
    assert.equal(await access(18,false),false);
    // Delegate of team 19 (same league, other team) denied team 17
    await db.exec("set request.jwt.claim.sub='00000000-0000-4000-8000-000000000006';");
    assert.equal(await access(19,false),true);
    assert.equal(await access(17,false),false);
    // C1 compatibility: logos/players and logos/teams remain writable during additive phase; player-photos is blocked
    await db.exec("set request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';");
    await db.exec("insert into storage.objects values ('logos','players/1/original.webp')");
    await db.exec("insert into storage.objects values ('logos','teams/1/17/logo.webp')");
    await assert.rejects(db.exec("insert into storage.objects values ('player-photos','17/original.webp')"), { code: "42501" });
    await assert.rejects(db.exec("select * from public.player_photo_assets"), { code: "42501" });
    await db.exec("reset role; update profiles set is_suspended=true where id='00000000-0000-4000-8000-000000000002'; set role authenticated;");
    assert.equal(await access(17,false),false);
    await db.exec("reset role; update profiles set is_suspended=false, is_deleted=true where id='00000000-0000-4000-8000-000000000002'; set role authenticated;");
    assert.equal(await access(17,false),false);
    await db.exec("reset role; set role anon;");
    await assert.rejects(access(17,false), { code: "42501" });
    await assert.rejects(db.exec("select * from public.player_photo_assets"), { code: "42501" });
  });
});
