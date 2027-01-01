export function CedulaScanIcon({ size = 48, className = "", ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`lp-icon lp-icon-scan ${className}`.trim()}
      {...props}
    >
      {/* Back stacked match sheet */}
      <rect
        x="13"
        y="5.5"
        width="24"
        height="32"
        rx="4.5"
        fill="var(--lp-tint)"
        fillOpacity="0.45"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeOpacity="0.32"
      />
      {/* Main match sheet body */}
      <path
        d="M9.5 11C9.5 8.8 11.3 7 13.5 7H29L35.5 13.5V37C35.5 39.2 33.7 41 31.5 41H13.5C11.3 41 9.5 39.2 9.5 37V11Z"
        fill="var(--lp-surface)"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Folded sheet corner */}
      <path
        d="M29 7V12C29 12.8 29.7 13.5 30.5 13.5H35.5"
        fill="var(--lp-tint)"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      {/* Match scoreboard header */}
      <rect x="13" y="12" width="13.5" height="6" rx="2" fill="var(--lp-tint)" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.45" />
      <circle cx="16.2" cy="15" r="1.35" fill="var(--lp-hero-blue)" />
      <path d="M19 15H20.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="23.3" cy="15" r="1.35" fill="currentColor" />

      {/* Roster rows + sequential AI verification dots */}
      <path d="M13.5 22.5H25.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.78" />
      <circle className="ic-scan-dot ic-d1" cx="30.5" cy="22.5" r="1.7" fill="var(--lp-hero-blue)" />

      <path d="M13.5 28H27" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.62" />
      <circle className="ic-scan-dot ic-d2" cx="30.5" cy="28" r="1.7" fill="var(--lp-hero-blue)" />

      <path d="M13.5 33.5H22.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.5" />
      <circle className="ic-scan-dot ic-d3" cx="30.5" cy="33.5" r="1.7" fill="var(--lp-hero-blue)" />

      {/* Outer scanner viewfinder brackets */}
      <g className="ic-scan-corners">
        <path d="M4.5 14V8.5C4.5 6.3 6.3 4.5 8.5 4.5H13.5" stroke="var(--lp-hero-blue)" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M43.5 14V8.5C43.5 6.3 41.7 4.5 39.5 4.5H34.5" stroke="var(--lp-hero-blue)" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M4.5 34V39.5C4.5 41.7 6.3 43.5 8.5 43.5H13.5" stroke="var(--lp-hero-blue)" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M43.5 34V39.5C43.5 41.7 41.7 43.5 39.5 43.5H34.5" stroke="var(--lp-hero-blue)" strokeWidth="2.2" strokeLinecap="round" />
      </g>

      {/* Active laser scan beam + glow */}
      <g className="ic-scan-beam">
        <rect x="6.5" y="21.5" width="35" height="4.5" rx="2" fill="var(--lp-hero-blue)" fillOpacity="0.2" />
        <path d="M3.5 25.5H44.5" stroke="var(--lp-hero-blue)" strokeWidth="2.3" strokeLinecap="round" />
        <circle cx="6.5" cy="25.5" r="1.5" fill="var(--lp-hero-blue)" />
        <circle cx="41.5" cy="25.5" r="1.5" fill="var(--lp-hero-blue)" />
      </g>
    </svg>
  );
}

export function SponsorExportIcon({ size = 48, className = "", ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`lp-icon lp-icon-export ${className}`.trim()}
      {...props}
    >
      {/* Back 9:16 Story frame */}
      <g className="ic-export-back">
        <rect
          x="22.5"
          y="4.5"
          width="19.5"
          height="32"
          rx="4.2"
          fill="var(--lp-tint)"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeOpacity="0.52"
        />
        <path d="M27 10.5H37.5M27 14.5H35" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.4" />
        <rect x="26" y="28.5" width="12.5" height="4" rx="2" fill="var(--lp-hero-blue)" fillOpacity="0.28" />
      </g>

      {/* Main 4:5 Post graphic card */}
      <g className="ic-export-front">
        <rect x="4.5" y="10" width="28" height="33" rx="4.8" fill="var(--lp-surface)" stroke="currentColor" strokeWidth="2" />
        {/* League branded header with pitch arc hint */}
        <path d="M5.5 14.5C5.5 12.6 7.1 11 9 11H28C29.9 11 31.5 12.6 31.5 14.5V18.5H5.5V14.5Z" fill="var(--lp-hero-blue)" />
        <circle cx="27" cy="14.8" r="3" stroke="#fff" strokeOpacity="0.28" strokeWidth="1.2" />
        <path d="M9 14.8H19" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />

        {/* Standings table rows with rank pips */}
        <circle cx="9.5" cy="23" r="1.25" fill="var(--lp-hero-blue)" />
        <path d="M13 23H22.5M26.5 23H28.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />

        <circle cx="9.5" cy="27.5" r="1.25" fill="currentColor" fillOpacity="0.55" />
        <path d="M13 27.5H20.5M26.5 27.5H28.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeOpacity="0.68" />

        <circle cx="9.5" cy="31.8" r="1.25" fill="currentColor" fillOpacity="0.38" />
        <path d="M13 31.8H18.5M26.5 31.8H28.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.48" />

        {/* Bottom sponsor bar with 3 distinct geometric brand marks */}
        <g className="ic-export-sponsors">
          <rect x="7.8" y="35.2" width="21.4" height="5.2" rx="2.6" fill="var(--lp-tint)" stroke="var(--lp-hero-blue)" strokeWidth="1.5" />
          <rect x="11.2" y="36.6" width="2.4" height="2.4" rx="0.5" transform="rotate(45 12.4 37.8)" fill="var(--lp-hero-blue)" />
          <circle cx="18.5" cy="37.8" r="1.35" fill="currentColor" />
          <path d="M24.5 36.4L26 37.2V38.5C26 39.2 25.3 39.7 24.5 40C23.7 39.7 23 39.2 23 38.5V37.2L24.5 36.4Z" fill="var(--lp-hero-blue)" />
        </g>
      </g>

      {/* Floating verified identity badge */}
      <g className="ic-export-badge">
        <circle cx="37.5" cy="12.5" r="5.8" fill="var(--lp-hero-blue)" stroke="var(--lp-bg)" strokeWidth="2.2" />
        <path d="M35.1 12.6L36.8 14.3L40.1 10.9" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export function DelegateQrIcon({ size = 48, className = "", ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`lp-icon lp-icon-qr ${className}`.trim()}
      {...props}
    >
      {/* Subtle outer corner ticks */}
      <path d="M3.5 9V5.5C3.5 4.4 4.4 3.5 5.5 3.5H9M32 3.5H35.5C36.6 3.5 37.5 4.4 37.5 5.5V9M3.5 32V35.5C3.5 36.6 4.4 37.5 5.5 37.5H9" stroke="var(--lp-hero-blue)" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.55" />

      {/* Top-left QR finder */}
      <g className="ic-qr-finder ic-f1">
        <rect x="6" y="6" width="12.5" height="12.5" rx="3.2" fill="var(--lp-tint)" stroke="currentColor" strokeWidth="2" />
        <rect x="10.2" y="10.2" width="4.1" height="4.1" rx="1.1" fill="currentColor" />
      </g>

      {/* Top-right QR finder */}
      <g className="ic-qr-finder ic-f2">
        <rect x="22.5" y="6" width="12.5" height="12.5" rx="3.2" fill="var(--lp-tint)" stroke="currentColor" strokeWidth="2" />
        <rect x="26.7" y="10.2" width="4.1" height="4.1" rx="1.1" fill="var(--lp-hero-blue)" />
      </g>

      {/* Bottom-left QR finder */}
      <g className="ic-qr-finder ic-f3">
        <rect x="6" y="22.5" width="12.5" height="12.5" rx="3.2" fill="var(--lp-tint)" stroke="currentColor" strokeWidth="2" />
        <rect x="10.2" y="26.7" width="4.1" height="4.1" rx="1.1" fill="currentColor" />
      </g>

      {/* Authentic QR timing & data matrix modules */}
      <g className="ic-qr-bits">
        <circle cx="20.5" cy="9.5" r="1" fill="currentColor" fillOpacity="0.5" />
        <circle cx="20.5" cy="14.5" r="1" fill="currentColor" fillOpacity="0.5" />
        <circle cx="9.5" cy="20.5" r="1" fill="currentColor" fillOpacity="0.5" />
        <circle cx="14.5" cy="20.5" r="1" fill="currentColor" fillOpacity="0.5" />
        <rect x="21.5" y="21.5" width="3.8" height="3.8" rx="1.1" fill="currentColor" fillOpacity="0.72" />
        <rect x="27" y="21" width="3.2" height="3.2" rx="0.9" fill="var(--lp-hero-blue)" fillOpacity="0.75" />
        <rect x="21.5" y="27.5" width="3.6" height="3.6" rx="1" fill="currentColor" fillOpacity="0.5" />
        <rect x="21.5" y="33" width="3.2" height="3.2" rx="0.9" fill="currentColor" fillOpacity="0.38" />
      </g>

      {/* Overlapping delegate approval shield */}
      <g className="ic-qr-shield">
        <path
          d="M35 21L43 24.2V31.2C43 36.8 39.5 41.2 35 43.2C30.5 41.2 27 36.8 27 31.2V24.2L35 21Z"
          fill="var(--lp-hero-blue)"
          stroke="var(--lp-bg)"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
        <path
          d="M35 23.6L40.6 25.9V31C40.6 35.1 38.1 38.4 35 40.1C31.9 38.4 29.4 35.1 29.4 31V25.9L35 23.6Z"
          stroke="#fff"
          strokeOpacity="0.28"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        <path
          className="ic-qr-check"
          d="M31.6 32.1L34 34.5L38.7 29.5"
          stroke="#fff"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

export function BracketRulesIcon({ size = 48, className = "", ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`lp-icon lp-icon-bracket ${className}`.trim()}
      {...props}
    >
      {/* Base bracket structure */}
      <path d="M7 10.5H14.5V20.5H7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" strokeOpacity="0.65" />
      <path d="M7 27.5H14.5V37.5H7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" strokeOpacity="0.65" />
      <path d="M14.5 15.5H21.5V32.5H14.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" strokeOpacity="0.72" />
      <path d="M21.5 24H28" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.45" />

      {/* Highlighted champion progression path */}
      <path
        className="ic-bracket-win"
        d="M7 10.5H14.5V15.5H21.5V24H28.5"
        stroke="var(--lp-hero-blue)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Team seed nodes */}
      <g className="ic-bracket-seeds">
        <rect x="3.2" y="8.3" width="4.4" height="4.4" rx="1.5" fill="var(--lp-hero-blue)" />
        <rect x="3.2" y="18.3" width="4.4" height="4.4" rx="1.5" fill="var(--lp-tint)" stroke="currentColor" strokeWidth="1.4" />
        <rect x="3.2" y="25.3" width="4.4" height="4.4" rx="1.5" fill="var(--lp-tint)" stroke="currentColor" strokeWidth="1.4" />
        <rect x="3.2" y="35.3" width="4.4" height="4.4" rx="1.5" fill="var(--lp-hero-blue)" fillOpacity="0.75" />
      </g>

      {/* Championship crest */}
      <g className="ic-bracket-crest">
        <path
          d="M36 13.5L43.5 16.6V23.8C43.5 29.4 40.2 33.6 36 35.6C31.8 33.6 28.5 29.4 28.5 23.8V16.6L36 13.5Z"
          fill="var(--lp-tint)"
          stroke="var(--lp-hero-blue)"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M36 16.3L41 18.4V23.5C41 27.5 38.8 30.6 36 32.2C33.2 30.6 31 27.5 31 23.5V18.4L36 16.3Z"
          stroke="var(--lp-hero-blue)"
          strokeOpacity="0.32"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <path
          className="ic-bracket-star"
          d="M36 19.2L37.4 22L40.5 22.4L38.2 24.6L38.8 27.7L36 26.2L33.2 27.7L33.8 24.6L31.5 22.4L34.6 22L36 19.2Z"
          fill="var(--lp-hero-blue)"
        />
      </g>
    </svg>
  );
}

export function PreMatchScheduleIcon({ size = 30, className = "", ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 30 30"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`lp-icon lp-icon-schedule ${className}`.trim()}
      {...props}
    >
      <rect x="3.5" y="5.5" width="22" height="20" rx="4.2" fill="var(--lp-surface)" stroke="currentColor" strokeWidth="1.9" />
      <path d="M4.5 9.5C4.5 7.8 5.8 6.5 7.5 6.5H21.5C23.2 6.5 24.5 7.8 24.5 9.5V11.5H4.5V9.5Z" fill="var(--lp-tint)" />
      <path d="M3.5 11.5H25.5" stroke="currentColor" strokeWidth="1.7" />
      <path className="ic-sched-rings" d="M9.5 3.5V7.2M19.5 3.5V7.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      {/* Matchup rows */}
      <g className="ic-sched-rows">
        <circle cx="8" cy="16" r="1.3" fill="var(--lp-hero-blue)" />
        <path d="M11 16H15.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="8" cy="20.5" r="1.3" fill="currentColor" fillOpacity="0.6" />
        <path d="M11 20.5H14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.7" />
      </g>
      {/* Floating check badge */}
      <g className="ic-sched-badge">
        <circle cx="21.5" cy="20.5" r="5" fill="var(--lp-hero-blue)" stroke="var(--lp-surface)" strokeWidth="1.8" />
        <path className="ic-sched-check" d="M19.4 20.6L20.9 22.1L23.8 19.1" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export function MatchdayCedulaIcon({
  size = 30,
  accentColor = "var(--lp-hero-blue)",
  tintColor = "var(--lp-tint)",
  className = "",
  ...props
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 30 30"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`lp-icon lp-icon-cedula ${className}`.trim()}
      {...props}
    >
      <rect x="6.5" y="4.5" width="17" height="21" rx="3.4" fill={tintColor} stroke="currentColor" strokeWidth="1.9" />
      <rect x="9.5" y="8" width="11" height="3.6" rx="1.4" fill="currentColor" fillOpacity="0.18" />
      <path d="M9.8 15H18.5M9.8 19.2H15.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeOpacity="0.75" />
      <circle cx="19.5" cy="19.2" r="1.2" fill={accentColor} />
      <g className="ic-ced-corners">
        <path d="M3.5 9V6.5C3.5 4.8 4.8 3.5 6.5 3.5H9M26.5 9V6.5C26.5 4.8 25.2 3.5 23.5 3.5H21" stroke={accentColor} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M3.5 21V23.5C3.5 25.2 4.8 26.5 6.5 26.5H9M26.5 21V23.5C26.5 25.2 25.2 26.5 23.5 26.5H21" stroke={accentColor} strokeWidth="1.8" strokeLinecap="round" />
      </g>
      <g className="ic-ced-beam">
        <path d="M2.8 15H27.2" stroke={accentColor} strokeWidth="2.1" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function PostMatchPublishIcon({ size = 30, className = "", ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 30 30"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`lp-icon lp-icon-publish ${className}`.trim()}
      {...props}
    >
      {/* Standings podium bars */}
      <rect className="ic-pub-bar ic-b2" x="3.8" y="14.5" width="5.8" height="10.5" rx="1.9" fill="var(--lp-tint)" stroke="currentColor" strokeWidth="1.8" />
      <rect className="ic-pub-bar ic-b1" x="12.1" y="9.5" width="5.8" height="15.5" rx="1.9" fill="var(--lp-hero-blue)" stroke="var(--lp-hero-blue)" strokeWidth="1.8" />
      <circle className="ic-pub-star" cx="15" cy="12.5" r="1.2" fill="#fff" />
      <rect className="ic-pub-bar ic-b3" x="20.4" y="17.2" width="5.8" height="7.8" rx="1.9" fill="var(--lp-tint)" stroke="currentColor" strokeWidth="1.8" />
      {/* Broadcast waves */}
      <path className="ic-pub-wave ic-w1" d="M20.2 8.2C21.5 8.8 22.5 9.8 23 11.1" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path className="ic-pub-wave ic-w2" d="M19.2 4.8C22.1 5.7 24.3 7.9 25.2 10.7" stroke="var(--lp-hero-blue)" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function LeagueCrestIcon({ size = 40, className = "", ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`lp-icon lp-icon-crest ${className}`.trim()}
      {...props}
    >
      {/* Heraldic outer shield */}
      <path
        d="M20 3.5L34 8.7V19.6C34 28 28.1 33.8 20 36.6C11.9 33.8 6 28 6 19.6V8.7L20 3.5Z"
        fill="#68d2ff"
        fillOpacity="0.16"
        stroke="#68d2ff"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      {/* Inner rim */}
      <path
        d="M20 6.5L31.2 10.7V19.4C31.2 26.2 26.5 31 20 33.4C13.5 31 8.8 26.2 8.8 19.4V10.7L20 6.5Z"
        stroke="#9ce2ff"
        strokeOpacity="0.32"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      {/* Trophy cup + handles + star */}
      <g className="ic-crest-cup">
        <path
          d="M14.2 13.8H25.8V18.2C25.8 21.4 23.2 24 20 24C16.8 24 14.2 21.4 14.2 18.2V13.8Z"
          fill="#68d2ff"
          fillOpacity="0.3"
          stroke="#b6e9ff"
          strokeWidth="1.8"
        />
        <path d="M14.2 15.4H11.6C11.6 18.1 12.6 19.6 14.7 20.1M25.8 15.4H28.4C28.4 18.1 27.4 19.6 25.3 20.1" stroke="#68d2ff" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M20 24V28.2M16.4 28.2H23.6" stroke="#b6e9ff" strokeWidth="1.9" strokeLinecap="round" />
      </g>
      <circle className="ic-crest-star" cx="20" cy="10.4" r="1.4" fill="#b6e9ff" />
    </svg>
  );
}

export function ScoreboardMatchIcon({ size = 22, className = "", ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 22 22"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`lp-icon lp-icon-score ${className}`.trim()}
      {...props}
    >
      <path d="M6.5 3V5M15.5 3V5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <rect x="2" y="4.8" width="18" height="12.8" rx="3.2" fill="var(--lp-tint)" stroke="currentColor" strokeWidth="1.7" />
      <path d="M11 5.5V17" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.4" />
      <rect className="ic-score-left" x="4.8" y="8.6" width="3.6" height="5.2" rx="1.2" fill="var(--lp-hero-blue)" />
      <rect className="ic-score-right" x="13.6" y="8.6" width="3.6" height="5.2" rx="1.2" fill="currentColor" fillOpacity="0.82" />
    </svg>
  );
}

export function SponsorRibbonIcon({ size = 20, className = "", ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`lp-icon lp-icon-ribbon ${className}`.trim()}
      {...props}
    >
      <rect x="1.8" y="4.4" width="16.4" height="11.2" rx="3" fill="var(--lp-tint)" stroke="currentColor" strokeWidth="1.5" />
      <path d="M4.2 7H15.8" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.3" strokeLinecap="round" />
      <rect className="ic-rib-1" x="4.7" y="9.8" width="2.4" height="2.4" rx="0.5" transform="rotate(45 5.9 11)" fill="var(--lp-hero-blue)" />
      <circle className="ic-rib-2" cx="10" cy="11" r="1.45" fill="currentColor" />
      <circle className="ic-rib-3" cx="14.2" cy="11" r="1.45" fill="var(--lp-hero-blue)" />
    </svg>
  );
}
