import { recoveryTestUser, recoveryTestProfile } from "./password-recovery-session.mjs";

const original = globalThis.fetch;
const jwk = JSON.parse(process.env.E2E_PASSKEY_JWK);
globalThis.fetch = async (input, init) => {
  const url = new URL(input.url ?? input);
  if (url.hostname === "127.0.0.1") return original(input, init);
  if (url.origin !== "https://passkeys.example.invalid") throw new Error("Unexpected test origin");
  if (url.pathname === "/auth/v1/.well-known/jwks.json") return Response.json({ keys: [jwk] });
  const headers = new Headers(init?.headers ?? input.headers);
  if (headers.get("authorization") !== "Bearer " + process.env.E2E_PASSKEY_TOKEN) {
    return Response.json({}, { status: 401 });
  }
  if (url.pathname === "/auth/v1/user") return Response.json(recoveryTestUser);
  if (url.pathname === "/rest/v1/profiles") return Response.json(recoveryTestProfile);
  return Response.json([]);
};
