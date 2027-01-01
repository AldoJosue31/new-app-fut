import Link from "next/link";
import styled from "styled-components";
import { RiArrowDownSLine, RiArrowRightLine, RiMailLine } from "react-icons/ri";
import { PUBLIC_CONTACT_EMAIL } from "../../lib/brand.js";
import { landingCopy } from "../../views/landing/copy";
import { FAQ_ITEMS } from "./faqData.js";

export default function FAQSection() {
  return (
    <Section id="faq" aria-labelledby="faq-heading">
      <Layout className="lp-container">
        <Introduction>
          <h2 className="lp-h2" id="faq-heading">{landingCopy.faq.title}</h2>
          <p className="lp-lead">Resolvemos las dudas más comunes antes de activar tu liga.</p>
        </Introduction>

        <Questions>
          {FAQ_ITEMS.map((item, index) => (
            <details name="landing-faq" key={item.q} open={index === 0}>
              <summary id={`faq-trigger-${index}`}>
                {item.q}
                <RiArrowDownSLine size={22} aria-hidden="true" />
              </summary>
              <p id={`faq-panel-${index}`}>{item.a}</p>
            </details>
          ))}
        </Questions>

        <Help>
          <div>
            <h3>¿Sigues con dudas?</h3>
            <p>Indícanos el tamaño de tu liga y resolvemos tus preguntas antes de activarla.</p>
            <a href="#solicitar-acceso">
              Solicitar acceso <RiArrowRightLine size={18} aria-hidden="true" />
            </a>
            {PUBLIC_CONTACT_EMAIL && (
              <a href={`mailto:${PUBLIC_CONTACT_EMAIL}`}>
                <RiMailLine size={18} aria-hidden="true" /> Escríbenos por correo
              </a>
            )}
          </div>
          <div>
            <h3>¿Ya tienes cuenta?</h3>
            <p>Si ya eres manager o delegado registrado, ingresa directo a tu panel.</p>
            <Link href="/login">
              Iniciar sesión <RiArrowRightLine size={18} aria-hidden="true" />
            </Link>
          </div>
        </Help>
      </Layout>
    </Section>
  );
}

const Section = styled.section`
  padding-block: var(--lp-section-space);
  background: var(--lp-surface);
`;

const Layout = styled.div`
  display: grid;
  gap: 28px clamp(48px, 7vw, 112px);
  align-items: start;

  @media (min-width: 850px) {
    grid-template-columns: 0.8fr 1.2fr;
    grid-template-rows: auto 1fr;
  }
`;

const Introduction = styled.div`
  .lp-lead { max-width: 38ch; }
`;

const Questions = styled.div`
  border-top: 1px solid var(--lp-border);

  @media (min-width: 850px) {
    grid-column: 2;
    grid-row: 1 / 3;
  }

  details { border-bottom: 1px solid var(--lp-border); }

  summary {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    padding-block: 21px;
    cursor: pointer;
    list-style: none;
    font-size: clamp(15px, 1.3vw, 18px);
    font-weight: 600;
    line-height: 1.5;
  }

  summary::-webkit-details-marker { display: none; }
  summary svg { flex: none; color: var(--lp-accent); }
  details[open] summary { color: var(--lp-accent); }
  details[open] svg { transform: rotate(180deg); }

  @media (hover: hover) and (pointer: fine) {
    summary:hover { color: var(--lp-accent); }
  }

  @media (prefers-reduced-motion: no-preference) {
    summary:not(:focus-visible) svg { transition: transform 180ms var(--lp-ease); }
    summary:active:not(:focus-visible) svg { scale: 0.97; }
  }

  p {
    max-width: 68ch;
    margin: -6px 0 22px;
    padding-right: 24px;
    font-size: 15px;
    color: var(--lp-text-muted);
    line-height: 1.7;
  }

  details[open] p {
    @media (prefers-reduced-motion: no-preference) {
      animation: lp-tab-in 170ms var(--lp-ease) both;
    }
  }
`;

const Help = styled.div`
  display: grid;
  gap: 18px;
  max-width: 38ch;
  color: var(--lp-text-muted);
  font-size: 15px;

  div { display: grid; justify-items: start; }
  h3 { margin: 0 0 6px; color: var(--lp-text); font-size: 18px; font-weight: 600; }
  p { margin: 0; }

  a {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    min-height: 44px;
    color: var(--lp-accent);
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 4px;
  }
`;
