import PublicPageProviders from "../../../src/components/app/PublicPageProviders.jsx";

export const metadata = { robots: { index: false, follow: false } };

export default function LegalLayout({ children }) {
  return <PublicPageProviders>{children}</PublicPageProviders>;
}
