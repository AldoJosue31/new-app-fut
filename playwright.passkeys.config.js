import { defineConfig } from "@playwright/test";
import { generateKeyPairSync, sign } from "node:crypto";
import { recoveryTestUser } from "./tests/e2e/fixtures/password-recovery-session.mjs";

const url = "http://127.0.0.1:4186";
const mock = new URL("./tests/e2e/fixtures/passkeys-server.mjs", import.meta.url).href;
const encode = (data) => Buffer.from(JSON.stringify(data)).toString("base64url");
if (!process.env.E2E_PASSKEY_TOKEN) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const header = { alg: "ES256", kid: "test-only", typ: "JWT" };
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const payload = { sub: recoveryTestUser.id, exp, role: "authenticated", aud: "authenticated" };
  const data = encode(header) + "." + encode(payload);
  const signature = sign("sha256", Buffer.from(data), { key: privateKey, dsaEncoding: "ieee-p1363" });
  process.env.E2E_PASSKEY_TOKEN = data + "." + signature.toString("base64url");
  process.env.E2E_PASSKEY_JWK = JSON.stringify({
    ...publicKey.export({ format: "jwk" }), alg: header.alg, kid: header.kid, use: "sig",
  });
}

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "passkeys.spec.js",
  workers: 1,
  timeout: 45000,
  use: { baseURL: url, serviceWorkers: "block", browserName: "chromium" },
  webServer: {
    url, reuseExistingServer: false, timeout: 360000,
    command: (process.env.PASSKEY_REUSE_TEST_BUILD === "1" ? "" : "npm run build && ") +
      "node --import=" + mock + " node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 4186",
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "https://passkeys.example.invalid",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_passkeys_test_only",
      NEXT_PUBLIC_PASSKEY_ORIGIN: "https://bracketunity.com",
      NEXT_PUBLIC_PASSKEY_PROTECT_BEFORE: "2026-01-01T00:00:00Z",
    },
  },
});
