import {
  MODEL_CONFIG,
  MODEL_SOURCES,
  applyAlphaMaskToRgba,
  loadVerifiedModelFromSources,
  maskFloatToAlphaBytes,
  rgbaToModelTensorData,
  validateImageBlob,
  validateImageDimensions,
  verifyBufferSha256,
} from "./onnxMatting.js";

// Zero-Zod client-side ONNX matting engine. Only accepts an image Blob;
// never passes user-controlled configuration into a schema parser or external API.
let sessionPromise = null;

async function readCachedModelBuffer(source) {
  if (typeof caches === "undefined") return null;
  try {
    const cache = await caches.open(MODEL_CONFIG.cacheName);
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
  if (typeof caches === "undefined") return;
  try {
    const cache = await caches.open(MODEL_CONFIG.cacheName);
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

async function loadVerifiedModelBuffer() {
  return loadVerifiedModelFromSources({
    sources: MODEL_SOURCES,
    readCache: readCachedModelBuffer,
    writeCache: writeCachedModelBuffer,
  });
}

async function loadOrtRuntime() {
  const mod = await import("onnxruntime-web/wasm");
  const ort = mod?.InferenceSession ? mod : mod?.default;
  if (!ort?.InferenceSession || !ort?.Tensor || !ort?.env?.wasm) {
    throw new Error("No se pudo inicializar ONNX Runtime Web.");
  }
  ort.env.wasm.wasmPaths = MODEL_CONFIG.wasmBasePath;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  return ort;
}

async function getSessionContext() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const [ort, modelBuffer] = await Promise.all([
        loadOrtRuntime(),
        loadVerifiedModelBuffer(),
      ]);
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

async function decodeImageBlob(blob) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close?.(),
      };
    } catch {
      // Fall back to HTMLImageElement for decoders that reject certain formats in createImageBitmap.
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("No se pudo decodificar la imagen."));
      element.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

function createCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("No se pudo crear el contexto de lienzo 2D.");
  }
  return { canvas, ctx };
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("No se pudo generar la imagen PNG."));
    }, "image/png");
  });
}

export async function removeImageBackground(image) {
  validateImageBlob(image);

  const decoded = await decodeImageBlob(image);
  try {
    validateImageDimensions(decoded.width, decoded.height);

    const { ort, session } = await getSessionContext();
    const res = MODEL_CONFIG.resolution;

    const { ctx: modelCtx } = createCanvas(res, res);
    modelCtx.drawImage(decoded.source, 0, 0, res, res);
    const modelImageData = modelCtx.getImageData(0, 0, res, res);
    const tensorData = rgbaToModelTensorData(modelImageData.data, res, res);

    const inputName = session.inputNames[0];
    const outputName = session.outputNames[0];
    const inputTensor = new ort.Tensor("float32", tensorData, [1, 3, res, res]);
    const outputs = await session.run({ [inputName]: inputTensor });
    const outputTensor = outputs[outputName];
    const alphaBytes = maskFloatToAlphaBytes(outputTensor.data);

    // Paint the 1024x1024 alpha mask into a canvas so drawImage rescales it bilinearly.
    const { canvas: maskCanvas, ctx: maskCtx } = createCanvas(res, res);
    const maskRgba = maskCtx.createImageData(res, res);
    for (let i = 0; i < alphaBytes.length; i += 1) {
      const idx = i * 4;
      maskRgba.data[idx] = 255;
      maskRgba.data[idx + 1] = 255;
      maskRgba.data[idx + 2] = 255;
      maskRgba.data[idx + 3] = alphaBytes[i];
    }
    maskCtx.putImageData(maskRgba, 0, 0);

    const { ctx: scaledMaskCtx } = createCanvas(decoded.width, decoded.height);
    scaledMaskCtx.drawImage(maskCanvas, 0, 0, decoded.width, decoded.height);
    const scaledMaskData = scaledMaskCtx.getImageData(0, 0, decoded.width, decoded.height).data;
    const scaledAlpha = new Uint8ClampedArray(decoded.width * decoded.height);
    for (let i = 0; i < scaledAlpha.length; i += 1) {
      scaledAlpha[i] = scaledMaskData[i * 4 + 3];
    }

    const { canvas: outCanvas, ctx: outCtx } = createCanvas(decoded.width, decoded.height);
    outCtx.drawImage(decoded.source, 0, 0, decoded.width, decoded.height);
    const outImageData = outCtx.getImageData(0, 0, decoded.width, decoded.height);
    applyAlphaMaskToRgba(outImageData.data, scaledAlpha);
    outCtx.putImageData(outImageData, 0, 0);

    return await canvasToPngBlob(outCanvas);
  } finally {
    decoded.cleanup();
  }
}
