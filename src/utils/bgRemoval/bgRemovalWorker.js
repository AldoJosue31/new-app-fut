import {
  MODEL_CONFIG,
  MODEL_SOURCES,
  loadVerifiedModelFromSources,
  maskFloatToAlphaBytes,
  rgbaToModelTensorData,
  verifyBufferSha256,
} from "./onnxMatting.js";

// Dedicated ES module Web Worker for zero-Zod single-threaded ONNX WASM inference.
// Runs off the main UI thread without requiring COOP/COEP headers.
let sessionPromise = null;

async function readCachedModelBuffer(source) {
  if (typeof self.caches === "undefined") return null;
  try {
    const cache = await self.caches.open(MODEL_CONFIG.cacheName);
    const hit = await cache.match(source.url);
    if (!hit) return null;
    const buffer = await hit.arrayBuffer();
    try {
      await verifyBufferSha256(buffer, source.sha256);
      return buffer;
    } catch {
      await cache.delete(source.url).catch(() => {});
      return null;
    }
  } catch {
    return null;
  }
}

async function writeCachedModelBuffer(source, buffer) {
  if (typeof self.caches === "undefined") return;
  try {
    const cache = await self.caches.open(MODEL_CONFIG.cacheName);
    await cache.put(
      source.url,
      new Response(buffer.slice(0), {
        headers: { "Content-Type": "application/octet-stream" },
      }),
    );
  } catch {
    // Ignore storage quota or private-mode cache errors.
  }
}

async function loadOrtRuntime() {
  const mod = await import("onnxruntime-web/wasm");
  const ort = mod?.InferenceSession ? mod : mod?.default;
  if (!ort?.InferenceSession || !ort?.Tensor || !ort?.env?.wasm) {
    throw new Error("No se pudo inicializar ONNX Runtime Web.");
  }
  ort.env.wasm.wasmPaths = new URL(MODEL_CONFIG.wasmBasePath, self.location.origin).href;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  return ort;
}

async function getSessionContext(emitProgress) {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const [ort, modelBuffer] = await Promise.all([
        loadOrtRuntime(),
        loadVerifiedModelFromSources({
          sources: MODEL_SOURCES,
          readCache: readCachedModelBuffer,
          writeCache: writeCachedModelBuffer,
          onProgress: emitProgress,
        }),
      ]);
      emitProgress("initializing");
      const session = await ort.InferenceSession.create(new Uint8Array(modelBuffer), {
        executionProviders: ["wasm"],
        graphOptimizationLevel: "all",
      });
      return { ort, session };
    })().catch((error) => {
      sessionPromise = null;
      throw error;
    });
  }
  return sessionPromise;
}

self.onmessage = async (event) => {
  const data = event?.data;
  if (!data || data.type !== "infer") return;

  const { requestId, rgbaBuffer, width, height } = data;
  const emitProgress = (stage) => {
    self.postMessage({ type: "progress", requestId, stage });
  };

  try {
    const { ort, session } = await getSessionContext(emitProgress);
    emitProgress("inferring");
    const tensorData = rgbaToModelTensorData(new Uint8ClampedArray(rgbaBuffer), width, height);
    const inputName = session.inputNames[0];
    const outputName = session.outputNames[0];
    const inputTensor = new ort.Tensor("float32", tensorData, [1, 3, height, width]);
    const outputs = await session.run({ [inputName]: inputTensor });
    const outputTensor = outputs[outputName];
    const alphaBytes = maskFloatToAlphaBytes(outputTensor.data);
    self.postMessage(
      { type: "result", requestId, alphaBuffer: alphaBytes.buffer },
      [alphaBytes.buffer],
    );
  } catch (error) {
    self.postMessage({
      type: "error",
      requestId,
      message: error?.message || String(error),
      code: error?.code || null,
    });
  }
};
