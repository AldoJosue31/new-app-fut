import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createWriteStream, existsSync, mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import sharp from "sharp";
import { FALLBACK_MODEL_CONFIG, MODEL_CONFIG } from "../../src/utils/bgRemoval/onnxMatting.js";

const REPO_ROOT = process.cwd();
const MODEL_CACHE_DIR = path.join(process.env.BG_REMOVAL_MODEL_CACHE || path.join(tmpdir(), "bracket-unity-i6-models"));
const MODEL_FILE = path.join(MODEL_CACHE_DIR, "isnet-general-use-q8.onnx");

let server;
let baseUrl;
let modelBuffer;
let fixtures;

async function ensureVerifiedModel() {
  mkdirSync(MODEL_CACHE_DIR, { recursive: true });
  if (existsSync(MODEL_FILE)) {
    const existing = readFileSync(MODEL_FILE);
    const hash = createHash("sha256").update(existing).digest("hex");
    if (hash === MODEL_CONFIG.sha256) return existing;
  }
  const response = await fetch(MODEL_CONFIG.url);
  if (!response.ok) throw new Error(`Failed to fetch pinned model: HTTP ${response.status}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(MODEL_FILE));
  const downloaded = readFileSync(MODEL_FILE);
  const hash = createHash("sha256").update(downloaded).digest("hex");
  if (hash !== MODEL_CONFIG.sha256) {
    throw new Error(`Model SHA-256 mismatch: ${hash} !== ${MODEL_CONFIG.sha256}`);
  }
  return downloaded;
}

async function buildSyntheticFixtures() {
  const portraitSvg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="256" height="320" viewBox="0 0 256 320">
      <rect width="256" height="320" fill="#eef2f6"/>
      <circle cx="128" cy="96" r="46" fill="#2d3748"/>
      <ellipse cx="128" cy="100" rx="34" ry="40" fill="#c68b59"/>
      <path d="M90 92 Q128 38 166 92 Q160 56 128 52 Q96 56 90 92 Z" fill="#1f2937"/>
      <path d="M52 320 C52 210 82 158 128 158 C174 158 204 210 204 320 Z" fill="#1d4ed8"/>
      <polygon points="108,162 128,196 148,162" fill="#f8fafc"/>
      <rect x="114" y="136" width="28" height="30" rx="10" fill="#c68b59"/>
    </svg>
  `);
  const logoSvg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
      <rect width="256" height="256" fill="#ffffff"/>
      <path d="M128 24 L212 60 L198 166 L128 228 L58 166 L44 60 Z" fill="#0f172a" stroke="#10b981" stroke-width="10"/>
      <polygon points="128,68 143,108 186,108 151,134 164,174 128,149 92,174 105,134 70,108 113,108" fill="#10b981"/>
    </svg>
  `);
  const pngPortrait = await sharp(portraitSvg).png().toBuffer();
  const jpegPortrait = await sharp(portraitSvg).jpeg({ quality: 92 }).toBuffer();
  const webpPortrait = await sharp(portraitSvg).webp({ quality: 92 }).toBuffer();
  const pngLogo = await sharp(logoSvg).png().toBuffer();

  return {
    pngPortrait: pngPortrait.toString("base64"),
    jpegPortrait: jpegPortrait.toString("base64"),
    webpPortrait: webpPortrait.toString("base64"),
    pngLogo: pngLogo.toString("base64"),
  };
}

function contentTypeFor(filePath) {
  if (filePath.endsWith(".wasm")) return "application/wasm";
  if (filePath.endsWith(".mjs") || filePath.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  return "application/octet-stream";
}

function startHarnessServer() {
  const ortDist = path.join(REPO_ROOT, "node_modules", "onnxruntime-web", "dist");
  const ortPublic = path.join(REPO_ROOT, "public", "ort");
  const bgDir = path.join(REPO_ROOT, "src", "utils", "bgRemoval");

  return createServer((req, res) => {
    const urlPath = new URL(req.url, "http://127.0.0.1").pathname;
    if (urlPath === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html>
        <meta charset="utf-8">
        <script type="importmap">
          {"imports":{"onnxruntime-web/wasm":"/ort-lib/ort.wasm.bundle.min.mjs"}}
        </script>
        <body>bg-removal harness</body>`);
      return;
    }

    if (urlPath === "/ort-lib/ort.wasm.bundle.min.mjs") {
      const bundlePath = path.join(ortDist, "ort.wasm.bundle.min.mjs");
      if (!existsSync(bundlePath)) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "Content-Type": contentTypeFor(bundlePath) });
      res.end(readFileSync(bundlePath));
      return;
    }

    if (urlPath.startsWith("/ort/")) {
      const name = path.basename(urlPath);
      const candidate = path.join(ortPublic, name);
      if (!existsSync(candidate)) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "Content-Type": contentTypeFor(candidate) });
      res.end(readFileSync(candidate));
      return;
    }

    if (urlPath.startsWith("/bg/")) {
      const name = path.basename(urlPath);
      const filePath = path.join(bgDir, name);
      if (!existsSync(filePath)) { res.writeHead(404); res.end(); return; }
      let code = readFileSync(filePath, "utf8");
      if (name === "index.js") {
        code = code
          .replace('import "client-only";', "")
          .replace("./logoEngine", "./logoEngine.js")
          .replace("./personEngine", "./personEngine.js");
      } else if (name === "bgRemovalWorker.js") {
        code = code.replace(
          'import("onnxruntime-web/wasm")',
          'import("/ort-lib/ort.wasm.bundle.min.mjs")',
        );
      }
      res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
      res.end(code);
      return;
    }

    res.writeHead(404);
    res.end();
  });
}

async function analyzePngBuffer(buffer) {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  let cornerSum = 0;
  let cornerCount = 0;
  const pad = 10;
  for (const [sx, sy] of [[0, 0], [width - pad, 0], [0, height - pad], [width - pad, height - pad]]) {
    for (let y = sy; y < sy + pad; y += 1) {
      for (let x = sx; x < sx + pad; x += 1) {
        cornerSum += data[(y * width + x) * channels + 3];
        cornerCount += 1;
      }
    }
  }
  let centerSum = 0;
  let centerCount = 0;
  const cx0 = Math.floor(width * 0.4);
  const cx1 = Math.floor(width * 0.6);
  const cy0 = Math.floor(height * 0.4);
  const cy1 = Math.floor(height * 0.6);
  for (let y = cy0; y < cy1; y += 1) {
    for (let x = cx0; x < cx1; x += 1) {
      centerSum += data[(y * width + x) * channels + 3];
      centerCount += 1;
    }
  }
  return {
    width,
    height,
    cornerMeanAlpha: cornerSum / cornerCount,
    centerMeanAlpha: centerSum / centerCount,
  };
}

test.beforeAll(async () => {
  modelBuffer = await ensureVerifiedModel();
  fixtures = await buildSyntheticFixtures();
  server = startHarnessServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.afterAll(async () => {
  server?.close();
});

const BG_REMOVAL_FORMAT_CASES = [
  { name: "portrait.png", mime: "image/png", type: "person", fixtureKey: "pngPortrait" },
  { name: "portrait.jpg", mime: "image/jpeg", type: "person", fixtureKey: "jpegPortrait" },
  { name: "portrait.webp", mime: "image/webp", type: "person", fixtureKey: "webpPortrait" },
  { name: "logo.png", mime: "image/png", type: "logo", fixtureKey: "pngLogo" },
];

for (const item of BG_REMOVAL_FORMAT_CASES) {
  test(`removes background from ${item.name} with no image egress`, async ({ page, browserName }) => {
    test.setTimeout(browserName === "firefox" ? 300_000 : 120_000);
    // Each format runs in an isolated BrowserContext with its own egress log.
    const externalRequests = [];
    await page.route("**/*", async (route) => {
      const reqUrl = route.request().url();
      if (reqUrl === MODEL_CONFIG.url) {
        externalRequests.push({ url: reqUrl, method: route.request().method() });
        await route.fulfill({
          status: 200,
          contentType: "application/octet-stream",
          headers: { "Access-Control-Allow-Origin": "*" },
          body: modelBuffer,
        });
        return;
      }
      if (reqUrl.startsWith(baseUrl) || reqUrl.startsWith("blob:") || reqUrl.startsWith("data:")) {
        await route.continue();
        return;
      }
      externalRequests.push({ url: reqUrl, method: route.request().method(), blocked: true });
      await route.abort();
    });

    await page.goto(baseUrl);

    const result = await page.evaluate(async (input) => {
      const { removeBackground } = await import("/bg/index.js");
      const raw = atob(input.b64);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
      const file = new File([bytes], input.name, { type: input.mime });
      const stages = [];
      let lastTick = performance.now();
      let maxEventLoopGapMs = 0;
      let timerTicks = 0;
      const timerId = setInterval(() => {
        const now = performance.now();
        const gap = now - lastTick;
        if (gap > maxEventLoopGapMs) maxEventLoopGapMs = gap;
        lastTick = now;
        timerTicks += 1;
      }, 50);
      const t0 = performance.now();
      const out = await removeBackground(file, input.type, {
        onProgress: (stage) => stages.push(stage),
      });
      const elapsedMs = Math.round(performance.now() - t0);
      clearInterval(timerId);
      const buf = new Uint8Array(await out.file.arrayBuffer());
      let b64 = "";
      for (let i = 0; i < buf.length; i += 1) b64 += String.fromCharCode(buf[i]);
      const isBlobPreview = out.preview.startsWith("blob:");
      URL.revokeObjectURL(out.preview);
      return {
        mime: out.file.type,
        size: out.file.size,
        isBlobPreview,
        elapsedMs,
        maxEventLoopGapMs: Math.round(maxEventLoopGapMs),
        timerTicks,
        stages,
        outB64: btoa(b64),
      };
    }, {
      name: item.name,
      mime: item.mime,
      type: item.type,
      b64: fixtures[item.fixtureKey],
    });

    expect(result.mime).toBe("image/png");
    expect(result.size).toBeGreaterThan(100);
    expect(result.isBlobPreview).toBe(true);
    expect(result.maxEventLoopGapMs).toBeLessThan(2000);
    expect(result.stages).toContain("inferring");

    const stats = await analyzePngBuffer(Buffer.from(result.outB64, "base64"));
    console.log(
      `[bg-removal:${browserName}] ${item.name}: ${result.elapsedMs}ms maxGap=${result.maxEventLoopGapMs}ms ticks=${result.timerTicks} cornerAlpha=${stats.cornerMeanAlpha.toFixed(1)} centerAlpha=${stats.centerMeanAlpha.toFixed(1)}`,
    );
    expect(stats.cornerMeanAlpha).toBeLessThan(40);
    expect(stats.centerMeanAlpha).toBeGreaterThan(200);

    // Only the single pinned read-only GET for the ONNX model is allowed outside loopback.
    expect(externalRequests).toHaveLength(1);
    expect(externalRequests[0].url).toBe(MODEL_CONFIG.url);
    expect(externalRequests[0].method).toBe("GET");
    expect(externalRequests[0].blocked).toBeUndefined();
  });
}

test("rejects malformed inputs and tampered model bytes cleanly, then recovers", async ({ page, browserName }) => {
  test.setTimeout(browserName === "firefox" ? 300_000 : 120_000);
  let fallbackRequests = 0;
  let serveValid = false;
  await page.route(MODEL_CONFIG.url, async (route) => {
    if (serveValid) {
      await route.fulfill({
        status: 200,
        contentType: "application/octet-stream",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: modelBuffer,
      });
      return;
    }
    const tampered = Buffer.from(modelBuffer);
    tampered[tampered.length - 1] ^= 0xff;
    await route.fulfill({
      status: 200,
      contentType: "application/octet-stream",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: tampered,
    });
  });
  await page.route(FALLBACK_MODEL_CONFIG.url, async (route) => {
    fallbackRequests += 1;
    await route.abort();
  });

  await page.goto(baseUrl);

  const checks = await page.evaluate(async (portraitB64) => {
    const { removeImageBackground } = await import("/bg/removeImageBackground.js");
    const outcomes = {};

    const cases = {
      plainObj: { type: "image/png", size: 128 },
      jsonBlob: new Blob(["{}"], { type: "application/json" }),
      emptyBlob: new Blob([], { type: "image/png" }),
      corruptPng: new Blob([new Uint8Array([0, 1, 2, 3, 4])], { type: "image/png" }),
    };

    for (const [k, input] of Object.entries(cases)) {
      try {
        await removeImageBackground(input);
        outcomes[k] = "resolved";
      } catch (err) {
        outcomes[k] = err.message || String(err);
      }
    }

    const raw = atob(portraitB64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
    try {
      await removeImageBackground(new Blob([bytes], { type: "image/png" }));
      outcomes.tamperedModel = "resolved";
    } catch (err) {
      outcomes.tamperedModel = err.message || String(err);
    }

    return outcomes;
  }, fixtures.pngPortrait);

  expect(checks.plainObj).not.toBe("resolved");
  expect(checks.jsonBlob).not.toBe("resolved");
  expect(checks.emptyBlob).not.toBe("resolved");
  expect(checks.corruptPng).not.toBe("resolved");
  expect(checks.tamperedModel).toContain("SHA-256");
  expect(fallbackRequests).toBe(0);

  serveValid = true;
  const recovered = await page.evaluate(async (portraitB64) => {
    const { removeImageBackground } = await import("/bg/removeImageBackground.js");
    const raw = atob(portraitB64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
    const out = await removeImageBackground(new Blob([bytes], { type: "image/png" }));
    return { type: out.type, size: out.size };
  }, fixtures.pngPortrait);

  expect(recovered.type).toBe("image/png");
  expect(recovered.size).toBeGreaterThan(100);
});

test("cancels in-flight inference immediately via worker termination and recovers cleanly", async ({ page, browserName }) => {
  // This test performs two independent cold ONNX WASM worker startups on the same page:
  // (1) load, verify SHA-256, create session, and reach "inferring" before terminating the worker,
  // (2) initialize a fresh second worker/session and complete a full recovery inference on logo.png.
  test.setTimeout(browserName === "firefox" ? 480_000 : 120_000);
  await page.route(MODEL_CONFIG.url, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/octet-stream",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: modelBuffer,
    });
  });

  await page.goto(baseUrl);

  const outcome = await page.evaluate(async ({ portraitB64, logoB64 }) => {
    const { removeBackground } = await import("/bg/index.js");
    const toBytes = (b64) => {
      const raw = atob(b64);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
      return bytes;
    };

    const controller = new AbortController();
    let abortAt = 0;
    const stages = [];

    let cancelError = null;
    try {
      await removeBackground(new File([toBytes(portraitB64)], "portrait.png", { type: "image/png" }), "person", {
        signal: controller.signal,
        onProgress: (stage) => {
          stages.push(stage);
          if (stage === "inferring" && !controller.signal.aborted) {
            setTimeout(() => {
              if (!controller.signal.aborted) {
                abortAt = performance.now();
                controller.abort();
              }
            }, 50);
          }
        },
      });
    } catch (err) {
      cancelError = { name: err.name, code: err.code || null, message: err.message || String(err) };
    }
    const cancelLatencyMs = abortAt > 0 ? Math.round(Math.max(0, performance.now() - abortAt)) : -1;

    const t0 = performance.now();
    const out = await removeBackground(new File([toBytes(logoB64)], "logo.png", { type: "image/png" }), "logo");
    const recoverElapsedMs = Math.round(performance.now() - t0);
    const buf = new Uint8Array(await out.file.arrayBuffer());
    let outB64 = "";
    for (let i = 0; i < buf.length; i += 1) outB64 += String.fromCharCode(buf[i]);
    URL.revokeObjectURL(out.preview);

    return {
      cancelError,
      cancelLatencyMs,
      stages,
      recoverElapsedMs,
      recoverType: out.file.type,
      recoverSize: out.file.size,
      outB64: btoa(outB64),
    };
  }, { portraitB64: fixtures.pngPortrait, logoB64: fixtures.pngLogo });

  expect(outcome.stages).toContain("inferring");
  expect(outcome.cancelError).not.toBeNull();
  expect(outcome.cancelError.code).toBe("BG_REMOVAL_CANCELLED");
  expect(outcome.cancelError.name).toBe("AbortError");
  expect(outcome.cancelLatencyMs).toBeGreaterThanOrEqual(0);
  expect(outcome.cancelLatencyMs).toBeLessThan(1000);
  expect(outcome.recoverType).toBe("image/png");
  expect(outcome.recoverSize).toBeGreaterThan(100);

  const stats = await analyzePngBuffer(Buffer.from(outcome.outB64, "base64"));
  console.log(
    `[bg-removal:${browserName}] cancel+recover: cancelLatency=${outcome.cancelLatencyMs}ms stages=${outcome.stages.join(",")} recover=${outcome.recoverElapsedMs}ms cornerAlpha=${stats.cornerMeanAlpha.toFixed(1)} centerAlpha=${stats.centerMeanAlpha.toFixed(1)}`,
  );
  expect(stats.cornerMeanAlpha).toBeLessThan(40);
  expect(stats.centerMeanAlpha).toBeGreaterThan(200);
});
