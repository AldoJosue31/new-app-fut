import Link from "next/link";
import React, { useRef, useState } from "react";
import styled from "styled-components";
import {
  RiCalendarCheckLine,
  RiCheckboxCircleLine,
  RiFileTextLine,
  RiShareLine,
  RiShieldUserLine,
  RiTableLine,
} from "react-icons/ri";
import { APP_NAME, PUBLIC_CONTACT_EMAIL } from "../../lib/brand.js";

const WORKFLOWS = [
  {
    id: "torneos-roles",
    tabLabel: "Torneos y rol de juegos",
    shortDesc: "Divisiones, jornadas y cruces ordenados",
    title: "Organización de torneos, jornadas y roles de juego",
    description:
      "Configura divisiones y formatos de competencia, genera el rol de juegos por jornada y programa horarios sin depender de hojas de cálculo separadas.",
    icon: "calendar",
    points: [
      "Crea torneos de fútbol 7, rápido u 11 con reglas propias por división.",
      "Genera jornadas, descansos y cruces automáticos listos para editar.",
      "Consulta el estado de cada jornada desde un solo panel operativo.",
    ],
    previewTitle: "Ejemplo de jornada · Vista ilustrativa",
    previewBadge: "Fútbol 7",
    previewRows: [
      { left: "Jornada 1 · Grupo A", right: "Programado", tone: "info" },
      { left: "Equipo Demo Norte vs. Equipo Demo Sur", right: "10:00 h", tone: "neutral" },
      { left: "Equipo Demo Este vs. Equipo Demo Oeste", right: "11:15 h", tone: "neutral" },
    ],
  },
  {
    id: "cedulas-resultados",
    tabLabel: "Cédulas y resultados",
    shortDesc: "Seguimiento de partidos listo para imprimir",
    title: "Cédulas arbitrales, resultados y seguimiento de partidos",
    description:
      "Prepara la cédula de cada partido antes del silbatazo inicial y registra marcadores, anotaciones e incidencias al cierre de la jornada.",
    icon: "file",
    points: [
      "Pre-cédulas y cédulas arbitrales listas para imprimir o exportar en PDF.",
      "Captura centralizada de marcadores, goles y eventos disciplinarios.",
      "Historial de resultados consultable por torneo, equipo o jornada.",
    ],
    previewTitle: "Flujo de cédula · Vista ilustrativa",
    previewBadge: "PDF / Impresión",
    previewRows: [
      { left: "Paso 1 · Pre-cédula de partido", right: "Lista", tone: "success" },
      { left: "Paso 2 · Registro de marcador e incidencias", right: "En captura", tone: "warning" },
      { left: "Paso 3 · Cierre y publicación de resultado", right: "Sincronizado", tone: "info" },
    ],
  },
  {
    id: "tablas-delegados",
    tabLabel: "Tablas y delegados",
    shortDesc: "Enlace público y control por roles",
    title: "Tablas públicas, estadísticas y administración de delegados",
    description:
      "Habilita un enlace público cuando quieras compartir posiciones, goleo y cuadro de liguilla, mientras cada delegado gestiona únicamente su equipo con permisos limitados.",
    icon: "share",
    points: [
      "Enlace público opcional por torneo con tabla general y tabla de goleo.",
      "Resguardo de acceso por roles: administrador, manager y delegado.",
      "El organizador decide cuándo activar o desactivar la vista pública.",
    ],
    previewTitle: "Control de acceso · Vista ilustrativa",
    previewBadge: "Por roles",
    previewRows: [
      { left: "Tabla general y goleo", right: "Vista pública opcional", tone: "info" },
      { left: "Cuadro de liguilla", right: "Solo lectura", tone: "neutral" },
      { left: "Plantilla del equipo", right: "Delegado autorizado", tone: "success" },
    ],
  },
];

const ICONS = {
  calendar: RiCalendarCheckLine,
  file: RiFileTextLine,
  share: RiShareLine,
};

export default function LeagueWorkflowsSection() {
  const [activeIndex, setActiveIndex] = useState(0);
  const tabRefs = useRef([]);
  const activeWorkflow = WORKFLOWS[activeIndex];
  const ActiveIcon = ICONS[activeWorkflow.icon] || RiTableLine;

  const focusTab = (nextIndex) => {
    const wrapped = (nextIndex + WORKFLOWS.length) % WORKFLOWS.length;
    setActiveIndex(wrapped);
    tabRefs.current[wrapped]?.focus();
  };

  const handleKeyDown = (event, index) => {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      focusTab(index + 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      focusTab(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusTab(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusTab(WORKFLOWS.length - 1);
    }
  };

  return (
    <Section id="flujos" aria-labelledby="flujos-heading">
      <div className="lp-container" style={{ position: "relative", zIndex: 1 }}>
        <SectionHeader>
          <h2 id="flujos-heading" className="lp-h2">
            Flujos reales de tu liga
          </h2>
          <SectionLead>
            Demostraciones de los módulos que ya utiliza {APP_NAME} para organizar cada jornada.
          </SectionLead>
        </SectionHeader>

        <WorkflowsLayout>
          <MainWorkflowCard
            role="tabpanel"
            id={`workflow-panel-${activeWorkflow.id}`}
            aria-labelledby={`workflow-tab-${activeWorkflow.id}`}
          >
            <CardTop>
              <IconFrame aria-hidden="true">
                <ActiveIcon size={24} />
              </IconFrame>
              <DemoTag>Demostración funcional · Datos ficticios</DemoTag>
            </CardTop>

            <WorkflowTitle>{activeWorkflow.title}</WorkflowTitle>
            <WorkflowDesc>{activeWorkflow.description}</WorkflowDesc>

            <PointsList>
              {activeWorkflow.points.map((point) => (
                <li key={point}>
                  <RiCheckboxCircleLine className="point-icon" aria-hidden="true" />
                  <span>{point}</span>
                </li>
              ))}
            </PointsList>

            <PreviewBox aria-label={`Esquema ilustrativo de ${activeWorkflow.tabLabel}`}>
              <PreviewHeader>
                <span className="preview-title">{activeWorkflow.previewTitle}</span>
                <span className="preview-pill">{activeWorkflow.previewBadge}</span>
              </PreviewHeader>
              <PreviewRows>
                {activeWorkflow.previewRows.map((row) => (
                  <li key={row.left}>
                    <span className="row-left">{row.left}</span>
                    <StatusPill $tone={row.tone}>{row.right}</StatusPill>
                  </li>
                ))}
              </PreviewRows>
            </PreviewBox>
          </MainWorkflowCard>

          <SideColumn>
            <TabList role="tablist" aria-label="Demostraciones de flujos de liga">
              {WORKFLOWS.map((item, i) => {
                const isActive = activeIndex === i;
                const TabIcon = ICONS[item.icon] || RiTableLine;
                return (
                  <WorkflowTab
                    key={item.id}
                    ref={(el) => {
                      tabRefs.current[i] = el;
                    }}
                    id={`workflow-tab-${item.id}`}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-controls={`workflow-panel-${item.id}`}
                    tabIndex={isActive ? 0 : -1}
                    $active={isActive}
                    onClick={() => setActiveIndex(i)}
                    onKeyDown={(event) => handleKeyDown(event, i)}
                  >
                    <TabIconWrap $active={isActive} aria-hidden="true">
                      <TabIcon size={18} />
                    </TabIconWrap>
                    <TabInfo>
                      <span className="tn">{item.tabLabel}</span>
                      <span className="tr">{item.shortDesc}</span>
                    </TabInfo>
                  </WorkflowTab>
                );
              })}
            </TabList>

            <WorkflowCTA>
              <div className="cta-title">
                <RiShieldUserLine aria-hidden="true" />
                <span>¿Listo para organizar tu liga?</span>
              </div>
              {PUBLIC_CONTACT_EMAIL ? (
                <a href={`mailto:${PUBLIC_CONTACT_EMAIL}`}>Solicitar información →</a>
              ) : (
                <Link href="/login">Ingresa a tu panel →</Link>
              )}
            </WorkflowCTA>
          </SideColumn>
        </WorkflowsLayout>
      </div>
    </Section>
  );
}

const Section = styled.section`
  position: relative;
  padding: clamp(56px, 8vh, 96px) 0;
  background: var(--lp-surface);
  overflow: hidden;
  box-sizing: border-box;
  scroll-margin-top: 64px;
`;

const SectionHeader = styled.div`
  text-align: center;
  max-width: 720px;
  margin: 0 auto clamp(32px, 5vh, 56px);
`;

const SectionLead = styled.p`
  font-size: 17px;
  color: var(--lp-text-muted);
  line-height: 1.65;
  margin: 12px auto 0;
  max-width: 560px;
`;

const WorkflowsLayout = styled.div`
  display: grid;
  grid-template-columns: 1fr 320px;
  gap: 24px;
  align-items: start;

  @media (max-width: 920px) {
    grid-template-columns: 1fr;
  }
`;

const MainWorkflowCard = styled.div`
  background: var(--lp-bg);
  border: 1px solid var(--lp-border);
  border-radius: 24px;
  padding: 36px;

  @media (max-width: 600px) {
    padding: 24px;
  }
`;

const CardTop = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 20px;
`;

const IconFrame = styled.div`
  width: 48px;
  height: 48px;
  border-radius: 14px;
  background: #0c4a6e;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
`;

const DemoTag = styled.span`
  font-size: 12px;
  font-weight: 700;
  color: #0c4a6e;
  background: #e0f2fe;
  border: 1px solid #7dd3fc;
  padding: 5px 12px;
  border-radius: 999px;

  .landing-scope[data-theme="dark"] & {
    color: #e0f2fe;
    background: #0c4a6e;
    border-color: #38bdf8;
  }
`;

const WorkflowTitle = styled.h3`
  font-size: clamp(20px, 2.2vw, 24px);
  font-weight: 800;
  color: var(--lp-text);
  line-height: 1.3;
  margin: 0 0 12px;
`;

const WorkflowDesc = styled.p`
  font-size: 16px;
  color: var(--lp-text-muted);
  line-height: 1.65;
  margin: 0 0 22px;
`;

const PointsList = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0 0 24px;
  display: flex;
  flex-direction: column;
  gap: 10px;

  li {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    font-size: 14px;
    color: var(--lp-text);
    line-height: 1.5;
  }

  .point-icon {
    color: #157347;
    flex-shrink: 0;
    margin-top: 3px;
    font-size: 17px;

    .landing-scope[data-theme="dark"] & {
      color: #86efac;
    }
  }
`;

const PreviewBox = styled.div`
  background: var(--lp-surface);
  border: 1px solid var(--lp-border);
  border-radius: 16px;
  overflow: hidden;
`;

const PreviewHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 12px 16px;
  border-bottom: 1px solid var(--lp-border);
  background: var(--lp-bg);

  .preview-title {
    font-size: 12px;
    font-weight: 700;
    color: var(--lp-text-muted);
    letter-spacing: 0.02em;
  }

  .preview-pill {
    font-size: 11px;
    font-weight: 700;
    color: var(--lp-text);
    background: var(--lp-surface);
    border: 1px solid var(--lp-border);
    padding: 3px 9px;
    border-radius: 999px;
  }
`;

const PreviewRows = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0;

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding: 12px 16px;
    font-size: 13px;
    color: var(--lp-text);
    border-bottom: 1px solid var(--lp-border);

    &:last-child {
      border-bottom: none;
    }
  }

  .row-left {
    font-weight: 600;
  }
`;

const StatusPill = styled.span`
  font-size: 12px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 999px;
  white-space: nowrap;

  ${({ $tone }) => {
    if ($tone === "success") {
      return `
        color: #14532d;
        background: #dcfce7;
        border: 1px solid #86efac;
        .landing-scope[data-theme="dark"] & {
          color: #dcfce7;
          background: #14532d;
          border-color: #4ade80;
        }
      `;
    }
    if ($tone === "warning") {
      return `
        color: #7c2d12;
        background: #ffedd5;
        border: 1px solid #fdba74;
        .landing-scope[data-theme="dark"] & {
          color: #ffedd5;
          background: #7c2d12;
          border-color: #fb923c;
        }
      `;
    }
    if ($tone === "info") {
      return `
        color: #0c4a6e;
        background: #e0f2fe;
        border: 1px solid #7dd3fc;
        .landing-scope[data-theme="dark"] & {
          color: #e0f2fe;
          background: #0c4a6e;
          border-color: #38bdf8;
        }
      `;
    }
    return `
      color: var(--lp-text);
      background: var(--lp-bg);
      border: 1px solid var(--lp-border);
    `;
  }}
`;

const SideColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const TabList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const WorkflowTab = styled.button`
  width: 100%;
  text-align: left;
  font-family: inherit;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border-radius: 14px;
  border: 2px solid ${({ $active }) => ($active ? "var(--lp-primary)" : "var(--lp-border)")};
  background: ${({ $active }) => ($active ? "rgba(28, 176, 246, 0.1)" : "var(--lp-bg)")};
  cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease;

  &:hover {
    border-color: var(--lp-primary);
  }

  &:focus-visible {
    outline: 3px solid var(--lp-primary);
    outline-offset: 2px;
  }

  .tn {
    font-size: 14px;
    font-weight: 700;
    color: var(--lp-text);
    display: block;
  }

  .tr {
    font-size: 12px;
    color: var(--lp-text-muted);
    display: block;
    margin-top: 2px;
  }
`;

const TabIconWrap = styled.div`
  width: 38px;
  height: 38px;
  border-radius: 10px;
  flex-shrink: 0;
  background: ${({ $active }) => ($active ? "#0c4a6e" : "var(--lp-surface)")};
  display: flex;
  align-items: center;
  justify-content: center;
  color: ${({ $active }) => ($active ? "#ffffff" : "var(--lp-text)")};
  border: 1px solid ${({ $active }) => ($active ? "#0c4a6e" : "var(--lp-border)")};
`;

const TabInfo = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 0;
`;

const WorkflowCTA = styled.div`
  margin-top: 4px;
  padding: 16px;
  background: var(--lp-bg);
  border: 1px dashed var(--lp-border);
  border-radius: 14px;
  text-align: center;

  .cta-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 700;
    color: var(--lp-text);
    margin: 0 0 8px;
  }

  a {
    display: inline-block;
    font-size: 13px;
    font-weight: 700;
    color: var(--lp-text);
    text-decoration: underline;
    text-decoration-color: var(--lp-primary);
    text-underline-offset: 3px;

    &:focus-visible {
      outline: 3px solid var(--lp-primary);
      outline-offset: 2px;
      border-radius: 4px;
    }
  }
`;
