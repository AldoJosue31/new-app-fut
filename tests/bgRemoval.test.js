import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import {
  BackgroundRemovalCancelledError,
  FALLBACK_MODEL_CONFIG,
  MODEL_CONFIG,
  MODEL_SOURCES,
  ModelIntegrityError,
  applyAlphaMaskToRgba,
  createWorkerInferenceClient,
  isBackgroundRemovalCancelledError,
  loadVerifiedModelFromSources,
  maskFloatToAlphaBytes,
  rgbaToModelTensorData,
  validateImageBlob,
  validateImageDimensions,
  verifyBufferSha256,
} from "../src/utils/bgRemoval/onnxMatting.js";

test("I6-A dependency tree removes @imgly/background-removal and embedded Zod 3.24.2", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  const lockText = readFileSync("package-lock.json", "utf8");
  const lock = JSON.parse(lockText);

  assert.equal(pkg.dependencies?.["@imgly/background-removal"], undefined);
  assert.equal(pkg.dependencies?.["onnxruntime-web"], "1.24.3");
  assert.equal(existsSync("node_modules/@imgly/background-removal"), false);
  assert.equal(lockText.includes("3.24.2"), false);

  const zodEntries = Object.entries(lock.packages || {}).filter(([name]) =>
    /(^|\/)node_modules\/zod$/.test(name),
  );
  assert.ok(zodEntries.length >= 1, "Expected root zod entry in lockfile");
  for (const [name, entry] of zodEntries) {
    assert.ok(
      !String(entry.version).startsWith("3."),
      `Unexpected Zod 3.x entry in lockfile: ${name}@${entry.version}`,
    );
  }
  assert.equal(lock.packages["node_modules/zod"].version, "4.6.7");

  const ortEntries = Object.entries(lock.packages || {}).filter(([name]) =>
    name.endsWith("node_modules/onnxruntime-web"),
  );
  assert.equal(ortEntries.length, 1, "Expected a single unified onnxruntime-web installation");
  assert.equal(ortEntries[0][1].version, "1.24.3");
});

test("validateImageBlob and validateImageDimensions enforce safe bounds", () => {
  assert.doesNotThrow(() => validateImageBlob(new Blob([new Uint8Array([1])], { type: "image/png" })));
  assert.doesNotThrow(() => validateImageBlob(new Blob([new Uint8Array([1])], { type: "image/jpeg" })));
  assert.doesNotThrow(() => validateImageBlob(new Blob([new Uint8Array([1])], { type: "image/webp" })));

  assert.throws(() => validateImageBlob(null), TypeError);
  assert.throws(() => validateImageBlob({ type: "image/png", size: 100 }), TypeError);
  assert.throws(() => validateImageBlob(new Blob([], { type: "image/png" })), TypeError);
  assert.throws(() => validateImageBlob(new Blob(["{}"], { type: "application/json" })), TypeError);
  assert.throws(
    () => validateImageBlob(new Blob([new Uint8Array(MODEL_CONFIG.maxImageBytes + 1)], { type: "image/png" })),
    TypeError,
  );

  assert.doesNotThrow(() => validateImageDimensions(640, 640));
  assert.throws(() => validateImageDimensions(0, 100), RangeError);
  assert.throws(() => validateImageDimensions(100, -1), RangeError);
  assert.throws(() => validateImageDimensions(9000, 100), RangeError);
  assert.throws(() => validateImageDimensions(10.5, 100), RangeError);
});

test("tensor conversion, mask normalization, and alpha composition", () => {
  const rgba = new Uint8ClampedArray([
    0, 128, 255, 255,
    255, 0, 128, 128,
  ]);
  const tensor = rgbaToModelTensorData(rgba, 2, 1, [128, 128, 128], [256, 256, 256]);
  assert.equal(tensor.length, 6);
  assert.ok(Math.abs(tensor[0] - (-0.5)) < 1e-6);
  assert.ok(Math.abs(tensor[1] - (127 / 256)) < 1e-6);
  assert.ok(Math.abs(tensor[2] - 0) < 1e-6);
  assert.ok(Math.abs(tensor[3] - (-0.5)) < 1e-6);
  assert.ok(Math.abs(tensor[4] - (127 / 256)) < 1e-6);
  assert.ok(Math.abs(tensor[5] - 0) < 1e-6);

  const normalized = maskFloatToAlphaBytes(new Float32Array([0.1, 0.5, 0.9, Number.NaN]));
  assert.deepEqual([...normalized], [0, 128, 255, 0]);

  const flat = maskFloatToAlphaBytes(new Float32Array([1, 1, 1]));
  assert.deepEqual([...flat], [255, 255, 255]);

  const composed = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 128]);
  applyAlphaMaskToRgba(composed, new Uint8ClampedArray([128, 255]));
  assert.deepEqual([...composed], [10, 20, 30, 128, 40, 50, 60, 128]);
});

test("verifyBufferSha256 accepts valid digest and rejects tampered bytes", async () => {
  const bytes = new Uint8Array([1, 2, 3, 4, 5]);
  const expected = createHash("sha256").update(bytes).digest("hex");
  assert.equal(await verifyBufferSha256(bytes.buffer, expected), expected);

  const tampered = new Uint8Array([1, 2, 3, 4, 6]);
  await assert.rejects(
    () => verifyBufferSha256(tampered.buffer, expected),
    (err) => err instanceof ModelIntegrityError && err.code === "MODEL_INTEGRITY_ERROR",
  );
});

test("MODEL_SOURCES pins Apache-2.0 primary and MIT fallback with commit SHAs and SHA-256", () => {
  assert.equal(MODEL_SOURCES.length, 2);
  assert.equal(MODEL_SOURCES[0], MODEL_CONFIG);
  assert.equal(MODEL_SOURCES[1], FALLBACK_MODEL_CONFIG);
  assert.equal(MODEL_CONFIG.license, "Apache-2.0");
  assert.equal(FALLBACK_MODEL_CONFIG.license, "MIT");
  for (const source of MODEL_SOURCES) {
    assert.match(source.revision, /^[0-9a-f]{40}$/);
    assert.match(source.sha256, /^[0-9a-f]{64}$/);
    assert.ok(source.url.includes(`/resolve/${source.revision}/`), `URL missing pinned revision: ${source.url}`);
  }

  const implSource = readFileSync("src/utils/bgRemoval/removeImageBackground.js", "utf8");
  const workerSource = readFileSync("src/utils/bgRemoval/bgRemovalWorker.js", "utf8");
  assert.ok(implSource.includes('new Worker(new URL("./bgRemovalWorker.js", import.meta.url)'));
  assert.ok(workerSource.includes('import("onnxruntime-web/wasm")'));
  assert.equal(existsSync("public/ort/ort-wasm-simd-threaded.wasm"), true);
  assert.equal(existsSync("public/ort/ort-wasm-simd-threaded.mjs"), true);
});

test("createWorkerInferenceClient reuses warm worker, reports progress, cancels cleanly, and recovers", async () => {
  const workers = [];
  let behavior = "ok";

  const makeMockWorker = () => {
    const w = {
      terminated: false,
      onmessage: null,
      onerror: null,
      onmessageerror: null,
      postMessage(msg) {
        const currentBehavior = behavior;
        if (currentBehavior === "hang") {
          queueMicrotask(() => {
            if (!w.terminated) w.onmessage?.({ data: { type: "progress", requestId: msg.requestId, stage: "inferring" } });
          });
          return;
        }
        if (currentBehavior === "crash") {
          queueMicrotask(() => {
            if (!w.terminated) w.onerror?.({ message: "simulated worker crash" });
          });
          return;
        }
        if (currentBehavior === "integrity") {
          queueMicrotask(() => {
            if (!w.terminated) {
              w.onmessage?.({
                data: {
                  type: "error",
                  requestId: msg.requestId,
                  code: "MODEL_INTEGRITY_ERROR",
                  message: "La verificación de integridad SHA-256 del modelo falló.",
                },
              });
            }
          });
          return;
        }
        queueMicrotask(() => {
          if (w.terminated) return;
          w.onmessage?.({ data: { type: "progress", requestId: msg.requestId, stage: "inferring" } });
          const alpha = new Uint8ClampedArray([12, 240]);
          w.onmessage?.({ data: { type: "result", requestId: msg.requestId, alphaBuffer: alpha.buffer } });
        });
      },
      terminate() {
        w.terminated = true;
      },
    };
    workers.push(w);
    return w;
  };

  const client = createWorkerInferenceClient({ createWorker: makeMockWorker });

  // 1. Pre-aborted signal never spawns a worker.
  const preAborted = new AbortController();
  preAborted.abort();
  await assert.rejects(
    () => client.run({ rgbaBuffer: new ArrayBuffer(8), width: 1, height: 1, signal: preAborted.signal }),
    (err) => err instanceof BackgroundRemovalCancelledError && isBackgroundRemovalCancelledError(err),
  );
  assert.equal(workers.length, 0);

  // 2. Two normal calls reuse the same warm worker and emit progress.
  const stages = [];
  const res1 = await client.run({
    rgbaBuffer: new ArrayBuffer(8),
    width: 1,
    height: 1,
    onProgress: (s) => stages.push(s),
  });
  const res2 = await client.run({ rgbaBuffer: new ArrayBuffer(8), width: 1, height: 1 });
  assert.deepEqual([...res1], [12, 240]);
  assert.deepEqual([...res2], [12, 240]);
  assert.deepEqual(stages, ["inferring"]);
  assert.equal(workers.length, 1);

  // 3. Integrity error preserves ModelIntegrityError without terminating healthy worker, and recovers.
  behavior = "integrity";
  await assert.rejects(
    () => client.run({ rgbaBuffer: new ArrayBuffer(8), width: 1, height: 1 }),
    (err) => err instanceof ModelIntegrityError && err.code === "MODEL_INTEGRITY_ERROR",
  );
  assert.equal(workers[0].terminated, false);

  // 4. Mid-flight abort terminates worker immediately; next run spawns fresh worker and succeeds.
  behavior = "hang";
  const midAbort = new AbortController();
  const inflight = client.run({
    rgbaBuffer: new ArrayBuffer(8),
    width: 1,
    height: 1,
    signal: midAbort.signal,
    onProgress: (stage) => {
      if (stage === "inferring") midAbort.abort();
    },
  });
  await assert.rejects(
    () => inflight,
    (err) => err instanceof BackgroundRemovalCancelledError && err.name === "AbortError",
  );
  assert.equal(workers[0].terminated, true);

  behavior = "ok";
  const res3 = await client.run({ rgbaBuffer: new ArrayBuffer(8), width: 1, height: 1 });
  assert.deepEqual([...res3], [12, 240]);
  assert.equal(workers.length, 2);
  assert.equal(workers[1].terminated, false);

  // 5. Worker crash terminates and recovers on next call.
  behavior = "crash";
  await assert.rejects(
    () => client.run({ rgbaBuffer: new ArrayBuffer(8), width: 1, height: 1 }),
    /simulated worker crash/,
  );
  assert.equal(workers[1].terminated, true);

  behavior = "ok";
  const res4 = await client.run({ rgbaBuffer: new ArrayBuffer(8), width: 1, height: 1 });
  assert.deepEqual([...res4], [12, 240]);
  assert.equal(workers.length, 3);
  assert.equal(workers[2].terminated, false);
});

test("loadVerifiedModelFromSources falls back on HTTP failure but fails closed on SHA-256 mismatch", async () => {
  const goodBytes = new Uint8Array([9, 8, 7, 6]);
  const goodSha = createHash("sha256").update(goodBytes).digest("hex");
  const fakeSources = [
    { id: "primary", url: "https://example.invalid/primary.onnx", sha256: "0".repeat(64) },
    { id: "fallback", url: "https://example.invalid/fallback.onnx", sha256: goodSha },
  ];

  // Primary HTTP 503 -> falls back to secondary source and verifies SHA-256.
  const callsHttp = [];
  const written = [];
  const buf = await loadVerifiedModelFromSources({
    sources: fakeSources,
    writeCache: async (source) => written.push(source.id),
    fetchImpl: async (url) => {
      callsHttp.push(url);
      if (url === fakeSources[0].url) {
        return { ok: false, status: 503 };
      }
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => goodBytes.slice().buffer,
      };
    },
  });
  assert.deepEqual([...new Uint8Array(buf)], [...goodBytes]);
  assert.deepEqual(callsHttp, [fakeSources[0].url, fakeSources[1].url]);
  assert.deepEqual(written, ["fallback"]);

  // Primary tampered bytes -> throws ModelIntegrityError immediately without calling fallback.
  const callsTamper = [];
  await assert.rejects(
    () =>
      loadVerifiedModelFromSources({
        sources: fakeSources,
        fetchImpl: async (url) => {
          callsTamper.push(url);
          return {
            ok: true,
            status: 200,
            arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer,
          };
        },
      }),
    (err) => err instanceof ModelIntegrityError && err.code === "MODEL_INTEGRITY_ERROR",
  );
  assert.deepEqual(callsTamper, [fakeSources[0].url]);
});
