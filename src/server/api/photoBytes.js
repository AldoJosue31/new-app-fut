import { createHash } from "node:crypto";
import sharp from "sharp";

export const digest = bytes => createHash("sha256").update(bytes).digest("hex");
export const limit = 8 * 1024 * 1024;
export const uploadLimit = 4 * 1024 * 1024;

// Decoding, not just parsing a header, rejects truncated and oversized inputs.
// Only the derivative is re-encoded. The archival stream is immutable.
export async function inspectImage(bytes, mime, max = limit) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > max ||
      !Number.isSafeInteger(max) || max < 1 || max > 32 * 1024 * 1024) throw Error("size");
  const image = sharp(bytes, { limitInputPixels: 24000000, failOn: "warning" });
  const meta = await image.metadata();
  if (!["jpeg", "png", "webp"].includes(meta.format) || mime !== "image/" + meta.format ||
      (meta.pages || 1) !== 1 || !Number.isSafeInteger(meta.width) || !Number.isSafeInteger(meta.height) ||
      meta.width < 1 || meta.height < 1 || meta.width > 8192 || meta.height > 8192) throw Error("format");
  const preview = await image.rotate().resize(600, 600, {
    fit: "inside", withoutEnlargement: true,
  }).webp({ quality: 90 }).toBuffer();
  return { sha: digest(bytes), preview };
}
