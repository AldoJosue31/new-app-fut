import PrivatePageProviders from "../../src/components/app/PrivatePageProviders.jsx";

export const metadata = {
  robots: { follow: false, index: false },
};

export default function PrivateLayout({ children }) {
  return <PrivatePageProviders>{children}</PrivatePageProviders>;
}
