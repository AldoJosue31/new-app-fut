"use client";

import dynamic from "next/dynamic";
import React, { useEffect, useMemo } from "react";
import styled from "styled-components";
import "./landing/tokens.css";
import { useThemeStore } from "../store/ThemeStore";

import LandingHeader from "../components/landing/LandingHeader";
import HeroSection from "../components/landing/HeroSection";
import FeaturesStrip from "../components/landing/FeaturesStrip";
import HowItWorks from "../components/landing/HowItWorks";
import BenefitsSection from "../components/landing/BenefitsSection";
import LeagueWorkflowsSection from "../components/landing/LeagueWorkflowsSection";
import PricingSection from "../components/landing/PricingSection";
import FAQSection from "../components/landing/FAQSection";
import FinalCTA from "../components/landing/FinalCTA";
import LandingFooter from "../components/landing/LandingFooter";

const TeamCardPreview = dynamic(
  () => import("../components/organismos/equipos/TeamCard").then((m) => m.TeamCard),
  { ssr: true },
);

const LiveAppPreview = () => {
  const mockTeam = {
    id: "demo-1",
    name: "Equipo Demo Norte",
    color: "#1CB0F6",
    logo_url: null,
    delegate_name: "Delegado de ejemplo",
    status: "Activo",
    players: new Array(12).fill({}),
  };

  return (
    <PreviewWrapper id="preview">
      <div className="lp-container">
        <h2 className="lp-h2" style={{ textAlign: "center" }}>
          Así se ve tu liga por dentro
        </h2>
        <p className="lp-lead" style={{ textAlign: "center", margin: "0 auto 16px" }}>
          La misma interfaz clara y práctica que usarás con tus equipos y delegados cada jornada.
        </p>
        <DemoNoticeWrap>
          <span className="demo-notice">Ejemplo ilustrativo · Datos ficticios</span>
        </DemoNoticeWrap>

        <AppWindow>
          <div className="window-header" aria-hidden="true">
            <span className="dot close" />
            <span className="dot min" />
            <span className="dot max" />
          </div>
          <div className="window-body">
            <TeamCardPreview
              team={mockTeam}
              onView={() => {}}
              onDelete={() => {}}
              onEdit={() => {}}
            />
          </div>
        </AppWindow>
      </div>
    </PreviewWrapper>
  );
};

export default function Landing({ initialMetrics = null }) {
  const { theme, themeStyle } = useThemeStore();

  const landingVars = useMemo(
    () => ({
      "--lp-primary": themeStyle.primary,
      "--lp-bg": themeStyle.bgtotal,
      "--lp-surface": themeStyle.bgcards,
      "--lp-text": themeStyle.text,
      "--lp-text-muted": themeStyle.colorSubtitle,
      "--lp-border": themeStyle.bg4,
      "--lp-shadow":
        theme === "dark"
          ? "0 24px 48px -12px rgba(0,0,0,0.5)"
          : "0 24px 48px -12px rgba(15, 23, 42, 0.12)",
    }),
    [theme, themeStyle],
  );

  useEffect(() => {
    const prev = document.body.style.background;
    document.body.style.background = landingVars["--lp-bg"];
    return () => {
      document.body.style.background = prev;
    };
  }, [landingVars]);

  return (
    <div className="landing-scope" data-theme={theme} style={landingVars}>
      <a href="#main-content" className="lp-skip-link">
        Saltar al contenido principal
      </a>

      <LandingHeader />

      <main id="main-content">
        <HeroSection initialMetrics={initialMetrics} />
        <div className="lp-below-fold"><FeaturesStrip /></div>
        <div className="lp-below-fold"><HowItWorks /></div>
        <div className="lp-below-fold"><LiveAppPreview /></div>
        <div className="lp-below-fold"><BenefitsSection /></div>
        <div className="lp-below-fold"><LeagueWorkflowsSection /></div>
        <div className="lp-below-fold"><PricingSection /></div>
        <div className="lp-below-fold"><FAQSection /></div>
        <div className="lp-below-fold"><FinalCTA initialMetrics={initialMetrics} /></div>
      </main>

      <div className="lp-below-fold"><LandingFooter initialMetrics={initialMetrics} /></div>
    </div>
  );
}

const PreviewWrapper = styled.section`
  padding: clamp(56px, 8vh, 96px) 0;
  background: var(--lp-surface);
  box-sizing: border-box;
  scroll-margin-top: 64px;
`;

const DemoNoticeWrap = styled.div`
  display: flex;
  justify-content: center;
  margin: 0 auto 28px;

  .demo-notice {
    display: inline-block;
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
  }
`;

const AppWindow = styled.div`
  max-width: 500px;
  margin: 0 auto;
  background: var(--lp-surface);
  border-radius: 16px;
  box-shadow: var(--lp-shadow);
  border: 1px solid var(--lp-border);
  overflow: hidden;

  .window-header {
    background: var(--lp-bg);
    padding: 12px 16px;
    display: flex;
    gap: 8px;
    border-bottom: 1px solid var(--lp-border);

    .dot {
      width: 11px;
      height: 11px;
      border-radius: 50%;
      &.close { background: #ff5f56; }
      &.min { background: #ffbd2e; }
      &.max { background: #27c93f; }
    }
  }

  .window-body {
    padding: clamp(16px, 4vw, 30px);
    display: flex;
    justify-content: center;
    background: var(--lp-bg);
    min-height: 310px;
  }
`;
