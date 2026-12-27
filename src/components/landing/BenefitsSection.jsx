import React from "react";
import styled from "styled-components";
import { RiBarChartBoxLine, RiCheckboxCircleLine, RiCloseCircleLine, RiLockLine, RiShieldCheckLine } from "react-icons/ri";
import { APP_NAME } from "../../lib/brand.js";
import { landingCopy } from "../../views/landing/copy";

const BENEFIT_EXTRA = [
  {
    Icon: RiShieldCheckLine,
    color: "#0369a1",
    darkColor: "#38bdf8",
    bigStat: "100%",
    statLabel: "en la nube",
    bullets: ["Acceso desde cualquier dispositivo", "Sin instalar nada", "Respaldo en la nube", "Multi-usuario por liga"],
  },
  {
    Icon: RiBarChartBoxLine,
    color: "#15803d",
    darkColor: "#4ade80",
    bigStat: "∞",
    statLabel: "escalabilidad",
    bullets: ["Crece sin límites de equipos", "Agrega divisiones fácilmente", "Historial permanente", "Datos por temporada"],
  },
  {
    Icon: RiLockLine,
    color: "#be185d",
    darkColor: "#f472b6",
    bigStat: "RLS",
    statLabel: "acceso por roles",
    bullets: ["Datos cifrados en tránsito", "Separación estricta por liga", "Registro de auditoría", "Privacidad de jugadores"],
  },
];

export default function BenefitsSection() {
  const { benefits } = landingCopy;

  return (
    <Section id="ventajas">
      <div className="lp-container" style={{ position: "relative", zIndex: 1 }}>
        <SectionHeader>
          <h2 className="lp-h2">{benefits.title}</h2>
          <SectionLead>
            Tu liga merece herramientas claras. Reemplaza los grupos de WhatsApp y las hojas de cálculo por un solo panel.
          </SectionLead>
        </SectionHeader>

        <BenGrid>
          {BENEFIT_EXTRA.map((b, i) => {
            const BenefitIcon = b.Icon;
            return (
              <BenCard key={b.statLabel} $accent={b.color} $darkAccent={b.darkColor}>
                <BenCardTop>
                  <BigStat>
                    <span className="stat-num">{b.bigStat}</span>
                    <span className="stat-label">{b.statLabel}</span>
                  </BigStat>
                  <BenefitIcon size={36} className="ben-icon" aria-hidden="true" />
                </BenCardTop>

                <BenCardBody>
                  <h3 className="ben-title">{benefits.cards[i]?.title || "Beneficio"}</h3>
                  <p className="ben-text">{benefits.cards[i]?.text || ""}</p>
                  <BulletList>
                    {b.bullets.map((bullet) => (
                      <li key={bullet}>
                        <span className="bullet-dot" aria-hidden="true" />
                        {bullet}
                      </li>
                    ))}
                  </BulletList>
                </BenCardBody>
              </BenCard>
            );
          })}
        </BenGrid>

        <CompareSection>
          <CompareTitle>¿Por qué {APP_NAME} y no una hoja de cálculo?</CompareTitle>
          <CompareGrid>
            <CompareCol $bad>
              <ColHeader>
                <RiCloseCircleLine aria-hidden="true" className="bad-icon" /> Excel / WhatsApp
              </ColHeader>
              {[
                "Errores manuales de cálculo",
                "Difícil de compartir y mantener al día",
                "Sin historial estructurado de cambios",
                "Dependencia de una sola persona",
                "Incómodo de operar en móvil",
              ].map((t) => (
                <CompareItem key={t}>{t}</CompareItem>
              ))}
            </CompareCol>
            <CompareDivider aria-hidden="true" />
            <CompareCol>
              <ColHeader>
                <RiCheckboxCircleLine aria-hidden="true" className="good-icon" /> {APP_NAME}
              </ColHeader>
              {[
                "Cálculo automático de tabla y goleo",
                "Enlace público compartible por WhatsApp",
                "Historial completo por partido y temporada",
                "Multi-usuario con roles (manager y delegado)",
                "100% responsivo en móvil y escritorio",
              ].map((t) => (
                <CompareItem key={t}>{t}</CompareItem>
              ))}
            </CompareCol>
          </CompareGrid>
        </CompareSection>
      </div>
    </Section>
  );
}

const Section = styled.section`
  position: relative;
  padding: clamp(56px, 8vh, 96px) 0;
  background: var(--lp-bg);
  overflow: hidden;
  box-sizing: border-box;
  scroll-margin-top: 64px;
`;

const SectionHeader = styled.div`
  text-align: center;
  max-width: 700px;
  margin: 0 auto clamp(36px, 5vh, 56px);
`;

const SectionLead = styled.p`
  font-size: 17px;
  color: var(--lp-text-muted);
  line-height: 1.65;
  margin: 12px auto 0;
  max-width: 560px;
`;

const BenGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 24px;
  margin-bottom: clamp(32px, 4vh, 56px);

  @media (max-width: 900px) { grid-template-columns: 1fr; }
`;

const BenCard = styled.article`
  --ben-accent: ${({ $accent }) => $accent};
  background: var(--lp-surface);
  border: 1px solid var(--lp-border);
  border-radius: 22px;
  overflow: hidden;
  transition: border-color 200ms ease, transform 200ms ease;

  .landing-scope[data-theme="dark"] & {
    --ben-accent: ${({ $darkAccent }) => $darkAccent};
  }

  &:hover {
    border-color: var(--ben-accent);
    transform: translateY(-3px);
  }
`;

const BenCardTop = styled.div`
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  padding: 24px;
  background: rgba(28, 176, 246, 0.08);
  border-bottom: 1px solid var(--lp-border);

  .ben-icon {
    color: var(--ben-accent);
  }
`;

const BigStat = styled.div`
  display: flex;
  flex-direction: column;

  .stat-num {
    font-size: 46px;
    font-weight: 900;
    color: var(--lp-text);
    line-height: 1;
    letter-spacing: -0.04em;
  }
  .stat-label {
    font-size: 12px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--lp-text-muted);
    margin-top: 6px;
  }
`;

const BenCardBody = styled.div`
  padding: 24px;

  .ben-title { font-size: 20px; font-weight: 800; color: var(--lp-text); margin: 0 0 8px; }
  .ben-text { font-size: 14px; color: var(--lp-text-muted); line-height: 1.6; margin: 0 0 18px; }
`;

const BulletList = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;

  li {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
    font-weight: 600;
    color: var(--lp-text-muted);
  }

  .bullet-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--ben-accent);
    flex-shrink: 0;
  }
`;

const CompareSection = styled.div``;

const CompareTitle = styled.h3`
  font-size: 22px;
  font-weight: 800;
  color: var(--lp-text);
  text-align: center;
  margin: 0 0 24px;
`;

const CompareDivider = styled.div`
  width: 1px;
  background: var(--lp-border);
`;

const CompareGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  background: var(--lp-surface);
  border: 1px solid var(--lp-border);
  border-radius: 20px;
  overflow: hidden;

  @media (max-width: 700px) {
    grid-template-columns: 1fr;
    ${CompareDivider} { display: none; }
  }
`;

const CompareCol = styled.div`
  padding: 24px 28px;
  background: ${({ $bad }) => ($bad ? "rgba(220, 38, 38, 0.04)" : "rgba(22, 163, 74, 0.04)")};
`;

const ColHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 800;
  color: var(--lp-text);
  margin-bottom: 14px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--lp-border);

  .bad-icon { color: #dc2626; font-size: 20px; }
  .good-icon { color: #16a34a; font-size: 20px; }
`;

const CompareItem = styled.div`
  padding: 10px 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--lp-text);
  border-bottom: 1px solid var(--lp-border);
  &:last-child { border-bottom: none; }
`;
