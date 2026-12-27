import Link from "next/link";
import React from "react";
import { RiFootballLine } from "react-icons/ri";
import { landingCopy } from "../../views/landing/copy";
import { BrandLogo } from "../atomos/BrandLogo.jsx";

const FOOTER_SECTIONS = [
  {
    title: "Producto",
    links: [
      { label: "Funcionalidades", href: "#producto" },
      { label: "Cómo funciona", href: "#como-funciona" },
      { label: "Vista de la app", href: "#preview" },
      { label: "Planes", href: "#planes" },
    ],
  },
  {
    title: "Plataforma",
    links: [
      { label: "Iniciar sesión", href: "/login", isInternalRoute: true },
      { label: "Ventajas", href: "#ventajas" },
      { label: "Testimonios", href: "#testimonios" },
      { label: "Preguntas frecuentes", href: "#faq" },
    ],
  },
];

const PLATFORM_HIGHLIGHTS = [
  "Fútbol 7, rápido y 11",
  "Rol de juegos y cédulas",
  "Tablas públicas en tiempo real",
];

export default function LandingFooter({ initialMetrics = null }) {
  const { footer } = landingCopy;
  const year = 2026;
  const hasRealMetrics =
    initialMetrics &&
    Object.values(initialMetrics).some((value) => Number.isFinite(value) && value > 0);

  return (
    <footer className="lp-footer">
      <div className="lp-container">
        <div className="lp-footer-grid">
          <div className="lp-footer-brand">
            <a href="#top" className="lp-footer-logo-link">
              <BrandLogo className="lp-footer-logo" />
            </a>

            <p className="lp-footer-tagline">{footer.tagline}</p>

            {hasRealMetrics ? (
              <ul className="lp-footer-stats" aria-label="Métricas de la plataforma">
                {landingCopy.hero.stats.slice(0, 3).map((s) => (
                  <li key={s.key}>
                    <span className="val">
                      {Number(initialMetrics[s.key] || 0).toLocaleString("es-MX")}
                    </span>
                    <span className="lbl">{s.label}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="lp-footer-highlights" aria-label="Características principales">
                {PLATFORM_HIGHLIGHTS.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </div>

          {FOOTER_SECTIONS.map((col) => (
            <nav key={col.title} aria-label={`Sección ${col.title}`}>
              <h3 className="lp-footer-col-title">{col.title}</h3>
              <ul className="lp-footer-links">
                {col.links.map((l) => (
                  <li key={l.label}>
                    {l.isInternalRoute ? (
                      <Link href={l.href} className="footer-nav-link">
                        {l.label}
                      </Link>
                    ) : (
                      <a href={l.href} className="footer-nav-link">
                        {l.label}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="lp-footer-bottom">
          <span>{footer.copyright.replace("{year}", String(year))}</span>
          <span className="lp-footer-credit">
            <RiFootballLine aria-hidden="true" />
            Hecho para el fútbol amateur en México
          </span>
        </div>
      </div>

      <style>{`
        .landing-scope .lp-footer {
          background: var(--lp-surface);
          border-top: 1px solid var(--lp-border);
          padding: 64px 0 28px;
        }
        .landing-scope .lp-footer-grid {
          display: grid;
          grid-template-columns: 1.6fr 1fr 1fr;
          gap: 40px;
          padding-bottom: 40px;
          border-bottom: 1px solid var(--lp-border);
        }
        .landing-scope .lp-footer-brand {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .landing-scope .lp-footer-logo-link {
          display: inline-flex;
          width: fit-content;
        }
        .landing-scope .lp-footer-logo {
          width: 148px;
          height: auto;
        }
        .landing-scope .lp-footer-tagline {
          margin: 0;
          color: var(--lp-text-muted);
          font-size: 14px;
          line-height: 1.6;
          max-width: 280px;
        }
        .landing-scope .lp-footer-stats,
        .landing-scope .lp-footer-highlights {
          list-style: none;
          margin: 4px 0 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: 8px;
          font-size: 13px;
          color: var(--lp-text-muted);
        }
        .landing-scope .lp-footer-stats li {
          display: flex;
          align-items: baseline;
          gap: 8px;
        }
        .landing-scope .lp-footer-stats .val {
          color: var(--lp-text);
          font-weight: 800;
          font-size: 15px;
          font-variant-numeric: tabular-nums;
        }
        .landing-scope .lp-footer-col-title {
          margin: 0 0 16px;
          color: var(--lp-text);
          font-weight: 700;
          font-size: 13px;
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }
        .landing-scope .lp-footer-links {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .landing-scope .footer-nav-link {
          color: var(--lp-text-muted);
          font-size: 14px;
          font-weight: 500;
          text-decoration: none;
          display: inline-block;
          transition: color 180ms ease, transform 180ms ease;
        }
        .landing-scope .footer-nav-link:hover {
          color: var(--lp-text);
          transform: translateX(3px);
        }
        .landing-scope .footer-nav-link:focus-visible {
          outline: 2px solid var(--lp-primary);
          outline-offset: 2px;
          border-radius: 4px;
        }
        .landing-scope .lp-footer-bottom {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding-top: 22px;
          font-size: 13px;
          color: var(--lp-text-muted);
        }
        .landing-scope .lp-footer-credit {
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
        @media (max-width: 767px) {
          .landing-scope .lp-footer-grid { grid-template-columns: 1fr 1fr; }
          .landing-scope .lp-footer-brand { grid-column: 1 / -1; }
        }
        @media (max-width: 480px) {
          .landing-scope .lp-footer-grid { grid-template-columns: 1fr; }
        }
      `}</style>
    </footer>
  );
}
