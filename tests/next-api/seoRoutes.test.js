import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import robots from "../../app/robots.js";
import sitemap from "../../app/sitemap.js";
import manifest from "../../app/manifest.js";
import nextConfig from "../../next.config.mjs";
import { buildLandingStructuredData } from "../../src/lib/seo/landingStructuredData.js";
import { CANONICAL_SITE_URL, getSiteUrl } from "../../src/lib/brand.js";
import {
  classifyPublicTournamentResult,
  loadPublicTournament,
} from "../../src/server/public/publicPageData.js";

test("getSiteUrl mantiene canonical https://bracketunity.com y no expone vercel.app", () => {
  const prevSite = process.env.NEXT_PUBLIC_SITE_URL;
  const prevProd = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  try {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "futbolapp.vercel.app";
    assert.equal(getSiteUrl(), CANONICAL_SITE_URL);

    process.env.VERCEL_PROJECT_PRODUCTION_URL = "bracketunity.com";
    assert.equal(getSiteUrl(), "https://bracketunity.com");
  } finally {
    if (prevSite === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prevSite;
    if (prevProd === undefined) delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    else process.env.VERCEL_PROJECT_PRODUCTION_URL = prevProd;
  }
});

test("robots.js permite rastreo HTML con noindex y declara sitemap", () => {
  const config = robots();
  assert.equal(config.rules.allow, "/");
  assert.ok(config.rules.disallow.includes("/api/"));
  assert.ok(config.rules.disallow.includes("/auth/"));
  for (const noindexRoute of ["/login", "/dashboard", "/admin", "/share", "/landing"]) {
    assert.equal(
      config.rules.disallow.some((prefix) => noindexRoute.startsWith(prefix.replace(/\/$/, ""))),
      false,
      `robots.txt no debe bloquear ${noindexRoute}`,
    );
  }
  assert.match(config.sitemap, /\/sitemap\.xml$/);
});

test("sitemap.js incluye solo la raíz canónica con lastModified determinístico", () => {
  const entries = sitemap();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].url, `${getSiteUrl()}/`);
  assert.ok(entries[0].lastModified instanceof Date);
  assert.equal(
    entries[0].lastModified.toISOString(),
    sitemap()[0].lastModified.toISOString(),
  );
  assert.equal(entries.some((entry) => entry.url.includes("/landing")), false);
  assert.equal(entries.some((entry) => entry.url.includes("/share/")), false);
});

test("manifest.js define identidad es-MX e iconos 192/512", () => {
  const data = manifest();
  assert.equal(data.name, "Bracket Unity");
  assert.equal(data.lang, "es-MX");
  assert.ok(data.icons.some((icon) => icon.sizes === "192x192"));
  assert.ok(data.icons.some((icon) => icon.sizes === "512x512"));
});

test("next.config.mjs preserva cabeceras I1-I7 y agrega X-Robots-Tag noindex en *.vercel.app", async () => {
  const rules = await nextConfig.headers();
  const globalRule = rules.find((r) => r.source === "/:path*" && !r.has);
  assert.ok(globalRule);
  const globalHeaderNames = new Set(globalRule.headers.map((h) => h.key));
  for (const key of [
    "X-Content-Type-Options",
    "X-Frame-Options",
    "Referrer-Policy",
    "Content-Security-Policy",
  ]) {
    assert.ok(globalHeaderNames.has(key), `Falta cabecera de seguridad ${key}`);
  }

  const vercelRule = rules.find(
    (r) => r.has?.some((cond) => cond.type === "host" && String(cond.value).includes("vercel")),
  );
  assert.ok(vercelRule, "Debe existir regla X-Robots-Tag para *.vercel.app");
  assert.ok(
    vercelRule.headers.some(
      (h) => h.key === "X-Robots-Tag" && h.value === "noindex, nofollow",
    ),
  );
});

test("JSON-LD incluye grafo válido sin correos ni calificaciones inventadas", () => {
  const graph = buildLandingStructuredData();
  assert.equal(graph["@context"], "https://schema.org");
  const types = graph["@graph"].map((node) => node["@type"]);
  assert.deepEqual(types, ["Organization", "WebSite", "SoftwareApplication", "FAQPage"]);

  const org = graph["@graph"].find((node) => node["@type"] === "Organization");
  assert.equal(org.name, "Bracket Unity");
  assert.equal(org.email, undefined);

  const software = graph["@graph"].find((node) => node["@type"] === "SoftwareApplication");
  assert.equal(software.offers.priceCurrency, "MXN");
  assert.equal(software.offers.lowPrice, 600);
  assert.equal(software.offers.highPrice, 2600);
  assert.equal(software.aggregateRating, undefined);
});

test("loadPublicTournament distingue not_found, locked, unavailable y filtra fotos privadas", async () => {
  assert.deepEqual(await loadPublicTournament("invalido"), {
    bundle: null,
    error: "NOT_FOUND",
    status: "not_found",
  });

  assert.deepEqual(
    classifyPublicTournamentResult({
      data: { locked: true, message: "El acceso publico esta desactivado.", success: false },
      error: null,
    }),
    { bundle: null, error: "LOCKED", status: "locked" },
  );

  assert.deepEqual(
    classifyPublicTournamentResult({
      data: { locked: false, message: "Torneo no encontrado.", success: false },
      error: null,
    }),
    { bundle: null, error: "NOT_FOUND", status: "not_found" },
  );

  // SEC-RPC-01: neutralized response without 'locked' field maps cleanly to NOT_FOUND (HTTP 404).
  assert.deepEqual(
    classifyPublicTournamentResult({
      data: { message: "Torneo no encontrado.", success: false },
      error: null,
    }),
    { bundle: null, error: "NOT_FOUND", status: "not_found" },
  );

  // SEC-RPC-01: generic SQL exception payload stays distinct as TEMPORARY_ERROR (never 404).
  assert.deepEqual(
    classifyPublicTournamentResult({
      data: { message: "No se pudo cargar el torneo.", success: false },
      error: null,
    }),
    { bundle: null, error: "TEMPORARY_ERROR", status: "unavailable" },
  );

  assert.deepEqual(
    classifyPublicTournamentResult({ data: null, error: new Error("timeout") }),
    { bundle: null, error: "TEMPORARY_ERROR", status: "unavailable" },
  );

  const playerId = "123e4567-e89b-42d3-a456-426614174000";
  const okResult = classifyPublicTournamentResult({
    data: {
      scorers: [
        {
          original_photo_url: "https://example.com/private-original.webp",
          photo_url: `/api/player-photos/avatar/${playerId}`,
        },
      ],
      success: true,
      tournament: { division_nombre: "Primera", id: 1, season: "2026" },
    },
    error: null,
  });
  assert.equal(okResult.status, "ok");
  assert.equal(okResult.bundle.scorers[0].original_photo_url, undefined);
  assert.equal(
    okResult.bundle.scorers[0].photo_url,
    `/api/player-photos/published/${playerId}`,
  );
});

test("share/standings unifica LOCKED y NOT_FOUND en 404 neutro sin exponer torneos privados", () => {
  const pageSource = fs.readFileSync(
    path.join(process.cwd(), "app/(public)/share/standings/[torneoId]/page.jsx"),
    "utf8",
  );
  const viewSource = fs.readFileSync(
    path.join(process.cwd(), "src/views/PublicStandings.jsx"),
    "utf8",
  );

  // Ambas ramas (metadata y render) tratan "not_found" y "locked" de forma idéntica.
  assert.match(pageSource, /result\.status === "not_found" \|\| result\.status === "locked"/);
  assert.match(pageSource, /status === "not_found" \|\| status === "locked"/);
  assert.match(pageSource, /notFound\(\)/);
  assert.equal(/Enlace privado/i.test(pageSource), false);

  // El cliente tampoco distingue un torneo bloqueado de uno inexistente.
  assert.equal(viewSource.includes("BiLockAlt"), false);
  assert.equal(/Enlace Privado/i.test(viewSource), false);
  assert.equal(viewSource.includes('setError("LOCKED")'), false);
  assert.match(viewSource, /publicBundle\?\.locked/);
  assert.match(viewSource, /TEMPORARY_ERROR/);

  // TEMPORARY_ERROR permanece sin convertirse en 404 y conserva noindex, nofollow.
  assert.match(pageSource, /const NOINDEX_ROBOTS = \{ follow: false, index: false \};/);
  assert.match(pageSource, /Tabla temporalmente no disponible/);
});
