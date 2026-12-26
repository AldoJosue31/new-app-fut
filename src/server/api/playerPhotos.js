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
export const PHOTO_RATE_LIMITS = Object.freeze({
  "photo-upload": 20,
  "photo-publication": 30,
  "photo-revoke": 60,
  "photo-original": 30,
  "photo-avatar": 300,
  "photo-published": 120,
});
const empty = (status, extra = {}) => new Response(null, { status, headers: { ...headers, ...extra } });
const unwrap = ({ data, error }, stage = "backend") => {
  if (error) {
    throw Object.assign(Error("photo backend"), { stage, code: error.code || error.status || null });
  }
  return data;
};

// The privileged client only resolves the exact asset or scope selected below.
// Neither object keys nor original URLs are persisted on the public roster.
export function photoStore(admin) {
  const one = async (table, query, fields) =>
    unwrap(await admin.from(table).select(fields).match(query).maybeSingle(), `select:${table}`);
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
        .eq("payload->>photo_url", prefix + asset.id).limit(1), "select:delegate_change_requests").length;
    },
    insert: async row => unwrap(await admin.from("player_photo_assets").insert(row), "insert:player_photo_assets"),
    approve: async (id, changes) => unwrap(await admin.from("player_photo_assets")
      .update(changes).match({ id, state: "bound" }).select("id").maybeSingle(), "update:player_photo_assets"),
    async read(key) {
      const blob = unwrap(await bucket().download(key), "storage:download");
      return Buffer.from(await blob.arrayBuffer());
    },
    async write(key, bytes, contentType) {
      unwrap(await bucket().upload(key, bytes, { contentType, upsert: false, cacheControl: "0" }), "storage:upload");
    },
    async rateLimit(subjectKey, scope) {
      const data = unwrap(await admin.rpc("consume_photo_rate_limit", {
        p_subject_key: subjectKey, p_scope: scope,
      }), "rpc:consume_photo_rate_limit");
      const row = Array.isArray(data) ? data[0] : data;
      if (!row || typeof row.allowed !== "boolean") {
        throw Object.assign(Error("photo rate limit"), { stage: "rpc:consume_photo_rate_limit:shape", code: null });
      }
      return row;
    },
  };
}

async function actor(createClient, team) {
  const client = await createClient();
  const { data, error } = await client.auth.getUser();
  if (error || !data?.user) return null;
  const access = async manage => unwrap(await client.rpc("can_access_player_photos",
    { p_team_id: team, p_manage: manage }), "rpc:can_access_player_photos") === true;
  const manager = await access(true);
  if (!manager && !await access(false)) return null;
  return { manager, id: data.user.id };
}

const parseExactOrigin = value => {
  const trimmed = typeof value === "string" ? value.trim() : "";
  const parsed = trimmed && URL.parse(trimmed);
  if (!parsed || parsed.origin !== trimmed) return null;
  return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.origin : null;
};

const parseHostOrigin = (proto, host) => {
  const cleanHost = typeof host === "string" ? host.trim() : "";
  if (!cleanHost || /[\s/@\\]/.test(cleanHost)) return null;
  if (proto !== "http" && proto !== "https") return null;
  return parseExactOrigin(`${proto}://${cleanHost}`);
};

// Prefer explicit server-configured canonical origins. Never trust forwarded
// headers unless running behind Vercel or explicitly opted in via TRUST_PROXY_HEADERS.
export function resolveAllowedOrigins(request, env = process.env) {
  const configuredRaw = [env?.PLAYER_PHOTO_ALLOWED_ORIGINS, env?.APP_ORIGIN]
    .filter(Boolean).join(",");
  if (configuredRaw.trim()) {
    const allowed = new Set();
    for (const entry of configuredRaw.split(",")) {
      const origin = parseExactOrigin(entry);
      if (origin) allowed.add(origin);
    }
    return allowed;
  }

  const allowed = new Set();
  const parsedUrl = URL.parse(request.url);
  if (env?.VERCEL === "1") {
    for (const host of [env.VERCEL_PROJECT_PRODUCTION_URL, env.VERCEL_BRANCH_URL, env.VERCEL_URL]) {
      const origin = parseHostOrigin("https", host);
      if (origin) allowed.add(origin);
    }
    const host = request.headers.get("host")?.trim();
    const fwdHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const fwdProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim()?.toLowerCase();
    if (fwdProto === "https" && host && (!fwdHost || fwdHost === host)) {
      const origin = parseHostOrigin("https", host);
      if (origin) allowed.add(origin);
    }
    return allowed;
  }

  if (env?.TRUST_PROXY_HEADERS === "1") {
    const proto = (request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      parsedUrl?.protocol?.replace(/:$/, "") || "").toLowerCase();
    const host = (request.headers.get("x-forwarded-host")?.split(",")[0] ||
      request.headers.get("host") || parsedUrl?.host || "").trim();
    const origin = parseHostOrigin(proto, host);
    if (origin) allowed.add(origin);
    return allowed;
  }

  // Direct Node / loopback runtime: ignore x-forwarded-* headers completely.
  const proto = parsedUrl?.protocol?.replace(/:$/, "")?.toLowerCase();
  const host = request.headers.get("host")?.trim() || parsedUrl?.host;
  const origin = parseHostOrigin(proto, host);
  if (origin) allowed.add(origin);
  return allowed;
}

export function sameOrigin(request, env = process.env) {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") return false;
  const origin = parseExactOrigin(request.headers.get("origin"));
  if (!origin) return false;
  return resolveAllowedOrigins(request, env).has(origin);
}

function anonymousSubject(request, env = process.env) {
  const trustForwarded = env?.VERCEL === "1" || env?.TRUST_PROXY_HEADERS === "1";
  const rawIp = (trustForwarded && (
    request.headers.get("x-vercel-forwarded-for")?.split(",")[0] ||
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]
  )) || "anon-shared";
  return "anon:" + digest(Buffer.from("photo-rl:" + rawIp.trim())).slice(0, 32);
}

async function checkRateLimit(store, subjectKey, scope) {
  const result = await store.rateLimit(subjectKey, scope);
  if (result.allowed) return null;
  const retryAfter = Math.max(1, Number(result.retry_after_seconds) || 60);
  return empty(429, {
    "Retry-After": String(retryAfter),
    "X-RateLimit-Limit": String(PHOTO_RATE_LIMITS[scope] || 0),
    "X-RateLimit-Remaining": "0",
  });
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
  mode = () => process.env.PLAYER_PHOTO_MODE, env = () => process.env }) => async (request, context) => {
  const { path } = await context.params;
  const [action, id, tournament] = path;
  const write = request.method !== "GET";
  const runtimeEnv = env();
  if (write && !sameOrigin(request, runtimeEnv)) return empty(403);
  if (write && mode() !== "write" && !(action === "publication" && request.method === "DELETE")) return empty(503);
  try {
    if (action === "upload" && request.method === "POST" && path.length === 2 && number(id)) {
      const user = await actor(createClient, +id);
      if (!user) return empty(403);
      const limited = await checkRateLimit(store, "user:" + user.id, "photo-upload");
      if (limited) return limited;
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
      const limited = await checkRateLimit(store, anonymousSubject(request, runtimeEnv), "photo-published");
      if (limited) return limited;
    } else {
      const user = await actor(createClient, asset.team_id);
      if (!user) return empty(404);
      if (write) {
        if (!user.manager || !bound) return empty(403);
        const limited = await checkRateLimit(
          store, "user:" + user.id, grant ? "photo-publication" : "photo-revoke",
        );
        if (limited) return limited;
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
      const limited = await checkRateLimit(
        store, "user:" + user.id, original ? "photo-original" : "photo-avatar",
      );
      if (limited) return limited;
    }
    if (original && !asset.original_sha) return empty(404);
    const bytes = await store.read((original ? "originals/" : "derivatives/") + id);
    if (digest(bytes) !== (original ? asset.original_sha : asset.crop_sha)) return empty(503);
    return new Response(new Blob([bytes]).stream(), { headers: {
      ...headers, "Content-Type": original ? asset.original_mime : "image/webp",
    } });
  } catch (err) {
    console.error("Photo API failed.", { stage: err?.stage || "unknown", code: err?.code || null, name: err?.name || "Error" });
    return empty(503);
  }
};
