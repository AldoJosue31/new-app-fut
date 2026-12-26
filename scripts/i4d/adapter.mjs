import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { digest } from "../../src/server/api/photoBytes.js";
import { inventory } from "../migrate-player-photos.mjs";

const sql = readFileSync(new URL("./bind.sql", import.meta.url), "utf8");
const requireSafe = ok => { if (!ok) throw Error("cutover validation failed"); };
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const sha = /^[0-9a-f]{64}$/;

// Use the previously authenticated CLI, without embedding SQL in argv or a file.
// A transport failure is an uncertain commit. Retry the identical approved group.
export function linkedExecutor(project, cli = "supabase") {
  return statement => new Promise((resolve, reject) => {
    requireSafe(/^[a-z0-9]{20}$/.test(project) &&
      readFileSync("supabase/.temp/project-ref", "utf8").trim() === project);
    const child = execFile(cli, ["db","query","--linked","--output","json"],
      { windowsHide: true, timeout: 30000 }, (err, out) => {
        try {
          if (!err && JSON.parse(out).rows?.[0]?.outcome === "i4d-verified") return resolve();
        } catch { /* suppress all wire output */ }
        reject(Error("database result uncertain"));
      });
    child.stdin.on("error", () => reject(Error("database input failed")));
    child.stdin.end(statement);
  });
}

// Inputs must come from the decrypted, approved snapshot, never a request body.
// Freeze the plan independently of linkBatch's mutable checkpoint.
export function cutoverStore({ manifest, origin, destinations, execute, store }) {
  const plan = structuredClone(manifest);
  const dest = new Map(destinations.map(o => [o.key, o]));
  const byKey = new Map(plan.records.map(o => [o.key,o]));
  const unique = list => new Set(list).size === list.length;
  requireSafe(plan.version === 1 && !plan.review.length && dest.size === destinations.length &&
    byKey.size === plan.records.length && unique(plan.groups.map(g=>g.id)) &&
    unique(plan.groups.map(g=>g.row.id)) && plan.records.every(i=>i.state==="verified"));
  const checked = new Map();
  for (const g of plan.groups) {
    const {row, keys, id} = g;
    requireSafe(uuid.test(id) && ["planned","linked"].includes(g.state) && sha.test(row.row_sha) &&
      !plan.external.some(x=>x.row===row.id));
    const items = [keys.crop,keys.original].filter(Boolean).map(k=>byKey.get(k));
    requireSafe(items.every(Boolean) && items.length === (row.original_photo_url ? 2 : 1));
    const parsed = inventory({rows:[row],objects:items,origin});
    requireSafe(!parsed.external.length && !parsed.review.length && parsed.groups.length===1 &&
      parsed.groups[0].state==="planned" && isDeepStrictEqual(parsed.groups[0].keys,keys));
    const files = [];
    const add = (bucket,key,version,size,mime,hash) => {
      requireSafe(version && Number.isSafeInteger(size) && size>0 && sha.test(hash));
      files.push({bucket,keySha:digest(key),version,size,mime,hash});
    };
    const privateFile = (key,size,mime,hash) => {
      const o = dest.get(key);
      requireSafe(o && o.size===size && o.mime===mime);
      add("player-photos",key,o.version,size,mime,hash);
    };
    for (const i of items) {
      const kind = i.key===keys.crop ? "crop" : "original";
      requireSafe(i.id===id && i.kind===kind && isDeepStrictEqual(i.uses,[{group:id,kind}]) &&
        i.destination===(kind==="crop"?"archive/":"originals/")+id);
      add("logos",i.key,i.version,i.size,i.storageMime??i.mime,i.sha);
      privateFile(i.destination,i.size,i.mime,i.sha);
    }
    const [crop,original] = items;
    privateFile("derivatives/"+id,crop.previewSize,"image/webp",crop.previewSha);
    checked.set(id,{row,items,files,asset:{id,team_id:row.team_id,league_id:row.league_id,
      player_id:row.id,created_by:null,expected_avatar:row.photo_url,state:"staged",
      crop_sha:crop.previewSha,original_sha:original?.sha??null,original_mime:original?.mime??null}});
  }
  const seen = new Map();
  return {
    stat: key=>store.stat(key),
    checkpoint: m=>store.checkpoint(m),
    async readPrivate(key) {
      const b=await store.readPrivate(key);
      if (b) seen.set(digest(key),{size:b.length,hash:digest(b),time:Date.now()});
      return b;
    },
    async commitPrivate(row,items,asset,changes) {
      const group=checked.get(asset.id);
      requireSafe(group && isDeepStrictEqual(row,group.row) && isDeepStrictEqual(items,group.items)
        && isDeepStrictEqual(asset,group.asset) && isDeepStrictEqual(changes,{
          photo_url:"/api/player-photos/avatar/"+asset.id,original_photo_url:null}));
      // Consume the actual readbacks from this linkBatch invocation. SQL locks and
      // compares the approved object versions, closing the read/commit race.
      for (const f of group.files.filter(f=>f.bucket==="player-photos")) {
        const read=seen.get(f.keySha);
        seen.delete(f.keySha);
        requireSafe(read && read.size===f.size && read.hash===f.hash && Date.now()-read.time<60000);
      }
      const packet={asset:asset.id,player:row.id,team:row.team_id,league:row.league_id,rowSha:row.row_sha,
        photoSha:digest(row.photo_url),oldOriginalSha:row.original_photo_url==null?null:digest(row.original_photo_url),
        cropSha:asset.crop_sha,originalSha:asset.original_sha,originalMime:asset.original_mime,files:group.files};
      await execute(sql.replace("__PACKET__",Buffer.from(JSON.stringify(packet)).toString("base64")));
      return true;
    },
  };
}
