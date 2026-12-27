import { getSiteUrl } from "../src/lib/brand.js";

export default function robots() {
  const siteUrl = getSiteUrl();

  return {
    host: siteUrl,
    rules: {
      allow: "/",
      // No bloquear rutas HTML con noindex (/login, /dashboard, /share/, etc.)
      // para que Googlebot pueda leer su directiva meta robots.
      disallow: ["/api/", "/auth/"],
      userAgent: "*",
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
