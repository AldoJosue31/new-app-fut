import assert from "node:assert/strict";
import test from "node:test";

process.env.NEXT_PUBLIC_SUPABASE_URL ||= "http://127.0.0.1:54321";
process.env.SUPABASE_SECRET_KEY ||= "sb_secret_test_fixture";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||= "sb_publishable_test_fixture";

const routePaths = [
  "../../app/api/admin/managers/create/route.js",
  "../../app/api/admin/managers/delete/route.js",
  "../../app/api/admin/managers/limits/route.js",
  "../../app/api/admin/managers/suspension/route.js",
  "../../app/api/admin/managers/update/route.js",
  "../../app/api/delegates/account/route.js",
  "../../app/api/delegates/unlink/route.js",
  "../../app/api/divisions/[divisionId]/workspace/route.js",
];

const factoryPaths = [
  "../../app/api/admin/managers/create/routeFactory.js",
  "../../app/api/admin/managers/delete/routeFactory.js",
  "../../app/api/admin/managers/limits/routeFactory.js",
  "../../app/api/admin/managers/suspension/routeFactory.js",
  "../../app/api/admin/managers/update/routeFactory.js",
  "../../app/api/delegates/account/routeFactory.js",
  "../../app/api/delegates/unlink/routeFactory.js",
  "../../app/api/divisions/[divisionId]/workspace/routeFactory.js",
];

const [routeModules, factoryModules] = await Promise.all([
  Promise.all(routePaths.map((path) => import(path))),
  Promise.all(factoryPaths.map((path) => import(path))),
]);
const { createRouteHandler } = await import(
  "../../app/api/_lib/routeAdapter.js"
);

const authorization = "Bearer route-contract-token";

const assertBearer = async (request) => {
  assert.equal(request.headers.authorization, authorization);
  return {
    client: {},
    user: { id: "contract-user" },
  };
};

const createRequest = (pathname, method, body) =>
  new Request(`http://localhost${pathname}`, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      Authorization: authorization,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    method,
  });

test("las ocho rutas App Router exponen metodos HTTP sin exports invalidos", () => {
  const allowedExports = new Set([
    "DELETE",
    "GET",
    "OPTIONS",
    "PATCH",
    "POST",
    "PUT",
    "dynamic",
    "runtime",
  ]);

  for (const routeModule of routeModules) {
    assert.equal(routeModule.dynamic, "force-dynamic");
    assert.equal(routeModule.runtime, "nodejs");
    assert.deepEqual(
      Object.keys(routeModule).filter((key) => !allowedExports.has(key)),
      [],
    );
  }
});

test("las ocho rutas conservan el gate del metodo y su JSON 405", async () => {
  const wrongMethods = [
    "GET",
    "POST",
    "POST",
    "POST",
    "POST",
    "GET",
    "GET",
    "POST",
  ];

  for (const [index, factoryModule] of factoryModules.entries()) {
    const route = factoryModule.createRoute({});
    const request = createRequest("/api/contract", wrongMethods[index]);
    const context =
      index === 7
        ? { params: Promise.resolve({ divisionId: "3" }) }
        : undefined;
    const response = await route(request, context);

    assert.equal(response.status, 405);
    assert.match(
      response.headers.get("cache-control") || "",
      /private.*no-store/,
    );
    assert.deepEqual(await response.json(), { error: "Method not allowed" });
  }
});

test("workspace lee el perfil y el torneo con la sesión del propietario sin clave administrativa", async (t) => {
  const originalSecret = process.env.SUPABASE_SECRET_KEY;
  delete process.env.SUPABASE_SECRET_KEY;
  t.after(() => { process.env.SUPABASE_SECRET_KEY = originalSecret; });

  const profile = { id: "owner", role: "manager", is_deleted: false, is_suspended: false };
  const replies = {
    "/auth/v1/user": { id: profile.id },
    "/rest/v1/profiles": profile,
    "/rest/v1/divisions": [{ id: 3, leagues: { id: 2 } }],
    "/rest/v1/tournaments": [{ id: 7, division_id: 3 }],
    "/rest/v1/teams": [],
    "/rest/v1/view_clasificacion": [],
    "/rest/v1/matches": [],
  };
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const request = new Request(url, init);
    const { pathname } = new URL(request.url);
    calls.push(pathname);
    assert.equal(request.headers.get("authorization"), authorization);
    return Response.json(replies[pathname]);
  });

  const { GET } = await import("../../app/api/divisions/[divisionId]/workspace/route.js");
  const load = () => GET(createRequest("/api/divisions/3/workspace", "GET"), {
    params: Promise.resolve({ divisionId: "3" }),
  });
  const response = await load();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).activeTournament.id, 7);
  assert.deepEqual(calls.sort(), Object.keys(replies).sort());

  profile.is_suspended = true;
  calls.length = 0;
  assert.equal((await load()).status, 403);
  assert.deepEqual(calls, ["/auth/v1/user", "/rest/v1/profiles"]);
});

const withoutSecretKey = (t) => {
  const originalSecret = process.env.SUPABASE_SECRET_KEY;
  delete process.env.SUPABASE_SECRET_KEY;
  t.after(() => {
    if (originalSecret === undefined) delete process.env.SUPABASE_SECRET_KEY;
    else process.env.SUPABASE_SECRET_KEY = originalSecret;
  });
};

test("los límites se guardan con la sesión del admin sin SUPABASE_SECRET_KEY", async (t) => {
  withoutSecretKey(t);
  const profile = { id: "admin-1", role: "admin", is_deleted: false, is_suspended: false };
  const limits = { max_divisions_total: 4, max_teams_total: null, max_players_total: 0 };
  const league = { id: 9, ...limits };
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const request = new Request(url, init);
    const { pathname, searchParams } = new URL(request.url);
    calls.push(pathname);
    assert.equal(request.headers.get("authorization"), authorization);
    if (pathname === "/auth/v1/user") return Response.json({ id: profile.id });
    if (pathname === "/rest/v1/profiles") return Response.json(profile);

    assert.equal(pathname, "/rest/v1/leagues");
    assert.equal(request.method, "PATCH");
    assert.equal(searchParams.get("id"), "eq.9");
    assert.deepEqual(await request.json(), limits);
    return Response.json(league);
  });

  const { PATCH } = await import("../../app/api/admin/managers/limits/route.js");
  const save = () => PATCH(createRequest("/api/admin/managers/limits", "PATCH", {
    leagueId: league.id,
    ...limits,
  }));
  const response = await save();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, league });
  assert.deepEqual(calls, ["/auth/v1/user", "/rest/v1/profiles", "/rest/v1/leagues"]);

  profile.role = "manager";
  calls.length = 0;
  const forbidden = await save();
  assert.equal(forbidden.status, 403);
  assert.deepEqual(calls, ["/auth/v1/user", "/rest/v1/profiles"]);
});

const createSessionCookie = (accessToken, userId) => {
  const payload = `base64-${Buffer.from(JSON.stringify({
    access_token: accessToken,
    refresh_token: "cookie-refresh-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: userId },
  })).toString("base64url")}`;
  return `sb-127-auth-token=${payload}`;
};

test("workspace autentica por cookie SSR sin SUPABASE_SECRET_KEY", async (t) => {
  withoutSecretKey(t);
  const accessToken = "cookie-session-token";
  const profile = { id: "owner", role: "manager", is_deleted: false, is_suspended: false };
  const replies = {
    "/auth/v1/user": { id: profile.id },
    "/rest/v1/profiles": profile,
    "/rest/v1/divisions": [{ id: 3, leagues: { id: 2 } }],
    "/rest/v1/tournaments": [{ id: 7, division_id: 3 }],
    "/rest/v1/teams": [],
    "/rest/v1/view_clasificacion": [],
    "/rest/v1/matches": [],
  };
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const request = new Request(url, init);
    const { pathname } = new URL(request.url);
    calls.push(pathname);
    assert.equal(request.headers.get("authorization"), `Bearer ${accessToken}`);
    return Response.json(replies[pathname]);
  });

  const { GET } = await import("../../app/api/divisions/[divisionId]/workspace/route.js");
  const request = new Request("http://localhost/api/divisions/3/workspace", {
    headers: { Cookie: createSessionCookie(accessToken, profile.id) },
    method: "GET",
  });
  const response = await GET(request, { params: Promise.resolve({ divisionId: "3" }) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).activeTournament.id, 7);
  assert.deepEqual(calls.sort(), Object.keys(replies).sort());
});

test("workspace rechaza delegados con 403 sin SUPABASE_SECRET_KEY", async (t) => {
  withoutSecretKey(t);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const request = new Request(url, init);
    const { pathname } = new URL(request.url);
    calls.push(pathname);
    if (pathname === "/auth/v1/user") return Response.json({ id: "delegate-1" });
    if (pathname === "/rest/v1/profiles") {
      return Response.json({ id: "delegate-1", role: "delegate", is_deleted: false, is_suspended: false });
    }
    throw new Error(`Unexpected request: ${pathname}`);
  });

  const { GET } = await import("../../app/api/divisions/[divisionId]/workspace/route.js");
  const response = await GET(createRequest("/api/divisions/3/workspace", "GET"), {
    params: Promise.resolve({ divisionId: "3" }),
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Forbidden" });
  assert.deepEqual(calls, ["/auth/v1/user", "/rest/v1/profiles"]);
});

test("workspace aísla ligas y devuelve 404 ante intento de acceso cruzado sin SUPABASE_SECRET_KEY", async (t) => {
  withoutSecretKey(t);
  const calls = [];
  let divisionQuery = "";
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const request = new Request(url, init);
    const parsedUrl = new URL(request.url);
    calls.push(parsedUrl.pathname);
    if (parsedUrl.pathname === "/auth/v1/user") return Response.json({ id: "owner-a" });
    if (parsedUrl.pathname === "/rest/v1/profiles") {
      return Response.json({ id: "owner-a", role: "manager", is_deleted: false, is_suspended: false });
    }
    if (parsedUrl.pathname === "/rest/v1/divisions") {
      divisionQuery = parsedUrl.search;
      return Response.json([]);
    }
    throw new Error(`Unexpected request: ${parsedUrl.pathname}`);
  });

  const { GET } = await import("../../app/api/divisions/[divisionId]/workspace/route.js");
  const response = await GET(createRequest("/api/divisions/99/workspace", "GET"), {
    params: Promise.resolve({ divisionId: "99" }),
  });
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Division no encontrada." });
  assert.match(divisionQuery, /(?:^|&)id=eq\.99(?:&|$)/);
  assert.match(divisionQuery, /(?:^|&)leagues\.owner_id=eq\.owner-a(?:&|$)/);
  assert.deepEqual(calls, ["/auth/v1/user", "/rest/v1/profiles", "/rest/v1/divisions"]);
});

test("workspace rechaza manager suspendido o eliminado, perfil inexistente y JWT inválido sin SUPABASE_SECRET_KEY", async (t) => {
  withoutSecretKey(t);
  const { GET } = await import("../../app/api/divisions/[divisionId]/workspace/route.js");
  const cases = [
    {
      name: "suspendido",
      expectedStatus: 403,
      expectedError: "Forbidden",
      expectedCalls: ["/auth/v1/user", "/rest/v1/profiles"],
      handler: (pathname) => pathname === "/auth/v1/user"
        ? Response.json({ id: "mgr-suspended" })
        : Response.json({ id: "mgr-suspended", role: "manager", is_deleted: false, is_suspended: true }),
    },
    {
      name: "eliminado",
      expectedStatus: 403,
      expectedError: "Forbidden",
      expectedCalls: ["/auth/v1/user", "/rest/v1/profiles"],
      handler: (pathname) => pathname === "/auth/v1/user"
        ? Response.json({ id: "mgr-deleted" })
        : Response.json({ id: "mgr-deleted", role: "manager", is_deleted: true, is_suspended: false }),
    },
    {
      name: "perfil inexistente",
      expectedStatus: 403,
      expectedError: "Forbidden",
      expectedCalls: ["/auth/v1/user", "/rest/v1/profiles"],
      handler: (pathname) => pathname === "/auth/v1/user"
        ? Response.json({ id: "missing-profile" })
        : Response.json(
          { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" },
          { status: 406 },
        ),
    },
    {
      name: "JWT inválido",
      expectedStatus: 401,
      expectedError: "Unauthorized",
      expectedCalls: ["/auth/v1/user"],
      handler: () => Response.json(
        { code: "bad_jwt", message: "invalid JWT" },
        { status: 401 },
      ),
    },
  ];

  for (const scenario of cases) {
    const calls = [];
    const mockFetch = t.mock.method(globalThis, "fetch", async (url, init) => {
      const request = new Request(url, init);
      const { pathname } = new URL(request.url);
      calls.push(pathname);
      return scenario.handler(pathname);
    });
    const response = await GET(createRequest("/api/divisions/3/workspace", "GET"), {
      params: Promise.resolve({ divisionId: "3" }),
    });
    mockFetch.mock.restore();
    assert.equal(response.status, scenario.expectedStatus, scenario.name);
    assert.deepEqual(await response.json(), { error: scenario.expectedError }, scenario.name);
    assert.deepEqual(calls, scenario.expectedCalls, scenario.name);
  }
});

test("las ocho rutas leen Bearer y preservan sus validaciones de entrada", async () => {
  const adminDependencies = {
    requireAdmin: assertBearer,
    supabaseAdmin: {},
  };
  const cases = [
    {
      body: {},
      dependencies: adminDependencies,
      error: "email, password, fullName y leagueName son obligatorios.",
      method: "POST",
      pathname: "/api/admin/managers/create",
    },
    {
      body: {},
      dependencies: adminDependencies,
      error: "email es obligatorio.",
      method: "DELETE",
      pathname: "/api/admin/managers/delete",
    },
    {
      body: { leagueId: 0 },
      dependencies: adminDependencies,
      error: "leagueId es obligatorio.",
      method: "PATCH",
      pathname: "/api/admin/managers/limits",
    },
    {
      body: {},
      dependencies: adminDependencies,
      error: "userId es obligatorio.",
      method: "PATCH",
      pathname: "/api/admin/managers/suspension",
    },
    {
      body: {},
      dependencies: adminDependencies,
      error: "userId es obligatorio.",
      method: "PATCH",
      pathname: "/api/admin/managers/update",
    },
    {
      body: { teamId: "invalido" },
      dependencies: {
        requireUser: assertBearer,
        supabaseAdmin: {},
      },
      error: "teamId es obligatorio.",
      method: "POST",
      pathname: "/api/delegates/account",
    },
    {
      body: { teamId: "invalido" },
      dependencies: {
        requireManager: assertBearer,
        requireUser: assertBearer,
        supabaseAdmin: {},
      },
      error: "teamId es obligatorio.",
      method: "POST",
      pathname: "/api/delegates/unlink",
    },
    {
      dependencies: {
        requireManager: assertBearer,
      },
      error: "divisionId invalido.",
      method: "GET",
      params: { divisionId: "invalido" },
      pathname: "/api/divisions/invalido/workspace",
    },
  ];

  for (const [index, contractCase] of cases.entries()) {
    const route = factoryModules[index].createRoute(contractCase.dependencies);
    const request = createRequest(
      contractCase.pathname,
      contractCase.method,
      contractCase.body,
    );
    const context = contractCase.params
      ? { params: Promise.resolve(contractCase.params) }
      : undefined;
    const response = await route(request, context);

    assert.equal(response.status, 400);
    assert.match(
      response.headers.get("content-type") || "",
      /^application\/json/,
    );
    assert.deepEqual(await response.json(), { error: contractCase.error });
  }
});

test("la ruta de torneo de Delegado resuelve teamId y mantiene el contrato privado", async () => {
  const routeModule = await import("../../app/api/delegates/teams/[teamId]/tournament/route.js");
  const { createRoute } = await import("../../app/api/delegates/teams/[teamId]/tournament/routeFactory.js");
  assert.equal(routeModule.dynamic, "force-dynamic");
  assert.equal(routeModule.runtime, "nodejs");

  const route = createRoute({ requireUser: assertBearer, supabaseAdmin: {} });
  const context = { params: Promise.resolve({ teamId: "invalido" }) };
  const response = await route(createRequest("/api/delegates/teams/invalido/tournament", "GET"), context);
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "teamId invalido." });
  assert.match(response.headers.get("cache-control") || "", /private.*no-store/);

  const wrongMethod = await route(createRequest("/api/delegates/teams/17/tournament", "POST"), context);
  assert.equal(wrongMethod.status, 405);
});

test("mutaciones con cookie exigen Origin del mismo origen", async () => {
  let handlerCalls = 0;
  const route = createRouteHandler(
    () => async (request, response) => {
      handlerCalls += 1;
      return response.status(200).json({
        cookie: request.headers.cookie,
      });
    },
    {},
  );

  const rejectedResponse = await route(
    new Request("http://localhost/api/private", {
      headers: {
        Cookie: "sb-test-auth-token=fake",
        Origin: "https://attacker.example",
      },
      method: "POST",
    }),
  );

  assert.equal(rejectedResponse.status, 403);
  assert.equal(handlerCalls, 0);
  assert.deepEqual(await rejectedResponse.json(), { error: "Forbidden" });
  assert.match(
    rejectedResponse.headers.get("x-request-id") || "",
    /^[0-9a-f-]{36}$/i,
  );
  assert.match(
    rejectedResponse.headers.get("server-timing") || "",
    /^app;dur=\d+(?:\.\d)?$/,
  );

  const allowedResponse = await route(
    new Request("http://localhost/api/private", {
      headers: {
        Cookie: "sb-test-auth-token=fake",
        Origin: "http://localhost",
        "X-Request-ID": "contract-cookie-request",
      },
      method: "POST",
    }),
  );

  assert.equal(allowedResponse.status, 200);
  assert.equal(handlerCalls, 1);
  assert.deepEqual(await allowedResponse.json(), {
    cookie: "sb-test-auth-token=fake",
  });
  assert.equal(
    allowedResponse.headers.get("x-request-id"),
    "contract-cookie-request",
  );
  assert.match(
    allowedResponse.headers.get("cache-control") || "",
    /private.*no-store/,
  );
  assert.match(
    allowedResponse.headers.get("vary") || "",
    /Authorization.*Cookie.*Origin/,
  );
  assert.match(
    allowedResponse.headers.get("server-timing") || "",
    /^app;dur=\d+(?:\.\d)?$/,
  );
});

test("CORS no expone respuestas privadas a otro origen ni habilita preflight", async () => {
  const route = createRouteHandler(
    () => async (request, response) => {
      if (request.method !== "GET") {
        return response.status(405).json({ error: "Method not allowed" });
      }
      return response.status(200).json({ privateData: "solo usuario autenticado" });
    },
    {},
  );
  const externalOrigin = "https://attacker.example";
  const readResponse = await route(new Request("http://localhost/api/private", {
    headers: { Authorization: "Bearer test-token", Origin: externalOrigin },
  }));
  assert.equal(readResponse.status, 200);
  assert.equal(readResponse.headers.has("access-control-allow-origin"), false);
  assert.equal(readResponse.headers.has("access-control-allow-credentials"), false);
  assert.match(readResponse.headers.get("cache-control") || "", /private.*no-store/);

  const preflightResponse = await route(new Request("http://localhost/api/private", {
    method: "OPTIONS",
    headers: {
      Origin: externalOrigin,
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "Authorization",
    },
  }));
  assert.equal(preflightResponse.status, 405);
  assert.equal(preflightResponse.headers.has("access-control-allow-origin"), false);
  assert.equal(preflightResponse.headers.has("access-control-allow-headers"), false);
});

test("Bearer conserva compatibilidad y no depende de Origin", async () => {
  const route = createRouteHandler(
    () => async (_request, response) =>
      response.status(200).json({ success: true }),
    {},
  );

  const response = await route(
    new Request("http://localhost/api/private", {
      headers: {
        Authorization: "Bearer explicit-client-token",
        Origin: "https://external-client.example",
      },
      method: "PATCH",
    }),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true });
});

test("dos identidades nunca comparten una respuesta privada", async () => {
  const route = createRouteHandler(
    () => async (request, response) =>
      response.status(200).json({
        authorization: request.headers.authorization,
      }),
    {},
  );

  const [firstResponse, secondResponse] = await Promise.all([
    route(
      new Request("http://localhost/api/private", {
        headers: { Authorization: "Bearer user-one" },
      }),
    ),
    route(
      new Request("http://localhost/api/private", {
        headers: { Authorization: "Bearer user-two" },
      }),
    ),
  ]);

  assert.deepEqual(await firstResponse.json(), {
    authorization: "Bearer user-one",
  });
  assert.deepEqual(await secondResponse.json(), {
    authorization: "Bearer user-two",
  });

  for (const response of [firstResponse, secondResponse]) {
    assert.match(
      response.headers.get("cache-control") || "",
      /private.*no-store/,
    );
    assert.match(response.headers.get("vary") || "", /Authorization/);
  }
});
