import Link from "next/link";
import React, { useState } from "react";
import {
  RiCheckboxCircleLine,
  RiLeafLine,
  RiShieldStarLine,
  RiSparklingLine,
  RiTrophyLine,
  RiVipCrownLine,
} from "react-icons/ri";
import { landingCopy } from "../../views/landing/copy";

const PLAN_ICONS = {
  leaf: RiLeafLine,
  star: RiSparklingLine,
  shield: RiShieldStarLine,
  trophy: RiTrophyLine,
  crown: RiVipCrownLine,
};

const formatPrice = (amount) =>
  new Intl.NumberFormat("es-MX", { maximumFractionDigits: 0 }).format(amount);

export default function PricingSection() {
  const { pricing } = landingCopy;
  const [cycle, setCycle] = useState("monthly");

  return (
    <section
      id="planes"
      className="lp-pricing-section"
    >
      <div className="lp-container" style={{ position: "relative", zIndex: 1 }}>
        <div className="lp-pricing-header">
          <h2 className="lp-h2">{pricing.title}</h2>
          <p className="lp-lead" style={{ margin: "0 auto" }}>
            {pricing.subtitle}
          </p>
        </div>

        <div className="lp-cycle-toggle" role="tablist" aria-label="Ciclo de facturación">
          {Object.values(pricing.cycles).map((c) => (
            <button
              type="button"
              role="tab"
              aria-selected={cycle === c.key}
              key={c.key}
              onClick={() => setCycle(c.key)}
              className={`lp-cycle-btn ${cycle === c.key ? "active" : ""}`}
            >
              <span className="lp-cycle-label">{c.label}</span>
              <span className="lp-cycle-note">{c.note}</span>
            </button>
          ))}
        </div>

        <div className="lp-plans-grid">
          {pricing.plans.map((plan) => {
            const price = plan.prices[cycle];
            const PlanIcon = PLAN_ICONS[plan.icon] || RiShieldStarLine;
            return (
              <article
                key={plan.id}
                className={`lp-plan-card ${plan.highlight ? "highlight" : ""}`}
              >
                {plan.highlight && (
                  <div className="lp-plan-badge">MÁS ELEGIDO</div>
                )}

                <div className="lp-plan-header">
                  <div className="lp-plan-shield" aria-hidden="true">
                    <PlanIcon size={22} />
                  </div>
                  <div>
                    <h3 className="lp-plan-name">{plan.name}</h3>
                    <div className="lp-plan-divisions">{plan.divisions}</div>
                  </div>
                </div>

                <div className="lp-plan-price">
                  <div className="lp-plan-amount">
                    <span className="lp-plan-currency">$</span>
                    <span className="lp-plan-num">{formatPrice(price.amount)}</span>
                    <span className="lp-plan-mxn">{pricing.currency}</span>
                  </div>
                  <div className="lp-plan-period">
                    {cycle === "monthly" && "por mes"}
                    {cycle === "semester" && "cada 6 meses"}
                    {cycle === "annual" && "por año"}
                  </div>
                  {price.save && (
                    <div className="lp-plan-savings">
                      <RiLeafLine size={14} aria-hidden="true" />
                      {pricing.savingLabel} ${formatPrice(price.save)} {pricing.currency} · {price.percent}
                    </div>
                  )}
                </div>

                {plan.features && (
                  <ul className="lp-plan-features">
                    {plan.features.map((feat) => (
                      <li key={feat}>
                        <RiCheckboxCircleLine size={16} className="lp-feat-icon" aria-hidden="true" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                )}

                <Link
                  href="/login"
                  className={`lp-btn ${plan.highlight ? "lp-btn-primary" : "lp-btn-ghost"}`}
                  style={{ width: "100%", marginTop: "auto" }}
                >
                  {pricing.ctaLabel}
                </Link>
              </article>
            );
          })}
        </div>

        <p className="lp-pricing-fineprint">{pricing.finePrint}</p>
      </div>

      <style>{`
        .landing-scope .lp-pricing-section {
          padding: clamp(56px, 8vh, 96px) 0;
          background: var(--lp-bg);
          position: relative;
          overflow: hidden;
          box-sizing: border-box;
          scroll-margin-top: 64px;
        }
        .landing-scope .lp-pricing-header {
          text-align: center;
          max-width: 780px;
          margin: 0 auto 32px;
        }
        .landing-scope .lp-cycle-toggle {
          display: flex;
          width: fit-content;
          max-width: 100%;
          background: var(--lp-surface);
          border: 1px solid var(--lp-border);
          border-radius: 999px;
          padding: 6px;
          margin: 0 auto 40px;
          gap: 4px;
        }
        .landing-scope .lp-cycle-btn {
          padding: 10px 22px;
          background: transparent;
          color: var(--lp-text-muted);
          border: none;
          border-radius: 999px;
          cursor: pointer;
          font-family: inherit;
          font-size: 14px;
          min-width: 130px;
          transition: background-color 180ms ease, color 180ms ease;
        }
        .landing-scope .lp-cycle-btn:hover {
          color: var(--lp-text);
        }
        .landing-scope .lp-cycle-btn:focus-visible {
          outline: 3px solid var(--lp-primary);
          outline-offset: 2px;
        }
        .landing-scope .lp-cycle-btn.active {
          background: var(--lp-primary);
          color: #071a26;
        }
        .landing-scope .lp-cycle-label {
          font-weight: 700;
          display: block;
        }
        .landing-scope .lp-cycle-note {
          font-size: 12px;
          display: block;
          margin-top: 2px;
          opacity: 0.9;
        }
        .landing-scope .lp-plans-grid {
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          gap: 16px;
          margin: 0 auto;
        }
        .landing-scope .lp-plan-card {
          display: flex;
          flex-direction: column;
          background: var(--lp-surface);
          border: 1px solid var(--lp-border);
          border-radius: 20px;
          padding: 24px 18px;
          gap: 16px;
          position: relative;
          transition: transform 180ms ease, border-color 180ms ease, box-shadow 180ms ease;
        }
        .landing-scope .lp-plan-card:hover {
          transform: translateY(-3px);
          border-color: var(--lp-primary);
          box-shadow: var(--lp-shadow);
        }
        .landing-scope .lp-plan-card.highlight {
          border: 2px solid var(--lp-primary);
          box-shadow: var(--lp-shadow);
          transform: translateY(-6px);
        }
        .landing-scope .lp-plan-badge {
          position: absolute;
          top: -12px;
          left: 50%;
          transform: translateX(-50%);
          background: var(--lp-primary);
          color: #071a26;
          font-size: 11px;
          font-weight: 900;
          padding: 4px 12px;
          border-radius: 999px;
          letter-spacing: 0.06em;
          white-space: nowrap;
        }
        .landing-scope .lp-plan-header {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .landing-scope .lp-plan-shield {
          width: 42px;
          height: 42px;
          border-radius: 12px;
          background: rgba(28, 176, 246, 0.14);
          color: var(--lp-text);
          display: flex;
          justify-content: center;
          align-items: center;
          flex-shrink: 0;
        }
        .landing-scope .lp-plan-name {
          margin: 0;
          font-size: 13px;
          font-weight: 800;
          color: var(--lp-text);
          letter-spacing: 0.06em;
        }
        .landing-scope .lp-plan-divisions {
          font-size: 12px;
          color: var(--lp-text-muted);
          margin-top: 2px;
        }
        .landing-scope .lp-plan-price {
          padding: 12px 0;
          border-top: 1px solid var(--lp-border);
          border-bottom: 1px solid var(--lp-border);
          min-height: 98px;
          display: flex;
          flex-direction: column;
          justify-content: center;
        }
        .landing-scope .lp-plan-amount {
          display: flex;
          align-items: flex-start;
          gap: 3px;
          color: var(--lp-text);
        }
        .landing-scope .lp-plan-currency {
          font-size: 18px;
          margin-top: 6px;
          font-weight: 700;
          color: var(--lp-text-muted);
        }
        .landing-scope .lp-plan-num {
          font-size: 32px;
          font-weight: 900;
          line-height: 1;
          letter-spacing: -0.02em;
          font-variant-numeric: tabular-nums;
        }
        .landing-scope .lp-plan-mxn {
          font-size: 11px;
          color: var(--lp-text-muted);
          margin-top: 8px;
          margin-left: 3px;
          font-weight: 700;
        }
        .landing-scope .lp-plan-period {
          font-size: 12px;
          color: var(--lp-text-muted);
          margin-top: 4px;
        }
        .landing-scope .lp-plan-savings {
          margin-top: 8px;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-size: 11px;
          font-weight: 700;
          color: #15803d;
          background: rgba(22, 163, 74, 0.12);
          padding: 4px 10px;
          border-radius: 999px;
          width: fit-content;
        }
        .landing-scope[data-theme="dark"] .lp-plan-savings {
          color: #86efac;
          background: rgba(22, 163, 74, 0.22);
        }
        .landing-scope .lp-plan-features {
          list-style: none;
          padding: 0;
          margin: 0 0 8px;
          display: flex;
          flex-direction: column;
          gap: 8px;
          flex-grow: 1;
        }
        .landing-scope .lp-plan-features li {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          font-size: 13px;
          color: var(--lp-text-muted);
          line-height: 1.4;
        }
        .landing-scope .lp-feat-icon {
          color: #15803d;
          flex-shrink: 0;
          margin-top: 2px;
        }
        .landing-scope[data-theme="dark"] .lp-feat-icon {
          color: #86efac;
        }
        .landing-scope .lp-pricing-fineprint {
          text-align: center;
          margin-top: 32px;
          font-size: 13px;
          color: var(--lp-text-muted);
        }
        @media (max-width: 1200px) {
          .landing-scope .lp-plans-grid { grid-template-columns: repeat(3, 1fr); max-width: 920px; }
        }
        @media (max-width: 800px) {
          .landing-scope .lp-plans-grid { grid-template-columns: repeat(2, 1fr); max-width: 700px; }
        }
        @media (max-width: 560px) {
          .landing-scope .lp-cycle-toggle {
            display: grid;
            width: 100%;
            border-radius: 18px;
          }
          .landing-scope .lp-cycle-btn {
            min-width: 0;
            width: 100%;
            border-radius: 12px;
          }
          .landing-scope .lp-plans-grid { grid-template-columns: 1fr; max-width: 400px; }
          .landing-scope .lp-plan-card.highlight { transform: none; }
        }
      `}</style>
    </section>
  );
}
