import test from "node:test";
import assert from "node:assert/strict";
import { canonicalPasskeyOrigin, isProtectedPasskey, matchesPasskeyOrigin } from "../src/lib/auth/passkeys.js";

const current = "https://bracketunity.com";
const previous = "https://futbolapp.vercel.app";

test("WebAuthn exige un origen exacto y un contexto seguro", () => {
  assert.equal(canonicalPasskeyOrigin, current);
  assert.equal(matchesPasskeyOrigin(current, true, current), true);
  assert.equal(matchesPasskeyOrigin(current, false, current), false);
  for (const origin of [previous, "https://www.bracketunity.com", current + ".example", current + ":444", "http://bracketunity.com"]) {
    assert.equal(matchesPasskeyOrigin(origin, true, current), false);
  }
  assert.equal(matchesPasskeyOrigin("https://example.org", true, "https://example.org"), false);
});

test("el rollback vuelve a mostrar las llaves solo en el dominio anterior", () => {
  assert.equal(matchesPasskeyOrigin(previous, true, previous), true);
  assert.equal(matchesPasskeyOrigin(current, true, previous), false);
  const local = "http://localhost:3000";
  assert.equal(matchesPasskeyOrigin(local, true, local), true);
  assert.equal(matchesPasskeyOrigin(local, true, current), false);
});

test("la protección temporal conserva las llaves anteriores y falla de forma segura", () => {
  const cutoff = "2026-01-01T00:00:00Z";
  assert.equal(isProtectedPasskey("2025-12-31T23:59:59Z", cutoff), true);
  assert.equal(isProtectedPasskey("2026-01-01T00:00:01Z", cutoff), false);
  assert.equal(isProtectedPasskey("invalid", cutoff), true);
  assert.equal(isProtectedPasskey(cutoff, "invalid"), true);
  assert.equal(isProtectedPasskey(cutoff, ""), false);
});
