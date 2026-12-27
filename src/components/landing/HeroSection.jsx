import Link from "next/link";
import React, { useState } from "react";
import styled from "styled-components";
import { RiArrowRightLine, RiFootballLine, RiPlayFill, RiTrophyLine } from "react-icons/ri";
import { APP_NAME } from "../../lib/brand.js";
import { landingCopy } from "../../views/landing/copy";
import HeroStandingsPreview from "./HeroStandingsPreview.jsx";
import { InlineStatus } from "../atomos/InlineStatus";

const STANDINGS = [
  { id: "1", nombre: "Deportivo Sur", pj: 12, pts: 34, gf: 28, gc: 10, g: 11, e: 1, p: 0, dg: 18, tendencia: "same", color: "#1CB0F6" },
  { id: "2", nombre: "Real Centro", pj: 12, pts: 31, gf: 22, gc: 11, g: 10, e: 1, p: 1, dg: 11, tendencia: "up", color: "#FF6B6B" },
  { id: "3", nombre: "Atlético FC", pj: 12, pts: 28, gf: 19, gc: 12, g: 9, e: 1, p: 2, dg: 7, tendencia: "down", color: "#D97706" },
  { id: "4", nombre: "Club Unión", pj: 12, pts: 20, gf: 14, gc: 16, g: 6, e: 2, p: 4, dg: -2, tendencia: "same", color: "#94a3b8" },
];

const tableConfig = {
  ascensos: 1,
  zonaLiguilla: true,
  clasificados: 3,
};

const SCORERS = [
  { initials: "MG", name: "M. Gómez", team: "Deportivo Sur", goals: 14, color: "#0284C7", darkColor: "#38bdf8" },
  { initials: "CR", name: "C. Ramírez", team: "Real Centro", goals: 11, color: "#DC2626", darkColor: "#f87171" },
  { initials: "AS", name: "A. Silva", team: "Atlético FC", goals: 9, color: "#B45309", darkColor: "#fbbf24" },
];

const TABS = ["Tabla", "Goleadores"];

export default function HeroSection({ initialMetrics = null }) {
  const { hero } = landingCopy;
  const [activeTab, setActiveTab] = useState(0);
  const hasRealMetrics =
    initialMetrics &&
    Object.values(initialMetrics).some((value) => Number.isFinite(value) && value > 0);

  return (
    <HeroWrapper id="top">
      <GlowOrb aria-hidden="true" />
      <GlowOrbSecondary aria-hidden="true" />

      <div className="lp-container">
        <HeroGrid>
          <LeftColumn className="lp-reveal is-visible">
            <h1 className="lp-h1">
              {hero.titleLine1} <br />
              <AccentText>{hero.titleAccent}</AccentText>
            </h1>

            <p className="lp-lead">{hero.subtitle}</p>

            <ButtonGroup>
              <Link href="/login" className="lp-btn lp-btn-primary" id="hero-cta-primary">
                {hero.ctaPrimary} <RiArrowRightLine aria-hidden="true" />
              </Link>
              <Link href="/login" className="lp-btn lp-btn-ghost" id="hero-cta-secondary">
                <RiPlayFill aria-hidden="true" /> {hero.ctaSecondary}
              </Link>
            </ButtonGroup>

            {hasRealMetrics && (
              <StatsGroup>
                {hero.stats.map((s) => (
                  <StatItem key={s.key}>
                    <span className="stat-value">
                      {Number(initialMetrics[s.key] || 0).toLocaleString("es-MX")}
                    </span>
                    <span className="stat-label">{s.label}</span>
                  </StatItem>
                ))}
              </StatsGroup>
            )}
          </LeftColumn>

          <RightColumn>
            <VisualContainer>
              <AppWindow>
                <div className="win-bar">
                  <span className="dot c" aria-hidden="true" />
                  <span className="dot m" aria-hidden="true" />
                  <span className="dot x" aria-hidden="true" />
                  <span className="win-title">{APP_NAME} · Liga Municipal 2026</span>
                </div>

                <TabRow role="tablist" aria-label="Vista previa de competencia">
                  {TABS.map((tab, i) => (
                    <TabBtn
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === i}
                      $active={activeTab === i}
                      onClick={() => setActiveTab(i)}
                      id={`hero-tab-${tab.toLowerCase()}`}
                    >
                      {i === 0 ? <RiTrophyLine aria-hidden="true" /> : <RiFootballLine aria-hidden="true" />}
                      {tab}
                    </TabBtn>
                  ))}
                </TabRow>

                <TabContent $noPadding={activeTab === 0}>
                  {activeTab === 0 ? (
                    <HeroStandingsPreview standings={STANDINGS} config={tableConfig} />
                  ) : (
                    <ScorersList>
                      {SCORERS.map((scorer, i) => (
                        <ScorerRow key={scorer.name} $isFirst={i === 0}>
                          <RankBadge $rank={i + 1}>{i + 1}</RankBadge>
                          <Avatar $color={scorer.color} $darkColor={scorer.darkColor} aria-hidden="true">{scorer.initials}</Avatar>
                          <ScorerInfo>
                            <span className="name">{scorer.name}</span>
                            <span className="team">{scorer.team}</span>
                          </ScorerInfo>
                          <GoalCount>
                            <span className="num">{scorer.goals}</span>
                            <RiFootballLine className="icon" aria-hidden="true" />
                          </GoalCount>
                        </ScorerRow>
                      ))}
                    </ScorersList>
                  )}
                </TabContent>
              </AppWindow>

              <div className="hero-status-wrapper">
                <InlineStatus
                  message="Vista previa de tabla y goleo"
                  type="info"
                />
              </div>
            </VisualContainer>
          </RightColumn>
        </HeroGrid>
      </div>
    </HeroWrapper>
  );
}

const HeroWrapper = styled.section`
  position: relative;
  min-height: 92vh;
  padding: clamp(104px, 13vh, 140px) 0 clamp(48px, 8vh, 84px);
  overflow: hidden;
  background: var(--lp-bg);
  display: flex;
  align-items: center;
  box-sizing: border-box;

  .hero-status-wrapper {
    display: flex;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .hero-status-wrapper > div {
    position: relative !important;
    min-width: 0 !important;
    width: fit-content;
    max-width: 100%;
    padding: 12px 16px !important;
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.14) !important;
  }
`;

const GlowOrb = styled.div`
  position: absolute;
  top: -140px;
  right: -80px;
  width: 640px;
  height: 640px;
  background: radial-gradient(circle, rgba(28, 176, 246, 0.15) 0%, transparent 70%);
  border-radius: 50%;
  pointer-events: none;
  z-index: 0;
`;

const GlowOrbSecondary = styled.div`
  position: absolute;
  bottom: -120px;
  left: -120px;
  width: 480px;
  height: 480px;
  background: radial-gradient(circle, rgba(99, 102, 241, 0.1) 0%, transparent 70%);
  border-radius: 50%;
  pointer-events: none;
  z-index: 0;
`;

const HeroGrid = styled.div`
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: 1fr 1.08fr;
  gap: 56px;
  align-items: center;

  @media (max-width: 1024px) {
    grid-template-columns: 1fr;
    gap: 40px;
    text-align: center;
  }
`;

const LeftColumn = styled.div`
  display: flex;
  flex-direction: column;

  .lp-h1 {
    font-size: clamp(32px, 5.2vw, 66px);
    font-weight: 900;
    line-height: 1.08;
    color: var(--lp-text);
    margin: 12px 0 22px;
    letter-spacing: -0.03em;
  }

  .lp-lead {
    font-size: 17px;
    color: var(--lp-text-muted);
    max-width: 520px;
    line-height: 1.65;
    margin: 0 0 32px;
  }

  @media (max-width: 1024px) {
    align-items: center;
    .lp-lead { max-width: 600px; }
  }
`;

const AccentText = styled.span`
  color: var(--lp-text);
  text-decoration: underline;
  text-decoration-color: var(--lp-primary);
  text-decoration-thickness: 5px;
  text-underline-offset: 6px;
`;

const ButtonGroup = styled.div`
  display: flex;
  gap: 14px;
  margin-bottom: 40px;
  flex-wrap: wrap;

  @media (max-width: 480px) {
    width: 100%;
    flex-direction: column;
  }
`;

const StatsGroup = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 20px;
  padding-top: 28px;
  border-top: 1px solid var(--lp-border);
  width: 100%;

  @media (max-width: 480px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 18px 14px;
    padding-top: 22px;
  }
`;

const StatItem = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  text-align: center;

  .stat-value {
    font-size: clamp(22px, 2.8vw, 30px);
    font-weight: 900;
    color: var(--lp-text);
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }

  .stat-label {
    font-size: 12px;
    font-weight: 600;
    color: var(--lp-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }
`;

const RightColumn = styled.div`
  display: flex;
  justify-content: center;
  align-items: center;
  width: 100%;
`;

const VisualContainer = styled.div`
  position: relative;
  width: 100%;
  max-width: 620px;
  margin: 0 auto;
`;

const AppWindow = styled.div`
  position: relative;
  z-index: 2;
  background: var(--lp-surface);
  border: 1px solid var(--lp-border);
  border-radius: 20px;
  box-shadow: 0 24px 52px -18px rgba(0, 0, 0, 0.25);
  overflow: hidden;

  .win-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 13px 16px;
    background: var(--lp-bg);
    border-bottom: 1px solid var(--lp-border);

    .dot {
      width: 11px;
      height: 11px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .dot.c { background: #ff5f56; }
    .dot.m { background: #ffbd2e; }
    .dot.x { background: #27c93f; }

    .win-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--lp-text-muted);
      margin-left: 8px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
`;

const TabRow = styled.div`
  display: flex;
  gap: 6px;
  padding: 10px 14px 0;
  border-bottom: 1px solid var(--lp-border);
  background: var(--lp-bg);
`;

const TabBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border: none;
  border-radius: 10px 10px 0 0;
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  background: ${({ $active }) => ($active ? "var(--lp-surface)" : "transparent")};
  color: ${({ $active }) => ($active ? "var(--lp-text)" : "var(--lp-text-muted)")};
  border-bottom: ${({ $active }) => ($active ? "3px solid var(--lp-primary)" : "3px solid transparent")};

  &:focus-visible {
    outline: 2px solid var(--lp-primary);
    outline-offset: -2px;
  }
`;

const TabContent = styled.div`
  padding: ${({ $noPadding }) => ($noPadding ? "0" : "16px")};
  background: var(--lp-surface);
  min-height: 196px;
`;

const ScorersList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const ScorerRow = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: ${({ $isFirst }) => ($isFirst ? "rgba(28, 176, 246, 0.08)" : "var(--lp-bg)")};
  border: 1px solid ${({ $isFirst }) => ($isFirst ? "rgba(28, 176, 246, 0.35)" : "var(--lp-border)")};
`;

const RankBadge = styled.span`
  font-size: 13px;
  font-weight: 900;
  color: ${({ $rank }) =>
    $rank === 1 ? "#b45309" : $rank === 2 ? "#475569" : "#9a3412"};
  width: 20px;
  text-align: center;

  .landing-scope[data-theme="dark"] & {
    color: ${({ $rank }) =>
      $rank === 1 ? "#fbbf24" : $rank === 2 ? "#cbd5e1" : "#fdba74"};
  }
`;

const Avatar = styled.div`
  width: 38px;
  height: 38px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  font-size: 13px;
  background: ${({ $color }) => `${$color}1f`};
  color: ${({ $color }) => $color};
  border: 2px solid ${({ $color }) => `${$color}44`};
  flex-shrink: 0;

  .landing-scope[data-theme="dark"] & {
    color: ${({ $darkColor }) => $darkColor};
    background: ${({ $darkColor }) => `${$darkColor}24`};
    border-color: ${({ $darkColor }) => `${$darkColor}55`};
  }
`;

const ScorerInfo = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  text-align: left;
  .name { font-weight: 700; font-size: 14px; color: var(--lp-text); }
  .team { font-size: 12px; color: var(--lp-text-muted); }
`;

const GoalCount = styled.div`
  display: flex;
  align-items: center;
  gap: 5px;
  .num { font-weight: 900; font-size: 18px; color: var(--lp-text); font-variant-numeric: tabular-nums; }
  .icon { font-size: 16px; color: var(--lp-text-muted); }
`;
