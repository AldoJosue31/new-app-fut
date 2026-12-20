import React, { memo, useCallback, useState } from 'react';
import styled, { useTheme } from 'styled-components';
import { StandingsJornadaSelector } from '../../StandingsJornadaSelector';
import { useTorneoGoleadoresLogic } from '../../../../../../hooks/useTorneoGoleadoresLogic';
import ExportDesignModal, { ExportDataControl } from '../shared/ExportDesignModal';
import { useExportTournamentMeta } from '../shared/useExportTournamentMeta';
import {
  getDefaultStandingsExportSettings,
  normalizeStandingsExportSettings,
} from '../standings/standingsExportPreferences.js';
import GoleadoresExportLayout from './GoleadoresExportLayout';

const MemoizedGoleadoresExportLayout = memo(GoleadoresExportLayout);
const FIXED_LIMIT_OPTIONS = [3, 5, 10, 15, 20, 50];
const CUSTOM_LIMIT_VALUE = 'custom';
const VISUALIZATION_OPTIONS = [
  { value: 'table', label: 'Tabla' },
  { value: 'bars', label: 'Barras' },
  { value: 'pie', label: 'Pastel' },
];

const sanitizeFilePart = (value, fallback) => String(value || fallback)
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/gi, '_')
  .replace(/^_+|_+$/g, '') || fallback;

const clampPlayerLimit = (value) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? 3 : Math.min(50, Math.max(3, parsed));
};

const getStorageKey = (torneoId) => `goleadores-export-settings:${torneoId || 'default'}`;

function readSettings(torneoId, isAppDark) {
  const defaults = {
    playerLimitMode: '10',
    customPlayerLimit: 10,
    visualizationMode: 'table',
    design: getDefaultStandingsExportSettings(isAppDark),
  };

  try {
    const saved = JSON.parse(window.localStorage.getItem(getStorageKey(torneoId)));
    if (!saved) return defaults;

    const limitMode = String(saved.playerLimitMode);
    return {
      playerLimitMode: limitMode === CUSTOM_LIMIT_VALUE || FIXED_LIMIT_OPTIONS.includes(Number(limitMode))
        ? limitMode : defaults.playerLimitMode,
      customPlayerLimit: clampPlayerLimit(saved.customPlayerLimit ?? defaults.customPlayerLimit),
      visualizationMode: VISUALIZATION_OPTIONS.some((option) => option.value === saved.visualizationMode)
        ? saved.visualizationMode : defaults.visualizationMode,
      design: normalizeStandingsExportSettings(saved.design, isAppDark),
    };
  } catch {
    return defaults;
  }
}

export default function GoleadoresExportModal({
  isOpen,
  onClose,
  goleadores = [],
  torneo,
  equipos,
  partidos,
  jornadas,
  reglas,
  goalEvents,
  initialJornadaView = 'recent',
  activeJornadaName: initialJornadaName,
  activeJornadaSummary: initialJornadaSummary,
}) {
  const theme = useTheme();
  const torneoId = torneo?.id;
  const [savedSettings] = useState(() => readSettings(torneoId, theme.bodyRgba === '32,32,32'));
  const [playerLimitMode, setPlayerLimitMode] = useState(savedSettings.playerLimitMode);
  const [customPlayerLimit, setCustomPlayerLimit] = useState(savedSettings.customPlayerLimit);
  const [visualizationMode, setVisualizationMode] = useState(savedSettings.visualizationMode);
  const [selectedJornadaView, setSelectedJornadaView] = useState(initialJornadaView);

  const {
    goleadores: jornadaScorers,
    effectiveJornada,
    jornadasConfirmadasForDropdown,
    activeJornadaName,
    activeJornadaSummary,
    isLoading,
  } = useTorneoGoleadoresLogic({
    torneo,
    equipos,
    partidos,
    jornadasProp: jornadas,
    reglas,
    selectedJornadaView,
    goleadoresFallback: goleadores,
    goalEventsProp: goalEvents,
  });

  const { metaInfo, loading } = useExportTournamentMeta(isOpen, torneoId);
  const resolvedPlayerLimit = clampPlayerLimit(playerLimitMode === CUSTOM_LIMIT_VALUE ? customPlayerLimit : playerLimitMode);
  const hasJornadaSelection = Array.isArray(partidos);
  const sourceRows = hasJornadaSelection ? jornadaScorers : goleadores;
  const rows = (Array.isArray(sourceRows) ? sourceRows : []).slice(0, resolvedPlayerLimit);
  const jornadaLabel = hasJornadaSelection
    ? (activeJornadaSummary || activeJornadaName)
    : (initialJornadaSummary || initialJornadaName);

  const saveSettings = useCallback((design) => {
    if (!torneoId) return;
    try {
      window.localStorage.setItem(getStorageKey(torneoId), JSON.stringify({
        playerLimitMode,
        customPlayerLimit: clampPlayerLimit(customPlayerLimit),
        visualizationMode,
        design: { ...savedSettings.design, ...design },
      }));
    } catch (error) {
      console.error('Error saving goleadores export settings:', error);
    }
  }, [torneoId, playerLimitMode, customPlayerLimit, visualizationMode, savedSettings.design]);

  const getFileName = (isMobileLayout) => [
    'Goleadores',
    sanitizeFilePart(metaInfo.league, 'Liga'),
    sanitizeFilePart(metaInfo.division, 'Division'),
    sanitizeFilePart(torneo?.name, 'Torneo'),
    sanitizeFilePart(jornadaLabel, 'Jornada'),
    sanitizeFilePart(visualizationMode, 'Vista'),
    `Top_${resolvedPlayerLimit}`,
    isMobileLayout ? 'Story' : 'Post',
  ].join('_');

  const changeLimit = (event) => {
    const mode = event.target.value;
    setPlayerLimitMode(mode);
    if (mode !== CUSTOM_LIMIT_VALUE) setCustomPlayerLimit(clampPlayerLimit(mode));
  };

  const contentLabel = visualizationMode === 'table' ? 'tabla' : 'gráfico';

  return (
    <ExportDesignModal
      isOpen={isOpen}
      onClose={onClose}
      title="Exportar Goleadores"
      savedSettings={savedSettings.design}
      onSettingsChange={saveSettings}
      isPreviewLoading={loading || (hasJornadaSelection && isLoading)}
      layoutComponent={MemoizedGoleadoresExportLayout}
      leagueColors={metaInfo.leagueColors}
      layoutProps={{
        goleadores: rows,
        torneo,
        metaInfo: { ...metaInfo, lastJornada: jornadaLabel || 'Sin iniciar' },
        visualizationMode,
      }}
      getFileName={getFileName}
      captionId="goleadores-style-description"
      contentLabel={contentLabel}
      describeStyle={(description) => description.replace('puntos', 'goles').replace('la tabla', visualizationMode === 'table' ? 'la tabla' : 'el gráfico')}
      renderDataControls={(isExporting) => (
        <>
          {hasJornadaSelection && (
            <ExportDataControl>
              <label htmlFor="goleadores-export-jornada">Jornada <span>a exportar</span></label>
              <StandingsJornadaSelector
                id="goleadores-export-jornada"
                selected={selectedJornadaView}
                onChange={setSelectedJornadaView}
                effectiveJornada={effectiveJornada}
                jornadasOptions={jornadasConfirmadasForDropdown}
                disabled={isExporting}
              />
            </ExportDataControl>
          )}
          <ScorerControls>
            <div className="visualization-options" role="group" aria-label="Visualización de goleadores">
              {VISUALIZATION_OPTIONS.map(({ value, label }) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={visualizationMode === value}
                  onClick={() => setVisualizationMode(value)}
                  disabled={isExporting}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="player-limit">
              <label htmlFor="goleadores-limit">Jugadores</label>
              <select id="goleadores-limit" value={playerLimitMode} onChange={changeLimit} disabled={isExporting}>
                {FIXED_LIMIT_OPTIONS.map((option) => <option key={option} value={option}>Top {option}</option>)}
                <option value={CUSTOM_LIMIT_VALUE}>Personalizado</option>
              </select>
              {playerLimitMode === CUSTOM_LIMIT_VALUE && (
                <input
                  aria-label="Cantidad de jugadores (3 a 50)"
                  type="number"
                  min="3"
                  max="50"
                  value={customPlayerLimit}
                  onChange={(event) => setCustomPlayerLimit(event.target.value)}
                  onBlur={() => setCustomPlayerLimit(clampPlayerLimit(customPlayerLimit))}
                  disabled={isExporting}
                />
              )}
            </div>
          </ScorerControls>
        </>
      )}
    />
  );
}

const ScorerControls = styled(ExportDataControl)`
  flex-wrap: wrap;
  gap: 8px 16px;

  > div {
    flex: 0 1 auto;
  }

  .visualization-options {
    display: inline-flex;
    padding: 3px;
    border: 1px solid ${({ theme }) => theme.tournamentDashboard?.border || theme.bg4};
    border-radius: 12px;
    background: ${({ theme }) => theme.tournamentDashboard?.surface || theme.bgcards || theme.bg};
  }

  .visualization-options button {
    min-height: 34px;
    padding: 6px 12px;
    border: 1px solid transparent;
    border-radius: 9px;
    font-size: 0.8rem;
    font-weight: 700;
    color: ${({ theme }) => theme.text};
    background: transparent;
    cursor: pointer;
  }

  .visualization-options button[aria-pressed="true"] {
    border-color: ${({ theme }) => theme.tournamentDashboard?.primary || theme.primary};
    color: ${({ theme }) => theme.tournamentDashboard?.hero?.accentStrong || theme.primary};
    background: ${({ theme }) => theme.tournamentDashboard?.primarySoft || theme.bg6};
  }

  .visualization-options button:focus-visible {
    outline: 2px solid ${({ theme }) => theme.tournamentDashboard?.primary || theme.primary};
    outline-offset: 2px;
  }

  button:disabled, select:disabled, input:disabled { cursor: not-allowed; opacity: 0.55; }

  .player-limit {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .player-limit input {
    width: 72px;
  }

  @media (max-width: 520px) {
    gap: 6px 10px;
    .visualization-options button { min-height: 32px; padding: 6px 8px; }
    .player-limit label {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .player-limit input { width: 60px; }
  }
`;
