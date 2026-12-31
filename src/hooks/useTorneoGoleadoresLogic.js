import { useEffect, useMemo, useState } from 'react';
import { getGoalEventsByTournamentService } from '../services/estadisticas';
import { getErrorDetails, isAbortError } from '../utils/errorUtils';
import {
  getOfficialJornadaNumberForMatch,
  useTorneoStandingsLogic,
} from './useTorneoStandingsLogic';
import {
  getMatchJornadaName,
  isPlayoffJornadaName,
  isRepechajeJornadaName,
} from '../utils/playoffUtils';

const normalizeGoalEventType = (eventType = '') =>
  String(eventType || '').trim().toLowerCase();

const isGoalEventType = (eventType = '') => {
  const normalized = normalizeGoalEventType(eventType);
  return (
    (normalized.includes('gol') || normalized.includes('goal')) &&
    !normalized.includes('auto') &&
    !normalized.includes('own')
  );
};

const buildFullName = (player = {}) =>
  [player?.first_name, player?.last_name].filter(Boolean).join(' ').trim();

const normalizeScorerRow = (row = {}, equiposById = new Map()) => {
  const playerId = row?.player_id ?? row?.id ?? null;
  const teamId = row?.team_id ?? null;
  const teamData =
    equiposById.get(String(teamId)) ||
    equiposById.get(Number(teamId)) ||
    null;

  return {
    player_id: playerId,
    first_name: row?.first_name || '',
    last_name: row?.last_name || '',
    dorsal: row?.dorsal ?? null,
    photo_url: row?.photo_url || null,
    team_id: teamId,
    team_name: row?.team_name || teamData?.name || 'Sin equipo',
    team_logo: row?.team_logo || teamData?.logo_url || null,
    team_color: row?.team_color || teamData?.color || null,
    goals: Number(row?.goals ?? 0),
  };
};

const sortScorers = (a, b) => {
  if (b.goals !== a.goals) return b.goals - a.goals;

  const fullNameA = buildFullName(a) || 'Jugador';
  const fullNameB = buildFullName(b) || 'Jugador';

  return fullNameA.localeCompare(fullNameB, 'es', { sensitivity: 'base' });
};

const GOAL_EVENTS_CACHE_TTL_MS = 15_000;
const MAX_GOAL_EVENTS_CACHE_ENTRIES = 12;
const goalEventsCache = new Map();

const buildFinishedMatchesSignature = (partidos = []) => {
  if (!Array.isArray(partidos) || partidos.length === 0) return '0';
  return partidos
    .map((m) => `${m?.id ?? ''}:${m?.status ?? ''}:${m?.goals1 ?? ''}-${m?.goals2 ?? ''}`)
    .sort()
    .join('|');
};

const readGoalEventsCache = (key) => {
  if (!key) return null;
  const entry = goalEventsCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > GOAL_EVENTS_CACHE_TTL_MS) {
    goalEventsCache.delete(key);
    return null;
  }
  return entry.data;
};

const writeGoalEventsCache = (key, data) => {
  if (!key) return;
  goalEventsCache.delete(key);
  goalEventsCache.set(key, { data, fetchedAt: Date.now() });
  while (goalEventsCache.size > MAX_GOAL_EVENTS_CACHE_ENTRIES) {
    goalEventsCache.delete(goalEventsCache.keys().next().value);
  }
};

export const useTorneoGoleadoresLogic = ({
  torneo,
  equipos = [],
  partidos = [],
  jornadasProp = [],
  reglas = {},
  selectedJornadaView = 'recent',
  goleadoresFallback = [],
  goalEventsProp = null,
}) => {
  const finishedSignature = useMemo(
    () => buildFinishedMatchesSignature(partidos),
    [partidos],
  );
  const cacheKey = torneo?.id ? `${torneo.id}:${finishedSignature}` : '';
  const initialCachedEvents =
    !Array.isArray(goalEventsProp) && cacheKey
      ? readGoalEventsCache(cacheKey)
      : null;
  const [goalEvents, setGoalEvents] = useState(() =>
    Array.isArray(goalEventsProp)
      ? goalEventsProp
      : initialCachedEvents || [],
  );
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [eventsReady, setEventsReady] = useState(() =>
    Boolean(Array.isArray(goalEventsProp) || initialCachedEvents),
  );

  const {
    effectiveJornada,
    jornadasConfirmadasForDropdown,
    activeJornadaName,
    isCalculating,
    mergedJornadas,
    repositionMappings,
    repositionMatchMappings,
    relevantMatches,
  } = useTorneoStandingsLogic({
    torneo,
    equipos: [],
    partidos,
    jornadasProp,
    reglas,
    selectedJornadaView,
  });

  useEffect(() => {
    let mounted = true;
    const abortController = new AbortController();

    const loadGoalEvents = async () => {
      if (!torneo?.id) {
        if (mounted) {
          setGoalEvents([]);
          setEventsReady(false);
        }
        return;
      }

      if (Array.isArray(goalEventsProp)) {
        if (mounted) {
          setGoalEvents(goalEventsProp);
          setEventsReady(true);
          setIsLoadingEvents(false);
        }
        return;
      }

      const cachedEvents = readGoalEventsCache(cacheKey);
      if (cachedEvents) {
        if (mounted) {
          setGoalEvents(cachedEvents);
          setEventsReady(true);
          setIsLoadingEvents(false);
        }
        return;
      }

      try {
        setIsLoadingEvents(true);

        const data = await getGoalEventsByTournamentService(torneo.id, {
          signal: abortController.signal,
        });

        if (mounted && !abortController.signal.aborted) {
          const normalized = Array.isArray(data) ? data : [];
          writeGoalEventsCache(cacheKey, normalized);
          setGoalEvents(normalized);
          setEventsReady(true);
        }
      } catch (error) {
        if (abortController.signal.aborted || isAbortError(error)) return;
        console.error(
          'Error obteniendo goleadores por jornada:',
          getErrorDetails(error),
        );
        if (mounted) {
          setGoalEvents([]);
          setEventsReady(true);
        }
      } finally {
        if (mounted) setIsLoadingEvents(false);
      }
    };

    loadGoalEvents();

    return () => {
      mounted = false;
      abortController.abort();
    };
  }, [cacheKey, goalEventsProp, torneo?.id]);

  const equiposById = useMemo(() => {
    const nextMap = new Map();

    (Array.isArray(equipos) ? equipos : []).forEach((equipo) => {
      nextMap.set(String(equipo?.id), equipo);
      nextMap.set(Number(equipo?.id), equipo);
    });

    return nextMap;
  }, [equipos]);

  const fallbackRows = useMemo(() => {
    return (Array.isArray(goleadoresFallback) ? goleadoresFallback : [])
      .map((row) => normalizeScorerRow(row, equiposById))
      .sort(sortScorers);
  }, [goleadoresFallback, equiposById]);

  const currentLimitJornada = useMemo(() => {
    if (selectedJornadaView === 'recent') return effectiveJornada;

    const parsed = Number.parseInt(selectedJornadaView, 10);
    return Number.isNaN(parsed) ? effectiveJornada : parsed;
  }, [selectedJornadaView, effectiveJornada]);

  const tournamentConfig = useMemo(() => {
    try {
      return typeof torneo?.config === 'string'
        ? JSON.parse(torneo.config) || {}
        : torneo?.config || {};
    } catch {
      return {};
    }
  }, [torneo?.config]);

  const goleadores = useMemo(() => {
    if (!eventsReady) return fallbackRows;

    if (!Array.isArray(goalEvents) || goalEvents.length === 0 || currentLimitJornada <= 0) {
      return selectedJornadaView === 'recent' ? fallbackRows : [];
    }

    const allowedMatchIds = new Set(
      (Array.isArray(relevantMatches) ? relevantMatches : [])
        .filter((match) => {
          const jornadaName = getMatchJornadaName(match, mergedJornadas);
          const isRepechaje = isRepechajeJornadaName(jornadaName);
          const isPlayoff = isPlayoffJornadaName(jornadaName) && !isRepechaje;

          if (selectedJornadaView === 'recent') {
            if (isRepechaje) return tournamentConfig.countGoalsRepechaje !== false;
            if (isPlayoff) return tournamentConfig.countGoalsPlayoffs !== false;
          } else if (isRepechaje || isPlayoff) {
            return false;
          }

          const jornadaNumber = getOfficialJornadaNumberForMatch(
            match,
            mergedJornadas,
            repositionMappings,
            repositionMatchMappings
          );

          return jornadaNumber > 0 && jornadaNumber <= currentLimitJornada;
        })
        .map((match) => String(match?.id))
    );

    const scorerMap = new Map();

    goalEvents.forEach((eventRow) => {
      if (!isGoalEventType(eventRow?.event_type)) return;
      if (!allowedMatchIds.has(String(eventRow?.match_id))) return;

      const player = eventRow?.players || {};
      const playerId = String(eventRow?.player_id ?? player?.id ?? '');
      if (!playerId) return;

      const teamData =
        equiposById.get(String(player?.team_id)) ||
        equiposById.get(Number(player?.team_id)) ||
        {};

      const fallbackRow = fallbackRows.find(
        (row) => String(row?.player_id) === playerId
      );

      if (!scorerMap.has(playerId)) {
        scorerMap.set(playerId, {
          player_id: playerId,
          first_name: player?.first_name || fallbackRow?.first_name || '',
          last_name: player?.last_name || fallbackRow?.last_name || '',
          dorsal: player?.dorsal ?? fallbackRow?.dorsal ?? null,
          photo_url: player?.photo_url || fallbackRow?.photo_url || null,
          team_id: player?.team_id ?? fallbackRow?.team_id ?? null,
          team_name: fallbackRow?.team_name || teamData?.name || 'Sin equipo',
          team_logo: fallbackRow?.team_logo || teamData?.logo_url || null,
          team_color: fallbackRow?.team_color || teamData?.color || null,
          goals: 0,
        });
      }

      scorerMap.get(playerId).goals += 1;
    });

    const rows = Array.from(scorerMap.values()).sort(sortScorers);

    if (rows.length === 0 && selectedJornadaView === 'recent') {
      return fallbackRows;
    }

    return rows;
  }, [
    currentLimitJornada,
    equiposById,
    eventsReady,
    fallbackRows,
    goalEvents,
    mergedJornadas,
    relevantMatches,
    repositionMappings,
    repositionMatchMappings,
    selectedJornadaView,
    tournamentConfig,
  ]);

  const activeJornadaSummary = useMemo(() => {
    if (!currentLimitJornada || currentLimitJornada <= 0) return 'Torneo sin iniciar';
    return `Hasta la Jornada ${currentLimitJornada}`;
  }, [currentLimitJornada]);

  return {
    goleadores,
    effectiveJornada,
    jornadasConfirmadasForDropdown,
    activeJornadaName,
    activeJornadaSummary,
    isLoading: isCalculating || isLoadingEvents,
  };
};
