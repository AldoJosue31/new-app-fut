import {
  APP_NAME,
  getSiteUrl,
  PUBLIC_CONTACT_EMAIL,
} from "../brand.js";
import { landingCopy } from "../../views/landing/copy.js";
import { FAQ_ITEMS } from "../../components/landing/faqData.js";

export function buildLandingStructuredData() {
  const siteUrl = getSiteUrl();
  const monthlyPrices = landingCopy.pricing.plans
    .map((plan) => Number(plan.prices?.monthly?.amount))
    .filter((value) => Number.isFinite(value) && value > 0);
  const lowPrice = Math.min(...monthlyPrices);
  const highPrice = Math.max(...monthlyPrices);

  const organization = {
    "@id": `${siteUrl}/#organization`,
    "@type": "Organization",
    areaServed: "MX",
    logo: `${siteUrl}/icon-512.png`,
    name: APP_NAME,
    url: siteUrl,
    ...(PUBLIC_CONTACT_EMAIL ? { email: PUBLIC_CONTACT_EMAIL } : {}),
  };

  return {
    "@context": "https://schema.org",
    "@graph": [
      organization,
      {
        "@id": `${siteUrl}/#website`,
        "@type": "WebSite",
        inLanguage: "es-MX",
        name: APP_NAME,
        publisher: { "@id": `${siteUrl}/#organization` },
        url: siteUrl,
      },
      {
        "@id": `${siteUrl}/#software`,
        "@type": "SoftwareApplication",
        applicationCategory: "SportsApplication",
        description:
          "Plataforma web para administrar ligas y torneos de fútbol 7, rápido y 11 en México: rol de juegos, cédulas, tablas de posiciones, goleadores y liguilla.",
        inLanguage: "es-MX",
        name: APP_NAME,
        offers: {
          "@type": "AggregateOffer",
          highPrice,
          lowPrice,
          offerCount: monthlyPrices.length,
          priceCurrency: landingCopy.pricing.currency,
        },
        operatingSystem: "Web",
        provider: { "@id": `${siteUrl}/#organization` },
        url: siteUrl,
      },
      {
        "@id": `${siteUrl}/#faq`,
        "@type": "FAQPage",
        mainEntity: FAQ_ITEMS.map((item) => ({
          "@type": "Question",
          acceptedAnswer: {
            "@type": "Answer",
            text: item.a,
          },
          name: item.q,
        })),
      },
    ],
  };
}
