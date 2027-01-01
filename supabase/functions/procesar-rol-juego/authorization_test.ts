Deno.test("una solicitud sin permiso termina en el RPC y no llama a los proveedores", async () => {
  const originalFetch = globalThis.fetch;
  const originalServe = Deno.serve;
  const env = {
    SUPABASE_URL: "https://supabase.fixture",
    SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_fixture"}',
    GEMINI_API_KEY: "fixture",
    GOOGLE_CLOUD_VISION_API_KEY: "fixture",
    ROL_JUEGO_OCR_PROVIDER: "google-vision",
  };
  const prior = Object.fromEntries(Object.keys(env).map(key => [key, Deno.env.get(key)]));
  let handler: ((req: Request) => Promise<Response>) | undefined;
  let calls = 0;
  try {
    for (const [key, value] of Object.entries(env)) Deno.env.set(key, value);
    Object.defineProperty(Deno, "serve", { value: (callback: typeof handler) => { handler = callback; }, configurable: true });
    globalThis.fetch = async (input, init) => {
      calls++;
      const request = new Request(input, init);
      if (!request.url.endsWith("/rpc/authorize_role_game_scan") ||
        (await request.json()).p_tournament_id !== "17") throw new Error("Llamada de red inesperada.");
      return Response.json({ code: "42501" }, { status: 403 });
    };
    await import("./index.ts");
    const post = (scanContext: unknown) => handler!(new Request("https://supabase.fixture/functions/v1/procesar-rol-juego", {
      method: "POST",
      headers: { Authorization: "Bearer fixture", "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: "AA==", mimeType: "image/png", scanContext }),
    }));
    if ((await post({})).status !== 400 || calls !== 0) throw new Error("El contexto ausente debe fallar antes del RPC.");
    const denied = await post({ tournamentId: "17" });
    if (denied.status !== 403 || Number(calls) !== 1) throw new Error("El rechazo debe impedir las llamadas a Vision y Gemini.");
  } finally {
    globalThis.fetch = originalFetch;
    Object.defineProperty(Deno, "serve", { value: originalServe, configurable: true });
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) Deno.env.delete(key);
      else Deno.env.set(key, value);
    }
  }
});
