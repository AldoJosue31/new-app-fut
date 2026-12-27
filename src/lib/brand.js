export const APP_NAME = "Bracket Unity";
export const BRAND_MARK = "/bracket-unity-mark.png";
export const BRAND_FAVICON = "/bracket-unity-favicon.png";
export const BRAND_OG_IMAGE = "/og-bracket-unity.png";
export const CANONICAL_SITE_URL = "https://bracketunity.com";

// Mantener null hasta que el propietario confirme un correo oficial verificado.
export const PUBLIC_CONTACT_EMAIL =
  process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || null;

// Fecha real de la última modificación sustancial de la página pública principal.
export const LANDING_CONTENT_LAST_MODIFIED = new Date("2026-12-26T00:00:00.000Z");

export function getSiteUrl() {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall through to canonical default if invalid.
    }
  }

  const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (productionHost && !/\.vercel\.app$/i.test(productionHost)) {
    return `https://${productionHost.replace(/^https?:\/\//i, "").replace(/\/+$/, "")}`;
  }

  return CANONICAL_SITE_URL;
}
