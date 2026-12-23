import React from "react";

export function ExportPitchBackground({ pageColors, isDark, leagueColors }) {
    return (
        <svg aria-hidden="true" viewBox="0 0 1080 1350" preserveAspectRatio="xMidYMid slice" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', color: leagueColors?.primary ? pageColors.primary : isDark ? '#b4dec3' : '#417c55', opacity: 0.18, zIndex: -1, pointerEvents: 'none' }}>
            <g fill="none" stroke="currentColor" strokeWidth="3">
                <rect x="32" y="32" width="1016" height="1286" />
                <path d="M32 675H1048" />
                <circle cx="540" cy="675" r="160" />
                <rect x="290" y="32" width="500" height="180" />
                <rect x="390" y="32" width="300" height="76" />
                <rect x="290" y="1138" width="500" height="180" />
                <rect x="390" y="1242" width="300" height="76" />
            </g>
        </svg>
    );
}
