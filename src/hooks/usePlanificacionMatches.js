import { useState, useEffect, useMemo, useCallback, useLayoutEffect, useRef } from "react";
import { addDaysToDate } from "../utils/dateUtils";
import { getErrorDetails, isAbortError } from "../utils/errorUtils";
import { getPartidosExternosRango } from "../services/torneos";
import {
  getJornadaReferenceNumber,
  isRepositionJornadaName,
  normalizeJornadaName,
  parseJornadaNumber,
} from "../utils/jornadaUtils";
import { isPlayoffJornadaName } from "../utils/playoffUtils";
import { isPendingRepositionMatch } from "../utils/repositionUtils";
import {
  canReusePlanningDraftMatch,
  getPlanningDraftStorageKey,
  getPlanningDraftRevision,
  getScannedPendingPairs,
  getScannedPendingResolution,
} from "../utils/fixturePlanning.js";

const getPlayoffJornadaBaseName = (name = "") =>
  normalizeJornadaName(name).replace(/\s*\((ida|vuelta)\)\s*$/i, "").trim();

const isSamePlayoffJornadaScope = (originName = "", currentName = "") => {
  const normalizedOrigin = normalizeJornadaName(originName);
  const normalizedCurrent = normalizeJornadaName(currentName);
  if (!normalizedOrigin || !normalizedCurrent) return false;
  if (normalizedOrigin === normalizedCurrent) return true;
  if (/\((ida|vuelta)\)\s*$/i.test(normalizedCurrent)) return false;
  return getPlayoffJornadaBaseName(normalizedOrigin) === getPlayoffJornadaBaseName(normalizedCurrent);
};

const hasStoredScoreValue = (value) =>
  value !== null && value !== undefined && String(value).trim() !== "";

const hasDraftResult = (match) =>
  match?.resolution?.type === "default" ||
  (hasStoredScoreValue(match?.goals1) && hasStoredScoreValue(match?.goals2));

export const usePlanificacionMatches = (
    activeTournament, 
    jornadaIndex, 
    teams, 
    matchesDB, 
    globalPendingMatches,
    jornadaData, 
    dataVersion = 0,
    jornadasList = [] 
) => {
  const [scheduledMatches, setScheduledMatches] = useState([]);
  const [allPendingMatches, setAllPendingMatches] = useState([]); 
  const [loadedContextKey, setLoadedContextKey] = useState(null);

  // --- LOGICA DE FECHAS ---
  const [jornadaDates, setJornadaDates] = useState({});
  const [weekStartDate, setWeekStartDate] = useState(
    () => jornadaData?.start_date || activeTournament?.start_date || new Date().toISOString().split('T')[0],
  );

  // --- LOGICA DE PARTIDOS EXTERNOS ---
  const [showExternalMatches, setShowExternalMatches] = useState(true);
  const [externalMatches, setExternalMatches] = useState([]);
  const [loadingExternal, setLoadingExternal] = useState(false);
  const externalMatchesRequestRef = useRef(0);
  const externalMatchesAbortRef = useRef(null);
  const activeTournamentId = activeTournament?.id;
  const activeLeagueId =
    activeTournament?.division?.league_id ||
    activeTournament?.divisions?.league_id;
  const externalDurationDays = Math.max(1, parseInt(activeTournament?.config?.jornadaDurationDays, 10) || 7);

  const jornadaStatus = jornadaData?.status;
  const currentJornadaName = jornadaData?.name || `Jornada ${jornadaIndex + 1}`;
  const currentJornadaNumber = getJornadaReferenceNumber(jornadaData, jornadaIndex);
  const isRepositionJornada = isRepositionJornadaName(currentJornadaName);
  const isTemporaryReposition = Boolean(jornadaData?.isTemporary);
  const isPlayoffJornada = isPlayoffJornadaName(currentJornadaName);
  const isConfirmed = jornadaStatus === 'Confirmada' || jornadaStatus === 'Finalizada';
  const planningDraftRevision = getPlanningDraftRevision(activeTournament?.config, jornadaData?.id);
  const scannedPendingPairs = useMemo(() => getScannedPendingPairs(activeTournament?.config, jornadaData?.id, matchesDB || []),
    [activeTournament?.config, jornadaData?.id, matchesDB]);
  
  const targetJornadaIndex = useMemo(() => {
      if (!jornadasList || jornadasList.length === 0) return 0;
      let lastConfirmedIdx = -1;
      for (let i = 0; i < jornadasList.length; i++) {
          if (jornadasList[i].status === 'Confirmada' || jornadasList[i].status === 'Finalizada') {
              lastConfirmedIdx = i;
          }
      }
      return lastConfirmedIdx + 1;
  }, [jornadasList]);

  const storageKeyBase = useMemo(() => {
    if (!activeTournament?.id) return null;
    const jornadaKey = jornadaData?.id ? `id_${jornadaData.id}` : `J${jornadaIndex}`;
    return `planning_draft_${activeTournament.id}_${jornadaKey}`;
  }, [activeTournament?.id, jornadaData?.id, jornadaIndex]);

  const storageKey = useMemo(() => {
    if (!storageKeyBase) return null;
    return getPlanningDraftStorageKey(storageKeyBase, dataVersion, planningDraftRevision);
  }, [dataVersion, storageKeyBase, planningDraftRevision]);

  const dataContextKey = useMemo(() => {
    const compactMatches = (items = []) =>
      items
        .map((match) => [
          match?.id,
          match?.jornada_id,
          match?.team1_id ?? match?.local?.id,
          match?.team2_id ?? match?.visitante?.id,
          match?.date,
          match?.status,
          match?.originJornada,
          match?.jornadas?.name,
        ].join(":"))
        .join("|");

    return [
      activeTournament?.id || "",
      jornadaData?.id || jornadaIndex,
      currentJornadaName,
      currentJornadaNumber,
      dataVersion,
      isConfirmed ? "confirmed" : "open",
      isRepositionJornada ? "reposition" : "regular",
      isPlayoffJornada ? "playoff" : "league",
      targetJornadaIndex,
      (teams || []).map((team) => team?.id).join(","),
      compactMatches(matchesDB),
      compactMatches(globalPendingMatches),
      storageKey || "",
    ].join("::");
  }, [
    activeTournament?.id,
    currentJornadaName,
    currentJornadaNumber,
    dataVersion,
    globalPendingMatches,
    isConfirmed,
    isPlayoffJornada,
    isRepositionJornada,
    jornadaData?.id,
    jornadaIndex,
    matchesDB,
    storageKey,
    targetJornadaIndex,
    teams,
  ]);

  const isPlanningDataReady = loadedContextKey === dataContextKey;
  const hasLoadedPlanningData = loadedContextKey !== null;

  const datesStorageKey = useMemo(() => {
      if (!activeTournament?.id) return null;
      return `tournament_dates_${activeTournament.id}`;
  }, [activeTournament?.id]);

  useLayoutEffect(() => {
      if (datesStorageKey) {
          const savedDates = localStorage.getItem(datesStorageKey);
          if (savedDates) {
              setJornadaDates(JSON.parse(savedDates));
          } else {
              const initialDate = activeTournament?.start_date || new Date().toISOString().split('T')[0];
              setJornadaDates({ 0: initialDate });
          }
      }
  }, [datesStorageKey, activeTournament]);

  useEffect(() => {
      if (!datesStorageKey || Object.keys(jornadaDates).length === 0) return;
      localStorage.setItem(datesStorageKey, JSON.stringify(jornadaDates));
  }, [datesStorageKey, jornadaDates]);

  useLayoutEffect(() => {
      if (jornadaData?.start_date) {
          setWeekStartDate(jornadaData.start_date);
      } else if (Object.keys(jornadaDates).length > 0) {
          const storedDate = jornadaDates[jornadaIndex];
          if (storedDate) {
              setWeekStartDate(storedDate);
          } else {
              let referenceDate = activeTournament?.start_date || new Date().toISOString().split('T')[0];
              if (jornadaIndex > 0) {
                  const prevDate = jornadaDates[jornadaIndex - 1];
                  if (prevDate) referenceDate = prevDate;
                  const newCalculatedDate = addDaysToDate(referenceDate, 7);
                  setWeekStartDate(newCalculatedDate);
              } else {
                  setWeekStartDate(referenceDate);
              }
          }
      }
  }, [jornadaIndex, jornadaDates, jornadaData, activeTournament]);

  const handleSetWeekStartDate = (newDate) => {
      setWeekStartDate(newDate);
      setJornadaDates(prev => ({ ...prev, [jornadaIndex]: newDate }));
  };

  const fetchExternalMatches = useCallback(async (startDateToCheck, { forceRefresh = true } = {}) => {
      if (!activeTournamentId) return [];
      
      if (!activeLeagueId) {
          console.warn("No se encontró league_id en activeTournament");
          return [];
      }

      const endDate = addDaysToDate(startDateToCheck, externalDurationDays - 1);
      const requestId = externalMatchesRequestRef.current + 1;
      externalMatchesRequestRef.current = requestId;

      externalMatchesAbortRef.current?.abort();
      const abortController = new AbortController();
      externalMatchesAbortRef.current = abortController;
      
      setLoadingExternal(true);
      try {
          const data = await getPartidosExternosRango(
              startDateToCheck, 
              endDate, 
              activeTournamentId,
              activeLeagueId,
              {
                signal: abortController.signal,
                forceRefresh,
                onCachedData: (cachedMatches) => {
                  if (requestId === externalMatchesRequestRef.current) {
                    setExternalMatches(cachedMatches);
                  }
                },
              },
          );
          if (requestId === externalMatchesRequestRef.current) {
              setExternalMatches(data);
          }
          return data;
      } catch (err) {
          if (
            abortController.signal.aborted ||
            isAbortError(err) ||
            requestId !== externalMatchesRequestRef.current
          ) {
            return [];
          }
          console.error(
            "Error obteniendo partidos externos:",
            getErrorDetails(err),
          );
          return [];
      } finally {
          if (externalMatchesAbortRef.current === abortController) {
              externalMatchesAbortRef.current = null;
          }
          if (requestId === externalMatchesRequestRef.current) {
              setLoadingExternal(false);
          }
      }
  }, [activeLeagueId, activeTournamentId, externalDurationDays]);

  useEffect(() => {
    if (showExternalMatches && weekStartDate) {
        fetchExternalMatches(weekStartDate, { forceRefresh: false });
    } else if (!showExternalMatches) {
        externalMatchesRequestRef.current += 1;
        externalMatchesAbortRef.current?.abort();
        externalMatchesAbortRef.current = null;
        setLoadingExternal(false);
    }

    return () => {
      externalMatchesAbortRef.current?.abort();
    };
  }, [showExternalMatches, weekStartDate, fetchExternalMatches]);

  const toggleExternalMatches = () => setShowExternalMatches(prev => !prev);
  
  const byeTeam = useMemo(() => ({ id: 'BYE', name: 'DESCANSA', img: null, isBye: true }), []);

  const durationMatch = useMemo(() => {
    const minPorTiempo = parseInt(activeTournament?.config?.minutosPorTiempo || 45, 10);
    const minDescanso = parseInt(activeTournament?.config?.minutosDescanso || 15, 10);
    return (minPorTiempo * 2) + minDescanso;
  }, [activeTournament]);

  const getJornadaNum = (str) => parseJornadaNumber(str, 999);

  const clearDraft = useCallback(() => {
    if (storageKeyBase) {
      const versionedPrefix = `${storageKeyBase}_v`;
      for (let index = localStorage.length - 1; index >= 0; index -= 1) {
        const key = localStorage.key(index);
        if (key && key.startsWith(versionedPrefix)) {
          localStorage.removeItem(key);
        }
      }
      localStorage.removeItem(storageKeyBase);
    }
    setLoadedContextKey(null);
  }, [storageKeyBase]);

  const saveDraft = useCallback(
    (draftData = { scheduledMatches, allPendingMatches }, options = {}) => {
      if (!storageKey) return;
      const serializedDraft = JSON.stringify(draftData);
      localStorage.setItem(storageKey, serializedDraft);

      if (options.includeInitialVersion && storageKeyBase) {
        localStorage.setItem(getPlanningDraftStorageKey(storageKeyBase, 0, planningDraftRevision), serializedDraft);
      }
    },
    [allPendingMatches, scheduledMatches, storageKey, storageKeyBase, planningDraftRevision]
  );

  const autoAdjustTimes = useCallback((matches, dateToFix) => {
    if (!dateToFix) return matches;

    let matchesOfDay = [...matches].filter(m => m.date === dateToFix).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
    if (matchesOfDay.length <= 1) return matches;
    
    for (let i = 1; i < matchesOfDay.length; i++) {
      const prev = matchesOfDay[i - 1];
      const curr = matchesOfDay[i];
      const [ph, pm] = (prev.time || "00:00").split(':').map(Number);
      const prevEndMinutes = (ph * 60) + pm + durationMatch;
      const [ch, cm] = (curr.time || "00:00").split(':').map(Number);
      const currStartMinutes = (ch * 60) + cm;
      
      if (currStartMinutes < prevEndMinutes) {
        const newH = Math.floor(prevEndMinutes / 60);
        const newM = prevEndMinutes % 60;
        curr.time = `${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`;
        curr.isModified = true;
      }
    }
    return [...matches.filter(m => m.date !== dateToFix), ...matchesOfDay];
  }, [durationMatch]);

  const formatMatch = useCallback((m) => {
      const localId = m.team1_id ?? m.local?.id;
      const visitId = m.team2_id !== undefined ? m.team2_id : m.visitante?.id;
      
      const localTeam = teams.find(t => t.id == localId);
      let visitTeam = teams.find(t => t.id == visitId);
      let isByeMatch = false;

      if (!visitTeam && (visitId === null || visitId === 'BYE')) {
          visitTeam = byeTeam;
          isByeMatch = true;
      }

      if (!localTeam || !visitTeam) return null;

      // PARSEO SEGURO DE FECHAS
      let finalDate = null;
      let finalTime = null;

      if (m.date) {
          const rawDate = m.date.toString().trim();
          if (rawDate.includes('T')) {
              const parts = rawDate.split('T');
              finalDate = parts[0];
              finalTime = parts[1].substring(0, 5);
          } else if (rawDate.includes(' ')) {
              const parts = rawDate.split(' ');
              finalDate = parts[0];
              finalTime = parts[1].substring(0, 5);
          } else {
              finalDate = rawDate;
              finalTime = m.time || activeTournament?.config?.horaInicio || "08:00";
          }
      }

      let rawOrigin = m.originJornada || m.jornadas?.name;
      if (!rawOrigin && m._source === 'db') {
          rawOrigin = currentJornadaName;
      }
      const scannedResolution = !isConfirmed && !isRepositionJornada && m._source === 'db'
          ? getScannedPendingResolution(m, jornadaData?.id, scannedPendingPairs)
          : null;

      return {
        id: m.id,
        local: localTeam,
        visitante: visitTeam,
        date: finalDate,
        time: finalTime,
        status: (!m.date && m.status === 'Programado') ? 'Pendiente' : m.status,
        persistedStatus: m.status,
        goals1: m.goals1,
        goals2: m.goals2,
        result_revision: m.result_revision,
        referee_id: m.referee_id,
        observations: m.observations,
        jornada_id: m.jornada_id,
        originJornadaId: m.originJornadaId || null,
        originJornada: rawOrigin, 
        playedInJornada: m.playedInJornada || "",
        isReferenceOnly: Boolean(m.isReferenceOnly),
        isRepositionScheduled: Boolean(m.isRepositionScheduled),
        resolution: scannedResolution,
        isModified: Boolean(m.isModified) || false,
        isByeMatch: isByeMatch,
        isExternal: false 
      };
  }, [teams, byeTeam, currentJornadaName, activeTournament, isConfirmed, isRepositionJornada, jornadaData?.id, scannedPendingPairs]);

  // --- CARGA DATOS LOCALES ---
  useLayoutEffect(() => {
    if (!teams || teams.length < 2) {
      setScheduledMatches([]);
      setAllPendingMatches([]);
      setLoadedContextKey(dataContextKey);
      return;
    }

    let hasDraft = false;
    let draftMap = new Map();

    if (!isConfirmed && storageKey) {
        const savedData = localStorage.getItem(storageKey);
        if (savedData) {
            try {
                const parsed = JSON.parse(savedData);
                const combined = [...(parsed.scheduledMatches || []), ...(parsed.allPendingMatches || [])];
                if (combined.length > 0) {
                    combined.forEach(m => draftMap.set(String(m.id), m));
                    hasDraft = true;
                }
            } catch (e) { console.error(e); }
        }
    }

    const matchesDBList = (matchesDB || []).map(m => ({ ...m, _source: 'db' }));
    const officialJornadaIds = new Set(matchesDBList.map(m => String(m.id)));
    
    const cleanGlobalMatches = isPlayoffJornada ? [] : (globalPendingMatches || []).reduce((acc, gm) => {
        if (isTemporaryReposition && !isPendingRepositionMatch(gm)) return acc;
        const gmId = String(gm.id);
        const gmOriginName = (gm.jornadas?.name || gm.originJornada || "").trim();

        if (officialJornadaIds.has(gmId)) return acc;
        if (gmOriginName === currentJornadaName) return acc;
        if (jornadaIndex !== targetJornadaIndex) return acc;

        if (!isRepositionJornada) {
            const originNum = getJornadaNum(gmOriginName);
            const currentNum = currentJornadaNumber;
            if (originNum > currentNum) return acc;
        }

        acc.push({ ...gm, _source: 'global' });
        return acc;
    }, []);

    const allMatchesRaw = [...cleanGlobalMatches, ...matchesDBList];
    const uniqueMap = new Map();
    allMatchesRaw.forEach(m => { if (m?.id) uniqueMap.set(String(m.id), m); });
    
    const dbFormatted = Array.from(uniqueMap.values()).map(formatMatch).filter(Boolean);

    const mergedMatches = dbFormatted.map(dbMatch => {
        if (hasDraft) {
            const draftMatch = draftMap.get(String(dbMatch.id));
            if (canReusePlanningDraftMatch(dbMatch, draftMatch)) {
                const keepDbResult = ['Finalizado', 'Cancelado'].includes(dbMatch.status);
                const draftStatus =
                  draftMatch.status === 'Finalizado' && !hasDraftResult(draftMatch)
                    ? (draftMatch.date ? 'Programado' : 'Pendiente')
                    : draftMatch.status || dbMatch.status;

                const useDraft = draftMatch.isModified;

                return {
                    ...dbMatch, 
                    date: keepDbResult
                        ? dbMatch.date
                        : (useDraft ? draftMatch.date : dbMatch.date),
                    time: keepDbResult
                        ? dbMatch.time
                        : (useDraft ? draftMatch.time : dbMatch.time),
                    status: keepDbResult 
                        ? dbMatch.status 
                        : (useDraft ? draftStatus : dbMatch.status),
                    isModified: keepDbResult ? false : draftMatch.isModified,
                    originJornada: draftMatch.originJornada || dbMatch.originJornada,
                    resolution: keepDbResult ? dbMatch.resolution : (useDraft ? draftMatch.resolution : dbMatch.resolution)
                };
            }
        }
        return dbMatch;
    });

    const currentScheduled = mergedMatches.filter(m => {
        if (m.status === 'Cancelado') return true;
        if (m.date) return true;
        if (m.status === 'Finalizado') return true;
        if (m.resolution && m.resolution.type === 'default') return true;
        return false;
    });

    const currentPending = mergedMatches.filter(m => {
        if (m.status === 'Cancelado') return false;
        if (m.date || m.status === 'Finalizado' || (m.resolution && m.resolution.type === 'default')) return false;
        if (isPlayoffJornada) {
            if (!m.originJornada) return true;
            return isSamePlayoffJornadaScope(m.originJornada, currentJornadaName);
        }
        if (isRepositionJornada) return true;
        if (!m.originJornada) return true; 
        const mNum = getJornadaNum(m.originJornada);
        const cNum = currentJornadaNumber;
        return mNum <= cNum;
    });

    let currentSuggestions = [];
    if (!planningDraftRevision && !isRepositionJornada && !isPlayoffJornada && teams.length % 2 !== 0) {
        const teamsPlaying = new Set();
        currentScheduled.forEach(m => {
             if (m.local?.id) teamsPlaying.add(m.local.id);
             if (m.visitante?.id && !m.isByeMatch) teamsPlaying.add(m.visitante.id);
        });
        currentPending.forEach(m => {
            if (m.originJornada === currentJornadaName) {
                 if (m.local?.id) teamsPlaying.add(m.local.id);
                 if (m.visitante?.id) teamsPlaying.add(m.visitante.id);
            }
        });
        const resting = teams.filter(t => !teamsPlaying.has(t.id));
        // Mientras falten cruces por definir, no se sabe qué equipo descansa.
        if (resting.length === 1) {
            const [team] = resting;
            currentSuggestions.push({
                id: `bye-${jornadaIndex}-${team.id}`,
                local: team, visitante: byeTeam, status: 'Pendiente',
                originJornada: currentJornadaName, isModified: false, isByeMatch: true,
                date: null, time: null
            });
        }
    }

    setScheduledMatches(currentScheduled);
    setAllPendingMatches([...currentPending, ...currentSuggestions]);
    setLoadedContextKey(dataContextKey);

  }, [
      teams, matchesDB, globalPendingMatches, 
      isConfirmed, storageKey, formatMatch, 
      currentJornadaName, jornadaIndex, byeTeam,
      targetJornadaIndex, currentJornadaNumber, isRepositionJornada, isPlayoffJornada,
      isTemporaryReposition,
      dataContextKey, planningDraftRevision,
  ]); 

  useEffect(() => {
    if (isPlanningDataReady && storageKey && !isConfirmed) {
        saveDraft(undefined, { includeInitialVersion: scannedPendingPairs.length > 0 });
    }
  }, [isPlanningDataReady, storageKey, isConfirmed, saveDraft, scannedPendingPairs]);

  const sidebarMatches = useMemo(() => {
    const scheduledIds = new Set(scheduledMatches.map(m => String(m.id)));
    return allPendingMatches.filter(m => !scheduledIds.has(String(m.id)));
  }, [allPendingMatches, scheduledMatches]);

  return {
    scheduledMatches, setScheduledMatches,
    allPendingMatches, setAllPendingMatches,
    sidebarMatches,
    weekStartDate, setWeekStartDate: handleSetWeekStartDate,
    durationMatch, autoAdjustTimes, currentJornadaName, currentJornadaNumber,
    clearDraft, saveDraft,
    isPlanningDataReady,
    hasLoadedPlanningData,
    showExternalMatches, toggleExternalMatches, 
    externalMatches, loadingExternal,
    fetchExternalMatches
  };
};
