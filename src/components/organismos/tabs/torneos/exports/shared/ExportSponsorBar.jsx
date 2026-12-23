import React from 'react';
import { getSponsorBandMetrics, getSponsorRows } from '../../../../../../utils/sponsorSettings';

export default function ExportSponsorBar({ sponsors = [], settings, page, isDark = false, position, style }) {
  const { height } = getSponsorBandMetrics(sponsors, settings);
  if (!height) return null;

  const tone = settings.tone === 'auto' ? (isDark ? 'dark' : 'light') : settings.tone;
  const surface = tone === 'custom' ? settings.color : tone === 'dark' ? '#16202a' : '#f8fafc';
  const light = tone === 'light' || (tone === 'custom' && isLightColor(surface));
  const text = settings.style === 'integrated' ? page.text : light ? '#17212b' : '#f5f7fa';
  const integrated = settings.style === 'integrated';
  const rows = getSponsorRows(sponsors, settings);

  return (
    <section aria-label="Patrocinadores" data-sponsor-position={position} style={{
      height, flexShrink: 0, display: 'flex', flexDirection: 'column', boxSizing: 'border-box',
      backgroundColor: integrated ? 'transparent' : surface,
      border: integrated ? 'none' : `1px solid ${page.border || '#d1d5db'}`,
      borderRadius: integrated || settings.edgeToEdge ? 0 : 14, padding: integrated ? '8px 12px' : '10px 16px',
      ...(settings.edgeToEdge ? { width: 1080, alignSelf: 'center', border: 'none' } : {}),
      gap: 6, color: text, overflow: 'hidden', ...style,
    }}>
      {settings.label && <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 17, letterSpacing: '0.04em', lineHeight: '20px' }}>{settings.label}</div>}
      {rows.map((row, rowIndex) => (
        <div key={rowIndex} data-sponsor-row={rowIndex} style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'stretch', justifyContent: 'center', gap: settings.gap }}>
          {row.map((sponsor, index) => {
            const featured = settings.style === 'hierarchy' && rowIndex === 0 && index === 0;
            const scale = Math.min(1.5, Math.max(0.5, Number(sponsor.display_scale) || 1));
            const imageSize = scale / 1.5 * 100 * (settings.style === 'hierarchy' && !featured ? 0.84 : 1);
            const tile = sponsor.tile_color || (settings.style === 'tiles' ? (light ? '#fff' : '#25313b') : 'transparent');
            return (
              <div key={sponsor.id} data-sponsor-id={sponsor.id} style={{
                flex: `${featured ? 1.65 : 1} 1 0`, minWidth: 0, maxWidth: featured ? 350 : 270,
                backgroundColor: tile, borderRadius: tile === 'transparent' ? 0 : 9,
                display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '5px 8px', boxSizing: 'border-box', overflow: 'hidden',
              }}>
                {sponsor.imageSrc ? <img src={sponsor.imageSrc} alt={sponsor.name} style={{
                  width: `${imageSize}%`, height: `${imageSize}%`, objectFit: 'contain', display: 'block',
                }} /> : <strong style={{ fontSize: 16, textAlign: 'center', overflowWrap: 'anywhere' }}>{sponsor.name}</strong>}
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}

function isLightColor(hex) {
  const parts = hex.slice(1).match(/.{2}/g).map((part) => parseInt(part, 16));
  return parts[0] * 0.299 + parts[1] * 0.587 + parts[2] * 0.114 > 150;
}
