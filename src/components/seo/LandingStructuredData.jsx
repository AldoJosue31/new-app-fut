import { buildLandingStructuredData } from "../../lib/seo/landingStructuredData.js";

export function LandingStructuredData() {
  const jsonLd = buildLandingStructuredData();

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
      }}
    />
  );
}
