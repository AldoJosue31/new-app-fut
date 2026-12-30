import {
  cleanModelName,
  isRetiredModel,
} from "../_shared/geminiScanModels.ts";

export {
  DEFAULT_DOCUMENT_GEMINI_MODEL as DEFAULT_GEMINI_MODEL,
  DEFAULT_DOCUMENT_GEMINI_FALLBACK_MODEL as DEFAULT_GEMINI_FALLBACK_MODEL,
  selectDocumentGeminiModel as selectGeminiModel,
  selectDocumentGeminiFallbackModel as selectGeminiFallbackModel,
  selectDocumentGeminiThinkingLevel as selectGeminiThinkingLevel,
} from "../_shared/geminiScanModels.ts";
export const DEFAULT_GEMINI_EXTRA_FALLBACK_MODEL = "gemini-3.8-flash";

const PACIFIC_TIME_ZONE = "America/Los_Angeles";
const PACIFIC_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: PACIFIC_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

type ProviderError = {
  status?: unknown;
  statusCode?: unknown;
  code?: unknown;
  name?: unknown;
  message?: unknown;
  headers?: Headers | Record<string, string>;
  error?: { code?: unknown; status?: unknown; message?: unknown; details?: unknown };
};

export type ScanErrorClassification = {
  upstreamStatus: number;
  upstreamCode: string;
  name: string;
  message: string;
  responseStatus: number;
  responseCode: string;
  responseMessage: string;
  retryable: boolean;
  retryAfterSeconds?: number;
  quotaKind?: "daily" | "spend" | "temporary" | "unknown";
};

/** Conserva una clasificacion interna al devolver un circuito abierto. */
export class ClassifiedScanError extends Error {
  constructor(readonly classification: ScanErrorClassification) {
    super(classification.responseMessage);
    this.name = classification.name;
  }
}

export class GeminiScanResponseError extends Error {
  constructor(readonly reason: "invalid" | "unreadable") {
    super(reason);
    this.name = "GeminiScanResponseError";
  }
}

const pacificDateKey = (timestamp: number) => {
  const parts = PACIFIC_DATE_FORMATTER.formatToParts(new Date(timestamp));
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};

/** Segundos hasta el siguiente reinicio diario de Gemini (medianoche del Pacifico). */
export const secondsUntilNextPacificMidnight = (now: Date = new Date()) => {
  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs)) return 24 * 60 * 60;

  const currentDateKey = pacificDateKey(nowMs);
  let lowerBound = nowMs;
  let upperBound = nowMs + 30 * 60 * 60 * 1000;

  // 30 horas cubre los dias de 23, 24 y 25 horas; el bucle protege futuros
  // cambios extraordinarios de zona horaria sin depender de la zona del runtime.
  while (pacificDateKey(upperBound) === currentDateKey) {
    upperBound += 6 * 60 * 60 * 1000;
  }

  // Busca el primer milisegundo que ya pertenece al dia siguiente en Los Angeles.
  while (upperBound - lowerBound > 1) {
    const midpoint = Math.floor((lowerBound + upperBound) / 2);
    if (pacificDateKey(midpoint) === currentDateKey) lowerBound = midpoint;
    else upperBound = midpoint;
  }

  return Math.max(1, Math.ceil((upperBound - nowMs) / 1000));
};

const numberStatus = (value: unknown) => {
  const status = Number(value);
  return Number.isInteger(status) && status >= 100 && status <= 599 ? status : 0;
};

const parseProviderPayload = (message: string) => {
  const candidates = [message, message.slice(Math.max(0, message.indexOf("{")))];
  for (const candidate of candidates) {
    if (!candidate.startsWith("{")) continue;
    try {
      return JSON.parse(candidate) as {
        error?: { code?: unknown; status?: unknown; message?: unknown; details?: unknown };
      };
    } catch { /* El SDK puede anteponer el estado al JSON. */ }
  }
  return null;
};

const secondsFromDuration = (value: unknown) => {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, Math.ceil(value));
  const match = String(value || "").trim().match(/(\d+(?:\.\d+)?)\s*(ms|s|sec(?:ond)?s?)?/i);
  if (!match) return 0;
  const amount = Number(match[1]);
  return Math.max(0, Math.ceil(match[2]?.toLowerCase() === "ms" ? amount / 1000 : amount));
};

const quotaMetadata = (details: unknown, message: string) => {
  const entries = Array.isArray(details) ? details : [];
  let retryAfterSeconds = 0;
  const quotaParts: string[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const detail = entry as { retryDelay?: unknown; violations?: unknown };
    retryAfterSeconds = Math.max(retryAfterSeconds, secondsFromDuration(detail.retryDelay));
    if (!Array.isArray(detail.violations)) continue;
    for (const violation of detail.violations) {
      if (!violation || typeof violation !== "object") continue;
      const quota = violation as { quotaId?: unknown; quotaMetric?: unknown };
      quotaParts.push(String(quota.quotaId || ""), String(quota.quotaMetric || ""));
    }
  }
  if (!retryAfterSeconds) {
    const match = message.match(/(?:please\s+)?retry(?:\s+in|\s+after)?\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(ms|s|sec(?:ond)?s?)/i);
    if (match) retryAfterSeconds = secondsFromDuration(`${match[1]}${match[2]}`);
  }
  const quotaDetailsText = quotaParts.join(" ");
  const quotaText = `${quotaDetailsText} ${message}`;
  const quotaKind = /requests?\s*per[\s_-]*day|per[\s_-]*day|daily|\brpd\b/i.test(quotaText)
    ? "daily"
    : /spend|billing.{0,50}(?:limit|exceed)|factur|paid.?tier.?spend/i.test(quotaText)
    ? "spend"
    : /per[\s_-]*minute|\brpm\b|\btpm\b/i.test(quotaText)
    ? "temporary"
    : "unknown";
  return { retryAfterSeconds, quotaKind } as const;
};

const retryAfterHeader = (headers: ProviderError["headers"], now: Date) => {
  const value = headers instanceof Headers
    ? headers.get("retry-after")
    : Object.entries(headers || {}).find(([key]) => key.toLowerCase() === "retry-after")?.[1];
  if (!value) return 0;
  const numeric = Number(value);
  if (Number.isFinite(numeric)) return Math.max(0, Math.ceil(numeric));
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, Math.ceil((date - now.getTime()) / 1000)) : 0;
};

export const selectGeminiExtraFallbackModel = (
  configuredModel: unknown,
  primaryModel: unknown,
  fallbackModel: unknown,
) => {
  const configured = cleanModelName(configuredModel);
  if (configured.toLowerCase() === "off") return "";
  const used = new Set([cleanModelName(primaryModel), cleanModelName(fallbackModel)]);
  // El respaldo adicional conserva la familia Flash completa. No cambia a
  // Lite ni Pro cuando un modelo esta ocupado.
  const candidates = [configured, DEFAULT_GEMINI_EXTRA_FALLBACK_MODEL, "gemini-3.6-flash"];
  return candidates.find(candidate => candidate && !used.has(candidate) &&
    !isRetiredModel(candidate) && /^gemini-\d+(?:\.\d+)?-flash$/i.test(candidate)) || "";
};

const providerDetails = (error: unknown, now: Date) => {
  const candidate = (error || {}) as ProviderError;
  const rawMessage = String(candidate.message || candidate.error?.message || "Error desconocido");
  const payloadError = parseProviderPayload(rawMessage)?.error;
  const upstreamStatus = numberStatus(candidate.status) || numberStatus(candidate.statusCode) || numberStatus(payloadError?.code) ||
    numberStatus(candidate.error?.code) || numberStatus(candidate.code);
  const upstreamCode = String(payloadError?.status || candidate.error?.status ||
    (typeof candidate.code === "string" ? candidate.code : "") || "").trim();
  const name = String(candidate.name || "Error").slice(0, 80);
  const providerMessage = String(payloadError?.message || rawMessage);
  const message = providerMessage.slice(0, 500);
  const quota = quotaMetadata(payloadError?.details || candidate.error?.details, providerMessage);
  return {
    upstreamStatus, upstreamCode, name, message, ...quota,
    retryAfterSeconds: Math.max(quota.retryAfterSeconds, retryAfterHeader(candidate.headers, now)),
  };
};

const unavailableModel = (message: string, code: string) =>
  code === "NOT_FOUND" ||
  /model[^.]{0,120}(?:not found|not available|no longer available|unsupported|shut\s*down|retired|deprecated)/i.test(message) ||
  /(?:not found|not available|no longer available)[^.]{0,120}model/i.test(message);
const timeout = (status: number, message: string) =>
  [408, 504].includes(status) || /abort|deadline|timed?\s*out|timeout/i.test(message);
const networkFailure = (message: string) =>
  /fetch failed|network|connection (?:closed|reset)|econnreset|socket hang up|temporary failure/i.test(message);

export const classifyProviderError = (
  error: unknown,
  now: Date = new Date(),
): ScanErrorClassification => {
  if (error instanceof ClassifiedScanError) return error.classification;
  const details = providerDetails(error, now);
  const { upstreamStatus: status, upstreamCode: code, message } = details;
  if (error instanceof GeminiScanResponseError) {
    const unreadable = error.reason === "unreadable";
    return {
      ...details,
      responseStatus: unreadable ? 422 : 502,
      responseCode: unreadable ? "SCAN_UNREADABLE_DOCUMENT" : "SCAN_INCOMPLETE_RESPONSE",
      responseMessage: unreadable
        ? "No se pudo leer el marcador de la cédula. Prueba con una foto nítida que muestre completos los equipos y el marcador."
        : "Gemini devolvió una lectura incompleta. Puedes reintentar con la misma imagen.",
      retryable: !unreadable,
    };
  }
  if (status === 404 || unavailableModel(message, code)) return {
    ...details, responseStatus: 502, responseCode: "SCAN_MODEL_UNAVAILABLE",
    responseMessage: "El modelo de lectura configurado ya no esta disponible.", retryable: false,
  };
  if (timeout(status, message)) return {
    ...details, responseStatus: 504, responseCode: "SCAN_TIMEOUT",
    responseMessage: "El servicio de lectura tardo mas de lo esperado. Puedes reintentar con la misma imagen en unos segundos.",
    retryable: true, retryAfterSeconds: 15,
  };
  if ((status === 429 || code === "RESOURCE_EXHAUSTED") && details.quotaKind === "daily") return {
    ...details, responseStatus: 429, responseCode: "SCAN_DAILY_QUOTA_EXCEEDED",
    responseMessage: "Se alcanzo la cuota diaria de lecturas de Google para este proyecto.",
    retryable: false, retryAfterSeconds: secondsUntilNextPacificMidnight(now),
  };
  if ((status === 429 || code === "RESOURCE_EXHAUSTED") && details.quotaKind === "spend") return {
    ...details, responseStatus: 429, responseCode: "SCAN_BILLING_LIMIT",
    responseMessage: "Google detuvo las lecturas por el limite de gasto o facturacion del proyecto.",
    retryable: false, retryAfterSeconds: 300,
  };
  if ((status === 429 || code === "RESOURCE_EXHAUSTED") && details.quotaKind === "temporary") return {
    ...details, responseStatus: 429, responseCode: "SCAN_RATE_LIMITED",
    responseMessage: "Se alcanzo temporalmente el limite de lecturas. Espera unos segundos antes de intentar nuevamente.",
    retryable: true, retryAfterSeconds: Math.max(5, details.retryAfterSeconds || 20),
  };
  if (status === 429 || code === "RESOURCE_EXHAUSTED") return {
    ...details, responseStatus: 503, responseCode: "SCAN_TEMPORARY_ERROR",
    responseMessage: "Gemini no pudo atender la lectura temporalmente. Intenta nuevamente.",
    retryable: true, retryAfterSeconds: Math.max(5, details.retryAfterSeconds || 20),
  };
  if ([401, 403].includes(status)) return {
    ...details, responseStatus: 502, responseCode: "SCAN_PROVIDER_AUTH_ERROR",
    responseMessage: "El servicio de lectura no pudo autenticarse.", retryable: false,
  };
  if (status === 400 &&
    /invalid image|image (?:data|format|could not|cannot)|unsupported (?:image|mime)|mime.?type|(?:failed|unable) to (?:decode|read|parse).{0,20}image/i.test(message)) {
    return {
      ...details, responseStatus: 422, responseCode: "SCAN_INVALID_IMAGE",
      responseMessage: "Gemini no pudo abrir la imagen. Elige otra foto o conviértela a JPG.",
      retryable: false,
    };
  }
  if (status === 400) return {
    ...details, responseStatus: 502, responseCode: "SCAN_CONFIGURATION_ERROR",
    responseMessage: "El servicio de lectura rechazo la configuracion del analisis.", retryable: false,
  };
  if ((status >= 500 && status <= 599) || networkFailure(message)) return {
    ...details, responseStatus: 503, responseCode: "SCAN_TEMPORARY_ERROR",
    responseMessage: "El servicio de lectura esta temporalmente ocupado. Intenta nuevamente.",
    retryable: true, retryAfterSeconds: Math.max(5, details.retryAfterSeconds),
  };
  return {
    ...details, responseStatus: 502, responseCode: "SCAN_ANALYSIS_ERROR",
    responseMessage: "No se pudo analizar la cedula. Intenta nuevamente.", retryable: false,
  };
};

export const shouldFallbackProviderError = (error: unknown) => [
  "SCAN_TIMEOUT",
  "SCAN_MODEL_UNAVAILABLE",
  "SCAN_CONFIGURATION_ERROR",
  "SCAN_RATE_LIMITED",
  "SCAN_DAILY_QUOTA_EXCEEDED",
  "SCAN_TEMPORARY_ERROR",
  "SCAN_INCOMPLETE_RESPONSE",
].includes(classifyProviderError(error).responseCode);
