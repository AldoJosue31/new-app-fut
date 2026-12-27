import Link from "next/link";
import React, { useEffect, useRef, useState } from "react";
import { RiCloseLine, RiMenuLine } from "react-icons/ri";
import { landingCopy } from "../../views/landing/copy";
import { BrandLogo } from "../atomos/BrandLogo.jsx";

export default function LandingHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("");
  const isClickScrolling = useRef(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (isClickScrolling.current) return;
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id);
          }
        });
      },
      { rootMargin: "-80px 0px -40% 0px" },
    );

    const ids = ["top", ...landingCopy.nav.links.map((l) => l.href.replace("#", ""))];
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return undefined;

    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    const closeOnDesktop = () => {
      if (window.innerWidth > 900) setOpen(false);
    };

    window.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", closeOnDesktop);
    return () => {
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", closeOnDesktop);
    };
  }, [open]);

  return (
    <header
      className={`lp-header${scrolled ? " is-scrolled" : ""}`}
    >
      <div className="lp-container lp-header-inner">
        <a
          href="#top"
          onClick={() => {
            setActiveSection("top");
            isClickScrolling.current = true;
            setTimeout(() => {
              isClickScrolling.current = false;
            }, 800);
          }}
          className="lp-brand-link"
        >
          <BrandLogo priority className="lp-brand-mark" />
        </a>

        <nav className="lp-nav-desktop" aria-label="Navegación principal">
          {landingCopy.nav.links.map((l) => {
            const id = l.href.replace("#", "");
            const isActive = activeSection === id;
            return (
              <a
                key={l.href}
                href={l.href}
                onClick={() => {
                  setActiveSection(id);
                  isClickScrolling.current = true;
                  setTimeout(() => {
                    isClickScrolling.current = false;
                  }, 800);
                }}
                className={`lp-nav-link${isActive ? " is-active" : ""}`}
              >
                {l.label}
                {isActive && <span className="lp-nav-indicator" aria-hidden="true" />}
              </a>
            );
          })}
        </nav>

        <div className="lp-header-actions">
          <Link href="/login" className="lp-btn lp-btn-ghost lp-header-login">
            {landingCopy.nav.ctaLogin}
          </Link>
          <Link href="/login" className="lp-btn lp-btn-primary lp-header-start">
            {landingCopy.nav.ctaStart}
          </Link>

          <button
            type="button"
            onClick={() => setOpen((currentOpen) => !currentOpen)}
            className="lp-nav-mobile-toggle"
            aria-controls="landing-mobile-nav"
            aria-expanded={open}
            aria-label={open ? "Cerrar menú" : "Menú"}
          >
            {open ? <RiCloseLine aria-hidden="true" /> : <RiMenuLine aria-hidden="true" />}
          </button>
        </div>
      </div>

      {open && (
        <nav
          id="landing-mobile-nav"
          aria-label="Navegación móvil"
          className="lp-nav-mobile"
        >
          {landingCopy.nav.links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="lp-nav-mobile-link"
              onClick={() => {
                setActiveSection(link.href.replace("#", ""));
                setOpen(false);
              }}
            >
              {link.label}
            </a>
          ))}
          <Link
            href="/login"
            className="lp-nav-mobile-login"
            onClick={() => setOpen(false)}
          >
            {landingCopy.nav.ctaLogin}
          </Link>
        </nav>
      )}

      <style>{`
        .landing-scope .lp-header {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          z-index: 50;
          background: transparent;
          border-bottom: 1px solid transparent;
          transition: background-color 180ms ease, border-color 180ms ease;
        }
        .landing-scope .lp-header.is-scrolled {
          background: var(--lp-bg);
          backdrop-filter: blur(12px);
          border-bottom-color: var(--lp-border);
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.06);
        }
        .landing-scope .lp-header-inner {
          display: flex;
          align-items: center;
          justify-content: space-between;
          height: 74px;
        }
        .landing-scope .lp-brand-link {
          display: flex;
          align-items: center;
          flex: 0 0 auto;
          min-height: 44px;
        }
        .landing-scope .lp-brand-mark {
          width: clamp(104px, 18vw, 148px);
          height: auto;
          transition: transform 160ms cubic-bezier(0.23, 1, 0.32, 1);
        }
        .landing-scope .lp-brand-link:hover .lp-brand-mark {
          transform: translateY(-2px) scale(1.03);
        }
        .landing-scope .lp-nav-desktop {
          display: flex;
          gap: 24px;
        }
        .landing-scope .lp-nav-link {
          position: relative;
          text-decoration: none;
          font-weight: 600;
          font-size: 14px;
          color: var(--lp-text-muted);
          padding: 4px 0;
          transition: color 180ms ease;
        }
        .landing-scope .lp-nav-link:hover,
        .landing-scope .lp-nav-link.is-active {
          color: var(--lp-text);
        }
        .landing-scope .lp-nav-indicator {
          position: absolute;
          bottom: -2px;
          left: 0;
          right: 0;
          margin: 0 auto;
          width: 5px;
          height: 5px;
          border-radius: 50%;
          background-color: var(--lp-primary);
        }
        .landing-scope .lp-header-actions {
          display: flex;
          gap: 10px;
          align-items: center;
        }
        .landing-scope .lp-header-login {
          padding: 10px 18px;
          font-size: 13px;
        }
        .landing-scope .lp-header-start {
          padding: 10px 20px;
          font-size: 13px;
          white-space: nowrap;
        }
        .landing-scope .lp-nav-mobile-toggle {
          display: none;
          flex: 0 0 44px;
          width: 44px;
          height: 44px;
          padding: 0;
          align-items: center;
          justify-content: center;
          font-size: 22px;
          background: var(--lp-surface);
          border: 1px solid var(--lp-border);
          color: var(--lp-text);
          border-radius: 8px;
          cursor: pointer;
        }
        .landing-scope .lp-nav-mobile-toggle:hover {
          border-color: var(--lp-primary);
        }
        .landing-scope .lp-nav-mobile {
          position: absolute;
          top: 66px;
          left: 20px;
          right: 20px;
          display: flex;
          flex-direction: column;
          gap: 4px;
          padding: 10px;
          border: 1px solid var(--lp-border);
          border-radius: 14px;
          background: var(--lp-surface);
        }
        .landing-scope .lp-nav-mobile-link,
        .landing-scope .lp-nav-mobile-login {
          min-height: 44px;
          display: flex;
          align-items: center;
          padding: 10px 12px;
          border-radius: 10px;
          color: var(--lp-text);
          font-size: 14px;
          font-weight: 700;
          text-decoration: none;
        }
        .landing-scope .lp-nav-mobile-link:hover,
        .landing-scope .lp-nav-mobile-login:hover {
          background: var(--lp-bg);
        }
        .landing-scope .lp-nav-mobile-login {
          margin-top: 4px;
          border-top: 1px solid var(--lp-border);
          border-radius: 0 0 10px 10px;
        }
        .landing-scope .lp-nav-mobile-toggle:focus-visible,
        .landing-scope .lp-nav-mobile-link:focus-visible,
        .landing-scope .lp-nav-mobile-login:focus-visible {
          outline: 3px solid var(--lp-primary);
          outline-offset: 2px;
        }
        @media (max-width: 900px) {
          .landing-scope .lp-nav-desktop { display: none; }
          .landing-scope .lp-nav-mobile-toggle { display: inline-flex; }
        }
        @media (min-width: 901px) {
          .landing-scope .lp-nav-mobile { display: none; }
        }
        @media (max-width: 640px) {
          .landing-scope .lp-header-login { display: none; }
        }
        @media (max-width: 400px) {
          .landing-scope .lp-header-inner { padding-inline: 16px; }
          .landing-scope .lp-header-actions { gap: 8px; }
          .landing-scope .lp-header-start { padding-inline: 12px; }
        }
      `}</style>
    </header>
  );
}
