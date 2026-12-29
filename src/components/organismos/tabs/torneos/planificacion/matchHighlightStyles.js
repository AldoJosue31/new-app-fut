import { css, keyframes } from "styled-components";

export const MATCH_HIGHLIGHT_DURATION_MS = 1150;

const matchBorderGlow = keyframes`
  0% {
    border-color: #1cb0f6;
    box-shadow:
      0 0 0 2px rgba(28, 176, 246, 0.58),
      0 0 22px rgba(34, 211, 238, 0.36),
      0 6px 18px rgba(63, 191, 138, 0.16);
    background-image: linear-gradient(
      115deg,
      rgba(28, 176, 246, 0.18),
      rgba(34, 211, 238, 0.11),
      rgba(63, 191, 138, 0.15)
    );
  }
  35% {
    border-color: #22d3ee;
    box-shadow:
      0 0 0 3px rgba(34, 211, 238, 0.45),
      0 0 26px rgba(63, 191, 138, 0.32),
      0 8px 20px rgba(28, 176, 246, 0.18);
    background-image: linear-gradient(
      115deg,
      rgba(28, 176, 246, 0.16),
      rgba(34, 211, 238, 0.1),
      rgba(63, 191, 138, 0.14)
    );
  }
  100% {
    border-color: rgba(34, 211, 238, 0);
    box-shadow: 0 0 0 0 rgba(28, 176, 246, 0);
    background-image: linear-gradient(
      115deg,
      rgba(28, 176, 246, 0),
      rgba(34, 211, 238, 0),
      rgba(63, 191, 138, 0)
    );
  }
`;

const matchShimmerSweep = keyframes`
  0% {
    transform: translateX(-125%);
    opacity: 0;
  }
  15% {
    opacity: 1;
  }
  85% {
    opacity: 1;
  }
  100% {
    transform: translateX(125%);
    opacity: 0;
  }
`;

export const searchMatchHighlightStyles = css`
  position: relative;
  overflow: hidden;
  z-index: 2;
  animation: ${matchBorderGlow} 1.05s cubic-bezier(0.22, 1, 0.36, 1) forwards;

  &::after {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 4;
    background: linear-gradient(
      110deg,
      transparent 0%,
      rgba(28, 176, 246, 0.06) 28%,
      rgba(34, 211, 238, 0.28) 48%,
      rgba(63, 191, 138, 0.24) 56%,
      rgba(28, 176, 246, 0.06) 72%,
      transparent 100%
    );
    transform: translateX(-125%);
    animation: ${matchShimmerSweep} 0.62s cubic-bezier(0.22, 1, 0.36, 1) 1;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
    border-color: #22d3ee;
    box-shadow: 0 0 0 2px rgba(34, 211, 238, 0.45);
    background-image: linear-gradient(
      115deg,
      rgba(28, 176, 246, 0.14),
      rgba(34, 211, 238, 0.08),
      rgba(63, 191, 138, 0.12)
    );

    &::after {
      display: none;
    }
  }
`;
