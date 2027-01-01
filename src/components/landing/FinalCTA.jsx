import { useState } from "react";
import Link from "next/link";
import {
  RiArrowRightLine,
  RiCheckLine,
  RiFileCopyLine,
  RiMailLine,
  RiWhatsappLine,
} from "react-icons/ri";
import styled from "styled-components";
import {
  buildAccessRequestMessage,
  buildWhatsAppUrl,
  PUBLIC_CONTACT_EMAIL,
  PUBLIC_WHATSAPP_NUMBER,
} from "../../lib/brand.js";
import { landingCopy } from "../../views/landing/copy";

const { finalCta, pricing } = landingCopy;
const cycles = Object.values(pricing.cycles);

export default function FinalCTA({
  selectedPlanId = "profesional",
  onSelectPlan,
  selectedCycle = "monthly",
  onSelectCycle,
}) {
  const [leagueName, setLeagueName] = useState("");
  const [copyStatus, setCopyStatus] = useState("");

  const activePlan =
    pricing.plans.find((plan) => plan.id === selectedPlanId) || pricing.plans[0];
  const activeCycle = pricing.cycles[selectedCycle] || cycles[0];
  const requestMessage = buildAccessRequestMessage({
    divisions: activePlan.divisions,
    planName: activePlan.name,
    cycleLabel: activeCycle.label,
    leagueName,
  });
  const whatsappUrl = buildWhatsAppUrl(requestMessage, PUBLIC_WHATSAPP_NUMBER);
  const mailtoUrl = PUBLIC_CONTACT_EMAIL
    ? `mailto:${PUBLIC_CONTACT_EMAIL}?subject=${encodeURIComponent(`Solicitud de acceso · ${activePlan.name}`)}&body=${encodeURIComponent(requestMessage)}`
    : null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(requestMessage);
      setCopyStatus("Mensaje copiado al portapapeles.");
    } catch {
      setCopyStatus("No se pudo copiar automáticamente. Selecciona el texto y cópialo manualmente.");
    }
  }

  return (
    <Section id="solicitar-acceso" aria-labelledby="final-cta-heading">
      <div className="lp-container">
        <Intro>
          <h2 className="lp-h2" id="final-cta-heading">{finalCta.title}</h2>
          <p className="lp-lead">{finalCta.subtitle}</p>
          <LoginRow>
            <span>{finalCta.ctaLoginLabel}</span>
            <Link href="/login">
              {finalCta.ctaLoginAction}
              <RiArrowRightLine aria-hidden="true" />
            </Link>
          </LoginRow>
        </Intro>

        <RequestCard>
          <div className="fields">
            <label htmlFor="request-divisions">
              Divisiones
              <select
                id="request-divisions"
                value={activePlan.id}
                onChange={(event) => onSelectPlan?.(event.target.value)}
              >
                {pricing.plans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.divisions} ({plan.name})
                  </option>
                ))}
              </select>
            </label>

            <label htmlFor="request-cycle">
              Periodo
              <select
                id="request-cycle"
                value={activeCycle.key}
                onChange={(event) => onSelectCycle?.(event.target.value)}
              >
                {cycles.map((cycle) => (
                  <option key={cycle.key} value={cycle.key}>
                    {cycle.label}
                  </option>
                ))}
              </select>
            </label>

            <label htmlFor="request-league-name" className="full">
              Nombre de tu liga (opcional)
              <input
                id="request-league-name"
                type="text"
                maxLength={80}
                value={leagueName}
                onChange={(event) => {
                  setLeagueName(event.target.value);
                  if (copyStatus) setCopyStatus("");
                }}
                placeholder="Ej. Liga Municipal del Norte"
              />
            </label>
          </div>

          <label htmlFor="request-message-preview" className="preview-label">
            Mensaje prellenado
            <textarea
              id="request-message-preview"
              readOnly
              rows={3}
              value={requestMessage}
              onFocus={(event) => event.target.select()}
            />
          </label>

          <Actions>
            {whatsappUrl ? (
              <>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="lp-btn primary-action"
                  id="final-cta-primary"
                >
                  <RiWhatsappLine aria-hidden="true" />
                  {finalCta.ctaWhatsapp}
                </a>
                <button
                  type="button"
                  className="lp-btn secondary-action"
                  onClick={handleCopy}
                >
                  <RiFileCopyLine aria-hidden="true" />
                  Copiar mensaje
                </button>
              </>
            ) : (
              <button
                type="button"
                className="lp-btn primary-action"
                id="final-cta-primary"
                onClick={handleCopy}
              >
                <RiFileCopyLine aria-hidden="true" />
                {finalCta.ctaCopy}
              </button>
            )}

            {mailtoUrl && (
              <a href={mailtoUrl} className="lp-btn secondary-action">
                <RiMailLine aria-hidden="true" />
                {finalCta.ctaEmail}
              </a>
            )}
          </Actions>

          {copyStatus && (
            <p className="copy-feedback" role="status" aria-live="polite">
              <RiCheckLine aria-hidden="true" />
              {copyStatus}
            </p>
          )}
        </RequestCard>
      </div>
    </Section>
  );
}

const Section = styled.section`
  --lp-text: #f3f9ff;
  --lp-text-muted: #c3d9ee;
  --lp-accent: #89daff;
  background: #092944;
  color: var(--lp-text);
  padding-block: clamp(54px, 6.5vw, 94px);

  .lp-container {
    display: grid;
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
    align-items: start;
    gap: clamp(28px, 5vw, 72px);
  }

  @media (max-width: 960px) {
    .lp-container { grid-template-columns: minmax(0, 1fr); gap: 28px; }
  }
`;

const Intro = styled.div`
  .lp-lead { max-width: 46ch; }
`;

const LoginRow = styled.p`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  margin: 24px 0 0;
  font-size: 14px;
  color: var(--lp-text-muted);

  a {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 44px;
    color: var(--lp-accent);
    font-weight: 600;
    text-underline-offset: 3px;
  }
`;

const RequestCard = styled.div`
  display: grid;
  gap: 16px;
  padding: clamp(18px, 2.8vw, 28px);
  border-radius: 18px;
  background: rgb(255 255 255 / 7%);
  border: 1px solid rgb(137 218 255 / 26%);

  .fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  label {
    display: grid;
    gap: 6px;
    font-size: 13px;
    font-weight: 600;
    color: var(--lp-text);
  }

  .full { grid-column: 1 / -1; }

  select, input, textarea {
    width: 100%;
    min-width: 0;
    padding: 10px 12px;
    border-radius: 10px;
    border: 1px solid rgb(195 217 238 / 38%);
    background: #0d3556;
    color: #fff;
    font: inherit;
    font-size: 14px;
    font-weight: 400;
  }

  select, input { min-height: 44px; }
  textarea { resize: none; line-height: 1.5; }
  input::placeholder { color: #b2cde6; }

  .copy-feedback {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: #9de8c4;
  }

  @media (max-width: 560px) {
    .fields { grid-template-columns: minmax(0, 1fr); }
  }
`;

const Actions = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;

  .primary-action {
    background: #60cdff;
    color: #08233d;
  }

  .secondary-action {
    background: transparent;
    color: var(--lp-text);
    border-color: #6a8da9;
  }

  @media (hover: hover) and (pointer: fine) {
    .primary-action:hover { background: #8bdcff; }
    .secondary-action:hover { background: #163e5e; }
  }

  @media (max-width: 480px) {
    .lp-btn { width: 100%; }
  }
`;
