import { chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { evaluateHybridOcrSamples } from "./benchmark-hybrid-ocr.mjs";

const [manifestPath, outputPath, scaleInput = "2", mode] = process.argv.slice(2);
const detailScale = Number(scaleInput);
const prepareOnly = mode === "--prepare-only";
if (!manifestPath || !outputPath || ![1, 2].includes(detailScale) || (mode && !prepareOnly)) {
  throw new Error("Uso: node scripts/run-cedula-benchmark.mjs manifiesto.json salida.json 1|2 [--prepare-only]");
}

const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
if (!Array.isArray(manifest) || !manifest.length ||
  manifest.some(sample => !sample?.image || !sample.expected || typeof sample.expected !== "object")) {
  throw new Error("El manifiesto requiere entradas con image y expected, y opcionalmente matchContext.");
}

const endpoint = process.env.NEXT_PUBLIC_SUPABASE_URL;
const apiKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const accessToken = process.env.EDGE_VERIFY_ACCESS_TOKEN;
const expectedThinking = process.env.CEDULA_BENCH_EXPECTED_THINKING;
if (expectedThinking && !["low", "medium"].includes(expectedThinking)) {
  throw new Error("CEDULA_BENCH_EXPECTED_THINKING debe ser low o medium.");
}
if (!prepareOnly && (!endpoint || !apiKey?.startsWith("sb_publishable_") || !accessToken?.includes("."))) {
  throw new Error("Configura la URL de Supabase, la clave publicable y la sesión efímera.");
}
if (!prepareOnly) {
  const url = new URL(endpoint);
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("El proyecto debe usar HTTPS o estar en localhost.");
  }
}
const origin = new URL(process.env.CEDULA_BENCHMARK_ORIGIN || "http://localhost:3000").origin;
const moduleFiles = new Set(["cedulaScanImage.js", "cedulaPlayerDetailRegions.js", "scanImageUtils.js", "cedulaScanClient.js"]);
const base = `${origin}/__cedula_benchmark__/`;
const browser = await chromium.launch();
const results = [];

try {
  const page = await browser.newPage();
  await page.route(`${base}**`, async route => {
    const name = route.request().url().slice(base.length);
    if (!name) return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Benchmark de cédulas</title>" });
    if (!moduleFiles.has(name)) return route.abort();
    return route.fulfill({
      contentType: "text/javascript",
      body: await readFile(new URL(`../src/utils/${name}`, import.meta.url), "utf8"),
    });
  });
  await page.goto(base);

  for (const sample of manifest) {
    const imagePath = path.resolve(path.dirname(manifestPath), sample.image);
    const input = {
      name: path.basename(imagePath), bytes: (await readFile(imagePath)).toString("base64"),
      matchContext: sample.matchContext || { teams: [] }, detailScale, prepareOnly, endpoint, apiKey, accessToken,
    };
    const run = await page.evaluate(async input => {
      const { prepareCedulaScanImage } = await import("./cedulaScanImage.js");
      const { invokeCedulaScan } = await import("./cedulaScanClient.js");
      const file = new File([Uint8Array.from(atob(input.bytes), byte => byte.charCodeAt(0))], input.name);
      const startedAt = performance.now();
      const meta = { detailScale: input.detailScale };
      try {
        const image = await prepareCedulaScanImage(file, { detailScale: input.detailScale });
        Object.assign(meta, {
          prepareMs: Math.round(performance.now() - startedAt),
          detailCount: image.detailImages.length,
          uploadBytes: image.blob.size + image.detailImages.reduce((size, detail) => size + detail.blob.size, 0),
        });
        if (image.detailImages.length !== 2) throw new Error("La preparación no generó ambos recortes.");
        if (input.prepareOnly) return { actual: null, meta };

        const client = { functions: { async invoke(name, options) {
          const response = await fetch(`${input.endpoint.replace(/\/$/, "")}/functions/v1/${name}`, {
            ...options,
            method: options.method || "POST",
            headers: { ...options.headers, apikey: input.apiKey, Authorization: `Bearer ${input.accessToken}` },
          });
          return response.ok ? { data: await response.json(), response }
            : { error: { context: response }, response };
        } } };
        const data = await invokeCedulaScan(client, image, input.matchContext);
        return {
          actual: data.scan,
          meta: { ...meta, ...data.scanMeta, durationMs: Math.round(performance.now() - startedAt) },
        };
      } catch (error) {
        return { actual: null, meta: {
          ...meta, code: error.code || "BENCHMARK_FAILED", durationMs: Math.round(performance.now() - startedAt),
        } };
      }
    }, input);
    if (expectedThinking && run.meta.provider === "gemini" && run.meta.primaryThinkingLevel !== expectedThinking) {
      throw new Error(`La Edge reportó ${run.meta.primaryThinkingLevel || "un nivel desconocido"}; se esperaba ${expectedThinking}.`);
    }
    results.push({ type: "cedula", id: sample.id || input.name, expected: sample.expected, ...run });
  }
} finally {
  await browser.close();
}

await writeFile(outputPath, JSON.stringify(results, null, 2) + "\n");
if (prepareOnly) {
  console.log(JSON.stringify(results.map(({ id, meta }) => ({ id, ...meta })), null, 2));
  if (results.some(({ meta }) => meta.code)) process.exitCode = 1;
} else {
  console.log(JSON.stringify(evaluateHybridOcrSamples(results), null, 2));
  if (!results.some(({ actual }) => actual)) process.exitCode = 1;
}
