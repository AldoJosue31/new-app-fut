import Link from "next/link";
import PublicPageProviders from "../../../../../src/components/app/PublicPageProviders.jsx";

export default function PublicStandingsNotFound() {
  return (
    <PublicPageProviders>
      <main
        style={{
          alignItems: "center",
          display: "flex",
          flexDirection: "column",
          gap: 12,
          justifyContent: "center",
          minHeight: "100vh",
          padding: 24,
          textAlign: "center",
        }}
      >
        <h1>Torneo no encontrado</h1>
        <p>No pudimos encontrar el torneo.</p>
        <Link href="/">Volver al inicio</Link>
      </main>
    </PublicPageProviders>
  );
}
