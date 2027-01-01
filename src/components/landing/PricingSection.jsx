import { useRef } from "react";
import { RiArrowRightLine, RiCheckLine, RiWhatsappLine } from "react-icons/ri";
import styled from "styled-components";
import {
  buildAccessRequestMessage,
  buildWhatsAppUrl,
  PUBLIC_WHATSAPP_NUMBER,
} from "../../lib/brand.js";
import { landingCopy } from "../../views/landing/copy";

const { pricing } = landingCopy;
const cycles = Object.values(pricing.cycles);
const priceFormatter = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 0 });

export default function PricingSection({
  selectedPlanId = "profesional",
  onSelectPlan,
  selectedCycle = "monthly",
  onSelectCycle,
}) {
  const cycleRefs = useRef([]);
  const planRefs = useRef([]);
  const selectedPlanIndex = Math.max(
    0,
    pricing.plans.findIndex((plan) => plan.id === selectedPlanId),
  );
  const activePlan = pricing.plans[selectedPlanIndex];
  const activeCycleIndex = Math.max(
    0,
    cycles.findIndex((cycle) => cycle.key === selectedCycle),
  );
  const activeCycle = cycles[activeCycleIndex];
  const activePrice = activePlan.prices[activeCycle.key];
  const requestMessage = buildAccessRequestMessage({
    divisions: activePlan.divisions,
    planName: activePlan.name,
    cycleLabel: activeCycle.label,
  });
  const whatsappUrl = buildWhatsAppUrl(requestMessage, PUBLIC_WHATSAPP_NUMBER);

  function handleCycleKeyDown(event, index) {
    const next = {
      ArrowRight: (index + 1) % cycles.length,
      ArrowLeft: (index + cycles.length - 1) % cycles.length,
      Home: 0,
      End: cycles.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onSelectCycle?.(cycles[next].key);
    cycleRefs.current[next]?.focus();
  }

  function handleDivisionKeyDown(event, index) {
    const next = {
      ArrowRight: (index + 1) % pricing.plans.length,
      ArrowLeft: (index + pricing.plans.length - 1) % pricing.plans.length,
      Home: 0,
      End: pricing.plans.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onSelectPlan?.(pricing.plans[next].id);
    planRefs.current[next]?.focus();
  }

  return (
    <Section id="planes" aria-labelledby="pricing-heading">
      <div className="lp-container">
        <Header>
          <div>
            <h2 className="lp-h2" id="pricing-heading">{pricing.title}</h2>
            <p className="lp-lead">{pricing.subtitle}</p>
          </div>
          <CycleTabs role="tablist" aria-label="Ciclo de facturación" style={{ "--cycle": activeCycleIndex }}>
            {cycles.map(({ key, label }, index) => (
              <button
                key={key}
                type="button"
                role="tab"
                ref={(element) => { cycleRefs.current[index] = element; }}
                id={`billing-${key}`}
                aria-selected={activeCycle.key === key}
                aria-controls="pricing-plans"
                tabIndex={activeCycle.key === key ? 0 : -1}
                onClick={() => onSelectCycle?.(key)}
                onKeyDown={(event) => handleCycleKeyDown(event, index)}
              >
                {label}
              </button>
            ))}
          </CycleTabs>
        </Header>

        <DivisionPicker role="tablist" aria-label="Número de divisiones de tu liga">
          {pricing.plans.map((plan, index) => {
            const isSelected = plan.id === activePlan.id;
            return (
              <button
                key={plan.id}
                type="button"
                role="tab"
                ref={(element) => { planRefs.current[index] = element; }}
                id={`division-tab-${plan.id}`}
                aria-selected={isSelected}
                aria-controls="pricing-selected-plan"
                tabIndex={isSelected ? 0 : -1}
                onClick={() => onSelectPlan?.(plan.id)}
                onKeyDown={(event) => handleDivisionKeyDown(event, index)}
              >
                <strong>{plan.divisions}</strong>
                <span>{plan.name}</span>
              </button>
            );
          })}
        </DivisionPicker>

        <div role="tabpanel" id="pricing-plans" aria-labelledby={`billing-${activeCycle.key}`}>
          <FeaturedPlan
            id="pricing-selected-plan"
            role="tabpanel"
            aria-labelledby={`division-tab-${activePlan.id}`}
          >
            <FeaturedContent key={`${activePlan.id}-${activeCycle.key}`}>
            <div className="plan-summary">
              <p className="plan-divisions">{activePlan.divisions}</p>
              <h3>{activePlan.name}</h3>
              <p className="amount">
                <strong>$<span>{priceFormatter.format(activePrice.amount)}</span></strong>
                {pricing.currency}
              </p>
              <p className="cycle-note">{activeCycle.note}</p>
              {activePrice.save && (
                <p className="saving">
                  {pricing.savingLabel} ${priceFormatter.format(activePrice.save)} {pricing.currency} · {activePrice.percent}
                </p>
              )}
              {whatsappUrl ? (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="lp-btn lp-btn-primary"
                  aria-label={`${pricing.ctaLabel} ${activePlan.name} por WhatsApp`}
                >
                  <RiWhatsappLine aria-hidden="true" />
                  {pricing.ctaLabel}
                </a>
              ) : (
                <a
                  href="#solicitar-acceso"
                  className="lp-btn lp-btn-primary"
                  aria-label={`${pricing.ctaLabel} ${activePlan.name}`}
                >
                  {pricing.ctaLabel}
                  <RiArrowRightLine aria-hidden="true" />
                </a>
              )}
            </div>

            <div className="plan-features">
              <h4>Incluido en el plan {activePlan.name}</h4>
              <ul>
                {activePlan.features.map((feature) => (
                  <li key={feature}>
                    <RiCheckLine size={18} aria-hidden="true" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>
            </FeaturedContent>
          </FeaturedPlan>

          <ComparisonStrip aria-label="Comparativa rápida de precios por división">
            {pricing.plans.map((plan) => {
              const price = plan.prices[activeCycle.key];
              const isSelected = plan.id === activePlan.id;
              return (
                <article
                  key={plan.id}
                  data-selected={isSelected ? "true" : undefined}
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelectPlan?.(plan.id)}
                  >
                    <span className="tier-name">{plan.name}</span>
                    <span className="tier-divisions">{plan.divisions}</span>
                    <strong className="tier-price">
                      ${priceFormatter.format(price.amount)} <small>{pricing.currency}</small>
                    </strong>
                    {price.save && (
                      <span className="tier-saving">
                        {pricing.savingLabel} ${priceFormatter.format(price.save)} {pricing.currency} · {price.percent}
                      </span>
                    )}
                  </button>
                </article>
              );
            })}
          </ComparisonStrip>
        </div>

        <FinePrint>{pricing.finePrint}</FinePrint>
      </div>
    </Section>
  );
}

const Section = styled.section`
  padding-block: var(--lp-section-space);
  background: var(--lp-bg);
`;

const Header = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 24px;
  margin-bottom: clamp(22px, 3vw, 32px);

  @media (max-width: 960px) {
    flex-direction: column;
    align-items: flex-start;
  }
`;

const CycleTabs = styled.div`
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  flex: none;
  width: min(100%, 380px);
  padding: 4px;
  background: var(--lp-surface);
  border: 1px solid var(--lp-border);
  border-radius: 14px;

  &::before {
    content: "";
    position: absolute;
    inset-block: 4px;
    left: 4px;
    width: calc((100% - 8px) / 3);
    border-radius: 10px;
    background: var(--lp-primary);
    transform: translateX(calc(var(--cycle) * 100%));
    transition: transform 190ms var(--lp-ease);
    pointer-events: none;
  }

  button {
    position: relative;
    z-index: 1;
    min-height: 44px;
    border: 0;
    border-radius: 10px;
    font: inherit;
    font-size: clamp(12px, 3.4vw, 14px);
    line-height: 1.4;
    font-weight: 600;
    color: var(--lp-text-muted);
    background: transparent;
    cursor: pointer;
    transition: color 150ms ease, transform 140ms var(--lp-ease);
  }

  button[aria-selected="true"] {
    color: #071a26;
  }

  @media (hover: hover) and (pointer: fine) {
    button[aria-selected="false"]:hover { color: var(--lp-accent); }
  }

  @media (prefers-reduced-motion: no-preference) {
    button:active:not(:focus-visible) { transform: scale(0.97); }
  }
`;

const DivisionPicker = styled.div`
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 18px;

  button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-height: 60px;
    padding: 10px 8px;
    border-radius: 12px;
    border: 1px solid var(--lp-border);
    background: var(--lp-surface);
    color: var(--lp-text-muted);
    text-align: center;
    transition: border-color 150ms ease, background-color 150ms ease, color 150ms ease;
  }

  strong { font-size: 13px; color: var(--lp-text); line-height: 1.3; }
  span { font-size: 11px; font-weight: 600; letter-spacing: 0.03em; }

  button[aria-selected="true"] {
    background: var(--lp-tint);
    border-color: var(--lp-accent);
    color: var(--lp-accent);
  }
  button[aria-selected="true"] strong { color: var(--lp-accent); }

  @media (hover: hover) and (pointer: fine) {
    button[aria-selected="false"]:hover { border-color: var(--lp-accent); }
  }

  @media (max-width: 780px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    button:last-child { grid-column: 1 / -1; }
  }
`;

const FeaturedPlan = styled.div`
  padding: clamp(22px, 3.4vw, 38px);
  border-radius: 18px;
  border: 1px solid var(--lp-accent);
  background: var(--lp-surface);
  box-shadow: var(--lp-shadow);

  .plan-summary {
    display: grid;
    justify-items: start;
    gap: 8px;
  }

  .plan-divisions {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--lp-accent);
  }

  h3 {
    margin: 0;
    font-size: clamp(22px, 2.2vw, 28px);
    font-weight: 700;
    letter-spacing: 0.01em;
    color: var(--lp-text);
  }

  .amount {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 6px 0 0;
    font-size: 14px;
    font-weight: 600;
    color: var(--lp-text-muted);
  }

  .amount strong {
    font-size: clamp(34px, 3.4vw, 44px);
    line-height: 1.15;
    font-weight: 700;
    letter-spacing: -0.035em;
    color: var(--lp-text);
    font-variant-numeric: tabular-nums;
  }

  .cycle-note {
    margin: 0;
    font-size: 14px;
    color: var(--lp-text-muted);
  }

  .saving {
    margin: 2px 0 0;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--lp-tint);
    color: var(--lp-accent);
    font-size: 13px;
    font-weight: 600;
  }

  .lp-btn {
    margin-top: 10px;
    min-width: min(100%, 240px);
  }

  .plan-features h4 {
    margin: 0 0 14px;
    font-size: 15px;
    font-weight: 600;
    color: var(--lp-text);
  }

  ul {
    display: grid;
    gap: 12px;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    font-size: 15px;
    color: var(--lp-text);
  }

  li svg {
    flex: none;
    color: var(--lp-accent);
    margin-top: 3px;
  }

  @media (max-width: 780px) {
    .lp-btn { width: 100%; }
  }
`;

const FeaturedContent = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  gap: clamp(24px, 4vw, 56px);
  align-items: center;

  @media (prefers-reduced-motion: no-preference) {
    animation: lp-tab-in 170ms var(--lp-ease) both;
  }

  @media (max-width: 780px) {
    grid-template-columns: minmax(0, 1fr);
    gap: 22px;
  }
`;

const ComparisonStrip = styled.div`
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  margin-top: 16px;
  background: var(--lp-surface);
  border: 1px solid var(--lp-border);
  border-radius: 16px;
  overflow: clip;

  article + article {
    border-inline-start: 1px solid var(--lp-border);
  }

  article[data-selected="true"] {
    background: var(--lp-tint);
  }

  button {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    padding: 16px 14px;
    border: 0;
    background: transparent;
    text-align: left;
    font-variant-numeric: tabular-nums;
  }

  .tier-name {
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.03em;
    color: var(--lp-text);
  }
  .tier-divisions {
    font-size: 12px;
    color: var(--lp-text-muted);
  }
  .tier-price {
    margin-top: 6px;
    font-size: 18px;
    font-weight: 700;
    color: var(--lp-text);
    line-height: 1.25;
  }
  .tier-price small {
    font-size: 11px;
    font-weight: 600;
    color: var(--lp-text-muted);
  }
  .tier-saving {
    margin-top: 2px;
    font-size: 11px;
    font-weight: 600;
    color: var(--lp-accent);
  }

  article[data-selected="true"] .tier-name,
  article[data-selected="true"] .tier-price {
    color: var(--lp-accent);
  }

  @media (hover: hover) and (pointer: fine) {
    button:hover { background: var(--lp-bg); }
    article[data-selected="true"] button:hover { background: var(--lp-tint); }
  }

  @media (max-width: 980px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    article { border-inline-start: 0 !important; border-top: 1px solid var(--lp-border); }
    article:nth-child(-n + 2) { border-top: 0; }
    article:nth-child(even) { border-inline-start: 1px solid var(--lp-border) !important; }
    article:last-child { grid-column: 1 / -1; }
  }
`;

const FinePrint = styled.p`
  margin: 16px 0 0;
  text-align: center;
  font-size: 13px;
  color: var(--lp-text-muted);
`;
