import { notFound } from "next/navigation";

import PublicPageProviders from "../../../../../src/components/app/PublicPageProviders.jsx";
import { APP_NAME, BRAND_OG_IMAGE } from "../../../../../src/lib/brand.js";
import { getCachedPublicTournament } from "../../../../../src/server/public/publicPageData.js";
import { PublicStandings } from "../../../../../src/views/PublicStandings.jsx";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NOINDEX_ROBOTS = { follow: false, index: false };

const buildStandingsOg = ({ description, title, url }) => ({
  description,
  images: [
    {
      alt: `${APP_NAME} — Tabla pública del torneo`,
      height: 630,
      url: BRAND_OG_IMAGE,
      width: 1200,
    },
  ],
  locale: "es_MX",
  siteName: APP_NAME,
  title,
  type: "website",
  url,
});

export async function generateMetadata({ params }) {
  const { torneoId } = await params;
  const result = await getCachedPublicTournament(torneoId);

  if (result.status === "ok" && result.bundle?.tournament) {
    // Usar únicamente metadatos agregados del torneo (sin nombres ni fotos de jugadores).
    const { division_nombre: divisionName, season } = result.bundle.tournament;
    const seasonLabel = season ? `Temporada ${season}` : "Torneo";
    const title = divisionName
      ? `${seasonLabel} · ${divisionName}`
      : `${seasonLabel} · Tabla pública`;
    const description = divisionName
      ? `Consulta la tabla de posiciones y resultados públicos de ${seasonLabel} (${divisionName}) en ${APP_NAME}.`
      : `Consulta la tabla de posiciones y resultados públicos de ${seasonLabel} en ${APP_NAME}.`;
    const ogTitle = `${title} | ${APP_NAME}`;
    const url = `/share/standings/${encodeURIComponent(String(torneoId))}`;

    return {
      description,
      openGraph: buildStandingsOg({ description, title: ogTitle, url }),
      robots: NOINDEX_ROBOTS,
      title,
      twitter: {
        card: "summary_large_image",
        description,
        images: [BRAND_OG_IMAGE],
        title: ogTitle,
      },
    };
  }

  // Anti-enumeración: los torneos privados ("locked") e inexistentes ("not_found")
  // comparten exactamente los mismos metadatos neutros para no revelar existencia.
  if (result.status === "not_found" || result.status === "locked") {
    return {
      description: "No pudimos encontrar el torneo solicitado.",
      robots: NOINDEX_ROBOTS,
      title: "Torneo no encontrado",
    };
  }

  // Deuda técnica documentada: Next.js 16.5.3 App Router no permite emitir HTTP 503
  // desde page.jsx; TEMPORARY_ERROR se mantiene en HTTP 200 + noindex sin crear falsos 404.
  return {
    description:
      "La tabla pública no está disponible temporalmente. Intenta nuevamente en unos minutos.",
    robots: NOINDEX_ROBOTS,
    title: "Tabla temporalmente no disponible",
  };
}

export default async function PublicStandingsPage({ params }) {
  const { torneoId } = await params;
  const { bundle, error, status } = await getCachedPublicTournament(torneoId);

  if (status === "not_found" || status === "locked") {
    notFound();
  }

  return (
    <PublicPageProviders>
      <PublicStandings
        torneoId={torneoId}
        initialBundle={bundle}
        initialError={error}
      />
    </PublicPageProviders>
  );
}
