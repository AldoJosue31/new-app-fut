import { digest } from "../src/server/api/photoBytes.js";
import { inventory, linkBatch } from "../scripts/migrate-player-photos.mjs";
import { cutoverStore } from "../scripts/i4d/adapter.mjs";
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

test("I4-D2 controls and compare-and-swap in local PostgreSQL", async (t) => {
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
    "20261213004000", "20261215234233", "20261223090000"]) {
    await db.exec(migration(version));
  }

  await db.exec(`
    alter table storage.objects add column version text,add column metadata jsonb;
    create table storage.s3_multipart_uploads(bucket_id text,key text);
    create table storage.s3_multipart_uploads_parts(bucket_id text,key text);
    grant usage on schema storage,auth,app_private to service_role;
    grant select,update on players,teams,divisions,storage.objects,delegate_change_requests to service_role;
    insert into players(id,team_id,photo_url) values(42,17,'https://fixture.invalid/storage/v1/object/public/logos/players/a.png');
  `);
  const row=(await db.query(`select id,team_id,1 as league_id,photo_url,original_photo_url,
    encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex') row_sha from players p where id=42`)).rows[0];
  const origin="https://fixture.invalid";
  const i={key:"players/a.png",version:"v1",size:1,mime:"image/png"};
  const m=inventory({rows:[row],origin,objects:[i]});
  const item=m.records[0];
  Object.assign(item,{state:"verified",sha:digest("a"),previewSha:digest("b"),previewSize:1});
  const destinations=[{...i,key:item.destination},{...i,key:"derivatives/"+item.id,mime:"image/webp"}];
  for(const o of [i,...destinations])await db.query("insert into storage.objects values($1,$2,'v1',$3)",
    [o===i?"logos":"player-photos",o.key,JSON.stringify({mimetype:o.mime,size:1})]);
  const run=async s=>{try{await db.exec(s);}catch(e){await db.exec("rollback");throw e;}};
  await run(sql("scripts/i4d/pause.sql"));
  await assert.rejects(run("delete from storage.objects where bucket_id='logos'"),/legacy photos paused/);
  await assert.rejects(run("update storage.objects set name='teams/move' where bucket_id='logos'"),/legacy photos paused/);
  await assert.rejects(run("insert into storage.s3_multipart_uploads values('logos','players/p')"),/legacy photos paused/);
  await run("update players set dorsal=2 where id=42");
  const attempt=async (plan=m,execute=run)=>{
    const store=cutoverStore({manifest:plan,origin,destinations,execute,store:{
      stat:()=>i,readPrivate:k=>Buffer.from(k.startsWith("archive")?"a":"b"),checkpoint:()=>{},
    }});
    return linkBatch(plan,store,{approved:true});
  };
  await assert.rejects(attempt(),/player or asset conflict/);
  await run("update players set dorsal=null where id=42");
  await assert.rejects(attempt(m,s=>run(s.replace("set local role service_role;","set local role service_role; set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';"))),/invalid migration identity/);
  const wrongLeague=structuredClone(m);
  wrongLeague.groups[0].row.league_id=2;
  await assert.rejects(attempt(wrongLeague),/scope conflict/);
  const staleOriginal=structuredClone(m);
  staleOriginal.groups[0].row.original_photo_url="https://external.invalid/unknown";
  await assert.rejects(attempt(staleOriginal),/cutover validation failed/);
  await run("update app_private.i4d_window set expires_at=clock_timestamp()");
  await assert.rejects(attempt(),/window closed/);
  await run("update app_private.i4d_window set expires_at=clock_timestamp()+interval '1 minute'");
  assert.equal(await attempt(structuredClone(m)),1);
  assert.equal(await attempt(),1);
  await assert.rejects(run(sql("scripts/i4d/abort.sql")),/retain recovery/);
  await run(sql("scripts/i4d/release.sql"));
  await assert.rejects(run("update players set photo_url='legacy' where id=42"),/private downgrade/);
});
