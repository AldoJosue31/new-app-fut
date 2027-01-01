import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { RiArrowRightLine, RiCloseLine, RiMenuLine } from "react-icons/ri";
import styled from "styled-components";
import { landingCopy } from "../../views/landing/copy";
import { BrandLogo } from "../atomos/BrandLogo.jsx";

export default function LandingHeader() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState("");
  const header = useRef(null);
  const toggle = useRef(null);
  const { nav } = landingCopy;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) setActive(`#${entry.target.id}`);
      }
    }, { rootMargin: "-15% 0px -65%" });

    document.querySelectorAll(".landing-scope main section[id]").forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    function onEscape(event) {
      if (event.key === "Escape") {
        close();
        toggle.current?.focus();
      }
    }
    function closeOutside(event) {
      if (!header.current?.contains(event.target)) close();
    }

    const desktop = window.matchMedia("(min-width: 961px)");
    desktop.addEventListener("change", close);
    document.addEventListener("keydown", onEscape);
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      desktop.removeEventListener("change", close);
      document.removeEventListener("keydown", onEscape);
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open]);

  const links = nav.links.map(({ label, href }) => (
    <a key={href} href={href} aria-current={active === href ? "location" : undefined}
      onClick={() => setOpen(false)}>
      {label}
    </a>
  ));

  return (
    <Header ref={header} $scrolled={scrolled && !open}>
      <div className="lp-container">
        <a href="#top" className="lp-brand-link" onClick={() => setOpen(false)}>
          <BrandLogo priority className="lp-brand-mark" />
        </a>
        <nav aria-label="Navegación principal">{links}</nav>
        <HeaderActions>
          <Link href="/login" className="lp-btn lp-btn-ghost header-login">
            {nav.ctaLogin}
          </Link>
          <a href="#solicitar-acceso" className="lp-btn lp-btn-primary header-access">
            {nav.ctaPrimary}
            <RiArrowRightLine aria-hidden="true" />
          </a>
        </HeaderActions>
        <button
          ref={toggle}
          type="button"
          className="menu-toggle"
          onClick={() => setOpen(!open)}
          aria-controls="landing-mobile-nav"
          aria-expanded={open}
          aria-label={open ? "Cerrar menú" : "Menú"}
        >
          {open ? <RiCloseLine aria-hidden="true" /> : <RiMenuLine aria-hidden="true" />}
        </button>
      </div>
      {open && (
        <MobileNav id="landing-mobile-nav" aria-label="Navegación móvil">
          {links}
          <div className="mobile-actions">
            <Link href="/login" className="lp-btn lp-btn-ghost" onClick={() => setOpen(false)}>
              {nav.ctaLogin}
            </Link>
            <a href="#solicitar-acceso" className="lp-btn lp-btn-primary" onClick={() => setOpen(false)}>
              {nav.ctaPrimary}
              <RiArrowRightLine aria-hidden="true" />
            </a>
          </div>
        </MobileNav>
      )}
    </Header>
  );
}

const Header = styled.header`
  position: sticky;
  top: 0;
  z-index: 50;
  background: ${({ $scrolled }) =>
    $scrolled
      ? "color-mix(in srgb, var(--lp-surface) 72%, transparent)"
      : "var(--lp-surface)"};
  backdrop-filter: ${({ $scrolled }) => ($scrolled ? "blur(12px)" : "none")};
  -webkit-backdrop-filter: ${({ $scrolled }) => ($scrolled ? "blur(12px)" : "none")};
  border-bottom: 1px solid ${({ $scrolled }) => ($scrolled ? "transparent" : "var(--lp-border)")};
  transition: background-color 200ms var(--lp-ease), border-color 200ms var(--lp-ease), backdrop-filter 200ms var(--lp-ease);
  .lp-container {
    height: calc(var(--lp-header-height) - 1px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .lp-brand-link { flex: none; }
  .lp-brand-mark { display: block; width: 152px; height: auto; }
  .lp-container > nav { display: flex; gap: clamp(14px, 2vw, 28px); }

  nav a {
    display: flex;
    align-items: center;
    min-height: 44px;
    font-weight: 500;
    font-size: 14px;
    white-space: nowrap;
    text-decoration: none;
    color: var(--lp-text-muted);
  }
  nav a[aria-current] { color: var(--lp-accent); }
  @media (hover: hover) and (pointer: fine) {
    nav a:hover { color: var(--lp-accent); }
  }

  .menu-toggle {
    display: none;
    place-items: center;
    flex: none;
    width: 44px;
    height: 44px;
    border: none;
    color: var(--lp-text);
    background: none;
    padding: 0;
    margin-right: -8px;
    font-size: 25px;
  }

  @media (max-width: 1080px) {
    .lp-brand-mark { width: 136px; }
    .lp-container > nav { gap: 14px; }
  }

  @media (max-width: 960px) {
    .lp-container { gap: 8px; }
    .lp-container > nav { display: none; }
    .menu-toggle { display: grid; margin-left: 2px; }
    .lp-brand-mark { width: 132px; }
  }
  @media (max-width: 380px) {
    .lp-brand-mark { width: 112px; }
    .menu-toggle { width: 40px; margin-right: -4px; }
  }
`;

const HeaderActions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;

  .lp-btn {
    padding: 9px 15px;
    min-height: 44px;
    font-size: 14px;
    white-space: nowrap;
  }

  @media (max-width: 960px) {
    margin-left: auto;
    .header-login { display: none; }
  }
  @media (max-width: 500px) {
    .lp-btn { font-size: 13px; padding-inline: 12px; gap: 5px; }
    .header-access svg { display: none; }
  }
  @media (max-width: 360px) {
    .lp-btn { font-size: 12px; padding-inline: 10px; }
  }
`;

const MobileNav = styled.nav`
  position: absolute;
  width: 100%;
  top: 100%;
  max-height: calc(100dvh - var(--lp-header-height));
  overflow-y: auto;
  padding: 10px var(--lp-gutter) 20px;
  box-shadow: var(--lp-shadow);
  background: var(--lp-surface);
  border-bottom: 1px solid var(--lp-border);

  > a { min-height: 48px; font-size: 16px; }
  > a + a { border-top: 1px solid var(--lp-border); }

  .mobile-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px solid var(--lp-border);
  }
  .mobile-actions .lp-btn {
    min-height: 46px;
    padding: 10px 12px;
    font-size: 14px;
  }
  @media (max-width: 360px) {
    .mobile-actions { grid-template-columns: minmax(0, 1fr); }
  }
`;
