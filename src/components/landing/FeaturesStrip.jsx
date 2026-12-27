import React, { useState } from "react";
import styled from "styled-components";
import {
  RiCalendarCheckLine,
  RiCheckLine,
  RiFlashlightLine,
  RiLineChartLine,
  RiTeamLine,
  RiTrophyLine,
} from "react-icons/ri";
import { landingCopy } from "../../views/landing/copy";

const ICONS = {
  trophy: RiTrophyLine,
  team: RiTeamLine,
  calendar: RiCalendarCheckLine,
  chart: RiLineChartLine,
};

const FEATURE_DETAILS = {
  trophy: { color: "#b45309", darkColor: "#fbbf24", preview: ["Liguilla", "Torneo doble", "Repechaje automático", "Cuadro visual"] },
  team: { color: "#0369a1", darkColor: "#38bdf8", preview: ["Plantillas ilimitadas", "Control de dorsales", "Foto de jugador", "Transferencias"] },
  calendar: { color: "#15803d", darkColor: "#4ade80", preview: ["Cédulas imprimibles", "Resultados en línea", "Historial de partidos", "Árbitros asignados"] },
  chart: { color: "#be185d", darkColor: "#f472b6", preview: ["Tabla en tiempo real", "Goleadores", "Tarjetas", "Exportar PDF"] },
};

export default function FeaturesStrip() {
  const { features } = landingCopy;
  const [hovered, setHovered] = useState(null);

  return (
    <Section id="producto">
      <BgGlow aria-hidden="true" />

      <div className="lp-container" style={{ position: "relative", zIndex: 1 }}>
        <SectionHeader>
          <h2 className="lp-h2">{features.title}</h2>
          <SectionLead>
            Cada herramienta está diseñada para que organices tu liga de fútbol con precisión, sin hojas de cálculo dispersas.
          </SectionLead>
        </SectionHeader>

        <FeatGrid>
          {features.items.map((item, i) => {
            const detail = FEATURE_DETAILS[item.icon];
            const FeatureIcon = ICONS[item.icon];
            const isHovered = hovered === i;
            return (
              <FeatCard
                key={item.title}
                $accent={detail.color}
                $darkAccent={detail.darkColor}
                onMouseEnter={() => setHovered(i)}
                onMouseLeave={() => setHovered(null)}
              >
                <CardGlow className={`feat-glow${isHovered ? " show" : ""}`} aria-hidden="true" />

                <IconWrap aria-hidden="true">
                  <FeatureIcon size={26} />
                </IconWrap>

                <CardTitle>{item.title}</CardTitle>
                <CardText>{item.text}</CardText>

                <DetailList>
                  {detail.preview.map((d) => (
                    <li key={d}>
                      <CheckIcon aria-hidden="true">
                        <RiCheckLine size={15} />
                      </CheckIcon>
                      {d}
                    </li>
                  ))}
                </DetailList>

                <CardFooter>
                  Disponible desde tu panel
                </CardFooter>
              </FeatCard>
            );
          })}
        </FeatGrid>

        <InfoBanner>
          <RiFlashlightLine className="ib-icon" aria-hidden="true" />
          <span className="ib-text">
            Todas las herramientas de gestión deportiva reunidas en un solo flujo de trabajo
          </span>
        </InfoBanner>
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

const BgGlow = styled.div`
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 800px;
  height: 360px;
  background: radial-gradient(ellipse, rgba(28, 176, 246, 0.06) 0%, transparent 70%);
  pointer-events: none;
`;

const SectionHeader = styled.div`
  text-align: center;
  max-width: 700px;
  margin: 0 auto clamp(36px, 5vh, 60px);
`;

const SectionLead = styled.p`
  font-size: 17px;
  color: var(--lp-text-muted);
  line-height: 1.65;
  margin: 12px auto 0;
  max-width: 560px;
`;

const FeatGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 20px;

  @media (max-width: 1100px) { grid-template-columns: repeat(2, 1fr); }
  @media (max-width: 560px) { grid-template-columns: 1fr; }
`;

const FeatCard = styled.article`
  --feat-accent: ${({ $accent }) => $accent};
  position: relative;
  display: flex;
  flex-direction: column;
  background: var(--lp-surface);
  border: 1px solid var(--lp-border);
  border-radius: 20px;
  padding: 28px 24px;
  overflow: hidden;
  transition: border-color 200ms ease, box-shadow 200ms ease, transform 200ms ease;

  .landing-scope[data-theme="dark"] & {
    --feat-accent: ${({ $darkAccent }) => $darkAccent};
  }

  &:hover {
    border-color: var(--feat-accent);
    box-shadow: 0 18px 40px -18px rgba(0, 0, 0, 0.35);
    transform: translateY(-3px);
  }
`;

const CardGlow = styled.div`
  position: absolute;
  inset: 0;
  background: var(--feat-accent);
  opacity: 0;
  transition: opacity 250ms ease;
  pointer-events: none;
  &.show { opacity: 0.05; }
`;

const IconWrap = styled.div`
  width: 52px;
  height: 52px;
  border-radius: 14px;
  background: rgba(28, 176, 246, 0.1);
  border: 1px solid var(--lp-border);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--feat-accent);
  margin-bottom: 18px;
`;

const CardTitle = styled.h3`
  font-size: 19px;
  font-weight: 800;
  color: var(--lp-text);
  margin: 0 0 8px;
`;

const CardText = styled.p`
  font-size: 14px;
  color: var(--lp-text-muted);
  line-height: 1.6;
  margin: 0 0 20px;
`;

const DetailList = styled.ul`
  list-style: none;
  margin: 0 0 20px;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;

  li {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--lp-text-muted);
  }
`;

const CheckIcon = styled.span`
  display: inline-flex;
  color: var(--feat-accent);
  flex-shrink: 0;
`;

const CardFooter = styled.div`
  font-size: 12px;
  font-weight: 700;
  color: var(--feat-accent);
  margin-top: auto;
  padding-top: 16px;
  border-top: 1px solid var(--lp-border);
`;

const InfoBanner = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin: clamp(28px, 4vh, 48px) auto 0;
  padding: 16px 24px;
  background: var(--lp-surface);
  border: 1px solid var(--lp-border);
  border-radius: 14px;
  max-width: 640px;

  .ib-icon {
    font-size: 20px;
    color: var(--lp-primary);
    flex-shrink: 0;
  }
  .ib-text {
    font-size: 14px;
    font-weight: 600;
    color: var(--lp-text-muted);
    text-align: center;
  }
`;
