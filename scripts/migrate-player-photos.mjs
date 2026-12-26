// Offline engine. No network client, credentials, public deletion or automatic cutover.
// The manifest is private. Only summary counts may be logged.
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { digest, inspectImage, limit } from "../src/server/api/photoBytes.js";

const base = "/storage/v1/object/public/logos/";
const positive = n => Number.isSafeInteger(n) && n > 0;
const flat = /^players\/[\w.+-]+$/;
const scoped = /^players\/(\d+)\/(\d+)\/(?:delegate-requests\/)?[\w.+-]+\/[\w.+-]+$/;
const safe = key => (flat.test(key) || scoped.test(key)) &&
  key.split("/").every(x => x !== "." && x !== "..");
const reference = (row, kind) => (row.payload ?? row)[kind === "crop" ? "photo_url" : "original_photo_url"];

// rows include league_id resolved from the current team, not from the URL.
// objects include key, immutable version, size, mime and full Storage metadata.
export function inventory({ rows, objects, origin }) {
  if (new URL(origin).origin !== origin) throw Error("invalid origin");
  const entries = new Map(), external = [], review = [], groups = [];
  for (const object of objects) {
    if (!object.key.startsWith("players/")) continue;
    if (entries.has(object.key) || !object.version || !positive(object.size)) throw Error("invalid snapshot");
    entries.set(object.key, { ...structuredClone(object), uses: [], state: "planned" });
  }
  for (const row of rows) {
    const group = { id: randomUUID(), row: structuredClone(row), keys: {}, state: "planned" };
    for (const kind of ["crop","original"]) {
      const url = reference(row, kind);
      if (!url || url.startsWith("/api/player-photos/")) continue;
      const parsed = URL.parse(url);
      if (parsed?.protocol === "https:" && parsed.origin !== origin) {
        external.push({ row: row.id, kind, host: parsed.host, fingerprint: digest(url) });
        continue;
      }
      const key = parsed?.pathname.slice(base.length);
      const entry = entries.get(key);
      const match = key && scoped.exec(key);
      if (!entry || !safe(key) || parsed.origin !== origin || parsed.username || parsed.password ||
          !parsed.pathname.startsWith(base) || url.split(/[?#]/)[0] !== origin + base + key ||
          !positive(row.id) || !positive(row.team_id) || !positive(row.league_id) ||
          (match && (+match[1] !== row.league_id || +match[2] !== row.team_id))) {
        review.push({ row: row.id, kind });
        group.state = "review";
        continue;
      }
      group.keys[kind] = key;
      entry.uses.push({ group: group.id, kind });
    }
    if (Object.keys(group.keys).length) groups.push(group);
  }
  const records = [...entries.values()];
  for (const item of records) {
    const [use] = item.uses;
    item.kind = use ? use.kind : /_original\b/i.test(item.key) ? "possibleOriginal" :
      /_crop\b/i.test(item.key) ? "possibleCrop" : "unknown";
    item.id = item.uses.length === 1 ? use.group : randomUUID();
    item.destination = (item.uses.length !== 1 ? "quarantine/" :
      item.kind === "original" ? "originals/" : "archive/") + item.id;
    if (!safe(item.key)) item.state = "review";
  }
  for (const group of groups) {
    const { row, keys } = group;
    if (row.payload || !keys.crop || (reference(row,"original") && !keys.original) ||
        Object.values(keys).some(key => entries.get(key).uses.length !== 1)) group.state = "review";
  }
  return { version: 1, records, groups, external, review };
}

const signature = item => JSON.stringify([item.version, item.size, item.mime]);
async function unchanged(store, item) {
  if (signature(await store.stat(item.key)) !== signature(item)) throw Error("source changed");
}
async function verify(store, key, hash) {
  const contents = await store.readPrivate(key);
  if (!contents || digest(contents) !== hash) throw Error("integrity");
}
async function persist(store, key, data, hash) {
  // Atomic create-if-absent. A crash after writing is safe to retry.
  if (digest(data) !== hash) throw Error("integrity");
  await store.createOnly(key, data);
  await verify(store, key, hash);
}

export async function copyBatch(manifest, store, { apply = false, batch = 25, max = limit } = {}) {
  if (!positive(batch) || !positive(max) || max > 32 * 1024 * 1024) throw Error("limits");
  const todo = manifest.records.filter(x => x.state === "planned").slice(0, batch);
  if (!apply) return { planned: todo.length, copied: 0 };
  for (const item of todo) {
    if (item.size > max) throw Error("size");
    await unchanged(store, item);
    const bytes = await store.readSource(item.key, item.version);
    if (bytes.length !== item.size) throw Error("size");
    const { sha, preview } = await inspectImage(bytes, item.mime, max);
    if (item.sha && item.sha !== sha) throw Error("source changed");
    item.sha = sha;
    if (item.destination.startsWith("archive/")) {
      const nextPreviewSha = digest(preview);
      if (item.previewSha && item.previewSha !== nextPreviewSha) throw Error("integrity");
      item.previewSha = nextPreviewSha;
      item.previewSize = preview.length;
    }
    await store.checkpoint(manifest);
    await persist(store, item.destination, bytes, sha);
    if (item.previewSha) await persist(store, "derivatives/" + item.id, preview, item.previewSha);
    await unchanged(store, item);
    item.state = "verified";
    await store.checkpoint(manifest);
  }
  return { planned: todo.length, copied: todo.length };
}

// A separate, explicit phase. commitPrivate must compare the entire expected row
// and source versions and bind the registry record in one transaction. Replays
// with the same asset and row must return success, never rebind a different row.
export async function linkBatch(manifest, store, { approved = false, batch = 25 } = {}) {
  if (!approved || !positive(batch) || manifest.records.some(i => i.state !== "verified")) throw Error("not ready");
  const records = new Map(manifest.records.map(i => [i.key, i]));
  const todo = manifest.groups.filter(g => g.state === "planned").slice(0,batch);
  for (const group of todo) {
    const crop = records.get(group.keys.crop), original = records.get(group.keys.original);
    const sources = [crop, original].filter(Boolean);
    for (const item of sources) {
      await unchanged(store, item);
      await verify(store, item.destination, item.sha);
    }
    await verify(store, "derivatives/" + group.id, crop.previewSha);
    const asset = { id: group.id, team_id: group.row.team_id, league_id: group.row.league_id,
      player_id: group.row.id, created_by: null, expected_avatar: group.row.photo_url, state: "staged",
      crop_sha: crop.previewSha, original_sha: original?.sha ?? null, original_mime: original?.mime ?? null };
    if (!await store.commitPrivate(group.row, sources, asset, {
      photo_url: "/api/player-photos/avatar/" + group.id, original_photo_url: null,
    })) throw Error("conflict");
    group.state = "linked";
    await store.checkpoint(manifest);
  }
  return todo.length;
}

// Restore missing PRIVATE objects from a separate verified backup. Never
// recreate a legacy public URL or overwrite conflicting bytes.
export async function recoverPrivate(manifest, store, backup) {
  let restored = 0;
  for (const item of manifest.records) {
    if (item.state !== "verified") throw Error("not verified");
    const files = [[item.destination, item.sha]];
    if (item.previewSha) files.push(["derivatives/" + item.id, item.previewSha]);
    for (const [key, sha] of files) {
      const bytes = await store.readPrivate(key);
      if (!bytes) {
        await persist(store, key, await backup(key), sha);
        restored++;
      } else if (digest(bytes) !== sha) throw Error("integrity");
    }
  }
  return restored;
}

// Atomic manifest persistence for crash/restart recovery outside the source tree.
export async function saveManifest(filePath, manifest) {
  if (!filePath || typeof filePath !== "string") throw Error("invalid manifest path");
  const resolved = path.resolve(filePath);
  await mkdir(path.dirname(resolved), { recursive: true, mode: 0o700 });
  const tempPath = `${resolved}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(tempPath, JSON.stringify(manifest, null, 2), { encoding: "utf8", mode: 0o600 });
  await rename(tempPath, resolved);
  return resolved;
}

export async function loadManifest(filePath) {
  const parsed = JSON.parse(await readFile(path.resolve(filePath), "utf8"));
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.records) ||
      !Array.isArray(parsed.groups) || !Array.isArray(parsed.external) ||
      !Array.isArray(parsed.review)) throw Error("invalid manifest");
  return parsed;
}
