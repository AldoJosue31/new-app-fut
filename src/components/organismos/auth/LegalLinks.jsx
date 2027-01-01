"use client";

import Link from "next/link";
import styled from "styled-components";
import { ROUTES } from "../../../lib/navigation/routes.js";

const links = [
  { href: ROUTES.TERMS, label: "Términos y condiciones" },
  { href: ROUTES.PRIVACY, label: "Aviso de privacidad" },
  { href: ROUTES.SUPPORT, label: "Soporte" },
];

export function LegalLinks({ openInNewTab = false }) {
  return (
    <Navigation aria-label="Información legal y soporte">
      {links.map(({ href, label }) => (
        <Link
          href={href}
          key={href}
          target={openInNewTab ? "_blank" : undefined}
          rel={openInNewTab ? "noopener noreferrer" : undefined}
          aria-label={openInNewTab ? `${label} (abre en otra pestaña)` : undefined}
        >
          {label}
        </Link>
      ))}
    </Navigation>
  );
}

const Navigation = styled.nav`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  column-gap: 14px;
  font-size: 13px;
  line-height: 1.4;

  a {
    display: inline-flex;
    align-items: center;
    min-height: 32px;
    color: inherit;
    text-underline-offset: 3px;
  }

  a:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }
`;
