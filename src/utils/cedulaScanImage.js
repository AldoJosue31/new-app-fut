import { getCedulaPlayerDetailRegions } from "./cedulaPlayerDetailRegions.js";
import { canvasToBlob, prepareImageForScan } from "./scanImageUtils.js";

const MAX_PLAYER_DETAIL_SIDE = 2400;
const MAX_PLAYER_DETAIL_BYTES = 2.5 * 1024 * 1024;

const createPlayerDetailImages = async (decoded, detailScale) => {
  const regions = getCedulaPlayerDetailRegions(decoded.width, decoded.height);
  const details = await Promise.allSettled(regions.map(async (region) => {
    const scale = Math.min(
      detailScale,
      MAX_PLAYER_DETAIL_SIDE / Math.max(region.width, region.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(region.width * scale));
    canvas.height = Math.max(1, Math.round(region.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(
      decoded.source,
      region.x,
      region.y,
      region.width,
      region.height,
      0,
      0,
      canvas.width,
      canvas.height,
    );

    let blob = await canvasToBlob(canvas, "image/jpeg", 0.9);
    if (blob?.size > MAX_PLAYER_DETAIL_BYTES) {
      blob = await canvasToBlob(canvas, "image/jpeg", 0.78);
    }
    if (!blob || blob.size > MAX_PLAYER_DETAIL_BYTES) return null;
    return {
      blob,
      mimeType: "image/jpeg",
      fileName: `${region.id}.jpg`,
      label: region.label,
    };
  }));

  return details.flatMap(detail => detail.status === "fulfilled" && detail.value ? [detail.value] : []);
};

export const prepareCedulaScanImage = (file, { detailScale = 2 } = {}) => prepareImageForScan(file, {
  fallbackName: "cedula",
  optimizedName: "cedula-optimizada",
  createDetailImages: decoded => createPlayerDetailImages(decoded, detailScale),
});
