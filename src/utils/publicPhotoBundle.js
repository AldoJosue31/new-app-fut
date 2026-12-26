// Public pages only render a rendition from the consent-checking endpoint.
// Do not forward a legacy storage URL or a private preview through hydration.
const PRIVATE_OR_PUBLISHED_AVATAR =
  /^\/api\/player-photos\/(?:avatar|published)\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/;

export function publicPhotoBundle(value) {
  if (Array.isArray(value)) return value.map(publicPhotoBundle);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).flatMap(([key, item]) => {
    if (key === "original_photo_url") return [];
    if (key === "photo_url") {
      const match = typeof item === "string" && PRIVATE_OR_PUBLISHED_AVATAR.exec(item);
      return [[key, match ? "/api/player-photos/published/" + match[1] : null]];
    }
    return [[key, publicPhotoBundle(item)]];
  }));
}
