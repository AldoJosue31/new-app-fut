import Link from "next/link";
import React, { useState } from "react";
import styled from "styled-components";
import {
  RiArrowDownSLine,
  RiBankCardLine,
  RiCalendarLine,
  RiGiftLine,
  RiGroupLine,
  RiLink,
  RiLockLine,
  RiMailLine,
  RiSmartphoneLine,
} from "react-icons/ri";
import { PUBLIC_CONTACT_EMAIL } from "../../lib/brand.js";
import { landingCopy } from "../../views/landing/copy";
import { FAQ_ITEMS } from "./faqData.js";

const FAQ_ICONS = {
  "credit-card": RiBankCardLine,
  gift: RiGiftLine,
  link: RiLink,
  group: RiGroupLine,
  lock: RiLockLine,
  phone: RiSmartphoneLine,
};

export default function FAQSection() {
  const [openIdx, setOpenIdx] = useState(0);

  return (
    <Section id="faq">
      <div className="lp-container">
        <SectionHeader>
          <h2 className="lp-h2">{landingCopy.faq.title}</h2>
          <SectionLead>
            Resolvemos las dudas más comunes antes de empezar a gestionar tu liga.
          </SectionLead>
        </SectionHeader>

        <FaqLayout>
          <FaqList>
            {FAQ_ITEMS.map((item, i) => {
              const isOpen = openIdx === i;
              const ItemIcon = FAQ_ICONS[item.icon] || RiLink;
              const buttonId = `faq-trigger-${i}`;
              const panelId = `faq-panel-${i}`;
              return (
                <FaqItem key={item.q} $open={isOpen}>
                  <FaqBtn
                    id={buttonId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenIdx(isOpen ? -1 : i)}
                    $open={isOpen}
                  >
                    <FaqIcon aria-hidden="true">
                      <ItemIcon size={20} />
                    </FaqIcon>
                    <span className="q-text">{item.q}</span>
                    <FaqChevron $open={isOpen} aria-hidden="true">
                      <RiArrowDownSLine size={20} />
                    </FaqChevron>
                  </FaqBtn>

                  <FaqAnswer
                    id={panelId}
                    role="region"
                    aria-labelledby={buttonId}
                    $open={isOpen}
                  >
                    <div className="answer-inner">
                      <div className="answer-content">
                        <p>{item.a}</p>
                      </div>
                    </div>
                  </FaqAnswer>
                </FaqItem>
              );
            })}
          </FaqList>

          <FaqSide>
            <SideCard>
              <h3>¿Sigues con dudas?</h3>
              <p>
                {PUBLIC_CONTACT_EMAIL
                  ? "Escríbenos directamente y te apoyamos con la configuración de tu liga."
                  : "Ingresa a tu panel para consultar las opciones de configuración de tu liga."}
              </p>
              {PUBLIC_CONTACT_EMAIL ? (
                <ContactBtn href={`mailto:${PUBLIC_CONTACT_EMAIL}`}>
                  <RiMailLine size={18} aria-hidden="true" /> Escríbenos
                </ContactBtn>
              ) : (
                <ContactLink href="/login">
                  <RiCalendarLine size={18} aria-hidden="true" /> Ir al acceso
                </ContactLink>
              )}
            </SideCard>

            <SideCard $secondary>
              <h3>Explora la plataforma</h3>
              <p>Revisa los flujos de torneos, equipos, jornadas y tablas en un solo lugar.</p>
              <ContactLink href="/login" $secondary>
                <RiCalendarLine size={18} aria-hidden="true" /> Iniciar sesión
              </ContactLink>
            </SideCard>
          </FaqSide>
        </FaqLayout>
      </div>
    </Section>
  );
}

const Section = styled.section`
  position: relative;
  padding: clamp(56px, 8vh, 96px) 0;
  background: var(--lp-surface);
  overflow: hidden;
  box-sizing: border-box;
  scroll-margin-top: 64px;
`;

const SectionHeader = styled.div`
  text-align: center;
  max-width: 700px;
  margin: 0 auto clamp(32px, 5vh, 52px);
`;

const SectionLead = styled.p`
  font-size: 17px;
  color: var(--lp-text-muted);
  line-height: 1.65;
  margin: 12px auto 0;
  max-width: 520px;
`;

const FaqLayout = styled.div`
  display: grid;
  grid-template-columns: 1fr 290px;
  gap: 28px;
  align-items: start;

  @media (max-width: 900px) { grid-template-columns: 1fr; }
`;

const FaqList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const FaqItem = styled.div`
  border-radius: 16px;
  border: 1px solid ${({ $open }) => ($open ? "var(--lp-primary)" : "var(--lp-border)")};
  background: var(--lp-bg);
  overflow: hidden;
  transition: border-color 180ms ease;
`;

const FaqBtn = styled.button`
  width: 100%;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 22px;
  background: transparent;
  border: none;
  cursor: pointer;
  font-family: inherit;
  text-align: left;

  &:focus-visible {
    outline: 3px solid var(--lp-primary);
    outline-offset: -3px;
  }

  .q-text {
    flex: 1;
    font-size: 15px;
    font-weight: 700;
    color: var(--lp-text);
    line-height: 1.4;
  }
`;

const FaqIcon = styled.span`
  display: inline-flex;
  color: var(--lp-primary);
  flex-shrink: 0;
`;

const FaqChevron = styled.span`
  display: inline-flex;
  color: var(--lp-text-muted);
  transform: ${({ $open }) => ($open ? "rotate(180deg)" : "none")};
  transition: transform 220ms ease;
  flex-shrink: 0;
`;

const FaqAnswer = styled.div`
  display: grid;
  grid-template-rows: ${({ $open }) => ($open ? "1fr" : "0fr")};
  transition: grid-template-rows 280ms cubic-bezier(0.16, 1, 0.3, 1);

  .answer-inner { overflow: hidden; }
  .answer-content {
    padding: 0 22px 18px 56px;
    p {
      font-size: 14px;
      color: var(--lp-text-muted);
      line-height: 1.7;
      margin: 0;
    }
  }
`;

const FaqSide = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
`;

const SideCard = styled.div`
  padding: 22px;
  background: var(--lp-bg);
  border: 1px solid ${({ $secondary }) => ($secondary ? "rgba(99, 102, 241, 0.3)" : "var(--lp-border)")};
  border-radius: 16px;

  h3 { font-size: 16px; font-weight: 800; color: var(--lp-text); margin: 0 0 8px; }
  p { font-size: 13px; color: var(--lp-text-muted); line-height: 1.6; margin: 0 0 14px; }
`;

const btnShared = `
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 700;
  text-decoration: none;
  border: 1px solid var(--lp-border);
  background: var(--lp-surface);
  color: var(--lp-text);
`;

const ContactBtn = styled.a`${btnShared}`;
const ContactLink = styled(Link)`${btnShared}`;
