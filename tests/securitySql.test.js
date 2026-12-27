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
  for (const version of ["20260801040740", "20260919205300", "20260927212647",
    "20261213004000", "20261215234233", "20261223090000", "20261226120000", "20261227215804"]) {
    await db.exec(migration(version));
  }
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
