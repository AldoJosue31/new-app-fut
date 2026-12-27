import localFont from "next/font/local";
import "../src/index.css";
import { APP_NAME, BRAND_OG_IMAGE, getSiteUrl } from "../src/lib/brand.js";
import { WebVitals } from "./_components/WebVitals.jsx";
import Providers from "./providers.jsx";

const poppins = localFont({
  adjustFontFallback: "Arial",
  display: "optional",
  preload: true,
  src: [
    {
      path: "../public/fonts/poppins/poppins-latin-400.woff2",
      style: "normal",
      weight: "400",
    },
    {
      path: "../public/fonts/poppins/poppins-latin-600.woff2",
      style: "normal",
      weight: "600",
    },
    {
      path: "../public/fonts/poppins/poppins-latin-700.woff2",
      style: "normal",
      weight: "700",
    },
  ],
  variable: "--font-poppins",
});

const defaultDescription =
  "Administra ligas y torneos de fútbol 7, rápido y 11 en México: rol de juegos, cédulas, tablas de posiciones, goleadores y liguilla en tiempo real.";

export const metadata = {
  applicationName: APP_NAME,
  description: defaultDescription,
  metadataBase: new URL(getSiteUrl()),
  openGraph: {
    description: defaultDescription,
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
    title: `${APP_NAME} | Software para gestionar ligas y torneos de fútbol`,
    type: "website",
  },
  title: {
    default: `${APP_NAME} | Software para gestionar ligas y torneos de fútbol`,
    template: `%s | ${APP_NAME}`,
  },
  twitter: {
    card: "summary_large_image",
    description: defaultDescription,
    images: [BRAND_OG_IMAGE],
    title: `${APP_NAME} | Software para gestionar ligas y torneos de fútbol`,
  },
};

export const viewport = {
  initialScale: 1,
  themeColor: "#131F24",
  width: "device-width",
};

export default function RootLayout({ children }) {
  return (
    <html lang="es-MX" className={poppins.variable}>
      <body>
        <WebVitals />
        <Providers>
          <div id="root">{children}</div>
          <div id="modal-root" />
        </Providers>
      </body>
    </html>
  );
}
