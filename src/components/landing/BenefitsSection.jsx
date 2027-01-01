import styled from "styled-components";
import { APP_NAME } from "../../lib/brand.js";
import { landingCopy } from "../../views/landing/copy";

const comparisons = [
  {
    manual: "Capturas a mano cada cédula al terminar la jornada y revisas fórmulas de goleo.",
    platform: "Escaneas la cédula desde una foto, confirmas datos y se actualizan tabla, goleo y liguilla.",
  },
  {
    manual: "Un delegado reclama un marcador o una tarjeta y buscas la hoja física entre carpetas.",
    platform: "Cada partido conserva adjunta la foto de su cédula arbitral para consultar el respaldo.",
  },
  {
    manual: "Recibes nombres y fotos de jugadores por WhatsApp para copiarlos uno por uno.",
    platform: "Compartes un código QR por equipo; el delegado carga su plantel con tu aprobación previa.",
  },
  {
    manual: "Armas imágenes semanales desde cero para publicar posiciones y patrocinadores.",
    platform: "Exportas PNG en formato Post o Historia con los colores de tu liga y tus patrocinadores.",
  },
];

export default function BenefitsSection() {
  return (
    <Section id="ventajas" aria-labelledby="benefits-heading">
      <div className="lp-container">
        <h2 id="benefits-heading" className="lp-h2">{landingCopy.benefits.title}</h2>
        <Comparison aria-labelledby="benefits-heading">
          <thead>
            <tr>
              <th scope="col">Excel, papel y WhatsApp</th>
              <th scope="col">{APP_NAME}</th>
            </tr>
          </thead>
          <tbody>
            {comparisons.map(({ manual, platform }) => (
              <tr key={manual}>
                <td>{manual}</td>
                <td>{platform}</td>
              </tr>
            ))}
          </tbody>
        </Comparison>
      </div>
    </Section>
  );
}

const Section = styled.section`
  padding-block: var(--lp-section-space);
  background: var(--lp-bg);
`;

const Comparison = styled.table`
  width: 100%;
  table-layout: fixed;
  border-spacing: 0;
  border-collapse: separate;
  margin-top: clamp(28px, 3.5vw, 48px);
  text-align: left;
  color: var(--lp-text-muted);
  font-size: clamp(14px, 1.2vw, 17px);
  line-height: 1.6;

  th, td {
    padding: clamp(16px, 2vw, 24px) clamp(12px, 3vw, 40px);
    vertical-align: top;
    text-align: start;
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }

  th {
    font-size: clamp(16px, 1.6vw, 21px);
    font-weight: 600;
    line-height: 1.3;
  }

  td { border-top: 1px solid var(--lp-border); }
  :is(th, td):first-child { padding-left: 0; }
  :is(th, td):last-child {
    background: var(--lp-tint);
    color: var(--lp-text);
  }

  th:last-child {
    border-radius: 14px 14px 0 0;
    color: var(--lp-accent);
    font-weight: 700;
  }

  tbody tr:last-child td:last-child { border-radius: 0 0 14px 14px; }
`;
