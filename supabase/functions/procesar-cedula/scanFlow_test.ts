const assert = (value: unknown, label: string) => {
  if (!value) throw new Error(label);
};

const VALID_PNG_BYTES = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="),
  character => character.charCodeAt(0),
);

type ScanHandler = (req: Request) => Promise<Response>;
let loadedWorkers: { workerOne: ScanHandler; workerTwo: ScanHandler } | undefined;

const loadWorkers = async () => {
  if (loadedWorkers) return loadedWorkers;
  let captured: ScanHandler | undefined;
  const originalServe = Deno.serve;
  Object.defineProperty(Deno, "serve", { value: (callback: ScanHandler) => { captured = callback; }, configurable: true });
  try {
    await import("./index.ts?scan-test-worker-one");
    const workerOne = captured!;
    await import("./index.ts?scan-test-worker-two");
    const workerTwo = captured!;
    loadedWorkers = { workerOne, workerTwo };
    return loadedWorkers;
  } finally {
    Object.defineProperty(Deno, "serve", { value: originalServe, configurable: true });
  }
};

const withScanEnv = async (
  run: (ctx: {
    workerOne: ScanHandler;
    workerTwo: ScanHandler;
    url: string;
    headers: Record<string, string>;
    state: {
      claims: number;
      providerCalls: number;
      row?: Record<string, unknown>;
      claimResponse?: Record<string, unknown>;
      providerReady: PromiseWithResolvers<void>;
      continueProvider: PromiseWithResolvers<void>;
    };
  }) => Promise<void>,
) => {
  const actor = "a0000000-0000-4000-8000-000000000001";
  const scanId = "a0000000-0000-4000-8000-000000000002";
  const env = {
    SUPABASE_URL: "https://supabase.fixture",
    SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_fixture"}',
    SUPABASE_SECRET_KEYS: '{"default":"sb_secret_fixture"}',
    GEMINI_API_KEY: "fixture",
    GOOGLE_CLOUD_VISION_API_KEY: "",
  };
  const prior = Object.fromEntries(Object.keys(env).map(key => [key, Deno.env.get(key)]));
  for (const [key, value] of Object.entries(env)) Deno.env.set(key, value);
  const originalFetch = globalThis.fetch;
  const state = {
    claims: 0,
    providerCalls: 0,
    row: undefined as Record<string, unknown> | undefined,
    claimResponse: undefined as Record<string, unknown> | undefined,
    providerReady: Promise.withResolvers<void>(),
    continueProvider: Promise.withResolvers<void>(),
  };

  globalThis.fetch = async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    switch (new URL(req.url).pathname) {
      case "/rest/v1/profiles":
        return Response.json([{ id: actor, is_suspended: false, is_deleted: false }]);
      case "/rest/v1/rpc/claim_cedula_scan": {
        if (state.claimResponse) return Response.json(state.claimResponse);
        const { p_fingerprint } = await req.json();
        if (state.row) return Response.json(state.row.fingerprint === p_fingerprint ? state.row : { state: "conflict" });
        state.row = { state: "pending", fingerprint: p_fingerprint };
        state.claims++;
        return Response.json({ state: "claimed" });
      }
      case "/rest/v1/rpc/read_cedula_scan":
        return Response.json(state.row || { state: "missing" });
      case "/rest/v1/rpc/finish_cedula_scan": {
        assert(req.headers.get("apikey") === "sb_secret_fixture", "La escritura requiere la clave secreta.");
        const { p_fingerprint, p_status, p_body } = await req.json();
        state.row = { state: "finished", fingerprint: p_fingerprint, status: p_status, body: p_body };
        return Response.json(true);
      }
      case "/v1beta/interactions": {
        state.providerCalls++;
        state.providerReady.resolve();
        await state.continueProvider.promise;
        const output_text = JSON.stringify({ teamBlocks: [
          { block: "first", name: "Equipo A", score: 0, penaltyScore: 0, players: [] },
          { block: "second", name: "Equipo B", score: null, penaltyScore: 0, players: [] },
        ] });
        return Response.json({ output_text, id: "fixture", status: "completed" });
      }
      default:
        throw new Error("Endpoint no simulado.");
    }
  };

  const url = "https://supabase.fixture/functions/v1/procesar-cedula";
  const headers = {
    authorization: "Bearer fixture." + btoa(JSON.stringify({ sub: actor, role: "authenticated" })) + ".fixture",
    "x-request-id": scanId,
  };
  try {
    const { workerOne, workerTwo } = await loadWorkers();
    await run({ workerOne, workerTwo, url, headers, state });
  } finally {
    state.continueProvider.resolve();
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) Deno.env.delete(key);
      else Deno.env.set(key, value);
    }
  }
};

const makePost = (url: string, headers: Record<string, string>, file: File, matchId = "123") => {
  const body = new FormData();
  body.set("image", file);
  body.set("matchId", matchId);
  return new Request(url, { method: "POST", headers, body });
};

Deno.test("dos workers comparten un solo escaneo y conservan el marcador parcial", async () => {
  await withScanEnv(async ({ workerOne, workerTwo, url, headers, state }) => {
    const scanId = headers["x-request-id"];
    const post = () => makePost(url, headers, new File([VALID_PNG_BYTES], "cedula.png", { type: "image/png" }));
    const first = workerOne(post());
    await Promise.race([
      state.providerReady.promise,
      first.then(response => { throw new Error(`La lectura terminó prematuramente: ${response.status}.`); }),
    ]);
    const duplicate = await workerTwo(post());
    assert(duplicate.status === 409 && (await duplicate.json()).code === "SCAN_IN_PROGRESS", "El segundo worker debe esperar.");
    state.continueProvider.resolve();
    assert((await first).status === 200, "La lectura parcial debe llegar a revisión.");

    const recovered = await workerTwo(new Request(`${url}?scanId=${scanId}`, { headers }));
    const result = await recovered.json();
    assert(recovered.status === 200 && result.cached === true, "La lectura se debe recuperar sin otro POST.");
    assert(result.scan.localTeam.score === 0 && result.scan.visitorTeam.score === null, "Cero y sin leer son valores distintos.");
    assert(state.claims === 1 && state.providerCalls === 1, "Solo puede haber una reserva y una llamada a Gemini.");
  });
});

Deno.test("rechaza bytes falsos, stream excesivo, matchId inválido y permiso denegado", async () => {
  await withScanEnv(async ({ workerOne, url, headers, state }) => {
    const testHeaders = { ...headers, "x-request-id": "a0000000-0000-4000-8000-000000000009" };
    const fakePng = await workerOne(
      makePost(url, testHeaders, new File(["no-es-imagen"], "cedula.png", { type: "image/png" })),
    );
    const fakeBody = await fakePng.json();
    assert(fakePng.status === 400 && fakeBody.code === "SCAN_UNSUPPORTED_IMAGE", "Debe rechazar firma binaria falsa.");
    assert(state.providerCalls === 0, "No debe llamar a Gemini con bytes falsos.");

    const bigChunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const oversizedStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent >= 19) return controller.close();
        sent++;
        controller.enqueue(bigChunk);
      },
    });
    const streamReq = new Request(url, {
      method: "POST",
      headers: { ...testHeaders, "content-type": "multipart/form-data; boundary=boundary" },
      body: oversizedStream,
    });
    const oversized = await workerOne(streamReq);
    const oversizedBody = await oversized.json();
    assert(oversized.status === 413 && oversizedBody.code === "SCAN_IMAGE_TOO_LARGE", "Debe cortar stream mayor a 18 MB sin Content-Length.");

    const badMatch = await workerOne(
      makePost(url, testHeaders, new File([VALID_PNG_BYTES], "cedula.png", { type: "image/png" }), "abc"),
    );
    const badMatchBody = await badMatch.json();
    assert(badMatch.status === 400 && badMatchBody.code === "SCAN_INVALID_MATCH", "Debe rechazar matchId no numérico.");

    state.claimResponse = { state: "forbidden" };
    const forbidden = await workerOne(
      makePost(url, testHeaders, new File([VALID_PNG_BYTES], "cedula.png", { type: "image/png" }), "123"),
    );
    const forbiddenBody = await forbidden.json();
    assert(forbidden.status === 403 && forbiddenBody.code === "SCAN_FORBIDDEN", "Debe devolver 403 cuando claim_cedula_scan niega acceso.");
    assert(state.providerCalls === 0, "No debe llamar a Gemini sin autorización del partido.");
  });
});
