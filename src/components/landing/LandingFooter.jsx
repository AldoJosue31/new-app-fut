import Link from "next/link";
import styled from "styled-components";
import { landingCopy } from "../../views/landing/copy";
import { BrandLogo } from "../atomos/BrandLogo.jsx";
import { LegalLinks } from "../organismos/auth/LegalLinks";

const FOOTER_SECTIONS = [
  {
    title: "Producto",
    links: [
      { label: "Funcionalidades", href: "#producto" },
      { label: "Demo interactiva", href: "#preview" },
      { label: "Flujos", href: "#flujos" },
      { label: "Precios", href: "#planes" },
    ],
  },
  {
    title: "Plataforma",
    links: [
      { label: "Solicitar acceso", href: "#solicitar-acceso" },
      { label: "Iniciar sesión", href: "/login" },
      { label: "Ventajas", href: "#ventajas" },
      { label: "Preguntas frecuentes", href: "#faq" },
    ],
  },
];

export default function LandingFooter({ initialMetrics = null }) {
  const { footer, hero } = landingCopy;
  const metrics = hero.stats.filter(({ key }) => initialMetrics?.[key] > 0);

  return (
    <Footer>
      <div className="lp-container">
        <FooterGrid>
          <Brand>
            <a href="#top">
              <BrandLogo />
            </a>
            <p>{footer.tagline}</p>
            {metrics.length > 0 && (
              <Metrics aria-label="Métricas de la plataforma">
                {metrics.map(({ key, label }) => (
                  <li key={key}>
                    <strong>{initialMetrics[key].toLocaleString("es-MX")}</strong> {label.toLowerCase()}
                  </li>
                ))}
              </Metrics>
            )}
          </Brand>
          {FOOTER_SECTIONS.map(({ title, links }) => (
            <nav key={title} aria-label={`Sección ${title}`}>
              <h3>{title}</h3>
              <ul>
                {links.map(({ label, href }) => (
                  <li key={href}>
                    {href.startsWith("#") ? <a href={href}>{label}</a> : <Link href={href}>{label}</Link>}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </FooterGrid>
        <Bottom>
          <span>{footer.copyright.replace("{year}", String(new Date().getFullYear()))}</span>
          <LegalLinks />
        </Bottom>
      </div>
    </Footer>
  );
}

const Footer = styled.footer`
  padding: clamp(40px, 5vw, 68px) 0 26px;
  background: var(--lp-surface);
  color: var(--lp-text-muted);
  font-size: 14px;

  ul { list-style: none; margin: 0; padding: 0; }

  a {
    display: inline-flex;
    align-items: center;
    min-height: 36px;
    color: inherit;
    text-decoration: none;
    transition: color 140ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    a:hover {
      color: var(--lp-accent);
      text-decoration: underline;
    }
  }
`;

const FooterGrid = styled.div`
  display: grid;
  grid-template-columns: 2fr 1fr 1fr;
  gap: 32px;
  padding-bottom: 32px;

  h3 {
    margin: 0 0 10px;
    color: var(--lp-text);
    font-size: 15px;
    font-weight: 600;
  }

  @media (max-width: 760px) {
    grid-template-columns: 1fr 1fr;
    gap: 26px 16px;
  }
`;

const Brand = styled.div`
  img { display: block; width: 150px; height: auto; }
  p { margin: 12px 0 0; max-width: 36ch; }
  ul { margin-top: 16px; }

  @media (max-width: 760px) {
    grid-column: 1 / -1;
  }
`;

const Metrics = styled.ul`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  max-width: 42ch;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  strong { color: var(--lp-text); font-weight: 600; }
`;

const Bottom = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 24px;
  border-top: 1px solid var(--lp-border);
  font-size: 13px;

  @media (max-width: 760px) {
    flex-direction: column-reverse;
    text-align: center;
  }
`;
