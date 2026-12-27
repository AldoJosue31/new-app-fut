import React, { forwardRef, useState } from 'react';
import { RiUser3Line } from 'react-icons/ri';
import { DynamicTeamLogo } from '../../../../equipos/DynamicTeamLogo';
import { getStandingsExportAppearance } from '../standings/standingsExportStyles';
import { ExportPitchBackground } from '../shared/ExportPitchBackground';
import ExportSponsorBar from '../shared/ExportSponsorBar';
import { getSponsorSpace } from '../../../../../../utils/sponsorSettings';

const CHART_COLORS = ['#10b981', '#38bdf8', '#f59e0b', '#f97316', '#8b5cf6', '#ef4444', '#64748b'];
const EMPTY_MESSAGE = 'No hay goleadores para la jornada seleccionada.';
const singleLine = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 };
const twoLines = { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden', overflowWrap: 'anywhere' };

const ExportPlayerAvatar = ({ src, alt, size, colors }) => {
  const [failedSrc, setFailedSrc] = useState(null);
  const safeSrc = typeof src === 'string' && !src.startsWith('/api/player-photos/original/') ? src : null;
  const isMediated = Boolean(safeSrc?.startsWith('/api/player-photos/'));
  const hasImage = Boolean(safeSrc) && failedSrc !== safeSrc;
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', overflow: 'hidden', flexShrink: 0,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      border: `1px solid ${colors.border}`, backgroundColor: colors.zebra, color: colors.primary,
      boxSizing: 'border-box',
    }}>
      {hasImage ? (
        <img
          src={safeSrc} alt={alt} crossOrigin={isMediated ? undefined : 'anonymous'} onError={() => setFailedSrc(safeSrc)}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : <RiUser3Line size={size * 0.55} />}
    </div>
  );
};

function TeamLogo({ row, size }) {
  return row.team_logo ? (
    <img src={row.team_logo} alt="" crossOrigin="anonymous" style={{ width: size, height: size, objectFit: 'contain', flexShrink: 0 }} />
  ) : (
    <DynamicTeamLogo name={row.team_name || 'Equipo'} color={row.team_color} size={`${size}px`} />
  );
}

function SummaryStat({ label, value, colors }) {
  return (
    <div style={{
      ...panelStyle(colors), padding: '8px 12px', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', minWidth: 0, gap: 4,
    }}>
      <span style={{ fontSize: 16, fontWeight: 800, color: colors.subtext, textTransform: 'uppercase' }}>{label}</span>
      <strong style={{ ...singleLine, maxWidth: '100%', fontSize: 32, fontWeight: 900, color: colors.primary }}>{value}</strong>
    </div>
  );
}

function panelStyle(colors) {
  return {
    backgroundColor: colors.card,
    backgroundImage: colors.backgroundImage,
    borderRadius: colors.radius,
    border: `${colors.borderWidth}px solid ${colors.border}`,
    boxShadow: colors.shadow,
    overflow: 'hidden',
    boxSizing: 'border-box',
    minWidth: 0,
    minHeight: 0,
  };
}

function goalStyle(colors, fontSize) {
  return {
    display: 'inline-block', fontSize, fontWeight: 900, padding: '0.08em 0.25em',
    borderRadius: colors.pointsRadius, color: colors.pointsText, backgroundColor: colors.pointsBg,
  };
}

function PlayerDetails({ row, colors, fontSize, avatarSize, showTeam = false, wrapName = false }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: Math.min(12, avatarSize * 0.18), minWidth: 0 }}>
      <ExportPlayerAvatar src={row.photo_url} alt={row.name} size={avatarSize} colors={colors} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ ...(wrapName ? twoLines : singleLine), fontSize, fontWeight: 800, lineHeight: 1.1 }}>{row.name}</div>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 5,
          color: colors.subtext, fontSize: fontSize * 0.72, lineHeight: 1.15, minWidth: 0,
        }}>
          {row.dorsal != null && <span style={{ flexShrink: 0 }}>#{row.dorsal}</span>}
          {showTeam && (
            <>
              <TeamLogo row={row} size={fontSize * 0.78} />
              <span style={singleLine}>{row.team_name || 'Sin equipo'}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ScorerTable({ rows, colors, rowHeight, headerHeight, compact }) {
  const wrapName = rowHeight >= 60;
  const fontSize = Math.min(compact ? 24 : 32, rowHeight * (wrapName ? 0.3 : 0.36));
  const avatarSize = Math.min(compact ? 50 : 66, rowHeight * 0.64);
  const headerStyle = {
    height: headerHeight, color: colors.headerText, textTransform: 'uppercase',
    fontSize: Math.min(20, headerHeight * 0.43), padding: '0 6px',
    borderBottom: `${colors.headerBorderWidth}px solid ${colors.border}`,
  };
  return (
    <div style={panelStyle(colors)}>
      <table style={{ width: '100%', height: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', textAlign: 'center', color: colors.text }}>
        <colgroup>
          <col style={{ width: compact ? '12%' : '8%' }} />
          <col style={{ width: compact ? '68%' : '48%' }} />
          {!compact && <col style={{ width: '30%' }} />}
          <col style={{ width: compact ? '20%' : '14%' }} />
        </colgroup>
        <thead>
          <tr style={{ backgroundColor: colors.headerBg }}>
            <th scope="col" style={headerStyle}>#</th>
            <th scope="col" style={{ ...headerStyle, textAlign: 'left' }}>Jugador</th>
            {!compact && <th scope="col" style={{ ...headerStyle, textAlign: 'left' }}>Equipo</th>}
            <th scope="col" style={headerStyle}>Goles</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.rank} style={{
              height: rowHeight, backgroundColor: row.rank % 2 === 0 ? colors.zebra : 'transparent',
              borderBottom: `1px solid ${colors.border}`,
            }}>
              <td style={{ fontSize, fontWeight: 700, color: colors.subtext }}>{row.rank}</td>
              <td style={{ textAlign: 'left', padding: '0 6px' }}>
                <PlayerDetails row={row} colors={colors} fontSize={fontSize} avatarSize={avatarSize} showTeam={compact} wrapName={wrapName} />
              </td>
              {!compact && (
                <td style={{ padding: '0 6px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left', minWidth: 0 }}>
                    <TeamLogo row={row} size={avatarSize * 0.65} />
                    <span style={{ ...singleLine, fontSize: fontSize * 0.84, fontWeight: 700 }}>{row.team_name || 'Sin equipo'}</span>
                  </div>
                </td>
              )}
              <td><span style={goalStyle(colors, fontSize * 1.14)}>{row.goals}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ScorerBars({ rows, colors, rowHeight, headerHeight, compact, maxGoals }) {
  const wrapName = rowHeight >= 60;
  const fontSize = Math.min(compact ? 22 : 29, rowHeight * (wrapName ? 0.3 : 0.35));
  const avatarSize = Math.min(compact ? 44 : 58, rowHeight * 0.62);
  return (
    <div style={{ ...panelStyle(colors), display: 'flex', flexDirection: 'column' }}>
      <div style={{
        height: headerHeight, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0 16px', boxSizing: 'border-box', textTransform: 'uppercase',
        fontSize: Math.min(20, headerHeight * 0.43), fontWeight: 800, color: colors.headerText,
        backgroundColor: colors.headerBg, borderBottom: `${colors.headerBorderWidth}px solid ${colors.border}`,
      }}>
        <span>Jugador</span><span>Goles</span>
      </div>
      {rows.map((row) => (
        <div key={row.rank} style={{
          flex: 1, display: 'grid', gridTemplateColumns: compact ? '24px minmax(0, 1fr) 25% minmax(32px, auto)' : '45px minmax(0, 1fr) 38% minmax(70px, auto)',
          gap: 8, alignItems: 'center', padding: '0 10px', minHeight: 0,
          backgroundColor: row.rank % 2 === 0 ? colors.zebra : 'transparent',
          borderBottom: `1px solid ${colors.border}`,
        }}>
          <span style={{ fontSize: fontSize * 0.85, fontWeight: 700, color: colors.subtext, textAlign: 'center' }}>{row.rank}</span>
          <PlayerDetails row={row} colors={colors} fontSize={fontSize} avatarSize={avatarSize} showTeam wrapName={wrapName} />
          <div style={{ height: Math.max(5, Math.min(20, rowHeight * 0.29)), borderRadius: 5, backgroundColor: colors.zebra, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${row.goals / maxGoals * 100}%`, backgroundColor: colors.primary, borderRadius: 5 }} />
          </div>
          <span style={{ ...goalStyle(colors, fontSize * 1.12), justifySelf: 'center' }}>{row.goals}</span>
        </div>
      ))}
    </div>
  );
}

function ScorerPie({ rows, colors, isMobile, leagueColors, bodyHeight }) {
  const segments = rows.slice(0, 6).map((row, index) => ({
    ...row,
    color: index === 0 ? colors.primary : index === 1 && leagueColors?.secondary ? leagueColors.secondary : CHART_COLORS[index],
  }));
  const extraGoals = rows.slice(6).reduce((sum, row) => sum + row.goals, 0);
  if (extraGoals > 0) segments.push({ rank: 'others', name: 'Otros', team_name: 'Resto de goleadores', goals: extraGoals, color: CHART_COLORS[6] });

  const totalGoals = segments.reduce((sum, row) => sum + row.goals, 0);
  const circumference = 2 * Math.PI * 92;
  const chartSegments = segments.map((segment, index) => {
    const percentage = totalGoals > 0 ? segment.goals / totalGoals : 0;
    const offset = totalGoals > 0 ? segments.slice(0, index).reduce((sum, row) => sum + row.goals, 0) / totalGoals : 0;
    return { ...segment, percentage, offset };
  });

  const padding = isMobile ? 32 : 24;
  const gap = isMobile ? 30 : 20;
  const contentHeight = Math.max(100, bodyHeight - 2 * padding - 2 * colors.borderWidth);
  const desiredLegend = 42 + chartSegments.length * 68;
  const diameter = Math.min(isMobile ? 570 : 420,
    isMobile ? Math.max(120, contentHeight - gap - Math.min(desiredLegend, contentHeight * 0.48)) : contentHeight);
  const legendHeight = isMobile ? contentHeight - diameter - gap : contentHeight;
  const headerHeight = Math.min(42, Math.max(18, legendHeight / (chartSegments.length + 1)));
  const legendRowHeight = Math.min(72, Math.max(18, (legendHeight - headerHeight) / Math.max(1, chartSegments.length)));
  const nameSize = Math.min(23, legendRowHeight * 0.31);
  const teamSize = Math.min(16, legendRowHeight * 0.23);
  const countSize = Math.min(24, legendRowHeight * 0.43);
  const chartTypeScale = Math.min(1, diameter / 420);
  return (
    <div style={{
      ...panelStyle(colors), height: '100%', padding,
      display: 'flex', flexDirection: isMobile ? 'column' : 'row',
      alignItems: 'center', justifyContent: 'center', gap,
    }}>
      <div style={{ position: 'relative', width: diameter, height: diameter, flexShrink: 0 }}>
        <svg viewBox="0 0 240 240" width="100%" height="100%">
          <circle cx="120" cy="120" r="92" fill="none" stroke={colors.border} strokeWidth="34" opacity="0.42" />
          <g transform="rotate(-90 120 120)">
            {chartSegments.map((segment) => (
              <circle
                key={segment.rank} cx="120" cy="120" r="92" fill="none" stroke={segment.color} strokeWidth="34"
                strokeDasharray={`${segment.percentage * circumference} ${circumference}`}
                strokeDashoffset={-segment.offset * circumference}
              />
            ))}
          </g>
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontSize: 22 * chartTypeScale, fontWeight: 800, color: colors.subtext }}>TOTAL</span>
          <strong style={{ fontSize: 64 * chartTypeScale, color: colors.text, fontWeight: 900 }}>{totalGoals}</strong>
          <span style={{ fontSize: 23 * chartTypeScale, fontWeight: 700, color: colors.subtext }}>goles</span>
        </div>
      </div>
      <div style={{ width: isMobile ? '100%' : undefined, flex: isMobile ? '0 0 auto' : '1 1 auto', minWidth: 0 }}>
        <div style={{
          display: 'grid', gridTemplateColumns: '1fr 70px 85px', gap: 8, padding: '0 14px', borderRadius: colors.radius,
          height: headerHeight, boxSizing: 'border-box', alignItems: 'center', backgroundColor: colors.headerBg, color: colors.headerText, fontSize: Math.min(18, headerHeight * 0.5), fontWeight: 800,
        }}>
          <span>JUGADOR</span><span style={{ textAlign: 'right' }}>GOLES</span><span style={{ textAlign: 'right' }}>%</span>
        </div>
        {chartSegments.map((segment) => (
          <div key={segment.rank} style={{
            display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 70px 85px', alignItems: 'center',
            gap: 8, padding: '0 14px', height: legendRowHeight, boxSizing: 'border-box', overflow: 'hidden', borderBottom: `1px solid ${colors.border}`,
            backgroundColor: segment.rank % 2 === 0 ? colors.zebra : 'transparent',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <span style={{ width: Math.min(14, legendRowHeight * 0.3), height: Math.min(14, legendRowHeight * 0.3), borderRadius: '50%', backgroundColor: segment.color, flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ ...twoLines, fontSize: nameSize, fontWeight: 800, lineHeight: 1.15 }}>{segment.name}</div>
                <div style={{ ...singleLine, fontSize: teamSize, color: colors.subtext, lineHeight: 1.15 }}>{segment.team_name || 'Sin equipo'}</div>
              </div>
            </div>
            <span style={{ ...goalStyle(colors, countSize), justifySelf: 'end' }}>{segment.goals}</span>
            <span style={{ fontSize: Math.min(19, countSize), color: colors.subtext, fontWeight: 700, textAlign: 'right' }}>{(segment.percentage * 100).toFixed(1)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const GoleadoresExportLayout = forwardRef(({
  goleadores = [], torneo = {}, metaInfo = {}, themeMode = 'light', layoutMode = 'desktop',
  visualizationMode = 'table', showGeneratedDate = true, tableDesign = 'classic',
  backgroundDesign = 'solid', leagueColors = null, sponsorBands = null,
}, ref) => {
  const isMobile = layoutMode === 'mobile';
  const isDark = themeMode === 'dark';
  const { page, table: colors } = getStandingsExportAppearance({ themeMode, tableDesign, backgroundDesign, leagueColors });
  const rows = goleadores.map((row, index) => ({
    ...row,
    rank: index + 1,
    goals: Math.max(0, Number(row.goals) || 0),
    name: [row.first_name, row.last_name].filter(Boolean).join(' ').trim() || 'Jugador',
  }));

  const height = isMobile ? 1920 : 1350;
  const verticalPadding = isMobile ? 32 : 20;
  const topPadding = sponsorBands?.settings.edgeToEdge && sponsorBands.top.length ? 0 : verticalPadding;
  const bottomPadding = sponsorBands?.settings.edgeToEdge && sponsorBands.bottom.length ? 0 : verticalPadding;
  const gap = isMobile ? 20 : 12;
  const hasLogo = Boolean(metaInfo.leagueLogo);
  const headerHeight = isMobile ? (hasLogo ? 300 : 250) : (hasLogo ? 235 : 180);
  const summaryHeight = isMobile ? 116 : 104;
  const footerHeight = showGeneratedDate ? 34 : 0;
  const bodyHeight = height - topPadding - bottomPadding - gap * (showGeneratedDate ? 3 : 2) - headerHeight - summaryHeight - footerHeight - getSponsorSpace(sponsorBands, gap);
  const splitRows = rows.length > Math.min(isMobile ? 34 : 22, Math.max(1, Math.floor(bodyHeight / 32) - 1));
  const half = Math.ceil(rows.length / 2);
  const groups = splitRows ? [rows.slice(0, half), rows.slice(half)] : [rows];
  const tableHeaderHeight = Math.min(isMobile ? 62 : 54, bodyHeight / (Math.max(...groups.map((group) => group.length), 1) + 1));
  const maxGoals = Math.max(1, ...rows.map((row) => row.goals));
  const topScorer = rows[0];
  const logoSize = isMobile ? 260 : 210;

  return (
    <div ref={ref} style={{
      width: 1080, height, boxSizing: 'border-box',
      padding: `${topPadding}px ${isMobile ? 40 : 50}px ${bottomPadding}px`,
      backgroundColor: page.bg, backgroundImage: page.backgroundImage, color: page.text,
      fontFamily: 'Arial, sans-serif', fontVariantNumeric: 'tabular-nums',
      display: 'flex', flexDirection: 'column', gap,
      position: 'relative', isolation: 'isolate', overflow: 'hidden',
    }}>
      {backgroundDesign === 'pitch' && <ExportPitchBackground pageColors={page} isDark={isDark} leagueColors={leagueColors} />}
      {sponsorBands?.top.length > 0 && <ExportSponsorBar sponsors={sponsorBands.top} settings={sponsorBands.settings} page={page} isDark={isDark} position="top" />}

      <header style={{
        height: headerHeight, boxSizing: 'border-box', flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        borderBottom: `2px solid ${page.border}`, paddingBottom: isMobile ? 24 : 16,
      }}>
        {hasLogo && (
          <div style={{ width: logoSize, height: logoSize, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <img src={metaInfo.leagueLogo} alt="Logo Liga" crossOrigin="anonymous" style={{
              width: '100%', height: '100%', objectFit: 'contain',
              filter: isDark ? 'drop-shadow(0 4px 6px rgba(0,0,0,0.6))' : 'drop-shadow(0 4px 6px rgba(0,0,0,0.15))',
            }} />
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0, textAlign: 'center', padding: '0 20px' }}>
          <span style={{
            display: 'inline-block', maxWidth: '100%', fontSize: isMobile ? 16 : 14, fontWeight: 800,
            backgroundColor: page.primarySoft, color: page.primary, padding: '6px 16px',
            borderRadius: 30, textTransform: 'uppercase', letterSpacing: 1, ...singleLine,
          }}>{metaInfo.league || 'Liga Oficial'}</span>
          <h1 style={{ fontSize: isMobile ? 42 : 36, fontWeight: 900, margin: '12px 0 8px', lineHeight: 1.1, textTransform: 'uppercase' }}>
            Tabla de goleadores
          </h1>
          <div style={{ ...singleLine, fontSize: isMobile ? 22 : 18, fontWeight: 800, marginBottom: 8 }}>
            {torneo.name || 'Torneo'} • {metaInfo.division || 'División'}
          </div>
          <div style={{ ...singleLine, fontSize: isMobile ? 22 : 18, fontWeight: 700, color: page.subtext }}>
            {metaInfo.lastJornada || 'Sin iniciar'}
          </div>
        </div>
        {hasLogo && <div style={{ width: logoSize, flexShrink: 0 }} />}
      </header>

      <div style={{ height: summaryHeight, flexShrink: 0, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap }}>
        <SummaryStat label="Jugadores" value={rows.length} colors={colors} />
        <SummaryStat label="Goles totales" value={rows.reduce((sum, row) => sum + row.goals, 0)} colors={colors} />
        <SummaryStat label="Líder" value={topScorer ? `${topScorer.name.split(' ')[0]} (${topScorer.goals})` : 'Sin datos'} colors={colors} />
      </div>

      <div style={{ flex: 1, minHeight: 0 }}>
        {!rows.length ? (
          <div style={{ ...panelStyle(colors), height: '100%', display: 'grid', placeItems: 'center', color: colors.subtext, fontSize: 24, fontWeight: 700 }}>{EMPTY_MESSAGE}</div>
        ) : visualizationMode === 'pie' ? (
          <ScorerPie rows={rows} colors={colors} isMobile={isMobile} leagueColors={leagueColors} bodyHeight={bodyHeight} />
        ) : (
          <div style={{ height: '100%', display: 'grid', gridTemplateColumns: splitRows ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)', gap }}>
            {groups.map((group) => {
              const ScorerView = visualizationMode === 'bars' ? ScorerBars : ScorerTable;
              const rowHeight = (bodyHeight - tableHeaderHeight - colors.borderWidth * 2 - colors.headerBorderWidth) / group.length;
              return (
                <ScorerView key={group[0].rank} rows={group} colors={colors} rowHeight={rowHeight}
                  headerHeight={tableHeaderHeight} compact={splitRows} maxGoals={maxGoals} />
              );
            })}
          </div>
        )}
      </div>

      {showGeneratedDate && (
        <footer style={{ height: footerHeight, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', color: page.subtext, fontSize: isMobile ? 16 : 14, fontWeight: 700 }}>
          Generado el {new Date().toLocaleDateString()}
        </footer>
      )}
      {sponsorBands?.bottom.length > 0 && <ExportSponsorBar sponsors={sponsorBands.bottom} settings={sponsorBands.settings} page={page} isDark={isDark} position="bottom" />}
    </div>
  );
});

export default GoleadoresExportLayout;
