import styled from "styled-components";
import { RiArrowRightLine, RiCheckLine } from "react-icons/ri";
import {
  MatchdayCedulaIcon,
  PostMatchPublishIcon,
  PreMatchScheduleIcon,
} from "./LandingIcons.jsx";
import { useLandingTabs } from "./useLandingTabs";

const WORKFLOWS = [
  {
    id: "antes-partido",
    tabLabel: "Antes del partido",
    shortDesc: "Rol, delegados y pre-cédulas",
    title: "Prepara el rol de juegos, planteles y cédulas en lote",
    description:
      "Organiza la jornada desde el mismo panel: genera cruces sin empalmes, recibe altas de jugadores con aprobación y deja listas todas las hojas arbitrales para imprimir.",
    Icon: PreMatchScheduleIcon,
    points: [
      "Generación de rol a una o dos vueltas con descansos y alerta de empalmes.",
      "Invitación por código QR a delegados con bandeja de aprobación para altas de jugadores.",
      "Impresión masiva en A4 de todas las pre-cédulas con dorsales activos y árbitro asignado.",
    ],
    previewTitle: "Preparación de la jornada",
    previewBadge: "Lote A4",
    previewRows: [
      { left: "Rol semanal · 12 partidos", right: "Sin empalmes", tone: "success" },
      { left: "Altas enviadas por QR", right: "3 por aprobar", tone: "warning" },
      { left: "Pre-cédulas A4 con dorsales", right: "Listas para imprimir", tone: "info" },
    ],
  },
  {
    id: "durante-cierre",
    tabLabel: "Durante y al cierre",
    shortDesc: "Escaneo de cédulas e incidencias",
    title: "Escanea la cédula arbitral y guarda la foto como respaldo",
    description:
      "Sube la foto del acta al finalizar los partidos, revisa las coincidencias contra tus planteles y conserva el archivo en cada encuentro para resolver cualquier aclaración.",
    Icon: MatchdayCedulaIcon,
    points: [
      "Lectura asistida de marcador, goleadores, tarjetas y árbitro validada contra el plantel registrado.",
      "Captura de punto extra en penales, default simple, doble W.O. y jornadas de reposición.",
      "Foto de la cédula archivada en cada partido para aclarar dudas con delegados.",
    ],
    previewTitle: "Estado del cierre",
    previewBadge: "IA + Respaldo",
    previewRows: [
      { left: "Lectura de cédula", right: "En revisión", tone: "warning" },
      { left: "Punto extra / W.O. / reposiciones", right: "Regla aplicada", tone: "info" },
      { left: "Foto oficial del partido", right: "Archivada", tone: "success" },
    ],
  },
  {
    id: "despues-partido",
    tabLabel: "Después del partido",
    shortDesc: "Publicación, patrocinadores y pronósticos",
    title: "Publica tablas con patrocinadores y mantén informados a tus equipos",
    description:
      "Comparte el avance de tu torneo con gráficos listos para redes sociales, enlace público sin cuenta y estadísticas para cada equipo desde su panel.",
    Icon: PostMatchPublishIcon,
    points: [
      "Exportación en PNG (Post o Historia) con los colores y patrocinadores de tu liga, además de resumen PDF del torneo.",
      "Enlace público opcional por torneo con tabla, goleo y cuadro de liguilla sin cuenta.",
      "Panel del delegado con rendimiento y pronósticos de clasificación.",
    ],
    previewTitle: "Salida para equipos y afición",
    previewBadge: "PNG / Enlace",
    previewRows: [
      { left: "Gráfico con patrocinadores", right: "Post / Historia", tone: "info" },
      { left: "Tabla, goleo y liguilla", right: "Enlace público", tone: "success" },
      { left: "Panel de delegado", right: "Pronósticos activos", tone: "neutral" },
    ],
  },
];

export default function LeagueWorkflowsSection() {
  const { activeIndex, tabProps } = useLandingTabs(WORKFLOWS.length);

  return (
    <Section id="flujos" aria-labelledby="flujos-heading">
      <div className="lp-container">
        <h2 id="flujos-heading" className="lp-h2">
          Flujos reales de tu liga
        </h2>
        <p className="lp-lead">
          Cómo operas tu jornada completa en Bracket Unity: antes, durante y después de los partidos.
        </p>

        <TabList role="tablist" aria-label="Demostraciones de flujos de liga" style={{ "--workflow": activeIndex }}>
          {WORKFLOWS.map((workflow, index) => (
            <button
              key={workflow.id}
              {...tabProps(index)}
              className="lp-icon-host"
              id={`workflow-tab-${workflow.id}`}
              aria-controls={`workflow-panel-${workflow.id}`}
            >
              <workflow.Icon size={30} />
              <span>
                {workflow.tabLabel}
                <small>{workflow.shortDesc}</small>
              </span>
            </button>
          ))}
        </TabList>

        {WORKFLOWS.map((workflow, index) => (
          <Panel
            key={workflow.id}
            id={`workflow-panel-${workflow.id}`}
            aria-labelledby={`workflow-tab-${workflow.id}`}
            role="tabpanel"
            tabIndex={0}
            hidden={index !== activeIndex}
          >
            <div>
              <h3>{workflow.title}</h3>
              <p>{workflow.description}</p>
              <ul>
                {workflow.points.map((point) => (
                  <li key={point}>
                    <RiCheckLine size={18} aria-hidden="true" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
            <Preview>
              <div className="preview-heading">
                <strong>{workflow.previewTitle}</strong>
                <span>{workflow.previewBadge}</span>
              </div>
              <dl>
                {workflow.previewRows.map((row) => (
                  <div key={row.left}>
                    <dt>{row.left}</dt>
                    <dd data-tone={row.tone}>{row.right}</dd>
                  </div>
                ))}
              </dl>
              <figcaption>Ejemplo con datos ficticios</figcaption>
            </Preview>
          </Panel>
        ))}

        <CallToAction>
          <span>¿Quieres probar este flujo con tu liga?</span>
          <a href="#solicitar-acceso">
            Solicitar acceso <RiArrowRightLine aria-hidden="true" />
          </a>
        </CallToAction>
      </div>
    </Section>
  );
}

const Section = styled.section`
  padding-block: var(--lp-section-space);
  background: var(--lp-surface);
  color: var(--lp-text);

  .lp-lead { margin: 0; }
`;

const TabList = styled.div`
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-block: clamp(24px, 3.5vw, 44px) clamp(24px, 3vw, 36px);
  border-bottom: 1px solid var(--lp-border);

  &::after {
    content: "";
    position: absolute;
    left: 0;
    bottom: -1px;
    width: 33.3333%;
    height: 3px;
    background: var(--lp-accent);
    transform: translateX(calc(var(--workflow) * 100%));
    transition: transform 190ms var(--lp-ease);
    pointer-events: none;
  }

  button {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 12px 16px;
    margin-bottom: -1px;
    font: inherit;
    font-size: clamp(14px, 1.3vw, 17px);
    font-weight: 600;
    text-align: left;
    line-height: 1.4;
    color: var(--lp-text-muted);
    background: transparent;
    border: 0;
    cursor: pointer;
    transition: color 150ms ease;
  }

  svg { flex: none; }
  small {
    display: block;
    color: var(--lp-text-muted);
    margin-top: 4px;
    font-size: 13px;
    font-weight: 400;
  }

  button[aria-selected="true"] {
    color: var(--lp-accent);
  }

  button:focus-visible { outline: 2px solid var(--lp-accent); outline-offset: -2px; }

  @media (hover: hover) and (pointer: fine) {
    button:hover { color: var(--lp-accent); }
  }

  @media (prefers-reduced-motion: no-preference) {
    button:not(:focus-visible) { transition: transform 140ms var(--lp-ease); }
    button:active:not(:focus-visible) { transform: scale(0.97); }
  }

  @media (max-width: 970px) {
    small { display: none; }
  }

  @media (max-width: 800px) {
    button {
      flex-direction: column;
      gap: 8px;
      padding: 12px 4px;
      font-size: clamp(12px, 3.2vw, 14px);
      text-align: center;
      text-wrap: balance;
      overflow-wrap: anywhere;
    }
  }
`;

const Panel = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: clamp(28px, 6vw, 88px);
  align-items: center;

  &[hidden] { display: none; }
  &:not([hidden]) {
    @media (prefers-reduced-motion: no-preference) {
      animation: lp-tab-in 180ms var(--lp-ease) both;
    }
  }
  &:focus-visible { outline: 2px solid var(--lp-accent); outline-offset: 6px; }
  h3 {
    font-size: clamp(22px, 2.2vw, 30px);
    font-weight: 600;
    line-height: 1.25;
    letter-spacing: -0.025em;
    margin: 0;
  }
  p {
    margin: 14px 0 20px;
    color: var(--lp-text-muted);
    line-height: 1.65;
  }
  ul { list-style: none; margin: 0; padding: 0; }
  li {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    font-size: 14px;
  }
  li + li { margin-top: 10px; }
  li svg { flex: none; margin-top: 2px; color: var(--lp-accent); }

  @media (max-width: 800px) { grid-template-columns: minmax(0, 1fr); }
`;

const Preview = styled.figure`
  margin: 0;
  padding: clamp(16px, 2.5vw, 32px);
  border-radius: 16px;
  background: var(--lp-bg);
  font-size: 14px;
  line-height: 1.5;

  .preview-heading, dl > div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .preview-heading {
    flex-wrap: wrap;
    font-size: 15px;
  }
  .preview-heading span { color: var(--lp-accent); font-size: 13px; font-weight: 600; }
  dl { margin: 18px 0 0; }
  dl > div { padding: 15px 0; border-top: 1px solid var(--lp-border); }
  dt { min-width: 0; }
  dd {
    margin: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    color: var(--lp-accent);
    flex: none;
    max-width: 46%;
  }
  dd[data-tone="neutral"] { color: var(--lp-text); }
  dd[data-tone="success"] { color: #116541; }
  dd[data-tone="warning"] { color: #8c450c; }
  .landing-scope[data-theme="dark"] & {
    dd[data-tone="success"] { color: #84e4b2; }
    dd[data-tone="warning"] { color: #ffbe71; }
  }

  figcaption {
    margin-top: 8px;
    color: var(--lp-text-muted);
    font-size: 12px;
  }

  @media (max-width: 480px) {
    .preview-heading { gap: 4px; }
    dl > div { flex-direction: column; align-items: start; gap: 4px; }
    dd { max-width: none; text-align: left; }
  }
`;

const CallToAction = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 14px;
  margin-top: 22px;
  font-size: 14px;
  color: var(--lp-text-muted);

  a {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    color: var(--lp-accent);
    text-underline-offset: 3px;
    font-weight: 600;
  }
`;
