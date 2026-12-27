import assert from "node:assert/strict";
import test from "node:test";
import { createRoute } from "../../app/api/admin/managers/create/routeFactory.js";
import { removeImageBackground } from "../../src/utils/bgRemoval/removeImageBackground.js";

const request = (body) => new Request("https://test.example/api/admin/managers/create", {
  method: "POST", headers: { "content-type": "application/json" }, body,
});

test("el adaptador HTTP deja el cuerpo intacto si falla la autorización", async () => {
  const route = createRoute({
    requireAdmin: async () => { throw Object.assign(new Error("Forbidden"), { statusCode: 403 }); },
  });
  const req = request("{}");
  assert.equal((await route(req)).status, 403);
  assert.equal(req.bodyUsed, false);
});

test("rechaza JSON inválido, cuerpos grandes y contraseñas cortas antes de crear cuentas", async () => {
  let count = 0;
  const route = createRoute({
    requireAdmin: async () => ({}),
    supabaseAdmin: { auth: { admin: { createUser() { count++; } } } },
  });
  assert.equal((await route(request("{"))).status, 400);
  assert.equal((await route(request(" ".repeat(65537)))).status, 413);
  const data = { email: "manager@example.com", fullName: "Test", leagueName: "League", password: "x".repeat(7) };
  assert.equal((await route(request(JSON.stringify(data)))).status, 400);
  assert.equal(count, 0);
});

test("el motor de recorte solo admite imágenes válidas y no recibe configuración del usuario", async () => {
  await assert.rejects(removeImageBackground({ type: "image/png", size: 1024 }), TypeError);
  await assert.rejects(removeImageBackground(new Blob(["{}"], { type: "application/json" })), TypeError);
  await assert.rejects(removeImageBackground(new Blob([], { type: "image/png" })), TypeError);
  await assert.rejects(
    removeImageBackground(new Blob([new Uint8Array(25 * 1024 * 1024 + 1)], { type: "image/png" })),
    TypeError,
  );
});

test("el cliente administrativo rechaza configuraciones heredadas y claves de cliente", async () => {
  const original = { ...process.env };
  const { supabaseAdmin } = await import("../../src/server/api/supabaseAdmin.js");
  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.example";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_fixture";
    delete process.env.SUPABASE_SECRET_KEY;
    assert.throws(() => supabaseAdmin.auth, /SUPABASE_SECRET_KEY/);
    process.env.SUPABASE_SECRET_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    assert.throws(() => supabaseAdmin.auth, /SUPABASE_SECRET_KEY/);
    process.env.SUPABASE_SECRET_KEY = "sb_secret_fixture";
    assert.equal(typeof supabaseAdmin.auth.admin.createUser, "function");
  } finally {
    for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"]) {
      if (original[k] === undefined) delete process.env[k];
      else process.env[k] = original[k];
    }
  }
});
