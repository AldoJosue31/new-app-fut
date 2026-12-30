import { css, keyframes } from "styled-components";

export const MATCH_HIGHLIGHT_DURATION_MS = 2300;

const highlightOverlayFade = keyframes`
  0% {
    opacity: 0;
  }
  18% {
    opacity: 1;
  }
  42% {
    opacity: 0.92;
  }
  100% {
    opacity: 0;
  }
`;

const highlightReducedFade = keyframes`
  0% {
    opacity: 0;
  }
  20% {
    opacity: 0.85;
  }
  50% {
    opacity: 0.8;
  }
  100% {
    opacity: 0;
  }
`;

const matchHaloPulse = keyframes`
  0% {
    box-shadow: 0 0 0 0 rgba(28, 176, 246, 0);
  }
  20% {
    box-shadow:
      0 0 0 2px rgba(28, 176, 246, 0.36),
      0 0 18px rgba(34, 211, 238, 0.24),
      0 4px 14px rgba(63, 191, 138, 0.14);
  }
  44% {
    box-shadow:
      0 0 0 2px rgba(34, 211, 238, 0.26),
      0 0 14px rgba(63, 191, 138, 0.18);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(28, 176, 246, 0);
  }
`;

const matchShimmerSweep = keyframes`
  0% {
    transform: translateX(-115%);
    opacity: 0;
  }
  45% {
    opacity: 0.85;
  }
  100% {
    transform: translateX(115%);
    opacity: 0;
  }
`;

export const searchMatchHighlightStyles = css`
  position: relative;
  overflow: hidden;
  z-index: 2;
  animation: ${matchHaloPulse} 2.2s ease-in-out both;

  &::before {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    z-index: 3;
    border: 1.5px solid rgba(34, 211, 238, 0.82);
    background: linear-gradient(
      115deg,
      rgba(28, 176, 246, 0.16),
      rgba(34, 211, 238, 0.1),
      rgba(63, 191, 138, 0.14)
    );
    box-shadow:
      inset 0 0 0 1px rgba(28, 176, 246, 0.28),
      inset 0 0 16px rgba(34, 211, 238, 0.14);
    animation: ${highlightOverlayFade} 2.2s ease-in-out both;
  }

  &::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    z-index: 4;
    background: linear-gradient(
      110deg,
      transparent 0%,
      rgba(28, 176, 246, 0.04) 28%,
      rgba(34, 211, 238, 0.24) 48%,
      rgba(63, 191, 138, 0.2) 56%,
      rgba(28, 176, 246, 0.04) 72%,
      transparent 100%
    );
    animation: ${matchShimmerSweep} 1.2s cubic-bezier(0.23, 1, 0.32, 1) 0.14s both;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;

    &::before {
      animation: ${highlightReducedFade} 2.2s ease-in-out both;
    }

    &::after {
      display: none;
    }
  }
`;

const tableRowMiddleGlow = keyframes`
  0% {
    background-color: rgba(28, 176, 246, 0);
    box-shadow:
      inset 0 1.5px 0 rgba(28, 176, 246, 0),
      inset 0 -1.5px 0 rgba(28, 176, 246, 0);
  }
  20% {
    background-color: rgba(28, 176, 246, 0.14);
    box-shadow:
      inset 0 1.5px 0 rgba(28, 176, 246, 0.78),
      inset 0 -1.5px 0 rgba(34, 211, 238, 0.78);
  }
  44% {
    background-color: rgba(34, 211, 238, 0.12);
    box-shadow:
      inset 0 1.5px 0 rgba(34, 211, 238, 0.68),
      inset 0 -1.5px 0 rgba(63, 191, 138, 0.68);
  }
  100% {
    background-color: rgba(63, 191, 138, 0);
    box-shadow:
      inset 0 1.5px 0 rgba(63, 191, 138, 0),
      inset 0 -1.5px 0 rgba(63, 191, 138, 0);
  }
`;

const tableRowFirstGlow = keyframes`
  0% {
    background-color: rgba(28, 176, 246, 0);
    box-shadow:
      inset 2px 0 0 rgba(28, 176, 246, 0),
      inset 0 1.5px 0 rgba(28, 176, 246, 0),
      inset 0 -1.5px 0 rgba(28, 176, 246, 0);
  }
  20% {
    background-color: rgba(28, 176, 246, 0.16);
    box-shadow:
      inset 2px 0 0 rgba(28, 176, 246, 0.85),
      inset 0 1.5px 0 rgba(28, 176, 246, 0.78),
      inset 0 -1.5px 0 rgba(34, 211, 238, 0.78);
  }
  44% {
    background-color: rgba(34, 211, 238, 0.13);
    box-shadow:
      inset 2px 0 0 rgba(34, 211, 238, 0.72),
      inset 0 1.5px 0 rgba(34, 211, 238, 0.68),
      inset 0 -1.5px 0 rgba(63, 191, 138, 0.68);
  }
  100% {
    background-color: rgba(63, 191, 138, 0);
    box-shadow:
      inset 2px 0 0 rgba(63, 191, 138, 0),
      inset 0 1.5px 0 rgba(63, 191, 138, 0),
      inset 0 -1.5px 0 rgba(63, 191, 138, 0);
  }
`;

const tableRowLastGlow = keyframes`
  0% {
    background-color: rgba(28, 176, 246, 0);
    box-shadow:
      inset -2px 0 0 rgba(63, 191, 138, 0),
      inset 0 1.5px 0 rgba(28, 176, 246, 0),
      inset 0 -1.5px 0 rgba(28, 176, 246, 0);
  }
  20% {
    background-color: rgba(34, 211, 238, 0.14);
    box-shadow:
      inset -2px 0 0 rgba(63, 191, 138, 0.85),
      inset 0 1.5px 0 rgba(28, 176, 246, 0.78),
      inset 0 -1.5px 0 rgba(34, 211, 238, 0.78);
  }
  44% {
    background-color: rgba(63, 191, 138, 0.13);
    box-shadow:
      inset -2px 0 0 rgba(63, 191, 138, 0.72),
      inset 0 1.5px 0 rgba(34, 211, 238, 0.68),
      inset 0 -1.5px 0 rgba(63, 191, 138, 0.68);
  }
  100% {
    background-color: rgba(63, 191, 138, 0);
    box-shadow:
      inset -2px 0 0 rgba(63, 191, 138, 0),
      inset 0 1.5px 0 rgba(63, 191, 138, 0),
      inset 0 -1.5px 0 rgba(63, 191, 138, 0);
  }
`;

export const searchTableRowHighlightStyles = css`
  td {
    animation: ${tableRowMiddleGlow} 2.2s ease-in-out both;
  }

  td:first-child {
    border-top-left-radius: 8px;
    border-bottom-left-radius: 8px;
    animation: ${tableRowFirstGlow} 2.2s ease-in-out both;
  }

  td:last-child {
    border-top-right-radius: 8px;
    border-bottom-right-radius: 8px;
    animation: ${tableRowLastGlow} 2.2s ease-in-out both;
  }

  @media (prefers-reduced-motion: reduce) {
    td {
      animation: ${tableRowMiddleGlow} 2.2s ease-in-out both;
    }

    td:first-child {
      animation: ${tableRowFirstGlow} 2.2s ease-in-out both;
    }

    td:last-child {
      animation: ${tableRowLastGlow} 2.2s ease-in-out both;
    }
  }
`;
