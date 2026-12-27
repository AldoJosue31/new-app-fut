import Link from "next/link";
import React from "react";
import styled from "styled-components";
import { RiCheckLine, RiCloudLine, RiShieldCheckLine, RiSmartphoneLine } from "react-icons/ri";
import { landingCopy } from "../../views/landing/copy";

const FEATURES_CHECKLIST = [
  "Sin tarjeta de crédito para empezar",
  "Rol de juegos y jornadas organizadas",
  "Cédulas arbitrales listas para imprimir",
  "Soporte en español",
  "Tabla de posiciones y goleo en línea",
  "Exportación de datos desde tu panel",
];

const CAPABILITY_TILES = [
  { title: "Fútbol 7, rápido y 11", label: "Formatos soportados" },
  { title: "Rol de juegos", label: "Calendario y jornadas" },
  { title: "Cédulas arbitrales", label: "Registro y exportación" },
  { title: "Liguilla y repechaje", label: "Tablas y cuadro" },
];

export default function FinalCTA({ initialMetrics = null }) {
  const { finalCta } = landingCopy;
  const hasRealMetrics =
    initialMetrics &&
    Object.values(initialMetrics).some((value) => Number.isFinite(value) && value > 0);

  return (
    <Section>
      <div className="lp-container" style={{ position: "relative", zIndex: 1, width: "100%" }}>
        <CTACard>
          <CardBody>
            <CTALeft>
              <h2 className="cta-title">{finalCta.title}</h2>
              <p className="cta-subtitle">{finalCta.subtitle}</p>

              <ChecklistGrid>
                {FEATURES_CHECKLIST.map((f) => (
                  <CheckItem key={f}>
                    <CheckMark aria-hidden="true">
                      <RiCheckLine size={13} />
                    </CheckMark>
                    {f}
                  </CheckItem>
                ))}
              </ChecklistGrid>

              <CTABtns>
                <Link href="/login" className="lp-btn lp-btn-primary" id="final-cta-primary">
                  {finalCta.ctaPrimary} →
                </Link>
                <a href="#planes" className="lp-btn lp-btn-ghost" id="final-cta-secondary">
                  {finalCta.ctaSecondary}
                </a>
              </CTABtns>

              <TrustLine>
                <TrustBadge><RiShieldCheckLine aria-hidden="true" /> Seguro</TrustBadge>
                <TrustBadge><RiCloudLine aria-hidden="true" /> En la nube</TrustBadge>
                <TrustBadge><RiSmartphoneLine aria-hidden="true" /> Móvil y escritorio</TrustBadge>
              </TrustLine>
            </CTALeft>

            <CTARight>
              <StatsPanel>
                {hasRealMetrics
                  ? landingCopy.hero.stats.map((s) => (
                      <StatBig key={s.key}>
                        <span className="sb-num">
                          {Number(initialMetrics[s.key] || 0).toLocaleString("es-MX")}
                        </span>
                        <span className="sb-label">{s.label}</span>
                      </StatBig>
                    ))
                  : CAPABILITY_TILES.map((tile) => (
                      <StatBig key={tile.title}>
                        <span className="sb-title">{tile.title}</span>
                        <span className="sb-label">{tile.label}</span>
                      </StatBig>
                    ))}
              </StatsPanel>
            </CTARight>
          </CardBody>
        </CTACard>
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
`;

const CTACard = styled.div`
  position: relative;
  border-radius: 24px;
  background: var(--lp-surface);
  border: 1px solid var(--lp-border);
  overflow: hidden;
  box-shadow: var(--lp-shadow);
`;

const CardBody = styled.div`
  display: grid;
  grid-template-columns: 1.2fr 1fr;

  @media (max-width: 900px) { grid-template-columns: 1fr; }
`;

const CTALeft = styled.div`
  padding: 48px 44px;
  border-right: 1px solid var(--lp-border);

  .cta-title {
    font-size: clamp(28px, 3.8vw, 44px);
    font-weight: 900;
    color: var(--lp-text);
    margin: 0 0 14px;
    line-height: 1.08;
    letter-spacing: -0.02em;
  }
  .cta-subtitle {
    font-size: 16px;
    color: var(--lp-text-muted);
    margin: 0 0 28px;
    line-height: 1.6;
  }

  @media (max-width: 900px) {
    padding: 32px 24px;
    border-right: none;
    border-bottom: 1px solid var(--lp-border);
  }
`;

const ChecklistGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px 20px;
  margin-bottom: 28px;

  @media (max-width: 560px) { grid-template-columns: 1fr; }
`;

const CheckItem = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 14px;
  font-weight: 600;
  color: var(--lp-text-muted);
`;

const CheckMark = styled.span`
  color: #15803d;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: rgba(22, 163, 74, 0.14);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  .landing-scope[data-theme="dark"] & {
    color: #86efac;
    background: rgba(22, 163, 74, 0.22);
  }
`;

const CTABtns = styled.div`
  display: flex;
  gap: 14px;
  margin-bottom: 24px;
  flex-wrap: wrap;
`;

const TrustLine = styled.div`
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
`;

const TrustBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--lp-text-muted);
  background: var(--lp-bg);
  border: 1px solid var(--lp-border);
  padding: 6px 12px;
  border-radius: 999px;
`;

const CTARight = styled.div`
  padding: 48px 36px;
  display: flex;
  align-items: center;

  @media (max-width: 900px) { padding: 28px 24px; }
`;

const StatsPanel = styled.div`
  width: 100%;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;

  @media (max-width: 480px) { grid-template-columns: 1fr; }
`;

const StatBig = styled.div`
  display: flex;
  flex-direction: column;
  padding: 20px;
  background: var(--lp-bg);
  border: 1px solid var(--lp-border);
  border-radius: 16px;

  .sb-num {
    font-size: 28px;
    font-weight: 900;
    color: var(--lp-text);
    font-variant-numeric: tabular-nums;
  }
  .sb-title {
    font-size: 16px;
    font-weight: 800;
    color: var(--lp-text);
  }
  .sb-label {
    font-size: 12px;
    font-weight: 600;
    color: var(--lp-text-muted);
    margin-top: 4px;
  }
`;
