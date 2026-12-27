import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { digest, inspectImage } from "../src/server/api/photoBytes.js";
import { inventory, copyBatch, linkBatch, recoverPrivate, saveManifest, loadManifest } from "../scripts/migrate-player-photos.mjs";

const origin = "https://local.invalid";
const url = key => origin + "/storage/v1/object/public/logos/" + key + "?v=1";
async function image(n, size = 0, png = false) {
  const img = sharp({ create: { width: 8, height: 8, channels: 3,
    background: { r: n % 255, g: n % 97, b: n % 17 } } });
  if (png) return img.png().toBuffer();
  const data = await img.webp({ lossless: true }).toBuffer();
  if (!size) return data;
  // Valid unrecognized RIFF chunk to reproduce a large archive without a real photo.
  const padded = Buffer.alloc(size);
  data.copy(padded);
  padded.writeUInt32LE(size - 8, 4);
  padded.write("JUNK", data.length);
  padded.writeUInt32LE(size - data.length - 8, data.length + 4);
  return padded;
}

async function fixture(count = 134) {
  const objects = [], rows = [], files = new Map(), vault = new Map(), assets = new Map();
  async function add(key, png, big = false) {
    const data = await image(files.size, big ? 5023188 : 0, png);
    files.set(key, data);
    objects.push({ key, mime: png ? "image/png" : "image/webp", size: data.length,
      version: digest(data), metadata: { cacheControl: "max-age=3600", version: 1 } });
    return url(key);
  }
  for (let i = 0; i < count; i++) {
    const team = i % (i < 99 ? 9 : 14) + 1, league = team % 2 + 1;
    const root = i < 97 ? "players/" + league + "/" + team + "/delegate-requests/" + i + "/" : "players/";
    const crop = await add(root + (i < 97 ? "x.webp" : i + "_crop." + (i === 97 ? "webp" : "png")), i > 97);
    const original = i < 99 ? await add(root + (i < 97 ? "y.webp" : i + "_original." + (i === 97 ? "webp" : "png")), i > 97, i === 0) : null;
    rows.push({ id:i+1, team_id:team, league_id:league, photo_url:crop, original_photo_url:original });
  }
  if (count === 134) {
    for (let i=99; i<127; i++) await add("players/" + i + "_original.png", true);
    await add("players/lost_crop.png", true);
    // Unrelated team & league assets in logos bucket must remain untouched.
    await add("teams/1/1/logo.webp", false);
    await add("leagues/1/logo.png", true);
    // 197 external refs across 2 hosts, 137 distinct URLs, 60 matching a generic avatar.
    for (let i=0; i<197; i++) {
      const extUrl = i < 60
        ? "https://avatars.external.invalid/generic.png"
        : i < 120
          ? "https://avatars.external.invalid/u/" + (i - 59)
          : "https://cdn.external.invalid/p/" + (i === 196 ? 120 : i - 59);
      rows.push({ id:500+i, photo_url: extUrl });
    }
  }
  const store = {
    stat: key => objects.find(v => v.key === key),
    readSource(key) { assert.ok(files.has(key)); return files.get(key); },
    createOnly(key,bytes) { if (!vault.has(key)) vault.set(key,Buffer.from(bytes)); },
    readPrivate: key => vault.get(key),
    checkpoint(m) { this.saved = JSON.stringify(m); },
    commitPrivate(expected, sources, asset, changes) {
      const row = rows.find(x => x.id === expected.id);
      if (row.photo_url === changes.photo_url && assets.has(asset.id)) return true;
      if (JSON.stringify(row) !== JSON.stringify(expected) ||
          sources.some(x => this.stat(x.key).version !== x.version)) return false;
      assets.set(asset.id,asset);
      Object.assign(row,changes);
      return true;
    },
  };
  return { rows, files, objects, vault, assets, store, plan: () => inventory({ rows, objects, origin }) };
}

test("I4-A census, batch resume, SHA-256, private recovery and idempotence", async () => {
  const { plan,store,files,vault,assets,rows } = await fixture();
  let m = plan();
  assert.equal(m.records.length,262);
  assert.equal(m.groups.length,134);
  assert.equal(m.review.length,0);
  for (const [kind,count] of Object.entries({ original:99,crop:134,possibleOriginal:28,possibleCrop:1 }))
    assert.equal(m.records.filter(x=>x.kind===kind).length,count);
  const linkedOriginals = m.groups.filter(g => g.keys.original);
  assert.equal(linkedOriginals.length, 99);
  assert.equal(new Set(linkedOriginals.map(g => g.row.team_id)).size, 9);
  assert.equal(new Set(linkedOriginals.map(g => g.row.league_id)).size, 2);
  assert.equal(new Set(m.groups.map(g => g.row.team_id)).size, 14);
  assert.equal(m.external.length,197);
  assert.equal(new Set(m.external.map(x=>x.fingerprint)).size,137);
  assert.equal(new Set(m.external.map(x=>x.host)).size,2);
  assert.equal(m.records.filter(x=>!x.key.startsWith("players/")).length,0);
  assert.equal(m.records.filter(x=>x.mime==="image/png").length,66);
  assert.equal(Math.max(...m.records.map(x=>x.size)),5023188);
  assert.equal((await copyBatch(m,{})).copied,0);
  assert.equal(vault.size,0);
  await assert.rejects(linkBatch(m,store,{approved:true}),/not ready/);
  const before = JSON.stringify(rows);
  while ((await copyBatch(m,store,{apply:true,batch:23})).copied) m = JSON.parse(store.saved);
  assert.equal(before,JSON.stringify(rows));
  assert.equal(vault.size,396);
  const backup = new Map();
  for (const [key,data] of vault) backup.set(key,Buffer.from(data));
  for (const item of m.records) {
    assert.deepEqual(vault.get(item.destination),files.get(item.key));
    assert.equal(item.sha,digest(files.get(item.key)));
    assert.deepEqual(item.metadata,store.stat(item.key).metadata);
  }
  await assert.rejects(linkBatch(m,store),/not ready/);
  while (await linkBatch(m,store,{approved:true,batch:17})) m = JSON.parse(store.saved);
  assert.equal(assets.size,134);
  assert.equal(rows.filter(r=>r.photo_url.startsWith("/api/") && r.original_photo_url===null).length,134);
  assert.equal(rows.filter(r=>r.photo_url.includes(".external.invalid/")).length,197);
  assert.equal(files.size,264);
  assert.equal((await copyBatch(m,store,{apply:true})).copied,0);
  vault.clear();
  files.clear();
  await assert.rejects(recoverPrivate(m,store,()=>Buffer.from("corrupt")),/integrity/);
  assert.equal(await recoverPrivate(m,store,k=>backup.get(k)),396);
  assert.equal(await recoverPrivate(m,store,k=>backup.get(k)),0);
  assert.deepEqual(vault,backup);
  assert.equal(files.size,0);
  assert.equal(await linkBatch(m,store,{approved:true}),0);
});

test("interrupted write and interrupted CAS resume without duplicates",async()=>{
  const {plan,store,vault,assets}=await fixture(1);
  const write=store.createOnly;
  store.createOnly=(...args)=>{write(...args);throw Error("offline");};
  await assert.rejects(copyBatch(plan(),store,{apply:true}),/offline/);
  assert.equal(vault.size,1);
  store.createOnly=write;
  const m=JSON.parse(store.saved);
  await copyBatch(m,store,{apply:true});
  assert.equal(vault.size,3);
  const checkpoint=store.checkpoint;
  store.checkpoint=()=>{throw Error("crash");};
  await assert.rejects(linkBatch(m,store,{approved:true}),/crash/);
  store.checkpoint=checkpoint;
  await linkBatch(JSON.parse(store.saved),store,{approved:true});
  assert.equal(assets.size,1);
});

test("integrity, concurrent source change, stale roster and transfer conflicts fail closed",async()=>{
  const {plan,store,vault,objects,rows}=await fixture(1);
  const m=plan();
  vault.set(m.records[0].destination, Buffer.from("bad"));
  await assert.rejects(copyBatch(m,store,{apply:true}),/integrity/);
  assert.equal(vault.get(m.records[0].destination).toString(),"bad");
  vault.clear();
  const stat=store.stat;
  let calls=0;
  store.stat=key=>++calls>1 ? {...stat(key),version:"changed"} : stat(key);
  await assert.rejects(copyBatch(m,store,{apply:true}),/source changed/);
  store.stat=stat;
  await copyBatch(m,store,{apply:true});
  rows[0].team_id++;
  await assert.rejects(linkBatch(m,store,{approved:true}),/conflict/);
  rows[0].team_id--;
  rows[0].photo_url="different";
  await assert.rejects(linkBatch(m,store,{approved:true}),/conflict/);
  objects[0].version="changed";
  await assert.rejects(linkBatch(m,store,{approved:true}),/source changed/);
});

test("ambiguous references, proposals and mismatched scope are quarantined",async()=>{
  const {plan,rows}=await fixture(2);
  rows.push({...rows[0],id:77},{...rows[1],payload:{photo_url:rows[1].photo_url}});
  rows[1].league_id++;
  const m=plan();
  assert.equal(m.groups.every(g=>g.state==="review"),true);
  assert.equal(m.records.filter(i=>i.uses.length>1).length,2);
  assert.equal(m.review.length,2);
});

test("configurable archive limits, spoofed mime, broken input, dimension bomb and no cross-league dedup",async()=>{
  const bytes=await image(1,6291456);
  assert.equal((await inspectImage(bytes,"image/webp")).sha,digest(bytes));
  await assert.rejects(inspectImage(bytes,"image/webp",5023188),/size/);
  await assert.rejects(inspectImage(bytes,"image/jpeg"),/format/);
  await assert.rejects(inspectImage(bytes.subarray(0,15),"image/webp"));
  await assert.rejects(inspectImage(bytes,"image/webp",Infinity),/size/);
  const wide=await sharp({create:{width:8200,height:1,channels:3,background:"red"}}).png().toBuffer();
  await assert.rejects(inspectImage(wide,"image/png"),/format/);
  // Identical image bytes across two leagues must receive distinct private destination keys.
  const same=await image(7,0,true);
  const objects=[
    {key:"players/1/10/1/crop.png",mime:"image/png",size:same.length,version:"v1"},
    {key:"players/2/20/2/crop.png",mime:"image/png",size:same.length,version:"v1"},
  ];
  const rows=[
    {id:1,team_id:10,league_id:1,photo_url:url(objects[0].key),original_photo_url:null},
    {id:2,team_id:20,league_id:2,photo_url:url(objects[1].key),original_photo_url:null},
  ];
  const m=inventory({rows,objects,origin});
  assert.equal(m.records.length,2);
  assert.notEqual(m.records[0].destination,m.records[1].destination);
});

test("manifest persists atomically across a fresh Node process restart", async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "i4c1-manifest-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const manifestPath = path.join(dir, "private-manifest.json");
  const { plan, store } = await fixture(4);
  const m = plan();
  // Copy only the first 2 of 8 records in Process 1, then persist atomically to disk.
  assert.equal((await copyBatch(m, store, { apply: true, batch: 2 })).copied, 2);
  await saveManifest(manifestPath, m);
  // Spawn an independent child Node process to load and validate the persisted manifest.
  const out = execFileSync(process.execPath, [
    "--input-type=module",
    "-e",
    `import { loadManifest } from "./scripts/migrate-player-photos.mjs";
     const m = await loadManifest(process.argv[1]);
     console.log(JSON.stringify({
       version: m.version,
       verified: m.records.filter(r => r.state === "verified").length,
       planned: m.records.filter(r => r.state === "planned").length,
       groups: m.groups.length,
     }));`,
    manifestPath,
  ], { encoding: "utf8" }).trim();
  assert.deepEqual(JSON.parse(out), { version: 1, verified: 2, planned: 6, groups: 4 });
  // Resume from reloaded manifest in parent and complete remaining records cleanly.
  const reloaded = await loadManifest(manifestPath);
  assert.equal((await copyBatch(reloaded, store, { apply: true, batch: 10 })).copied, 6);
  assert.equal(reloaded.records.every(r => r.state === "verified"), true);
});
