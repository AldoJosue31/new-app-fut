import { edgeKey } from "./apiKeys.ts";

Deno.test("selecciona claves por nombre, sin mezclar cliente y servidor", () => {
  const env = (name: string) => ({
    SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: "sb_publishable_test" }),
    SUPABASE_SECRET_KEYS: JSON.stringify({ backend: "sb_secret_test" }),
    APP_SECRET_KEY_NAME: "backend",
  }[name]);
  if (!edgeKey(env, "PUBLISHABLE") || !edgeKey(env, "SECRET")) throw new Error("Clave ausente");
});

Deno.test("una clave inválida, heredada o ausente falla de forma cerrada", () => {
  for (const value of ["{}", "null", "invalid", JSON.stringify({ default: "sb_secret_test" })]) {
    if (edgeKey((name) => name === "SUPABASE_PUBLISHABLE_KEYS" ? value : undefined, "PUBLISHABLE")) {
      throw new Error("Clave incorrecta admitida");
    }
  }
});
