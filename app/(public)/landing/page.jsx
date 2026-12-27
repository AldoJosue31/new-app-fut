import PublicPageProviders from "../../../src/components/app/PublicPageProviders.jsx";
import { APP_NAME, BRAND_OG_IMAGE } from "../../../src/lib/brand.js";
import { loadLandingPublicMetrics } from "../../../src/server/public/publicPageData.js";
import Landing from "../../../src/views/Landing.jsx";

const pageTitle = `${APP_NAME} | Software para gestionar ligas y torneos de fútbol`;
const pageDescription =
  "Administra ligas y torneos de fútbol 7, rápido y 11 en México: rol de juegos, cédulas, tablas de posiciones, goleadores y liguilla en tiempo real.";

export const metadata = {
  alternates: { canonical: "/" },
  description: pageDescription,
  openGraph: {
    description: pageDescription,
    images: [
      {
        alt: `${APP_NAME} — Gestión de ligas y torneos de fútbol`,
        height: 630,
        url: BRAND_OG_IMAGE,
        width: 1200,
      },
    ],
    locale: "es_MX",
    siteName: APP_NAME,
    title: pageTitle,
    type: "website",
    url: "/",
  },
  robots: { follow: true, index: false },
  title: { absolute: pageTitle },
  twitter: {
    card: "summary_large_image",
    description: pageDescription,
    images: [BRAND_OG_IMAGE],
    title: pageTitle,
  },
};

export default async function LandingPage() {
  const initialMetrics = await loadLandingPublicMetrics();

  return (
    <PublicPageProviders>
      <Landing initialMetrics={initialMetrics} />
    </PublicPageProviders>
  );
}
