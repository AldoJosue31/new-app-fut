import { getSiteUrl, LANDING_CONTENT_LAST_MODIFIED } from "../src/lib/brand.js";

export default function sitemap() {
  const siteUrl = getSiteUrl();

  return [
    {
      changeFrequency: "weekly",
      lastModified: LANDING_CONTENT_LAST_MODIFIED,
      priority: 1,
      url: `${siteUrl}/`,
    },
  ];
}
