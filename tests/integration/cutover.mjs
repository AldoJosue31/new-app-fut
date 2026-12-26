import sharp from "sharp";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { cutoverStore } from "../../scripts/i4d/adapter.mjs";
import { linkBatch } from "../../scripts/migrate-player-photos.mjs";

const args = ["exec","-i","supabase_db_bracket-unity-i4c2a","psql","-XqAt","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1"];
const query = input => execFileSync("docker",args,{input,encoding:"utf8",stdio:"pipe"}).trim();
const control = name => query(readFileSync(new URL("../../scripts/i4d/"+name+".sql",import.meta.url)));
const execute = sql => assert.equal(query(sql),"i4d-verified");

export function rehearsal() {
  control("pause");
  assert.throws(()=>control("pause"));
  control("abort");
  assert.equal(query("select count(*) from pg_trigger where tgname='i4d_guard'"),"0");
}

export function syncMetadata(rows,objects) {
  const hashes = JSON.parse(query(`select json_object_agg(id,encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex'))
    from public.players p`));
  rows.forEach(r=>{r.row_sha=hashes[r.id];});
  const versions=JSON.parse(query("select json_object_agg(name,version) from storage.objects where bucket_id='logos'"));
  objects.forEach(o=>{assert.ok(versions[o.key]);o.version=versions[o.key];});
}

export async function exercise({manifest,store,origin,admin,actors,sample}) {
  const pending = `insert into public.delegate_change_requests(team_id,league_id,player_id,entity_type,action_type,
    status,payload,requires_approval,submitted_by) values(1,1,1000,'player','update','pending',
    '{"photo_url":null}',true,'${actors.delegateA1a.id}')`;
  query(pending);
  assert.throws(()=>control("pause"),/pending photos/);
  query("update public.delegate_change_requests set status='rejected' where player_id=1000");
  control("pause");
  assert.throws(()=>query(pending),/photo requests paused/);
  assert.throws(()=>query("update public.delegate_change_requests set status='applied' where player_id=1000"),/photo requests paused/);
  const mgr=actors.managerA.client;
  for (const client of [mgr,admin]) {
    const logos=client.storage.from("logos");
    assert.ok((await logos.upload("players/1/1/1000/new.webp",sample,{contentType:"image/webp"})).error);
    assert.ok((await logos.update("players/1/1/c1-compat/crop.webp",sample,{contentType:"image/webp"})).error);
    assert.ok((await logos.remove(["players/1/1/c1-compat/crop.webp"])).error);
    assert.ok((await client.from("players").update({photo_url:null}).eq("id",1000)).error);
  }
  for (const [bucket,path] of [["logos","teams/1/1/live.jpg"],["logos","leagues/1/live.jpg"],
    ["match-cedulas","match/live.jpg"],["sponsors","sponsor/live.jpg"]]) {
    const client=bucket==="logos"?mgr:admin;
    assert.ifError((await client.storage.from(bucket).upload(path,await sharp(sample).jpeg().toBuffer(),{contentType:"image/jpeg"})).error);
  }
  const privateStore=admin.storage.from("player-photos");
  const fresh="quarantine/"+randomUUID();
  assert.ok((await privateStore.upload(fresh,sample,{contentType:"image/webp"})).error);
  query(`update app_private.i4d_window set allow_create=array['${fresh}']`);
  assert.ifError((await privateStore.upload(fresh,sample,{contentType:"image/webp"})).error);
  assert.ok((await privateStore.update(fresh,sample,{contentType:"image/webp"})).error);
  const destinations=JSON.parse(query(`select json_agg(json_build_object('key',name,'version',version,
    'mime',metadata->>'mimetype','size',(metadata->>'size')::int)) from storage.objects where bucket_id='player-photos'`));
  const build=(plan=manifest,run=execute)=>cutoverStore({manifest:plan,origin,destinations,execute:run,store});
  const attempt=(plan,run)=>linkBatch(plan,build(plan,run),{approved:true,batch:1});
  const clone=()=>structuredClone(manifest);
  const id=manifest.groups[0].id;
  const untouched=()=>assert.equal(query(`select (select count(*) from public.player_photo_assets where id='${id}')+
    (select count(*) from app_private.i4d_receipt)+(select count(*) from public.players where id=1000
    and photo_url like '/api/player-photos/%')`),"0");
  for(const bad of ["ambiguous","quarantine","external","digest"]){
    const copy=clone();
    if(bad==="ambiguous")copy.records[0].uses.push(copy.records[0].uses[0]);
    if(bad==="external")copy.groups[0].row.photo_url="https://external.invalid/p";
    if(bad==="quarantine")copy.records[0].destination="quarantine/"+id;
    if(bad==="digest")copy.records[0].sha="0".repeat(64);
    await assert.rejects(async()=>attempt(copy));
  }
  const stale=clone();
  stale.records[0].version=randomUUID();
  await assert.rejects(attempt(stale),/source changed/);
  const wrong=destinations[0];
  const target=destinations.find(x=>x.key==="archive/"+id);
  const original=target.version;
  target.version=wrong.version===original?randomUUID():wrong.version;
  await assert.rejects(attempt(clone()),/storage conflict/);
  target.version=original;
  untouched();
  for (const [event,table] of [["before insert","player_photo_assets"],["after update","players"]]) {
    query(`create function public.test_fail() returns trigger language plpgsql as $$begin
      raise exception 'injected failure'; end$$;
      create trigger zz_fail ${event} on public.${table} for each row execute function public.test_fail();`);
    await assert.rejects(attempt(clone()),/injected failure/);
    untouched();
    query(`drop trigger zz_fail on public.${table}; drop function public.test_fail();`);
  }

  // Hold the same row in another session until after the adapter submits its CAS.
  const writer=spawn("docker",args,{stdio:["pipe","ignore","inherit"]});
  const exited=once(writer,"exit");
  writer.stdin.end("begin;update public.players set dorsal=88 where id=1000;select pg_sleep(1.5) /*i4_writer*/;commit;");
  for(let i=0;i<20;i++){
    if(query("select count(*) from pg_stat_activity where pid<>pg_backend_pid() and query like '%i4_writer%' and wait_event='PgSleep'")==="1")break;
    await delay(30);
    assert.ok(i<19);
  }
  await assert.rejects(attempt(clone()),/player or asset conflict/);
  assert.equal((await exited)[0],0);
  untouched();
  query("update public.players set dorsal=1 where id=1000");
  await assert.rejects(attempt(clone(),sql=>{execute(sql);throw Error("lost acknowledgement");}),/lost acknowledgement/);
  assert.equal(await attempt(clone()),1);
  assert.equal(query("select count(*) from app_private.i4d_receipt"),"1");
  assert.throws(()=>control("abort"),/retain recovery/);
  assert.throws(()=>control("release"),/legacy references remain/);
  return build();
}

export function finish(){
  assert.equal(query("select count(*) from app_private.i4d_receipt"),"134");
  control("release");
  assert.throws(()=>query("update public.players set photo_url='https://external.invalid/revert' where id=1000"),/private downgrade/);
}
