import Link from "next/link";

export const metadata = {
  robots: { follow: false, index: false },
  title: "Página no encontrada",
};

export default function PublicNotFound() {
  return (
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
      <h1>Página no encontrada</h1>
      <p>El enlace no existe o ya no está disponible.</p>
      <Link href="/">Volver al inicio</Link>
    </main>
  );
}
