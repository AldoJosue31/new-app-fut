export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
export const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-3.8-flash";
export const DEFAULT_DOCUMENT_GEMINI_MODEL = "gemini-helium";
export const DEFAULT_DOCUMENT_GEMINI_FALLBACK_MODEL = "gemini-4-hydrogen";

export const cleanModelName = (value: unknown) =>
  String(value || "").trim().replace(/^models\//i, "");

export const isRetiredModel = (model: string) =>
  /^gemini-2\.0(?:-|$)/i.test(model) ||
  /^gemini-3\.1-flash-lite-preview$/i.test(model);

export const selectGeminiModel = (configuredModel: unknown, defaultModel = DEFAULT_GEMINI_MODEL) => {
  const candidate = cleanModelName(configuredModel);
  return candidate && !isRetiredModel(candidate) ? candidate : defaultModel;
};

export const selectGeminiFallbackModel = (
  configuredModel: unknown,
  primaryModel: unknown,
  preferredFallback = "",
) => {
  const primary = cleanModelName(primaryModel);
  const configured = cleanModelName(configuredModel);
  const candidates = [
    configured && !isRetiredModel(configured) ? configured : "",
    preferredFallback,
    DEFAULT_GEMINI_FALLBACK_MODEL,
    DEFAULT_GEMINI_MODEL,
  ];
  return candidates.find((candidate) => candidate && candidate !== primary) || "";
};

export const selectDocumentGeminiModel = (configuredModel: unknown) =>
  selectGeminiModel(configuredModel, DEFAULT_DOCUMENT_GEMINI_MODEL);

export const selectDocumentGeminiFallbackModel = (configuredModel: unknown, primaryModel: unknown) =>
  selectGeminiFallbackModel(configuredModel, primaryModel, DEFAULT_DOCUMENT_GEMINI_FALLBACK_MODEL);

export const selectDocumentGeminiThinkingLevel = (model: string) =>
  cleanModelName(model) === DEFAULT_DOCUMENT_GEMINI_MODEL ? "medium" : "low";
