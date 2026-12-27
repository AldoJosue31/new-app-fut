import { expect, test } from "@playwright/test";
import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";
import { recoveryTestProfile as profile, recoveryTestUser as user } from "./fixtures/password-recovery-session.mjs";

test.skip(!process.env.E2E_PASSKEY_TOKEN, "Usa playwright.passkeys.config.js");
const rp = "bracketunity.com";
const origin = "https://" + rp;
const previous = "https://futbolapp.vercel.app";
const auth = "https://passkeys.example.invalid";
const sha256 = (data) => createHash("sha256").update(data).digest();
const decode = (str) => Buffer.from(str, "base64url");
const challenge = () => randomBytes(32).toString("base64url");

async function addAuthenticator(context, page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: {
    protocol: "ctap2", transport: "internal", hasResidentKey: true,
    hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
  } });
}

test("el autenticador aísla los RP y vuelve a usar la llave original al revertir", async ({ page, context }) => {
  await addAuthenticator(context, page);
  await context.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<title>Test</title>" }));
  const create = () => page.evaluate(async () => {
    const key = await navigator.credentials.create({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { id: location.hostname, name: "Bracket Unity" },
      user: { id: new Uint8Array([1]), name: "test", displayName: "Test" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    } });
    return key.id;
  });
  const login = () => page.evaluate(async () => (await navigator.credentials.get({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: location.hostname,
    userVerification: "required", timeout: 5000,
  } })).id);
  await page.goto(previous);
  const original = await create();
  await page.goto(origin);
  const migrated = await create();
  expect(migrated).not.toEqual(original);
  expect(await login()).toBe(migrated);
  await page.goto(previous);
  expect(await login()).toBe(original);
});

test("registra y autentica con el SDK y un autenticador virtual, sin borrar la llave anterior", async ({
  page, context, baseURL,
}) => {
  await addAuthenticator(context, page);
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const session = {
    user, access_token: process.env.E2E_PASSKEY_TOKEN, token_type: "bearer",
    refresh_token: "test-only", expires_at: exp, expires_in: 3600,
  };
  const old = { id: "old", friendly_name: "Anterior", created_at: "2025-12-30T00:00:00Z" };
  const keys = [old];
  let current, publicKey, credentialId, authenticated = false;
  const removed = [];
  await context.routeWebSocket("**/*", socket => socket.close());
  const pendingRoutes = new Set();
  const handleRoute = (route) => {
    const task = (async () => {
      const req = route.request();
      const url = new URL(req.url());
      const path = url.pathname;
      // Serve both HTTPS origins from loopback only. Never forward to production.
      if ([origin, previous].includes(url.origin)) {
        const headers = req.headers();
        if (headers["next-router-prefetch"] === "1" || headers.purpose === "prefetch") {
          return route.abort();
        }
        const response = await route.fetch({ url: baseURL + path + url.search, maxRedirects: 0 });
        return route.fulfill({ response });
      }
      if (url.origin !== auth) return route.abort();
      const json = (data) => route.fulfill({ json: data });
      if (path === "/auth/v1/user") return json(user);
      if (path === "/auth/v1/.well-known/jwks.json") return json({ keys: [JSON.parse(process.env.E2E_PASSKEY_JWK)] });
      if (path === "/rest/v1/profiles") return json(profile);
      if (path.startsWith("/rest/v1/")) return json([]);
      if (req.method() === "DELETE") removed.push(path);
      if (path === "/auth/v1/passkeys") return json(keys);
      if (!path.startsWith("/auth/v1/passkeys/")) return route.abort();
      const register = path.includes("/registration/");
      if (register) expect(req.headers().authorization).toBe("Bearer " + session.access_token);
      if (path.endsWith("/options")) {
        current = challenge();
        return json({ challenge_id: current, options: {
          challenge: current, timeout: 10000,
          ...(register ? {
            rp: { id: rp, name: "Bracket Unity" },
            user: { id: Buffer.from(user.id).toString("base64url"), name: user.email, displayName: "Test" },
            pubKeyCredParams: [{ type: "public-key", alg: -7 }],
            authenticatorSelection: { residentKey: "required", userVerification: "required" },
          } : { rpId: rp, userVerification: "required" }),
        } });
      }
      expect(path.endsWith("/verify")).toBe(true);
      const body = req.postDataJSON();
      const { id, response } = body.credential;
      const bytes = decode(response.clientDataJSON);
      expect(current).toBeTruthy();
      expect(body.challenge_id).toBe(current);
      expect(JSON.parse(bytes)).toMatchObject({
        origin, challenge: current, type: register ? "webauthn.create" : "webauthn.get",
      });
      current = null;
      const data = decode(response.authenticatorData);
      expect(data.subarray(0, 32)).toEqual(sha256(rp));
      expect(data[32] & 5).toBe(5);
      if (register) {
        expect(response.publicKeyAlgorithm).toBe(-7);
        publicKey = createPublicKey({ format: "der", type: "spki", key: decode(response.publicKey) });
        credentialId = id;
        const key = { id: "new", created_at: new Date().toISOString() };
        keys.push(key);
        return json(key);
      }
      expect(id).toBe(credentialId);
      expect(decode(response.userHandle).toString()).toBe(user.id);
      expect(verify("sha256", Buffer.concat([data, sha256(bytes)]), publicKey, decode(response.signature))).toBe(true);
      authenticated = true;
      return json(session);
    })();
    pendingRoutes.add(task);
    const untrack = () => pendingRoutes.delete(task);
    task.then(untrack, untrack);
    return task;
  };
  await context.route("**/*", handleRoute);
  try {
    const login = page.getByText("Usar llave de acceso", { exact: true });
    await page.goto(previous + "/login");
    await expect(page.getByText("Ingresar", { exact: true }).first()).toBeVisible();
    await expect(login).toHaveCount(0);
    const settings = origin + "/configuracion?tab=cuenta";
    const cookie = "sb-passkeys-auth-token";
    await context.addCookies([{ name: cookie, value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), url: origin }]);
    await page.goto(settings);
    await expect(page.getByRole("button", { name: /Eliminar Anterior/ })).toBeDisabled();
    await page.getByText("Crear llave de acceso", { exact: true }).click();
    await expect(page.getByText("Llave de acceso guardada.")).toBeVisible();
    await context.clearCookies();
    await page.goto(origin + "/login?next=%2Fconfiguracion%3Ftab%3Dcuenta");
    await login.click();
    await expect(page).toHaveURL(settings);
    await expect(page.getByRole("button", { name: /Eliminar Anterior/ })).toBeDisabled();
    expect(authenticated).toBe(true);
    expect(keys.map(key => key.id)).toEqual(["old", "new"]);
    expect(removed).toEqual([]);
    const value = (await context.cookies(origin)).find(c => c.name === cookie).value;
    expect(JSON.parse(decode(value.slice(7))).user.id).toBe(user.id);
  } finally {
    await Promise.allSettled([...pendingRoutes]);
    await context.unroute("**/*", handleRoute);
    await page.goto("about:blank").catch(() => {});
  }
});
