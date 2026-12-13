export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
export const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-3.8-flash";

export const cleanModelName = (value: unknown) =>
  String(value || "").trim().replace(/^models\//i, "");

export const isRetiredModel = (model: string) =>
  /^gemini-2\.0(?:-|$)/i.test(model) ||
  /^gemini-3\.1-flash-lite-preview$/i.test(model);

export const selectGeminiModel = (configuredModel: unknown) => {
  const candidate = cleanModelName(configuredModel);
  return candidate && !isRetiredModel(candidate) ? candidate : DEFAULT_GEMINI_MODEL;
};

export const selectGeminiFallbackModel = (
  configuredModel: unknown,
  primaryModel: unknown,
) => {
  const primary = cleanModelName(primaryModel);
  const configured = cleanModelName(configuredModel);
  const candidates = [
    configured && !isRetiredModel(configured) ? configured : "",
    DEFAULT_GEMINI_FALLBACK_MODEL,
    DEFAULT_GEMINI_MODEL,
  ];
  return candidates.find((candidate) => candidate && candidate !== primary) || "";
};
