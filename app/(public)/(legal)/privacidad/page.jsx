import { LegalPreview } from "../../../../src/components/organismos/auth/LegalPreview.jsx";

const title = "Aviso de privacidad";
export const metadata = { title };

export default function PrivacyPage() {
  return (
    <LegalPreview title={title}>
      <section>
        <h2>Responsable de ejemplo</h2>
        <p>Operador de muestra de Bracket Unity, Ciudad de México.</p>
      </section>
      <section>
        <h2>Datos y finalidades</h2>
        <p>Esta muestra contempla nombre, correo electrónico y teléfono opcional para crear cuentas, gestionar invitaciones y dar acceso a la liga o al equipo correspondiente.</p>
      </section>
      <section>
        <h2>Solicitudes de privacidad</h2>
        <p>El correo de ejemplo para consultas sobre datos personales y solicitudes de acceso, rectificación, cancelación u oposición es privacidad@ejemplo.invalid.</p>
      </section>
    </LegalPreview>
  );
}
