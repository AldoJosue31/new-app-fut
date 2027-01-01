export const APP_NAME = "Bracket Unity";
export const BRAND_MARK = "/bracket-unity-mark.png";
export const BRAND_FAVICON = "/bracket-unity-favicon.png";
export const BRAND_OG_IMAGE = "/og-bracket-unity.png";
export const CANONICAL_SITE_URL = "https://bracketunity.com";

// Mantener null hasta que el propietario confirme un correo oficial verificado.
export const PUBLIC_CONTACT_EMAIL =
  process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || null;

// Número comercial de WhatsApp (solo dígitos con lada internacional, ej. 521...).
export const PUBLIC_WHATSAPP_NUMBER =
  process.env.NEXT_PUBLIC_WHATSAPP_NUMBER?.replace(/\D/g, "") || null;

export function buildAccessRequestMessage({
  divisions = "",
  planName = "",
  cycleLabel = "",
  leagueName = "",
} = {}) {
  const cleanLeague = String(leagueName || "").trim();
  const cleanDivisions = String(divisions || "").trim().toLowerCase();
  const cleanPlan = String(planName || "").trim();
  const cleanCycle = String(cycleLabel || "").trim().toLowerCase();
  const planSuffix = cleanPlan
    ? ` Quisiera información sobre el plan ${cleanPlan}${cleanCycle ? ` (${cleanCycle})` : ""}.`
    : " Quisiera información para activar mi liga.";

  if (cleanLeague) {
    return `Hola, me interesa Bracket Unity para mi liga "${cleanLeague}"${cleanDivisions ? ` (${cleanDivisions})` : ""}.${planSuffix}`;
  }

  return `Hola, me interesa Bracket Unity${cleanDivisions ? ` para una liga de ${cleanDivisions}` : ""}.${planSuffix}`;
}

export function buildWhatsAppUrl(message, number = PUBLIC_WHATSAPP_NUMBER) {
  const digits = String(number || "").replace(/\D/g, "");
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(String(message || ""))}`;
}

// Fecha real de la última modificación sustancial de la página pública principal.
export const LANDING_CONTENT_LAST_MODIFIED = new Date("2026-12-31T00:00:00.000Z");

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
