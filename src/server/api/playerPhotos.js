import { randomUUID } from "node:crypto";
import { digest, inspectImage, uploadLimit } from "./photoBytes.js";

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const number = value => /^[1-9]\d*$/.test(value) && Number.isSafeInteger(+value);
const prefix = "/api/player-photos/avatar/";
const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "CDN-Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  Vary: "Cookie, Authorization",
};
const empty = status => new Response(null, { status, headers });
const unwrap = ({ data, error }) => {
  if (error) throw Error("photo backend");
  return data;
};

// The privileged client only resolves the exact asset or scope selected below.
// Neither object keys nor original URLs are persisted on the public roster.
export function photoStore(admin) {
  const one = async (table, query, fields) =>
    unwrap(await admin.from(table).select(fields).match(query).maybeSingle());
  const bucket = () => admin.storage.from("player-photos");
  return {
    asset: id => one("player_photo_assets", { id }, "*"),
    player: (id, team_id) => one("players", { id, team_id }, "photo_url,is_active"),
    async scope(id) {
      const team = await one("teams", { id }, "division_id");
      if (!team) return null;
      const division = await one("divisions", { id: team.division_id }, "league_id");
      return division && { ...division, ...team };
    },
    visible: async (id, division_id) => !!await one("tournaments", {
      id, division_id, is_public: true, is_goleadores_public: true,
    }, "id"),
    async pending(asset) {
      return !!unwrap(await admin.from("delegate_change_requests").select("id")
        .match({ team_id: asset.team_id, submitted_by: asset.created_by, status: "pending", entity_type: "player" })
        .eq("payload->>photo_url", prefix + asset.id).limit(1)).length;
    },
    insert: async row => unwrap(await admin.from("player_photo_assets").insert(row)),
    approve: async (id, changes) => unwrap(await admin.from("player_photo_assets")
      .update(changes).match({ id, state: "bound" }).select("id").maybeSingle()),
    async read(key) {
      const blob = unwrap(await bucket().download(key));
      return Buffer.from(await blob.arrayBuffer());
    },
    async write(key, bytes, contentType) {
      unwrap(await bucket().upload(key, bytes, { contentType, upsert: false, cacheControl: "0" }));
    },
  };
}

async function actor(createClient, team) {
  const client = await createClient();
  const { data, error } = await client.auth.getUser();
  if (error || !data?.user) return null;
  const access = async manage => unwrap(await client.rpc("can_access_player_photos",
    { p_team_id: team, p_manage: manage })) === true;
  const manager = await access(true);
  if (!manager && !await access(false)) return null;
  return { manager, id: data.user.id };
}

function sameOrigin(request) {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") return false;
  const rawOrigin = request.headers.get("origin");
  const parsedOrigin = rawOrigin && URL.parse(rawOrigin);
  if (!parsedOrigin || parsedOrigin.origin !== rawOrigin) return false;
  const parsedUrl = URL.parse(request.url);
  const proto = (request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    parsedUrl?.protocol?.replace(/:$/, "") || "").toLowerCase();
  if (proto !== "http" && proto !== "https") return false;
  const host = (request.headers.get("x-forwarded-host")?.split(",")[0] ||
    request.headers.get("host") || parsedUrl?.host || "").trim();
  const expected = host && URL.parse(`${proto}://${host}`)?.origin;
  return Boolean(expected && parsedOrigin.origin === expected);
}

async function upload(request, team, user, scope, store) {
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length <= 0 || length > uploadLimit) return empty(413);
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data;")) return empty(415);
  const form = await request.formData().catch(() => null);
  const crop = form?.get("crop"), original = form?.get("original");
  const target = form?.get("player");
  if (!(crop instanceof File && original instanceof File) ||
      crop.size + original.size > length || (target !== null && !number(target))) return empty(400);
  const current = target && await store.player(+target, team);
  if (target && !current) return empty(404);
  const bytes = Buffer.from(await original.arrayBuffer());
  let derivative;
  try {
    await inspectImage(bytes, original.type, uploadLimit);
    derivative = (await inspectImage(Buffer.from(await crop.arrayBuffer()), crop.type, uploadLimit)).preview;
  } catch { return empty(422); }

  const id = randomUUID();
  for (const [key, body, mime] of [["originals/", bytes, original.type], ["derivatives/", derivative, "image/webp"]]) {
    await store.write(key + id, body, mime);
    if (digest(await store.read(key + id)) !== digest(body)) return empty(503);
  }
  await store.insert({ id, team_id: team, league_id: scope.league_id, created_by: user.id,
    player_id: target ? +target : null, expected_avatar: current?.photo_url ?? null,
    state: user.manager ? "staged" : "proposal", original_mime: original.type,
    original_sha: digest(bytes), crop_sha: digest(derivative) });
  return Response.json({ url: prefix + id, originalUrl: null }, { headers, status: 201 });
}

export const createPhotoHandler = ({ createClient, admin, store = photoStore(admin),
  mode = () => process.env.PLAYER_PHOTO_MODE }) => async (request, context) => {
  const { path } = await context.params;
  const [action, id, tournament] = path;
  const write = request.method !== "GET";
  if (write && !sameOrigin(request)) return empty(403);
  if (write && mode() !== "write" && !(action === "publication" && request.method === "DELETE")) return empty(503);
  try {
    if (action === "upload" && request.method === "POST" && path.length === 2 && number(id)) {
      const user = await actor(createClient, +id);
      if (!user) return empty(403);
      const scope = await store.scope(+id);
      if (!scope) return empty(404);
      return await upload(request, +id, user, scope, store);
    }
    const grant = action === "publication" && request.method === "POST" && number(tournament);
    const revoke = action === "publication" && request.method === "DELETE";
    if (!uuid.test(id) || path.length !== (grant ? 3 : 2) ||
        (write ? !grant && !revoke : !["avatar","original","published"].includes(action))) return empty(404);
    const asset = await store.asset(id);
    if (!asset || asset.state === "retired") return empty(404);
    const scope = await store.scope(asset.team_id);
    if (!scope || scope.league_id !== asset.league_id) return empty(404);
    const bound = asset.state === "bound";
    const current = bound && await store.player(asset.player_id, asset.team_id);
    if (bound && current?.photo_url !== prefix + id) return empty(404);
    const original = action === "original";
    if (action === "published") {
      if (!current?.is_active || !asset.published_for || !asset.approved_by ||
          !await store.visible(asset.published_for, scope.division_id)) return empty(404);
    } else {
      const user = await actor(createClient, asset.team_id);
      if (!user) return empty(404);
      if (write) {
        if (!user.manager || !bound) return empty(403);
        if (grant && (!current.is_active || request.headers.get("x-photo-consent") !== "confirmed" ||
            !await store.visible(+tournament, scope.division_id))) return empty(403);
        const updated = await store.approve(id, {
          published_for: grant ? +tournament : null,
          approved_by: grant ? user.id : null,
          approved_at: grant ? new Date().toISOString() : null,
        });
        return empty(updated ? 204 : 409);
      }
      if (bound) {
        if (!user.manager && (original || !current.is_active)) return empty(404);
      } else if (asset.state !== "proposal" || !await store.pending(asset) ||
          (!user.manager && asset.created_by !== user.id)) return empty(404);
    }
    if (original && !asset.original_sha) return empty(404);
    const bytes = await store.read((original ? "originals/" : "derivatives/") + id);
    if (digest(bytes) !== (original ? asset.original_sha : asset.crop_sha)) return empty(503);
    return new Response(new Blob([bytes]).stream(), { headers: {
      ...headers, "Content-Type": original ? asset.original_mime : "image/webp",
    } });
  } catch { return empty(503); }
};
