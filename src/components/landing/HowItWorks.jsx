import React, { useState } from "react";
import styled from "styled-components";
import { RiCalendarCheckLine, RiGroupLine, RiSettings3Line } from "react-icons/ri";
import { APP_NAME } from "../../lib/brand.js";
import { landingCopy } from "../../views/landing/copy";

const STEP_ICONS = [RiSettings3Line, RiGroupLine, RiCalendarCheckLine];

const STEP_DETAILS = [
  [
    "Define el nombre y logo de tu liga",
    "Elige el formato del torneo",
    "Establece reglas de puntuación",
    "Configura categorías y divisiones",
  ],
  [
    "Agrega equipos con su color y delegado",
    "Registra jugadores con foto y datos",
    "Asigna dorsales y plantillas",
    "Revisa cambios y documentación desde el panel",
  ],
  [
    "Genera el rol de juegos y jornadas",
    "Comparte el enlace público con tu liga",
    "Actualiza resultados y tabla de posiciones",
    "Exporta tablas y cédulas arbitrales",
  ],
];

export default function HowItWorks() {
  const { howItWorks } = landingCopy;
  const [activeStep, setActiveStep] = useState(0);
  const activeStepData = howItWorks.steps[activeStep];
  const ActiveIcon = STEP_ICONS[activeStep];

  return (
    <Section id="como-funciona">
      <GridBg aria-hidden="true" />

      <div className="lp-container" style={{ position: "relative", zIndex: 1 }}>
        <Header>
          <h2 className="lp-h2">{howItWorks.title}</h2>
          <p className="lp-lead" style={{ margin: "0 auto" }}>
            Sin curva de aprendizaje. Configura tu primera jornada y publica la tabla en pocos pasos.
          </p>
        </Header>

        <GridContainer>
          <StepList>
            <ProgressTrack aria-hidden="true">
              <ProgressFill
                style={{ transform: `scaleY(${(activeStep + 1) / howItWorks.steps.length})` }}
              />
            </ProgressTrack>

            {howItWorks.steps.map((s, i) => {
              const Icon = STEP_ICONS[i];
              const isActive = activeStep === i;
              return (
                <StepButton
                  key={s.n}
                  type="button"
                  onClick={() => setActiveStep(i)}
                  aria-pressed={isActive}
                  $active={isActive}
                >
                  {isActive && <ActiveBar aria-hidden="true" />}
                  <span className="step-num">{s.n}</span>
                  <span className="step-body">
                    <span className="step-title-row">
                      <Icon size={18} aria-hidden="true" className="step-icon" />
                      <span className="step-title">{s.title}</span>
                    </span>
                    <span className="step-text">{s.text}</span>
                  </span>
                </StepButton>
              );
            })}
          </StepList>

          <DetailCol>
            <DetailCard>
              <div className="detail-header">
                <span className="detail-num">{activeStepData.n}</span>
                <div>
                  <div className="detail-title-row">
                    <ActiveIcon size={20} aria-hidden="true" />
                    <h3>{activeStepData.title}</h3>
                  </div>
                  <p>{activeStepData.text}</p>
                </div>
              </div>

              <div className="detail-list">
                {STEP_DETAILS[activeStep].map((detail, i) => (
                  <div key={detail} className="detail-item">
                    <span className="detail-badge">{i + 1}</span>
                    {detail}
                  </div>
                ))}
              </div>

              <div className="detail-footer">
                <span className="app-label">{APP_NAME}</span>
                <span className="ready-pill">Paso {activeStepData.n} listo</span>
              </div>
            </DetailCard>

            <NavControls>
              <NavBtn
                type="button"
                onClick={() => setActiveStep(Math.max(0, activeStep - 1))}
                disabled={activeStep === 0}
              >
                ← Anterior
              </NavBtn>
              <Dots role="tablist" aria-label="Pasos del proceso">
                {howItWorks.steps.map((step, i) => (
                  <Dot
                    key={step.n}
                    type="button"
                    role="tab"
                    aria-selected={i === activeStep}
                    aria-label={`Ir al paso ${i + 1}`}
                    $active={i === activeStep}
                    onClick={() => setActiveStep(i)}
                  />
                ))}
              </Dots>
              <NavBtn
                type="button"
                onClick={() => setActiveStep(Math.min(howItWorks.steps.length - 1, activeStep + 1))}
                disabled={activeStep === howItWorks.steps.length - 1}
              >
                Siguiente →
              </NavBtn>
            </NavControls>
          </DetailCol>
        </GridContainer>
      </div>
    </Section>
  );
}

const Section = styled.section`
  position: relative;
  background: var(--lp-surface);
  padding: clamp(56px, 8vh, 96px) 0;
  overflow: hidden;
  box-sizing: border-box;
  scroll-margin-top: 64px;
`;

const GridBg = styled.div`
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(var(--lp-border) 1px, transparent 1px),
    linear-gradient(90deg, var(--lp-border) 1px, transparent 1px);
  background-size: 64px 64px;
  opacity: 0.2;
  pointer-events: none;
`;

const Header = styled.div`
  text-align: center;
  max-width: 672px;
  margin: 0 auto clamp(32px, 5vh, 56px);
`;

const GridContainer = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 44px;
  align-items: start;

  @media (max-width: 900px) {
    grid-template-columns: 1fr;
    gap: 32px;
  }
`;

const StepList = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-left: 20px;
`;

const ProgressTrack = styled.div`
  position: absolute;
  left: 0;
  top: 20px;
  bottom: 20px;
  width: 2px;
  border-radius: 9999px;
  background: var(--lp-border);
`;

const ProgressFill = styled.div`
  width: 100%;
  height: 100%;
  border-radius: 9999px;
  background: var(--lp-primary);
  transform-origin: top;
  transition: transform 350ms ease-out;
`;

const StepButton = styled.button`
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 16px;
  text-align: left;
  width: 100%;
  border-radius: 16px;
  padding: 22px;
  border: 1px solid ${({ $active }) => ($active ? "var(--lp-primary)" : "var(--lp-border)")};
  background: var(--lp-bg);
  cursor: pointer;
  font-family: inherit;
  transition: border-color 200ms ease, box-shadow 200ms ease;
  box-shadow: ${({ $active }) => ($active ? "0 10px 24px -14px rgba(28, 176, 246, 0.5)" : "none")};

  &:focus-visible {
    outline: 3px solid var(--lp-primary);
    outline-offset: 2px;
  }

  .step-num {
    font-weight: 900;
    font-size: 28px;
    line-height: 1;
    min-width: 42px;
    color: ${({ $active }) => ($active ? "var(--lp-text)" : "var(--lp-text-muted)")};
    font-variant-numeric: tabular-nums;
  }

  .step-body {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .step-title-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .step-icon {
    color: ${({ $active }) => ($active ? "var(--lp-primary)" : "var(--lp-text-muted)")};
  }

  .step-title {
    font-weight: 700;
    font-size: 16px;
    color: var(--lp-text);
  }

  .step-text {
    font-size: 14px;
    line-height: 1.5;
    color: var(--lp-text-muted);
  }
`;

const ActiveBar = styled.span`
  position: absolute;
  left: 0;
  top: 20%;
  bottom: 20%;
  width: 4px;
  border-radius: 9999px;
  background: var(--lp-primary);
`;

const DetailCol = styled.div`
  display: flex;
  flex-direction: column;
  gap: 18px;
`;

const DetailCard = styled.div`
  border-radius: 16px;
  overflow: hidden;
  border: 1px solid var(--lp-border);
  background: var(--lp-bg);
  box-shadow: var(--lp-shadow);

  .detail-header {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 22px 24px;
    border-bottom: 1px solid var(--lp-border);
  }

  .detail-num {
    font-weight: 900;
    font-size: 42px;
    line-height: 1;
    color: var(--lp-primary);
    font-variant-numeric: tabular-nums;
  }

  .detail-title-row {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--lp-text);
    h3 { margin: 0; font-size: 18px; font-weight: 700; }
  }

  p {
    margin: 4px 0 0;
    font-size: 14px;
    color: var(--lp-text-muted);
  }

  .detail-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 20px 24px;
  }

  .detail-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 12px;
    border: 1px solid var(--lp-border);
    background: var(--lp-surface);
    font-size: 14px;
    font-weight: 600;
    color: var(--lp-text);
  }

  .detail-badge {
    width: 24px;
    height: 24px;
    border-radius: 8px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: 800;
    background: rgba(28, 176, 246, 0.14);
    color: var(--lp-text);
  }

  .detail-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 24px;
    border-top: 1px solid var(--lp-border);
    font-size: 13px;
    font-weight: 600;
    color: var(--lp-text-muted);
  }

  .ready-pill {
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(34, 197, 94, 0.14);
    color: #15803d;
    font-weight: 700;
    font-size: 12px;
  }

  .landing-scope[data-theme="dark"] & .ready-pill {
    color: #86efac;
    background: rgba(34, 197, 94, 0.22);
  }
`;

const NavControls = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
`;

const NavBtn = styled.button`
  padding: 10px 18px;
  border-radius: 12px;
  border: 1px solid var(--lp-border);
  background: var(--lp-bg);
  color: var(--lp-text);
  font-family: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 3px solid var(--lp-primary);
    outline-offset: 2px;
  }
`;

const Dots = styled.div`
  display: flex;
  gap: 8px;
`;

const Dot = styled.button`
  width: 28px;
  height: 10px;
  border-radius: 999px;
  border: none;
  cursor: pointer;
  background: ${({ $active }) => ($active ? "var(--lp-primary)" : "var(--lp-border)")};
  transform: scaleX(${({ $active }) => ($active ? 1 : 0.4)});
  transition: transform 200ms ease, background-color 200ms ease;

  &:focus-visible {
    outline: 2px solid var(--lp-primary);
    outline-offset: 2px;
  }
`;
