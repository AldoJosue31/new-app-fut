import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import PublicPageProviders from "../../src/components/app/PublicPageProviders.jsx";
import { LandingStructuredData } from "../../src/components/seo/LandingStructuredData.jsx";
import { getDefaultAuthenticatedPath } from "../../src/lib/auth/routeAccess.js";
import { APP_NAME, BRAND_OG_IMAGE } from "../../src/lib/brand.js";
import { getServerAuthSnapshot } from "../../src/server/auth/serverAuth.js";
import { loadLandingPublicMetrics } from "../../src/server/public/publicPageData.js";
import Landing from "../../src/views/Landing.jsx";

export const dynamic = "force-dynamic";
export const revalidate = 0;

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
  title: { absolute: pageTitle },
  twitter: {
    card: "summary_large_image",
    description: pageDescription,
    images: [BRAND_OG_IMAGE],
    title: pageTitle,
  },
};

const hasSupabaseAuthCookie = (cookieStore) =>
  cookieStore.getAll().some(({ name }) => /^sb-.*-auth-token/i.test(name));

export default async function HomePage() {
  const cookieStore = await cookies();
  if (hasSupabaseAuthCookie(cookieStore)) {
    const initialAuth = await getServerAuthSnapshot();
    if (initialAuth.status === "authenticated") {
      redirect(getDefaultAuthenticatedPath(initialAuth.profile.role));
    }
  }

  const initialMetrics = await loadLandingPublicMetrics();

  return (
    <PublicPageProviders>
      <LandingStructuredData />
      <Landing initialMetrics={initialMetrics} />
    </PublicPageProviders>
  );
}
