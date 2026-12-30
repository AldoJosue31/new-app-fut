import { edgeKey } from "../_shared/apiKeys.ts";
import { ScanRequestError } from "./scanAuthorization.ts";

type ScanBody = Record<string, unknown>;
type LedgerResult = {
  state: string;
  status?: number;
  body?: ScanBody;
  retryAfterSeconds?: number;
};

export const isScanId = (value: string) =>
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);

export const parseScanMatchId = (value: string): number | null => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^[1-9]\d{0,14}$/.test(trimmed) || !Number.isSafeInteger(Number(trimmed))) {
    throw ledgerError(400, "SCAN_INVALID_MATCH", "El partido indicado para el escaneo no es válido.");
  }
  return Number(trimmed);
};

export const ledgerError = (status: number, code: string, error: string, retryAfter?: number) =>
  new ScanRequestError({
    allowed: false, status, body: { code, error },
    headers: retryAfter ? { "Retry-After": String(retryAfter) } : {},
  });

const unavailable = () => ledgerError(
  503, "EDGE_SCAN_STATE_UNAVAILABLE", "No se pudo consultar el estado del escaneo. Intenta nuevamente.", 5,
);

export const createScanLedger = (req: Request) => {
  const getEnv = (name: string) => Deno.env.get(name);
  const url = getEnv("SUPABASE_URL")?.replace(/\/$/, "");
  const publishableKey = edgeKey(getEnv, "PUBLISHABLE");
  const secretKey = edgeKey(getEnv, "SECRET");

  const rpc = async (name: string, args: ScanBody, service = false): Promise<unknown> => {
    const key = service ? secretKey : publishableKey;
    if (!url || !key) throw unavailable();
    const headers = new Headers({ apikey: key, "Content-Type": "application/json" });
    if (!service) headers.set("Authorization", req.headers.get("Authorization") || "");
    const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: "POST", headers, body: JSON.stringify(args), signal: AbortSignal.timeout(6_000),
    }).catch(() => null);
    if (!service && [401, 403].includes(response?.status || 0)) {
      throw ledgerError(response!.status, "EDGE_AUTH_REJECTED", "Tu sesión no tiene acceso al escáner.");
    }
    if (!response?.ok) throw unavailable();
    return response.json().catch(() => { throw unavailable(); });
  };

  const parse = (value: unknown): LedgerResult => {
    if (!value || typeof value !== "object" || !("state" in value) || typeof value.state !== "string") {
      throw unavailable();
    }
    return value as LedgerResult;
  };

  return {
    read: async (id: string) => parse(await rpc("read_cedula_scan", { p_scan_id: id })),
    claim: async (id: string, fingerprint: string, options: { matchId?: number | null; persist?: boolean } = {}) => {
      const persist = options.persist !== false;
      // Verify the completion credential before reserving quota or calling Gemini.
      if (persist && !secretKey) throw ledgerError(500, "EDGE_SECURITY_CONFIGURATION_ERROR", "El escáner no está configurado.");
      return parse(await rpc("claim_cedula_scan", {
        p_scan_id: id,
        p_fingerprint: fingerprint,
        p_match_id: options.matchId ?? null,
        p_persist: persist,
      }));
    },
    finish: async (actor: string, id: string, fingerprint: string, status: number, body: ScanBody) => {
      if (await rpc("finish_cedula_scan", {
        p_actor_id: actor, p_scan_id: id, p_fingerprint: fingerprint, p_status: status, p_body: body,
      }, true) !== true) throw unavailable();
    },
  };
};

export const requireClaim = (result: LedgerResult) => {
  switch (result.state) {
    case "claimed": return;
    case "forbidden": throw ledgerError(403, "SCAN_FORBIDDEN", "No tienes permiso para escanear esta cédula.");
    case "pending": throw ledgerError(409, "SCAN_IN_PROGRESS", "La lectura sigue en curso.", 2);
    case "missing":
    case "expired": throw ledgerError(409, "SCAN_EXPIRED", "No se pudo recuperar la lectura. Puedes iniciar otro escaneo.");
    case "conflict": throw ledgerError(409, "SCAN_ID_CONFLICT", "El escaneo corresponde a otra imagen.");
    case "rate_limited":
      throw ledgerError(429, "EDGE_RATE_LIMITED", "Alcanzaste tu límite temporal de escaneos.", result.retryAfterSeconds || 1);
    default: throw unavailable();
  }
};
