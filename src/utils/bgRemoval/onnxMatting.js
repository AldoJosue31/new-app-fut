export const MODEL_CONFIG = Object.freeze({
  id: "isnet-general-use-q8",
  license: "Apache-2.0",
  sourceRepo: "Ko033/isnet-general-use-onnx",
  revision: "5349b617911fd60c619b52f32e2b593517b78df3",
  url: "https://huggingface.co/Ko033/isnet-general-use-onnx/resolve/5349b617911fd60c619b52f32e2b593517b78df3/onnx/model_quantized.onnx",
  sha256: "5039225b9a4ac3df55f185d24b7a92d640c86cc4747002d7f23351e394de03a6",
  cacheName: "bracket-unity-bg-removal-v1",
  wasmBasePath: "/ort/",
  resolution: 1024,
  mean: Object.freeze([127.5, 127.5, 127.5]),
  std: Object.freeze([255, 255, 255]),
  maxImageBytes: 25 * 1024 * 1024,
  maxImageDimension: 8192,
});

export const FALLBACK_MODEL_CONFIG = Object.freeze({
  id: "imgly-isnet-general-fp16",
  license: "MIT",
  sourceRepo: "imgly/isnet-general-onnx",
  revision: "440dea96dd4a3b06bbbf5abec3e26569dd7ec49f",
  url: "https://huggingface.co/imgly/isnet-general-onnx/resolve/440dea96dd4a3b06bbbf5abec3e26569dd7ec49f/onnx/model_fp16.onnx",
  sha256: "2eb4b5dda7ec41c617e59706e5aafa1f978c9a5f983d2518d9f0ae4d6eb04f20",
});

export const MODEL_SOURCES = Object.freeze([MODEL_CONFIG, FALLBACK_MODEL_CONFIG]);

export class ModelIntegrityError extends Error {
  constructor(message) {
    super(message);
    this.name = "ModelIntegrityError";
    this.code = "MODEL_INTEGRITY_ERROR";
  }
}

export function validateImageBlob(image) {
  if (
    !(image instanceof Blob)
    || !image.size
    || image.size > MODEL_CONFIG.maxImageBytes
    || typeof image.type !== "string"
    || !image.type.startsWith("image/")
  ) {
    throw new TypeError("Se requiere una imagen.");
  }
}

export function validateImageDimensions(width, height) {
  if (
    !Number.isInteger(width)
    || !Number.isInteger(height)
    || width <= 0
    || height <= 0
    || width > MODEL_CONFIG.maxImageDimension
    || height > MODEL_CONFIG.maxImageDimension
  ) {
    throw new RangeError("Las dimensiones de la imagen no son válidas.");
  }
}

export function rgbaToModelTensorData(
  rgbaData,
  width = MODEL_CONFIG.resolution,
  height = MODEL_CONFIG.resolution,
  mean = MODEL_CONFIG.mean,
  std = MODEL_CONFIG.std,
) {
  const stride = width * height;
  if (!rgbaData || rgbaData.length < stride * 4) {
    throw new RangeError("Datos RGBA insuficientes para el modelo.");
  }
  const float32Data = new Float32Array(3 * stride);
  const stride2 = stride * 2;
  const meanR = mean[0];
  const meanG = mean[1];
  const meanB = mean[2];
  const stdR = std[0];
  const stdG = std[1];
  const stdB = std[2];

  for (let i = 0, j = 0; j < stride; i += 4, j += 1) {
    float32Data[j] = (rgbaData[i] - meanR) / stdR;
    float32Data[j + stride] = (rgbaData[i + 1] - meanG) / stdG;
    float32Data[j + stride2] = (rgbaData[i + 2] - meanB) / stdB;
  }

  return float32Data;
}

export function maskFloatToAlphaBytes(maskData) {
  const length = maskData?.length ?? 0;
  const alpha = new Uint8ClampedArray(length);
  if (!length) return alpha;

  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < length; i += 1) {
    const val = maskData[i];
    if (!Number.isFinite(val)) continue;
    if (val < min) min = val;
    if (val > max) max = val;
  }

  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return alpha;
  }

  const range = max - min;
  if (range <= 1e-6) {
    const clamped = Math.max(0, Math.min(255, Math.round(min * 255)));
    alpha.fill(clamped);
    return alpha;
  }

  for (let i = 0; i < length; i += 1) {
    const val = maskData[i];
    if (!Number.isFinite(val)) {
      alpha[i] = 0;
      continue;
    }
    const normalized = (val - min) / range;
    alpha[i] = Math.max(0, Math.min(255, Math.round(normalized * 255)));
  }

  return alpha;
}

export function applyAlphaMaskToRgba(rgbaData, alphaMask) {
  const pixelCount = alphaMask?.length ?? 0;
  if (!rgbaData || rgbaData.length < pixelCount * 4) {
    throw new RangeError("La máscara no coincide con el tamaño de la imagen.");
  }

  for (let i = 0; i < pixelCount; i += 1) {
    const alphaOffset = i * 4 + 3;
    const origAlpha = rgbaData[alphaOffset];
    rgbaData[alphaOffset] = Math.round((origAlpha * alphaMask[i]) / 255);
  }

  return rgbaData;
}

export function toHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export async function verifyBufferSha256(buffer, expectedHex = MODEL_CONFIG.sha256) {
  if (!globalThis.crypto?.subtle?.digest) {
    throw new Error("Web Crypto no está disponible para verificar el modelo.");
  }
  const digestBuffer = await globalThis.crypto.subtle.digest("SHA-256", buffer);
  const actualHex = toHex(new Uint8Array(digestBuffer));
  if (actualHex !== expectedHex.toLowerCase()) {
    throw new ModelIntegrityError("La verificación de integridad SHA-256 del modelo falló.");
  }
  return actualHex;
}

export async function loadVerifiedModelFromSources({
  sources = MODEL_SOURCES,
  readCache,
  writeCache,
  fetchImpl = fetch,
  verifyImpl = verifyBufferSha256,
} = {}) {
  let lastError = null;
  for (const source of sources) {
    if (readCache) {
      const cached = await readCache(source);
      if (cached) return cached;
    }

    let response;
    try {
      response = await fetchImpl(source.url, {
        mode: "cors",
        credentials: "omit",
      });
    } catch (error) {
      lastError = error;
      continue;
    }

    if (!response.ok) {
      lastError = new Error(`No se pudo descargar el modelo de recorte (HTTP ${response.status}).`);
      continue;
    }

    const buffer = await response.arrayBuffer();
    // Never catch ModelIntegrityError or fall back on SHA-256 failure.
    await verifyImpl(buffer, source.sha256);

    if (writeCache) {
      await writeCache(source, buffer);
    }
    return buffer;
  }

  throw lastError || new Error("No se pudo descargar el modelo de recorte.");
}
