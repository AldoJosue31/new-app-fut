import { LegalPreview } from "../../../../src/components/organismos/auth/LegalPreview.jsx";

const title = "Términos y condiciones";
export const metadata = { title };

export default function TermsPage() {
  return (
    <LegalPreview title={title}>
      <section>
        <h2>Uso de la plataforma</h2>
        <p>Bracket Unity permite organizar ligas y torneos, gestionar equipos y consultar resultados.</p>
      </section>
      <section>
        <h2>Uso de la cuenta</h2>
        <p>Usa tu cuenta para las ligas y equipos que te hayan asignado. Mantén privadas tus credenciales y comparte únicamente los enlaces habilitados para consulta pública.</p>
      </section>
      <section>
        <h2>Responsabilidades de cada liga</h2>
        <p>La liga gestiona sus reglas de competencia, plantillas, jornadas y resultados. Verifica que cuentas con permiso antes de cargar datos o fotografías de otras personas.</p>
      </section>
    </LegalPreview>
  );
}
