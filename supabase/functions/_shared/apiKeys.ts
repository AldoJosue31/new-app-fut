import type { EnvironmentReader } from "./edgeSecurity.ts";

// Supabase injects maps keyed by name. Never fall back to the retired JWTs.
export function edgeKey(getEnv: EnvironmentReader, kind: "PUBLISHABLE" | "SECRET") {
  const name = getEnv("APP_" + kind + "_KEY_NAME") || "default";
  try {
    const keys = JSON.parse(getEnv("SUPABASE_" + kind + "_KEYS") || "{}");
    const key = Object.hasOwn(keys, name) && keys[name];
    return typeof key === "string" && key.startsWith("sb_" + kind.toLowerCase() + "_") ? key : null;
  } catch {
    return null;
  }
}
