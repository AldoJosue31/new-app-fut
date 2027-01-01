import { RiArrowRightLine, RiPlayCircleLine } from "react-icons/ri";
import styled from "styled-components";
import { landingCopy } from "../../views/landing/copy";
import HeroStandingsPreview from "./HeroStandingsPreview.jsx";

export default function HeroSection({ initialMetrics }) {
  const { hero } = landingCopy;
  const stats = hero.stats.filter(({ key }) => Number.isFinite(initialMetrics?.[key]));

  return (
    <Hero id="top">
      <div className="lp-container">
        <Intro className="lp-reveal">
          {hero.eyebrow && <Eyebrow>{hero.eyebrow}</Eyebrow>}
          <h1>{hero.titleLine1} <span>{hero.titleAccent}</span></h1>
          <p className="lp-lead">{hero.subtitle}</p>
          <Actions>
            <a href="#solicitar-acceso" className="lp-btn lp-btn-primary" id="hero-cta-primary">
              {hero.ctaPrimary}
              <RiArrowRightLine aria-hidden="true" />
            </a>
            <a href="#preview" className="lp-btn lp-btn-ghost" id="hero-cta-secondary">
              <RiPlayCircleLine aria-hidden="true" />
              {hero.ctaSecondary}
            </a>
          </Actions>
        </Intro>

        <HeroStandingsPreview />

        {stats.some(({ key }) => initialMetrics[key] > 0) && (
          <Stats aria-label="Actividad en Bracket Unity">
            {stats.map(({ key, label }) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>{initialMetrics[key].toLocaleString("es-MX")}</dd>
              </div>
            ))}
          </Stats>
        )}
      </div>
    </Hero>
  );
}

const Hero = styled.section`
  position: relative;
  isolation: isolate;
  overflow: clip;
  display: flex;
  align-items: center;
  min-height: calc(100vh - var(--lp-header-height));
  min-height: calc(100svh - var(--lp-header-height));
  padding-block: clamp(36px, 5vw, 72px);
  background: linear-gradient(110deg, var(--lp-surface) 8%, var(--lp-bg) 68%, var(--lp-tint));

  .lp-container {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.06fr);
    column-gap: clamp(32px, 5vw, 84px);
    align-items: center;
  }
  @media (min-width: 901px) {
    .lp-container > :first-child:nth-last-child(2) {
      grid-row: 1 / span 2;
      align-self: center;
    }
  }

  @media (max-width: 900px) {
    .lp-container {
      grid-template-columns: minmax(0, 1fr);
      max-width: 610px;
      gap: 36px;
    }
  }

  @media (max-width: 500px) {
    padding-block: 34px 42px;
    .lp-container { gap: 30px; }
  }
`;

const Eyebrow = styled.p`
  margin: 0 0 14px;
  font-size: clamp(13px, 1.05vw, 14px);
  font-weight: 600;
  line-height: 1.4;
  color: var(--lp-accent);
  letter-spacing: -0.01em;

  @media (max-width: 900px) {
    margin-bottom: 10px;
  }
`;

const Intro = styled.div`
  align-self: end;
  grid-column: 1;

  h1 {
    margin: 0;
    font-size: clamp(40px, 4.9vw, 68px);
    font-weight: 700;
    letter-spacing: -0.035em;
    line-height: 1.06;
    text-wrap: balance;
  }

  h1 span {
    display: block;
    color: inherit;
  }

  .lp-lead {
    margin-top: 22px;
    max-width: 52ch;
    font-size: clamp(16px, 1.25vw, 18px);
    text-wrap: balance;
  }

  @media (max-width: 900px) {
    text-align: center;
    h1 { font-size: clamp(34px, 10vw, 62px); }
    .lp-lead { margin: 18px auto 0; }
  }

  @media (max-width: 370px) {
    h1 { font-size: 9.8vw; }
    .lp-lead { font-size: 15px; }
  }
`;

const Actions = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 28px;

  @media (max-width: 900px) {
    margin-top: 24px;
    justify-content: center;
  }
  @media (max-width: 480px), (min-width: 901px) and (max-width: 1010px) {
    gap: 8px;
    .lp-btn { padding: 11px 14px; font-size: 14px; gap: 6px; min-height: 46px; }
  }
  @media (max-width: 380px) {
    .lp-btn { padding-inline: 11px; font-size: 13px; }
  }
`;

const Stats = styled.dl`
  grid-column: 1;
  align-self: start;
  display: flex;
  justify-content: space-between;
  gap: 10px;
  max-width: 530px;
  margin: clamp(26px, 3vw, 44px) 0 0;
  padding-top: 24px;
  border-top: 1px solid var(--lp-border);

  div { display: flex; flex-direction: column-reverse; justify-content: flex-end; gap: 3px; }
  dt { color: var(--lp-text-muted); font-size: clamp(12px, 1vw, 14px); }
  dd {
    margin: 0;
    font-size: clamp(22px, 2vw, 28px);
    font-weight: 700;
    letter-spacing: -0.025em;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
  }

  @media (max-width: 900px) {
    margin: 6px auto 0;
    width: 100%;
    text-align: center;
  }
  @media (max-width: 480px) {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
    dt { line-height: 1.4; }
    dd { font-size: clamp(18px, 5.4vw, 24px); }
  }
`;
