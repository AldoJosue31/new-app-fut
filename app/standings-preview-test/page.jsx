import { notFound } from "next/navigation";
import StandingsPreviewClient from "./StandingsPreviewClient.jsx";

export const metadata = {
  robots: { follow: false, index: false },
  title: "Vista previa de pruebas",
};

export default function ModalFixturePage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return <StandingsPreviewClient />;
}
