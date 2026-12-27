import { APP_NAME } from "../src/lib/brand.js";

export default function manifest() {
  return {
    background_color: "#131F24",
    description:
      "Plataforma web para administrar ligas y torneos de fútbol amateur en México.",
    display: "standalone",
    icons: [
      {
        purpose: "any",
        sizes: "192x192",
        src: "/icon-192.png",
        type: "image/png",
      },
      {
        purpose: "any",
        sizes: "512x512",
        src: "/icon-512.png",
        type: "image/png",
      },
      {
        purpose: "maskable",
        sizes: "192x192",
        src: "/icon-maskable-192.png",
        type: "image/png",
      },
      {
        purpose: "maskable",
        sizes: "512x512",
        src: "/icon-maskable-512.png",
        type: "image/png",
      },
    ],
    lang: "es-MX",
    name: APP_NAME,
    short_name: APP_NAME,
    start_url: "/",
    theme_color: "#131F24",
  };
}
