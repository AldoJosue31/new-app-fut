import { classifyProviderError } from "./scanErrors.ts";
import { runScanWithFallback, ScanProviderCircuitBreaker } from "./scanProvider.ts";
import { parseGeminiScan } from "./scanResponse.ts";

const scan = {
  teamBlocks: [
    { block: "second", name: "Leones", score: 0, penaltyScore: 0, players: [] },
    { block: "first", name: "Tigres", score: 0, penaltyScore: 0, players: [] },
  ],
  referee: "",
  date: "",
  time: "",
  observations: "",
  walkover: { detected: false, absentTeamBlock: "none", absentTeamName: "", evidence: "" },
};

const assertScanError = (text: string | undefined, code: string) => {
  try {
    parseGeminiScan(text);
  } catch (error) {
    const classification = classifyProviderError(error);
    if (classification.responseCode === code) return;
    throw new Error(`Esperaba ${code}, recibió ${classification.responseCode}.`);
  }
  throw new Error(`Se aceptó una lectura inválida: esperaba ${code}.`);
};

Deno.test("conserva un 0–0 explícito aunque los bloques lleguen en otro orden", () => {
  const result = parseGeminiScan(JSON.stringify(scan));
  if (result.teamBlocks[0].block !== "second" || result.teamBlocks.some(block => block.score !== 0)) {
    throw new Error("Se modificaron los bloques o el marcador observado.");
  }
});

Deno.test("rechaza respuestas vacías, truncadas y bloques duplicados", () => {
  for (const text of [
    undefined,
    '{"teamBlocks":',
    '{}',
    JSON.stringify({ ...scan, teamBlocks: [scan.teamBlocks[0], scan.teamBlocks[0]] }),
  ]) {
    assertScanError(text, "SCAN_INCOMPLETE_RESPONSE");
  }
});

Deno.test("conserva lecturas parciales y exige evidencia para marcar un walkover", () => {
  const unreadable = { ...scan, teamBlocks: scan.teamBlocks.map(block => ({ ...block, score: null })) };
  const partial = parseGeminiScan(JSON.stringify({ ...unreadable, time: null }));
  if (partial.time !== "" || partial.teamBlocks.some(block => block.score !== null)) {
    throw new Error("Una lectura parcial debe conservar los marcadores ausentes.");
  }
  assertScanError(JSON.stringify({ ...unreadable, teamBlocks: [] }), "SCAN_UNREADABLE_DOCUMENT");
  const walkover = { detected: true, absentTeamBlock: "second", absentTeamName: "Leones", evidence: "No se presentó Leones" };
  const unconfirmed = parseGeminiScan(JSON.stringify({ ...unreadable, walkover: { ...walkover, evidence: "" } }));
  if (unconfirmed.walkover.detected || !unconfirmed.needsWalkoverReview) throw new Error("Un W.O. sin evidencia requiere revisión.");
  const result = parseGeminiScan(JSON.stringify({ ...unreadable, walkover }));
  if (!result.walkover.detected || result.teamBlocks.some(block => block.score !== null)) {
    throw new Error("El walkover explícito debe poder leerse sin un marcador.");
  }
});

Deno.test("una lectura incompleta activa el respaldo sin bloquear el modelo para otras fotos", async () => {
  const primary = { model: "primary", resourceKey: "primary" };
  const fallback = { model: "fallback", resourceKey: "fallback" };
  const circuit = new ScanProviderCircuitBreaker();
  const result = await runScanWithFallback({
    primary,
    fallback,
    circuit,
    execute: async target => parseGeminiScan(target === primary ? undefined : JSON.stringify(scan)),
  });
  if (result.model !== fallback.model || result.attemptedModels.length !== 2 || circuit.unavailable(primary.resourceKey)) {
    throw new Error("El respaldo debe recuperar el escaneo sin activar una pausa para futuras lecturas.");
  }
});
