import Link from "next/link";
import React, { useState } from "react";
import styled from "styled-components";
import { RiStarFill, RiTrophyLine } from "react-icons/ri";
import { APP_NAME, PUBLIC_CONTACT_EMAIL } from "../../lib/brand.js";

const TESTIMONIALS = [
  {
    quote: `Con ${APP_NAME} dejamos atrás las hojas de cálculo y ahora Green Sport tiene calendario, resultados y tabla en un solo lugar. Los equipos siempre saben qué sigue.`,
    author: "Felipe Gonzalez",
    role: "Administrador de Liga",
    league: "Green Sport",
    teams: 18,
    seasons: 4,
    stars: 5,
  },
  {
    quote: "Administrar la Liga Municipal de Futbol de Xicotepec es mucho más sencillo desde que centralizamos las jornadas y las estadísticas. La información está disponible para todos en tiempo real.",
    author: "Leopoldo Rodriguez",
    role: "Administrador de Liga",
    league: "Liga Municipal de Futbol de Xicotepec",
    teams: 24,
    seasons: 5,
    stars: 5,
  },
  {
    quote: "En la Liga Municipal de Futbol Rapido de Huauchinango ahora publicamos resultados y posiciones sin trabajo duplicado. Los delegados tienen toda la jornada a la mano.",
    author: "Rafael Cruz",
    role: "Administrador de Liga",
    league: "Liga Municipal de Futbol Rapido de Huauchinango",
    teams: 16,
    seasons: 3,
    stars: 5,
  },
];

export default function TestimonialSection() {
  const [active, setActive] = useState(0);
  const t = TESTIMONIALS[active];
  const initials = t.author.split(" ").map((n) => n[0]).join("").slice(0, 2);

  return (
    <Section id="testimonios">
      <div className="lp-container" style={{ position: "relative", zIndex: 1 }}>
        <SectionHeader>
          <h2 className="lp-h2">Organizadores que ya confían en nosotros</h2>
          <SectionLead>Experiencias de quienes usan {APP_NAME} cada jornada.</SectionLead>
        </SectionHeader>

        <TestimLayout>
          <MainTestimCard>
            <Stars role="img" aria-label={`${t.stars} de 5 estrellas`}>
              {Array.from({ length: t.stars }).map((_, i) => (
                <RiStarFill key={i} aria-hidden="true" />
              ))}
            </Stars>

            <QuoteText>&ldquo;{t.quote}&rdquo;</QuoteText>

            <AuthorRow>
              <AuthorAvatar aria-hidden="true">{initials}</AuthorAvatar>
              <AuthorInfo>
                <span className="author-name">{t.author}</span>
                <span className="author-role">{t.role}</span>
              </AuthorInfo>
              <LeaguePill>
                <RiTrophyLine aria-hidden="true" /> {t.league}
              </LeaguePill>
            </AuthorRow>

            <AuthorStats>
              <StatChip>
                <span className="sc-num">{t.teams}</span>
                <span className="sc-label">equipos</span>
              </StatChip>
              <StatChip>
                <span className="sc-num">{t.seasons}</span>
                <span className="sc-label">{t.seasons === 1 ? "temporada" : "temporadas"}</span>
              </StatChip>
              <StatChip>
                <span className="sc-num">100%</span>
                <span className="sc-label">en línea</span>
              </StatChip>
            </AuthorStats>
          </MainTestimCard>

          <TestimSide>
            {TESTIMONIALS.map((item, i) => {
              const initials2 = item.author.split(" ").map((n) => n[0]).join("").slice(0, 2);
              const isActive = active === i;
              return (
                <TestimThumb
                  key={item.author}
                  type="button"
                  aria-pressed={isActive}
                  $active={isActive}
                  onClick={() => setActive(i)}
                >
                  <ThumbAvatar $active={isActive} aria-hidden="true">{initials2}</ThumbAvatar>
                  <ThumbInfo>
                    <span className="tn">{item.author}</span>
                    <span className="tr">{item.league}</span>
                  </ThumbInfo>
                </TestimThumb>
              );
            })}

            <TestimCTA>
              <p>¿Usas {APP_NAME}?</p>
              {PUBLIC_CONTACT_EMAIL ? (
                <a href={`mailto:${PUBLIC_CONTACT_EMAIL}`}>Comparte tu historia →</a>
              ) : (
                <Link href="/login">Ingresa a tu panel →</Link>
              )}
            </TestimCTA>
          </TestimSide>
        </TestimLayout>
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
  margin: 0 auto clamp(32px, 5vh, 56px);
`;

const SectionLead = styled.p`
  font-size: 17px;
  color: var(--lp-text-muted);
  line-height: 1.65;
  margin: 12px auto 0;
  max-width: 500px;
`;

const TestimLayout = styled.div`
  display: grid;
  grid-template-columns: 1fr 300px;
  gap: 24px;
  align-items: start;

  @media (max-width: 900px) { grid-template-columns: 1fr; }
`;

const MainTestimCard = styled.article`
  background: var(--lp-bg);
  border: 1px solid var(--lp-border);
  border-radius: 24px;
  padding: 36px;

  @media (max-width: 600px) { padding: 24px; }
`;

const Stars = styled.div`
  display: flex;
  gap: 4px;
  margin-bottom: 20px;
  color: #d97706;
  font-size: 20px;
`;

const QuoteText = styled.blockquote`
  font-size: clamp(18px, 2vw, 22px);
  font-weight: 500;
  color: var(--lp-text);
  line-height: 1.65;
  font-style: italic;
  margin: 0 0 28px;
  min-height: 120px;
`;

const AuthorRow = styled.div`
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 24px;
  flex-wrap: wrap;
`;

const AuthorAvatar = styled.div`
  width: 50px;
  height: 50px;
  border-radius: 50%;
  background: #0c4a6e;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  font-size: 17px;
  color: #fff;
  flex-shrink: 0;
`;

const AuthorInfo = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  .author-name { font-size: 16px; font-weight: 800; color: var(--lp-text); }
  .author-role { font-size: 13px; color: var(--lp-text-muted); }
`;

const LeaguePill = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--lp-text);
  background: rgba(28, 176, 246, 0.12);
  border: 1px solid rgba(28, 176, 246, 0.35);
  padding: 6px 12px;
  border-radius: 999px;
`;

const AuthorStats = styled.div`
  display: flex;
  gap: 12px;
  padding-top: 20px;
  border-top: 1px solid var(--lp-border);
  flex-wrap: wrap;
`;

const StatChip = styled.div`
  flex: 1;
  min-width: 96px;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 12px;
  background: var(--lp-surface);
  border-radius: 12px;
  border: 1px solid var(--lp-border);

  .sc-num { font-size: 22px; font-weight: 900; color: var(--lp-text); font-variant-numeric: tabular-nums; }
  .sc-label { font-size: 11px; font-weight: 600; color: var(--lp-text-muted); text-transform: uppercase; letter-spacing: 0.05em; margin-top: 2px; }
`;

const TestimSide = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const TestimThumb = styled.button`
  width: 100%;
  text-align: left;
  font-family: inherit;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border-radius: 14px;
  border: 1px solid ${({ $active }) => ($active ? "var(--lp-primary)" : "var(--lp-border)")};
  background: ${({ $active }) => ($active ? "rgba(28, 176, 246, 0.1)" : "var(--lp-bg)")};
  cursor: pointer;
  transition: border-color 150ms ease;

  &:focus-visible {
    outline: 3px solid var(--lp-primary);
    outline-offset: 2px;
  }

  .tn { font-size: 13px; font-weight: 700; color: var(--lp-text); display: block; }
  .tr { font-size: 12px; color: var(--lp-text-muted); display: block; margin-top: 2px; }
`;

const ThumbAvatar = styled.div`
  width: 36px;
  height: 36px;
  border-radius: 50%;
  flex-shrink: 0;
  background: ${({ $active }) => ($active ? "#0c4a6e" : "var(--lp-surface)")};
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  font-size: 13px;
  color: ${({ $active }) => ($active ? "#fff" : "var(--lp-text-muted)")};
  border: 1px solid var(--lp-border);
`;

const ThumbInfo = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 0;
`;

const TestimCTA = styled.div`
  margin-top: 6px;
  padding: 16px;
  background: var(--lp-bg);
  border: 1px dashed var(--lp-border);
  border-radius: 14px;
  text-align: center;

  p { font-size: 13px; color: var(--lp-text-muted); margin: 0 0 6px; }
  a { font-size: 13px; font-weight: 700; color: var(--lp-text); text-decoration: underline; text-decoration-color: var(--lp-primary); text-underline-offset: 3px; }
`;
