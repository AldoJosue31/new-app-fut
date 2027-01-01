"use client";

import { useEffect, useState } from "react";
import "./landing/tokens.css";
import { useThemeStore } from "../store/ThemeStore";
import LandingHeader from "../components/landing/LandingHeader";
import HeroSection from "../components/landing/HeroSection";
import FeaturesStrip from "../components/landing/FeaturesStrip";
import MatchdayDemoSection from "../components/landing/MatchdayDemoSection";
import BenefitsSection from "../components/landing/BenefitsSection";
import LeagueWorkflowsSection from "../components/landing/LeagueWorkflowsSection";
import PricingSection from "../components/landing/PricingSection";
import FAQSection from "../components/landing/FAQSection";
import FinalCTA from "../components/landing/FinalCTA";
import LandingFooter from "../components/landing/LandingFooter";

export default function Landing({ initialMetrics = null }) {
  const { theme, themeStyle } = useThemeStore();
  const [selectedPlanId, setSelectedPlanId] = useState("profesional");
  const [selectedCycle, setSelectedCycle] = useState("monthly");

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return undefined;
    }

    const sections = Array.from(
      document.querySelectorAll(".landing-scope main > section:not(#top)"),
    );
    const belowFold = sections.filter(
      (section) => section.getBoundingClientRect().top > window.innerHeight * 0.9,
    );
    if (belowFold.length === 0) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.setAttribute("data-reveal", "enter");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.04, rootMargin: "0px 0px -24px 0px" },
    );

    belowFold.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="landing-scope" data-theme={theme} style={{ "--lp-primary": themeStyle.primary }}>
      <a href="#main-content" className="lp-skip-link">
        Saltar al contenido principal
      </a>
      <LandingHeader />
      <main id="main-content">
        <HeroSection initialMetrics={initialMetrics} />
        <FeaturesStrip />
        <MatchdayDemoSection />
        <LeagueWorkflowsSection />
        <BenefitsSection />
        <PricingSection
          selectedPlanId={selectedPlanId}
          onSelectPlan={setSelectedPlanId}
          selectedCycle={selectedCycle}
          onSelectCycle={setSelectedCycle}
        />
        <FAQSection />
        <FinalCTA
          selectedPlanId={selectedPlanId}
          onSelectPlan={setSelectedPlanId}
          selectedCycle={selectedCycle}
          onSelectCycle={setSelectedCycle}
        />
      </main>
      <LandingFooter initialMetrics={initialMetrics} />
    </div>
  );
}
