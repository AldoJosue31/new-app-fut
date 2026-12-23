import styled from "styled-components";
import { Device } from "../../styles/breakpoints";

export function positionCompactSidebarMenu(menu, trigger, { centerVertically = false } = {}) {
  const anchor = trigger.getBoundingClientRect();
  const viewportHeight = document.documentElement.clientHeight;
  const menuHeight = menu.offsetHeight;
  const top = centerVertically ? anchor.top + (anchor.height - menuHeight) / 2 : anchor.top;

  menu.style.left = `${anchor.right + 24}px`;
  menu.style.top = `${Math.max(8, Math.min(top, viewportHeight - menuHeight - 8))}px`;
}

export const CompactSidebarMenu = styled.div`
  position: fixed;
  z-index: 250;
  width: 15rem;
  max-height: min(20rem, calc(100dvh - 16px));
  overflow: auto;
  overscroll-behavior: contain;
  padding: 5px;
  border: 1px solid ${({ theme }) => theme.color2};
  border-radius: 12px;
  background: ${({ theme }) => theme.bgcards};
  color: ${({ theme }) => theme.text};
  box-shadow: 0 8px 24px rgba(4, 31, 48, 0.24);
  user-select: none;
  opacity: 0;
  visibility: hidden;
  transform: translateX(-5px);
  transition: opacity 110ms ease-in, transform 110ms ease-in, visibility 0s 110ms;
  pointer-events: none;

  &[data-open="true"] {
    opacity: 1;
    visibility: visible;
    transform: translateX(0);
    transition: opacity 140ms ease-out, transform 140ms ease-out;
    pointer-events: auto;

    @starting-style {
      opacity: 0;
      transform: translateX(-5px);
    }
  }

  @media not all and ${Device.tablet} {
    display: none;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;

    &[data-open="true"] {
      transition: none;
    }
  }
`;
