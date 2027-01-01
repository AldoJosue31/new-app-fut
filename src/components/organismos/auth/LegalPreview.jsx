"use client";

import styled from "styled-components";
import { LegalLinks } from "./LegalLinks.jsx";
import { RecoveryCard, RecoveryDescription, RecoveryHeading } from "./RecoveryCard.jsx";

export function LegalPreview({ title, children }) {
  return (
    <RecoveryCard>
      <RecoveryHeading>{title}</RecoveryHeading>
      <RecoveryDescription>Vista previa con contenido de ejemplo.</RecoveryDescription>
      <Content>{children}</Content>
      <LegalLinks />
    </RecoveryCard>
  );
}

const Content = styled.div`
  display: grid;
  gap: 16px;
  margin-block: 22px;
  font-size: 14px;
  line-height: 1.65;
  overflow-wrap: anywhere;

  h2 { margin: 0 0 4px; font-size: 15px; font-weight: 600; }
  p { margin: 0; }
  a { color: var(--recovery-link); text-underline-offset: 3px; }
  a:focus-visible { outline: 2px solid var(--recovery-link); outline-offset: 3px; }
`;
