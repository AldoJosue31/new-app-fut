import Link from "next/link";
import { LegalPreview } from "../../../../src/components/organismos/auth/LegalPreview.jsx";
import { ROUTES } from "../../../../src/lib/navigation/routes.js";

const title = "Soporte";
export const metadata = { title };

export default function SupportPage() {
  return (
    <LegalPreview title={title}>
      <section>
        <h2>Acceso a tu cuenta</h2>
        <p>Si olvidaste tu contraseña, puedes <Link href={`${ROUTES.LOGIN}?recovery=1`}>solicitar un enlace para cambiarla</Link>.</p>
      </section>
      <section>
        <h2>Invitaciones</h2>
        <p>Si tu invitación venció o dejó de funcionar, pide un enlace nuevo a quien te invitó.</p>
      </section>
      <section>
        <h2>Canal de contacto de ejemplo</h2>
        <p>soporte@ejemplo.invalid</p>
      </section>
    </LegalPreview>
  );
}
