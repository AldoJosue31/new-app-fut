import {
  BackgroundRemovalCancelledError,
  MODEL_CONFIG,
  applyAlphaMaskToRgba,
  createWorkerInferenceClient,
  validateImageBlob,
  validateImageDimensions,
} from "./onnxMatting.js";

// Zero-Zod client-side ONNX matting orchestrator. Only accepts an image Blob
// plus optional local { signal, onProgress } controls; never passes user-controlled
// configuration into a schema parser or external API.
const workerClient = createWorkerInferenceClient({
  createWorker() {
    if (typeof Worker === "undefined") {
      throw new Error("Tu navegador no admite procesamiento en segundo plano (Web Worker).");
    }
    return new Worker(new URL("./bgRemovalWorker.js", import.meta.url), {
      type: "module",
    });
  },
});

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

export async function removeImageBackground(image, options = {}) {
  validateImageBlob(image);

  const signal = options?.signal;
  const onProgress = typeof options?.onProgress === "function" ? options.onProgress : undefined;

  if (signal?.aborted) {
    throw new BackgroundRemovalCancelledError();
  }

  const decoded = await decodeImageBlob(image);
  try {
    validateImageDimensions(decoded.width, decoded.height);
    if (signal?.aborted) {
      throw new BackgroundRemovalCancelledError();
    }

    const res = MODEL_CONFIG.resolution;
    const { ctx: modelCtx } = createCanvas(res, res);
    modelCtx.drawImage(decoded.source, 0, 0, res, res);
    const modelImageData = modelCtx.getImageData(0, 0, res, res);

    const alphaBytes = await workerClient.run({
      rgbaBuffer: modelImageData.data.buffer,
      width: res,
      height: res,
      signal,
      onProgress,
    });

    if (signal?.aborted) {
      throw new BackgroundRemovalCancelledError();
    }

    onProgress?.("finalizing");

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

export function terminateBackgroundRemovalWorker() {
  workerClient.terminate();
}
