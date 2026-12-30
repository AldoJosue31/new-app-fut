// src/components/organismos/tabs/torneos/planificacion/ResultModal.jsx
import React, { useState, useEffect, useEffectEvent, useMemo, useCallback, useRef } from "react";
import styled from "styled-components";
import { v } from "../../../../../styles/variables";
import { TournamentModal, ModalFooter } from "../TournamentModal";
import { Btnsave } from "../../../../moleculas/Btnsave";
import { TabsNavigation } from "../../../../moleculas/TabsNavigation";
import { TabContent } from "../../../../moleculas/TabsNavigation";
import { supabase } from "../../../../../lib/supabase/browserClient.js";
import { RiFileList3Line, RiNumbersLine, RiCheckDoubleLine, RiScan2Line, RiImageAddLine, RiArrowLeftLine } from "react-icons/ri";
import { IoMdFootball } from "react-icons/io";
import { isPlayoffJornadaName } from "../../../../../utils/playoffUtils";
import { getCedulaShootoutResult, reconcileRostersToScores } from "../../../../../utils/cedulaScoreResolution";
import { isMatchResultConflictError } from "../../../../../utils/matchResultConcurrency";
import { addUnassignedGoalsToRoster, getUnlinkedRosterDrafts, placeScannedPlayerDrafts } from "../../../../../utils/resultRosterDrafts.js";
import { findOrCreateRosterPlayer } from "../../../../../services/players.js";
import { notify } from "../../../../../lib/notifications/notify.js";
import { useScanExitConfirmation } from "../../../../../hooks/useScanExitConfirmation.js";
import { ScanExitConfirmation } from "../ScanExitConfirmation";

// Componentes Modularizados
import { ScoreHeader } from "./result_modal_components/ScoreHeader";
import { GeneralTab } from "./result_modal_components/GeneralTab";
import { RosterTab } from "./result_modal_components/RosterTab";
import { PenaltiesTab } from "./result_modal_components/PenaltiesTab";
import { ConfirmResultOverlay } from "./result_modal_components/ConfirmResultOverlay";
import { CedulaScanFlow } from "./result_modal_components/CedulaScanFlow";
import { CedulaPhotoFlow } from "./result_modal_components/CedulaPhotoFlow";
import { CedulaReferencePanel } from "./result_modal_components/CedulaReferencePanel";
import { useMatchCedulaPhoto } from "../../../../../hooks/useMatchCedulaPhoto.js";

const DOUBLE_WALKOVER_ID = "__double_walkover__";
const DOUBLE_WALKOVER_OBSERVATION = "Doble W.O. - ambos pierden por default";

const isDoubleWalkoverObservation = (observations = "") => (
  /doble\s*w\.?o\.?/i.test(observations) ||
  /ambos\s+pierden\s+por\s+default/i.test(observations)
);

const toStatNumber = (value) => parseInt(value, 10) || 0;

export function ResultModal({ isOpen, onClose, onBack, match, onSave, activeTournament, cedulaStorageClient = supabase, requireResult = false, defaultMatchDate = "" }) {
  const { isConfirmationOpen, setScanActive, requestExit, continueScan, confirmExit, resetScanExit } =
    useScanExitConfirmation({ modalOpen: isOpen, onClose });
  const cedulaPhoto = useMatchCedulaPhoto({ isOpen, matchId: match?.id, tournament: activeTournament, client: cedulaStorageClient });
  const { selectFile: selectCedulaPhoto } = cedulaPhoto;
  
  const [activeTab, setActiveTab] = useState('general');
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showCedulaScanner, setShowCedulaScanner] = useState(false);
  const [showCedulaPhotoFlow, setShowCedulaPhotoFlow] = useState(false);
  const [showCedulaReference, setShowCedulaReference] = useState(false);
  const [cedulaReferenceWidth, setCedulaReferenceWidth] = useState(null);

  const isSavingRef = useRef(false);
  const latestLoadRequestRef = useRef(0);
  const playerSaveRef = useRef(null);
  const rosterPanelRef = useRef(null);
  const [savingPlayerSlot, setSavingPlayerSlot] = useState(null);

  const [referees, setReferees] = useState([]);
  const [localPlayers, setLocalPlayers] = useState([]);
  const [visitPlayers, setVisitPlayers] = useState([]);
  
  const [selectedReferee, setSelectedReferee] = useState("");
  const [isWalkover, setIsWalkover] = useState(false);
  const [woWinnerId, setWoWinnerId] = useState(null);
  const [penalties, setPenalties] = useState({ local: 0, visit: 0 });
  
  const [matchDate, setMatchDate] = useState("");
  const [matchTime, setMatchTime] = useState("");
  const [manualObservations, setManualObservations] = useState("");

  const [rosterLocal, setRosterLocal] = useState([]);
  const [rosterVisit, setRosterVisit] = useState([]);
  const [playerSearchDrafts, setPlayerSearchDrafts] = useState({});
  const [participationStats, setParticipationStats] = useState(null);

  // Configuración de Torneo
  const tournamentConfig = useMemo(() => {
      let config = {};
      try {
          if (activeTournament?.config) {
              config = typeof activeTournament.config === 'string' ? JSON.parse(activeTournament.config) : activeTournament.config;
          }
      } catch (e) { console.error("Error parsing config", e); }
      return config;
  }, [activeTournament]);

  const winPoints = parseInt(tournamentConfig.winPoints ?? 3);
  const drawPoints = parseInt(tournamentConfig.drawPoints ?? 1);
  const lossPoints = parseInt(tournamentConfig.lossPoints ?? 0);
  const minPlayers = parseInt(tournamentConfig.minPlayers || activeTournament?.min_players || activeTournament?.minPlayers || 7);
  const halfMinPlayers = Math.ceil(minPlayers / 2);
  const maxSubs = 15; 
  
  const isExtraPointEnabled = useMemo(() => {
    const type = (tournamentConfig.tieBreakType || "").toLowerCase();
    const isLeaguePenalty = ['penalties', 'shootouts', 'shoutouts', 'shouts', 'penales'].includes(type);
    const playoffTieBreaker = String(tournamentConfig.playoffTieBreaker || "").toLowerCase();
    const isPlayoffMatch = isPlayoffJornadaName(match?.jornadas?.name || match?.jornada?.name || "");
    return isLeaguePenalty || (isPlayoffMatch && playoffTieBreaker === "penalties");
  }, [tournamentConfig, match]);

  // Cálculos de goles
  const totalGoalsLocal = useMemo(() => {
    if (isWalkover && woWinnerId === DOUBLE_WALKOVER_ID) return 0;
    if (isWalkover) return woWinnerId === match?.local?.id ? 3 : 0;
    const localGoals = rosterLocal.reduce((acc, p) => acc + toStatNumber(p.goals), 0);
    const visitOwnGoals = rosterVisit.reduce((acc, p) => acc + toStatNumber(p.ownGoals), 0);
    return localGoals + visitOwnGoals;
  }, [rosterLocal, rosterVisit, isWalkover, woWinnerId, match]);

  const totalGoalsVisit = useMemo(() => {
    if (isWalkover && woWinnerId === DOUBLE_WALKOVER_ID) return 0;
    if (isWalkover) return woWinnerId === match?.visitante?.id ? 3 : 0;
    const visitGoals = rosterVisit.reduce((acc, p) => acc + toStatNumber(p.goals), 0);
    const localOwnGoals = rosterLocal.reduce((acc, p) => acc + toStatNumber(p.ownGoals), 0);
    return visitGoals + localOwnGoals;
  }, [rosterVisit, rosterLocal, isWalkover, woWinnerId, match]);

  const pendingLocal = getUnlinkedRosterDrafts(rosterLocal, playerSearchDrafts.local, localPlayers);
  const pendingVisit = getUnlinkedRosterDrafts(rosterVisit, playerSearchDrafts.visit, visitPlayers);
  const pendingSlots = new Set([...pendingLocal, ...pendingVisit]);
  const canSavePlayer = slot => Boolean(slot.playerId) && !pendingSlots.has(slot);
  const isOnlyDateUpdate = !requireResult && !selectedReferee &&
    !rosterLocal.some(canSavePlayer) && !rosterVisit.some(canSavePlayer) &&
    !isWalkover && totalGoalsLocal === 0 && totalGoalsVisit === 0 &&
    !(isExtraPointEnabled && (toStatNumber(penalties.local) || toStatNumber(penalties.visit)));

  // Tabs Dinámicas
  const showLocalRoster = !isWalkover || woWinnerId === match?.local?.id ||
    activeTab === "local" || pendingLocal.length > 0 || rosterLocal.some(slot => slot.playerId);
  const showVisitRoster = !isWalkover || woWinnerId === match?.visitante?.id ||
    activeTab === "visit" || pendingVisit.length > 0 || rosterVisit.some(slot => slot.playerId);
  const modalTabs = useMemo(() => {
    const tabs = [{ id: "general", label: "General", icon: <RiFileList3Line/> }];
    if (showLocalRoster) {
      tabs.push({ id: "local", label: match?.local?.name || "Local", icon: <IoMdFootball/> });
    }
    if (showVisitRoster) {
      tabs.push({ id: "visit", label: match?.visitante?.name || "Visitante", icon: <IoMdFootball/> });
    }
    if (totalGoalsLocal === totalGoalsVisit && isExtraPointEnabled && !isWalkover) {
      tabs.push({ id: "penalties", label: "Penales", icon: <RiNumbersLine/> });
    }
    return tabs;
  }, [match, isWalkover, showLocalRoster, showVisitRoster, totalGoalsLocal, totalGoalsVisit, isExtraPointEnabled]);

  const parseDateTime = (dateStr) => {
      if (!dateStr) return { d: "", t: "" };
      let d = "", t = "";
      const raw = String(dateStr).trim();
      if (raw.includes('T')) {
          const parts = raw.split('T');
          d = parts[0];
          t = parts[1].substring(0, 5);
      } else if (raw.includes(' ')) {
          const parts = raw.split(' ');
          d = parts[0];
          t = parts[1].substring(0, 5);
      } else {
          d = raw;
      }
      if (d.length > 10) d = d.substring(0, 10);
      return { d, t };
  };

  const buildEmptyRoster = useCallback((prefix) => {
    const roster = [];
    for (let i = 0; i < minPlayers; i++) {
      roster.push({ idTemp: `${prefix}-${i}`, isStarter: true, playerId: "", goals: 0, ownGoals: 0, yellow: false, red: false });
    }
    roster.push({ idTemp: `${prefix}-new-sub`, playerId: "", goals: 0, ownGoals: 0, yellow: false, red: false, isStarter: false });
    return roster;
  }, [minPlayers]);

  const resetModalState = useCallback(() => {
    resetScanExit();
    setActiveTab('general');
    setShowConfirm(false);
    setShowCedulaScanner(false);
    setShowCedulaPhotoFlow(false);
    setShowCedulaReference(false);
    playerSaveRef.current = null;
    setSavingPlayerSlot(null);
    setReferees([]);
    setLocalPlayers([]);
    setVisitPlayers([]);
    setSelectedReferee("");
    setIsWalkover(false);
    setWoWinnerId(null);
    setPenalties({ local: 0, visit: 0 });
    setMatchDate("");
    setMatchTime("");
    setManualObservations("");
    setRosterLocal(buildEmptyRoster('l'));
    setRosterVisit(buildEmptyRoster('v'));
    setPlayerSearchDrafts({});
    setParticipationStats(null);
  }, [buildEmptyRoster, resetScanExit]);

  const fetchAllDataEvent = useEffectEvent(fetchAllData);

  useEffect(() => {
    latestLoadRequestRef.current += 1;
    const requestId = latestLoadRequestRef.current;

    if (isOpen && match?.id) {
      resetModalState();
      setLoading(true);
      setIsSaving(false);
      isSavingRef.current = false;
      fetchAllDataEvent(requestId);
      return;
    }

    isSavingRef.current = false;
    setIsSaving(false);
    setLoading(false);
    resetModalState();
  }, [isOpen, match?.id, resetModalState]);

  const fetchParticipationCounts = async (players = [], excludedMatchId = match?.id) => {
    const playerIds = players.map(player => player?.id).filter(Boolean);
    const tournamentId = activeTournament?.id;

    if (!tournamentId || playerIds.length === 0) {
      return {};
    }

    try {
      const { data, error } = await supabase
        .from('match_events')
        .select(`
          match_id,
          player_id,
          matches!inner (
            jornadas!inner ( tournament_id )
          )
        `)
        .eq('event_type', 'participation')
        .eq('matches.jornadas.tournament_id', tournamentId)
        .in('player_id', playerIds);

      if (error) throw error;

      const uniqueMatchesByPlayer = {};
      (data || []).forEach(event => {
        if (String(event.match_id) === String(excludedMatchId)) return;

        const playerId = String(event.player_id);
        if (!uniqueMatchesByPlayer[playerId]) uniqueMatchesByPlayer[playerId] = new Set();
        uniqueMatchesByPlayer[playerId].add(String(event.match_id));
      });

      return Object.fromEntries(
        Object.entries(uniqueMatchesByPlayer).map(([playerId, matchIds]) => [playerId, matchIds.size])
      );
    } catch (error) {
      console.error("Error getting participation counts:", error);
      return {};
    }
  };

  async function fetchAllData(requestId) {
    try {
      const matchId = Number(match.id);
      if(isNaN(matchId)) throw new Error("ID de partido inválido");

      // `match` ya proviene de la consulta de la jornada y contiene los campos
      // necesarios para inicializar el modal. Evitamos una segunda lectura del
      // mismo partido, que agregaba un punto de fallo antes de cargar la cedula.
      const freshMatch = match;

      let nextMatchDate = "";
      let nextMatchTime = "";
      if (freshMatch.date) {
        const { d, t } = parseDateTime(freshMatch.date);
        nextMatchDate = d;
        nextMatchTime = t || freshMatch.time || match.time || "10:00";
      } else if (match.date) {
        const { d, t } = parseDateTime(match.date);
        nextMatchDate = d;
        nextMatchTime = match.time || t || "10:00";
      } else if (defaultMatchDate) {
        nextMatchDate = parseDateTime(defaultMatchDate).d;
      }

      let leagueId = activeTournament?.division?.league_id || activeTournament?.league_id;
      if (!leagueId && activeTournament?.division_id) {
        const { data: divData } = await supabase.from('divisions').select('league_id').eq('id', activeTournament.division_id).single();
        if (divData) leagueId = divData.league_id;
      }
      
      const [refsRes, localRes, visitRes, eventsRes] = await Promise.all([
        leagueId ? supabase.from('referees').select('*').eq('league_id', leagueId).order('full_name') : Promise.resolve({ data: [] }),
        supabase.from('players').select('*').eq('team_id', match.local.id).eq('is_active', true).order('first_name'),
        supabase.from('players').select('*').eq('team_id', match.visitante.id).eq('is_active', true).order('first_name'),
        supabase.from('match_events').select('*').eq('match_id', matchId)
      ]);
      if (requestId !== latestLoadRequestRef.current) return;
      
      const obs = freshMatch.observations || "";
      const nextIsDoubleWalkover = isDoubleWalkoverObservation(obs);
      const nextIsWalkover = nextIsDoubleWalkover || obs.includes('W.O.') || obs.includes('Victoria por default');
      let nextWoWinnerId = null;
      let nextPenalties = { local: 0, visit: 0 };
      
      let cleanObs = obs;
      if (nextIsWalkover) {
        nextWoWinnerId = nextIsDoubleWalkover
          ? DOUBLE_WALKOVER_ID
          : freshMatch.goals1 > freshMatch.goals2 ? match.local.id : match.visitante.id;
        cleanObs = cleanObs
          .replace(/Doble\s*W\.?O\.?\s*-\s*ambos pierden por default/gi, '')
          .replace(/ambos\s+pierden\s+por\s+default/gi, '')
          .replace(/W\.O\./gi, '')
          .replace(/Victoria por default/gi, '');
      }

      if (/Pen/i.test(obs)) {
        const matchPen = obs.match(/Pen.*:\s*(\d+)\s*-\s*(\d+)/i);
        if (matchPen) {
          nextPenalties = { local: parseInt(matchPen[1]), visit: parseInt(matchPen[2]) };
          cleanObs = cleanObs.replace(matchPen[0], '');
        }
      }

      const isEditMode = freshMatch.status === 'Finalizado';
      let nextRosterLocal = reconstructRoster(localRes.data || [], eventsRes.data || [], 'l', isEditMode);
      let nextRosterVisit = reconstructRoster(visitRes.data || [], eventsRes.data || [], 'v', isEditMode);

      if (isEditMode && !nextIsWalkover) {
        const assignedLocalGoals =
          nextRosterLocal.reduce((acc, p) => acc + toStatNumber(p.goals), 0) +
          nextRosterVisit.reduce((acc, p) => acc + toStatNumber(p.ownGoals), 0);
        const assignedVisitGoals =
          nextRosterVisit.reduce((acc, p) => acc + toStatNumber(p.goals), 0) +
          nextRosterLocal.reduce((acc, p) => acc + toStatNumber(p.ownGoals), 0);

        nextRosterLocal = addUnassignedGoalsToRoster(
          nextRosterLocal,
          toStatNumber(freshMatch.goals1) - assignedLocalGoals,
          'l'
        );
        nextRosterVisit = addUnassignedGoalsToRoster(
          nextRosterVisit,
          toStatNumber(freshMatch.goals2) - assignedVisitGoals,
          'v'
        );
      }
      if (requestId !== latestLoadRequestRef.current) return;

      setMatchDate(nextMatchDate);
      setMatchTime(nextMatchTime);
      setReferees(refsRes.data || []);
      setLocalPlayers(localRes.data || []);
      setVisitPlayers(visitRes.data || []);
      setSelectedReferee(freshMatch.referee_id || "");
      void Promise.all([
        fetchParticipationCounts(localRes.data || [], matchId),
        fetchParticipationCounts(visitRes.data || [], matchId),
      ]).then(([local, visit]) => {
        if (requestId === latestLoadRequestRef.current) setParticipationStats({ local, visit });
      });
      setIsWalkover(nextIsWalkover);
      setWoWinnerId(nextWoWinnerId);
      setPenalties(nextPenalties);
      setManualObservations(cleanObs.trim());
      setRosterLocal(nextRosterLocal);
      setRosterVisit(nextRosterVisit);

    } catch (error) {
      if (requestId !== latestLoadRequestRef.current) return;
      notify.error("Error cargando datos: " + (error?.message || error));
    } finally {
      if (requestId === latestLoadRequestRef.current) setLoading(false);
    }
  };

  const reconstructRoster = (players, events, prefix, isEditMode) => {
      const statsMap = {};
      events.forEach(ev => {
          const sId = String(ev.player_id);
          if (!statsMap[sId]) statsMap[sId] = { goals: 0, ownGoals: 0, yellow: false, red: false, played: true };
          if (ev.event_type === 'goal') statsMap[sId].goals++;
          if (ev.event_type === 'own_goal') statsMap[sId].ownGoals++;
          if (ev.event_type === 'yellow_card') statsMap[sId].yellow = true;
          if (ev.event_type === 'red_card') statsMap[sId].red = true;
      });

      const activePlayers = players.filter(p => statsMap[String(p.id)]).map(p => ({ playerId: p.id, ...statsMap[String(p.id)] }));
      const roster = [];
      if (isEditMode && activePlayers.length > 0) {
          activePlayers.forEach((pData, index) => roster.push({ idTemp: `${prefix}-loaded-${index}`, isStarter: index < minPlayers, playerId: pData.playerId, goals: pData.goals, ownGoals: pData.ownGoals || 0, yellow: pData.yellow, red: pData.red }));
          while (roster.length < minPlayers) roster.push({ idTemp: `${prefix}-fill-${roster.length}`, isStarter: true, playerId: "", goals: 0, ownGoals: 0, yellow: false, red: false });
          if (roster.length < (minPlayers + maxSubs)) roster.push({ idTemp: `${prefix}-extra-${Date.now()}`, isStarter: false, playerId: "", goals: 0, ownGoals: 0, yellow: false, red: false });
      } else {
          for (let i = 0; i < minPlayers; i++) roster.push({ idTemp: `${prefix}-${i}`, isStarter: true, playerId: "", goals: 0, ownGoals: 0, yellow: false, red: false });
          roster.push({ idTemp: `${prefix}-new-sub`, playerId: "", goals: 0, ownGoals: 0, yellow: false, red: false, isStarter: false });
      }
      return roster;
  };

  const handlePlayerSearchDraftChange = useCallback((team, slotId, value) => {
    setPlayerSearchDrafts(current => {
      const teamDrafts = current[team] || {};
      if (value !== null) return { ...current, [team]: { ...teamDrafts, [slotId]: value } };
      if (!Object.hasOwn(teamDrafts, slotId)) return current;

      const nextDrafts = { ...teamDrafts };
      delete nextDrafts[slotId];
      return { ...current, [team]: nextDrafts };
    });
  }, []);

  const handleUpdateRoster = useCallback((team, index, field, value, { slotId } = {}) => {
    const isLocal = team === 'local';
    const setter = isLocal ? setRosterLocal : setRosterVisit;
    if (field === 'playerId' && slotId) handlePlayerSearchDraftChange(team, slotId, null);

    setter(prevRoster => {
        const newRoster = [...prevRoster];
        const previousSlot = newRoster[index] || {};
        if (slotId && previousSlot.idTemp !== slotId) return prevRoster;
        const nextSlot = { ...previousSlot, [field]: value };

        if (field === 'playerId' && previousSlot.playerId && String(previousSlot.playerId) !== String(value || '')) {
            nextSlot.goals = 0;
            nextSlot.ownGoals = 0;
            nextSlot.yellow = false;
            nextSlot.red = false;
        }

        newRoster[index] = nextSlot;
        if (field === 'playerId' && value !== "" && index === newRoster.length - 1 && newRoster.length < (minPlayers + maxSubs)) {
            newRoster.push({ idTemp: `${isLocal ? 'l' : 'v'}-${Date.now()}`, playerId: "", goals: 0, ownGoals: 0, yellow: false, red: false, isStarter: false });
        }
        return newRoster;
    });
  }, [handlePlayerSearchDraftChange, minPlayers, maxSubs]);

  const handleCreateRosterPlayer = async (team, index, slotId, names) => {
    if (playerSaveRef.current) return false;

    const isLocal = team === "local";
    const teamId = isLocal ? match?.local?.id : match?.visitante?.id;
    if (!teamId) throw new Error("No se pudo identificar el equipo.");

    const roster = isLocal ? rosterLocal : rosterVisit;
    const setPlayers = isLocal ? setLocalPlayers : setVisitPlayers;
    const request = { matchLoad: latestLoadRequestRef.current };
    playerSaveRef.current = request;
    setSavingPlayerSlot(slotId);

    try {
      const { player, created } = await findOrCreateRosterPlayer(teamId, names);
      if (request.matchLoad !== latestLoadRequestRef.current) return false;

      setPlayers(current => current.some(item => item.id === player.id)
        ? current
        : [...current, player].sort((a, b) => a.first_name.localeCompare(b.first_name, "es")));

      if (roster.some(slot => slot.idTemp !== slotId && String(slot.playerId) === String(player.id))) {
        throw new Error("Ese jugador ya está seleccionado en otra fila.");
      }

      handleUpdateRoster(team, index, "playerId", player.id, { slotId });
      notify.success(created ? "Jugador guardado y seleccionado." : "Jugador del plantel seleccionado.");
      return true;
    } finally {
      if (playerSaveRef.current === request) {
        playerSaveRef.current = null;
        setSavingPlayerSlot(null);
      }
    }
  };

  const handleAutoFillStarters = useCallback((team) => {
    const isLocal = team === 'local';
    const roster = isLocal ? rosterLocal : rosterVisit;
    const players = isLocal ? localPlayers : visitPlayers;
    if (!participationStats) return;
    const teamParticipationStats = isLocal ? participationStats.local : participationStats.visit;
    const setter = isLocal ? setRosterLocal : setRosterVisit;

    if (players.length === 0) {
      notify.warning("No hay jugadores disponibles para autocompletar.");
      return;
    }

    const emptyStarterIndexes = roster
      .map((slot, index) => (
        slot.isStarter && !slot.playerId && !playerSearchDrafts[team]?.[slot.idTemp]?.trim() ? index : -1
      ))
      .filter(index => index >= 0);

    if (emptyStarterIndexes.length === 0) {
      notify.warning("Los titulares ya estan completos.");
      return;
    }

    const selectedPlayerIds = new Set(
      roster
        .filter(slot => slot.playerId)
        .map(slot => String(slot.playerId))
    );

    const sortedPlayers = [...players].sort((a, b) => {
      const appearancesDiff =
        (teamParticipationStats[String(b.id)] || 0) - (teamParticipationStats[String(a.id)] || 0);

      if (appearancesDiff !== 0) return appearancesDiff;

      const fullNameA = `${a.first_name || ''} ${a.last_name || ''}`.trim();
      const fullNameB = `${b.first_name || ''} ${b.last_name || ''}`.trim();
      return fullNameA.localeCompare(fullNameB, 'es', { sensitivity: 'base' });
    });

    let playersAdded = 0;
    const updatedRoster = [...roster];

    emptyStarterIndexes.forEach(index => {
      const nextPlayer = sortedPlayers.find(player => !selectedPlayerIds.has(String(player.id)));
      if (!nextPlayer) return;

      updatedRoster[index] = { ...updatedRoster[index], playerId: nextPlayer.id };
      handlePlayerSearchDraftChange(team, roster[index].idTemp, null);
      selectedPlayerIds.add(String(nextPlayer.id));
      playersAdded++;
    });

    setter(updatedRoster);

    if (playersAdded === 0) {
      notify.warning("No hay mas jugadores disponibles para completar titulares.");
      return;
    }

    notify.success(
        playersAdded === 1
          ? "Se agrego 1 titular segun asistencias."
          : `Se agregaron ${playersAdded} titulares segun asistencias.`,
    );
  }, [handlePlayerSearchDraftChange, localPlayers, participationStats, playerSearchDrafts, rosterLocal, rosterVisit, visitPlayers]);

  const handleClearRoster = useCallback((team) => {
    const isLocal = team === 'local';
    const setter = isLocal ? setRosterLocal : setRosterVisit;

    setPlayerSearchDrafts(current => ({ ...current, [team]: {} }));
    setter(prevRoster => prevRoster.map(slot => ({
      ...slot,
      playerId: "",
      goals: 0,
      ownGoals: 0,
      yellow: false,
      red: false
    })));

    notify.info("Se limpio la alineacion y sus estadisticas.");
  }, []);

  const handleToggleWalkover = (newValue) => {
    setIsWalkover(newValue);
    setPlayerSearchDrafts({});
    if (!newValue) setWoWinnerId(null);
    setActiveTab('general');
    setRosterLocal(reconstructRoster(localPlayers, [], 'l', false));
    setRosterVisit(reconstructRoster(visitPlayers, [], 'v', false));
  };

  const handleWalkoverSelect = (teamId) => {
    setActiveTab('general');
    if (isWalkover && woWinnerId !== teamId) {
        setWoWinnerId(teamId);
        return;
    }
    setPlayerSearchDrafts({});
    if (woWinnerId === teamId) { 
        setWoWinnerId(null); 
        setIsWalkover(false); 
    } else { 
        setWoWinnerId(teamId); 
        setIsWalkover(true); 
    }
    setRosterLocal(reconstructRoster(localPlayers, [], 'l', false));
    setRosterVisit(reconstructRoster(visitPlayers, [], 'v', false));
  };

  const reviewPendingNames = () => {
    setShowConfirm(false);
    if (!pendingSlots.size) return;

    const side = activeTab === "visit" && pendingVisit.length
      ? "visit"
      : pendingLocal.length ? "local" : "visit";
    setActiveTab(side);
    requestAnimationFrame(() => {
      rosterPanelRef.current?.querySelector("input[data-unlinked-draft]")?.focus();
    });
  };

  const handleSaveAttempt = () => {
    if (playerSaveRef.current) return;
    if (cedulaPhoto.busy) return notify.warning("Espera a que termine de procesarse la foto de la cédula.");
    const countLocal = rosterLocal.filter(canSavePlayer).length;
    const countVisit = rosterVisit.filter(canSavePlayer).length;
    const hasGoalsWithoutPlayer = [...rosterLocal, ...rosterVisit].some(
      slot => !canSavePlayer(slot) && toStatNumber(slot.goals) > 0,
    );
    const bothTeamsHaveEnoughRegisteredPlayers =
      localPlayers.length >= halfMinPlayers && visitPlayers.length >= halfMinPlayers;

    if (isWalkover) {
        if (!woWinnerId) return notify.error("Seleccione la resolucion por default.");
    } else if (!isOnlyDateUpdate) {
        if (bothTeamsHaveEnoughRegisteredPlayers && countLocal < halfMinPlayers && countVisit < halfMinPlayers && !hasGoalsWithoutPlayer) {
          if (pendingSlots.size) {
            reviewPendingNames();
            return notify.warning("Vincula los nombres pendientes para completar el mínimo de jugadores.");
          }
          return notify.warning("Pocos jugadores registrados.");
        }
        if (totalGoalsLocal === totalGoalsVisit && isExtraPointEnabled) {
          if (parseInt(penalties.local) === parseInt(penalties.visit)) return notify.error("Los penales no pueden terminar en empate.");
        }
    }
    if (!isWalkover && (!matchDate || !matchTime)) return notify.error("La fecha y hora son obligatorias.");

    setShowConfirm(true);
  };

  const handleApplyCedulaScan = useCallback(async (scan) => {
    if (scan.photoFile) await selectCedulaPhoto(scan.photoFile);
    const scannedWalkover = Boolean(scan.walkover?.detected);
    const makeScannedRoster = (side, prefix) => {
      const matchedPlayers = (scan.players || [])
        .filter(player => player.side === side && player.matched)
        .map((player, index) => ({
          idTemp: `${prefix}-scan-${player.matched.id}-${index}`,
          playerId: player.matched.id,
          goals: Math.max(0, toStatNumber(player.goals)),
          ownGoals: Math.max(0, toStatNumber(player.ownGoals)),
          yellow: toStatNumber(player.yellowCards) > 0,
          red: toStatNumber(player.redCards) > 0,
          isStarter: index < minPlayers,
        }));

      const nextRoster = [...matchedPlayers];
      while (nextRoster.length < minPlayers) {
        nextRoster.push({
          idTemp: `${prefix}-scan-empty-${nextRoster.length}`,
          playerId: "",
          goals: 0,
          ownGoals: 0,
          yellow: false,
          red: false,
          isStarter: true,
        });
      }
      if (nextRoster.length < minPlayers + maxSubs) {
        nextRoster.push({
          idTemp: `${prefix}-scan-sub`,
          playerId: "",
          goals: 0,
          ownGoals: 0,
          yellow: false,
          red: false,
          isStarter: false,
        });
      }
      return nextRoster;
    };

    const local = placeScannedPlayerDrafts(makeScannedRoster("local", "l"), scan.unlinkedPlayers?.local || [], "l");
    const visit = placeScannedPlayerDrafts(makeScannedRoster("visit", "v"), scan.unlinkedPlayers?.visit || [], "v");
    const rosterScores = scannedWalkover ? { local: 0, visit: 0 } : scan.scores;
    const { localRoster, visitRoster, unassignedGoals } = reconcileRostersToScores(local.roster, visit.roster, rosterScores);
    setRosterLocal(addUnassignedGoalsToRoster(localRoster, unassignedGoals.local, "l-scan", local.drafts));
    setRosterVisit(addUnassignedGoalsToRoster(visitRoster, unassignedGoals.visit, "v-scan", visit.drafts));
    setPlayerSearchDrafts({ local: local.drafts, visit: visit.drafts });
    if (scan.referee?.id) setSelectedReferee(scan.referee.id);
    if (scan.applyDate === true && /^\d{4}-\d{2}-\d{2}$/.test(scan.date || "")) setMatchDate(scan.date);
    if (scan.applyTime === true && /^\d{2}:\d{2}$/.test(scan.time || "")) setMatchTime(scan.time);
    if (scan.observations) {
      setManualObservations(current => [current.trim(), scan.observations.trim()].filter(Boolean).join(" | "));
    }
    const shootout = getCedulaShootoutResult(scan.scores, scan.penalties, isExtraPointEnabled, scan.walkover);
    if (shootout) {
      setPenalties({ local: shootout.local, visit: shootout.visit });
    } else if (scannedWalkover) {
      setPenalties({ local: 0, visit: 0 });
    }
    let scannedWinnerId = null;
    if (scan.walkover?.winnerSide === "local") scannedWinnerId = match?.local?.id || null;
    if (scan.walkover?.winnerSide === "visit") scannedWinnerId = match?.visitante?.id || null;
    if (scan.walkover?.winnerSide === "both") scannedWinnerId = DOUBLE_WALKOVER_ID;
    setIsWalkover(Boolean(scannedWalkover));
    setWoWinnerId(scannedWalkover ? scannedWinnerId : null);
    setActiveTab(scannedWalkover && !scannedWinnerId ? "general"
      : scan.unlinkedPlayers?.local?.length ? "local" : scan.unlinkedPlayers?.visit?.length ? "visit" : "general");
    setShowCedulaScanner(false);
    const detectedScheduleCount = [
      /^\d{4}-\d{2}-\d{2}$/.test(scan.date || "") && scan.date !== matchDate,
      /^\d{2}:\d{2}$/.test(scan.time || "") && scan.time !== matchTime,
    ].filter(Boolean).length;
    const appliedScheduleCount = [scan.applyDate === true, scan.applyTime === true].filter(Boolean).length;
    const scheduleMessage = detectedScheduleCount === 0
      ? ""
      : appliedScheduleCount === 0
        ? " La programación detectada no se aplicó."
        : appliedScheduleCount < detectedScheduleCount
          ? " Solo se aplicaron los campos de programación seleccionados."
          : " La programación seleccionada fue aplicada.";
    notify.show(
      (scannedWalkover
        ? scannedWinnerId
          ? "W.O. detectado y aplicado. Revisa la victoria por default antes de guardar."
          : "Se detecto un W.O., pero debes elegir al ganador en General."
        : "Datos de la cedula aplicados. Revisa el resultado antes de guardarlo.")
        + (Object.keys(scan.scoreResolutions || {}).length
          ? " Las diferencias de goles se resolvieron según tu selección."
          : "")
        + scheduleMessage,
      { type: scannedWalkover && !scannedWinnerId ? "warning" : "success" },
    );
  }, [match, matchDate, matchTime, minPlayers, selectCedulaPhoto, isExtraPointEnabled]);

  const handleFinalSave = async () => {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSaving(true);
    setLoading(true);

    try {
      const matchId = Number(match.id);
      const events = [];
      const processRoster = (r) => {
        r.forEach(p => {
          if (!canSavePlayer(p)) return;
          const pid = p.playerId;
          
          events.push({ player_id: pid, event_type: 'participation' });
          
          if (!isWalkover) {
              const goals = toStatNumber(p.goals);
              const ownGoals = toStatNumber(p.ownGoals);
              if (goals > 0) for(let i=0; i < goals; i++) events.push({ player_id: pid, event_type: 'goal' });
              if (ownGoals > 0) for(let i=0; i < ownGoals; i++) events.push({ player_id: pid, event_type: 'own_goal' });
              if (p.yellow) events.push({ player_id: pid, event_type: 'yellow_card' });
              if (p.red) events.push({ player_id: pid, event_type: 'red_card' });
          }
        });
      };

      if (isWalkover) {
        if (woWinnerId === match?.local?.id) processRoster(rosterLocal);
        else if (woWinnerId === match?.visitante?.id) processRoster(rosterVisit);
      } else { processRoster(rosterLocal); processRoster(rosterVisit); }

      let p1 = 0, p2 = 0; const finalObsParts = [];
      if (isWalkover) {
        if (woWinnerId === DOUBLE_WALKOVER_ID) {
          p1 = 0;
          p2 = 0;
          finalObsParts.push(DOUBLE_WALKOVER_OBSERVATION);
        } else {
          if (woWinnerId === match?.local?.id) { p1 = winPoints; p2 = lossPoints; } else { p1 = lossPoints; p2 = winPoints; }
          finalObsParts.push("Victoria por default"); 
        }
      } else if (totalGoalsLocal > totalGoalsVisit) { p1 = winPoints; p2 = lossPoints;
      } else if (totalGoalsVisit > totalGoalsLocal) { p1 = lossPoints; p2 = winPoints;
      } else {
        p1 = drawPoints; p2 = drawPoints;
        if (isExtraPointEnabled) {
          if (parseInt(penalties.local) > parseInt(penalties.visit)) p1 += 1; else p2 += 1;
          finalObsParts.push(`Pen: ${penalties.local}-${penalties.visit}`);
        }
      }

      if (manualObservations && manualObservations.trim() !== "") finalObsParts.push(manualObservations.trim());
      
      const fullDate = (matchDate && matchTime) ? `${matchDate} ${matchTime}:00` : null;

      // La foto tiene guardado independiente; un fallo impide cerrar el modal.
      await cedulaPhoto.save();
      await onSave(matchId, {
        type: "atomic-result-save",
        expectedRevision: match.result_revision ?? 0,
        events,
        updates: {
          goals1: totalGoalsLocal, goals2: totalGoalsVisit, puntos1: p1, puntos2: p2,
          // Al enviar el ref, ya no validamos si es Walkover o no, siempre lo manda
          referee_id: selectedReferee || null,
          status: (isOnlyDateUpdate && !isWalkover) ? (match.status || 'Pendiente') : 'Finalizado',
          observations: finalObsParts.join(" | "),
          date: fullDate,
        },
      });

      notify.success(
        isOnlyDateUpdate
          ? "Programación del partido actualizada."
          : "Resultado guardado correctamente.",
      );
      latestLoadRequestRef.current += 1;
      resetModalState();
      onClose();
    } catch (e) {
      if (isMatchResultConflictError(e)) {
        latestLoadRequestRef.current += 1;
        resetModalState();
        onClose();
        notify.warning(
          e?.resultRefreshFailed
            ? "El resultado fue actualizado desde otra pestaña o dispositivo. No se pudo recargar la jornada; actualiza la página antes de volver a editarlo."
            : "El resultado fue actualizado desde otra pestaña o dispositivo. La jornada se recargó con la versión vigente.",
        );
        return;
      }
      notify.error("Error al guardar: " + (e?.message || e));
    } finally { setLoading(false); setIsSaving(false); isSavingRef.current = false; }
  }

  if (!isOpen || !match) return null;
  const isPlayersTab = activeTab === 'local' || activeTab === 'visit';
  const isCedulaFlow = showCedulaScanner || showCedulaPhotoFlow;

  return (
    <>
    <TournamentModal
      isOpen={isOpen}
      onClose={() => requestExit(onClose)}
      interactionDisabled={isConfirmationOpen}
      width="1340px"
      closeDisabled={isSaving || cedulaPhoto.busy || Boolean(savingPlayerSlot)}
      title={onBack ? (
        <ResultTitle>
          <BackHeaderButton
            type="button"
            onClick={() => requestExit(onBack)}
            disabled={isSaving || cedulaPhoto.busy || Boolean(savingPlayerSlot)}
            aria-label="Volver a pendientes"
            title="Volver a pendientes"
          >
            <RiArrowLeftLine aria-hidden="true" />
          </BackHeaderButton>
          <span>Definir Resultado</span>
        </ResultTitle>
      ) : "Definir Resultado"}
      headerActionsWrapOnMobile
      headerActions={!isCedulaFlow && (
        <CedulaHeaderActions>
          <ScanHeaderButton type="button" onClick={() => setShowCedulaPhotoFlow(true)} disabled={loading || isSaving || cedulaPhoto.busy || Boolean(savingPlayerSlot)}>
            <RiImageAddLine /> Cargar cédula
          </ScanHeaderButton>
          <ScanHeaderButton type="button" onClick={() => setShowCedulaScanner(true)} disabled={loading || isSaving || cedulaPhoto.busy || Boolean(savingPlayerSlot)}>
            <RiScan2Line /> Escanear cédula
          </ScanHeaderButton>
        </CedulaHeaderActions>
      )}
      closeOnOverlayClick={false}
      sidePanel={{
        id: `result-cedula-reference-${match.id}`,
        label: "Cédula del partido",
        preferredWidth: cedulaReferenceWidth,
        mainMinWidth: "560px",
        fitContent: true,
        available: !isCedulaFlow && Boolean(cedulaPhoto.photo),
        open: !isCedulaFlow && Boolean(cedulaPhoto.photo) && showCedulaReference,
        onToggle: () => setShowCedulaReference(current => !current),
        content: cedulaPhoto.photo ? <CedulaReferencePanel
          photo={cedulaPhoto.photo}
          visible={!isCedulaFlow && showCedulaReference}
          onPreferredWidth={setCedulaReferenceWidth}
        /> : null,
      }}
    >
      <Container>
        {showCedulaPhotoFlow ? (
          <CedulaPhotoFlow attachment={cedulaPhoto} match={match} onBack={() => setShowCedulaPhotoFlow(false)} />
        ) : showCedulaScanner ? (
          <CedulaScanFlow
            key={match.id}
            match={match}
            savedPhoto={cedulaPhoto.photo}
            referees={referees}
            localPlayers={localPlayers}
            visitPlayers={visitPlayers}
            isExtraPointEnabled={isExtraPointEnabled}
            currentDate={matchDate}
            currentTime={matchTime}
            onBack={() => requestExit(() => setShowCedulaScanner(false))}
            onScanningChange={setScanActive}
            onManual={async (file) => {
              if (file) await selectCedulaPhoto(file);
              setShowCedulaScanner(false);
              setActiveTab("general");
              setShowCedulaReference(true);
            }}
            onApply={handleApplyCedulaScan}
            showToast={(message, type = "error") => notify.show(message, { type })}
          />
        ) : (
          <>
            <ResultBody>
              <ScoreHeader match={match} goalsLocal={totalGoalsLocal} goalsVisit={totalGoalsVisit} divisionName={activeTournament?.division?.name} displayDate={matchDate} displayTime={matchTime} isWalkover={isWalkover} isDoubleWalkover={woWinnerId === DOUBLE_WALKOVER_ID} />

              {loading ? (
              <LoadingState>{isSaving ? "Guardando resultado..." : "Procesando datos..."}</LoadingState>
              ) : (
              <>
                  <TabsNavigation
                    tabs={modalTabs}
                    activeTab={activeTab}
                    setActiveTab={tab => { if (!playerSaveRef.current) setActiveTab(tab); }}
                    showLabelsOnMobile
                    equalWidth
                    compact
                    ariaLabel="Secciones del resultado"
                  />
                  <ContentBody
                    ref={rosterPanelRef}
                    tabIndex={0}
                    aria-label={isPlayersTab ? "Lista de jugadores del equipo" : "Contenido de la sección seleccionada"}
                  >
                      {activeTab === 'general' && (
                          <TabContent>
                              <GeneralTab
                                  isWalkover={isWalkover}
                                  setIsWalkover={handleToggleWalkover}
                                  woWinnerId={woWinnerId}
                                  doubleWalkoverId={DOUBLE_WALKOVER_ID}
                                  match={match}
                                  handleWalkoverSelect={handleWalkoverSelect}
                                  selectedReferee={selectedReferee} setSelectedReferee={setSelectedReferee} referees={referees} matchDate={matchDate} setMatchDate={setMatchDate} matchTime={matchTime} setMatchTime={setMatchTime} manualObservations={manualObservations} setManualObservations={setManualObservations}
                              />
                          </TabContent>
                      )}
                      {activeTab === 'local' && (
                          <TabContent>
                              <RosterTab
                                roster={rosterLocal}
                                teamKey="local"
                                teamName={match?.local?.name || "Local"}
                                players={localPlayers}
                                isWalkover={isWalkover}
                                minPlayers={minPlayers}
                                onUpdate={handleUpdateRoster}
                                onCreatePlayer={handleCreateRosterPlayer}
                                savingPlayerSlot={savingPlayerSlot}
                                searchDrafts={playerSearchDrafts.local}
                                onSearchDraftChange={handlePlayerSearchDraftChange}
                                onAutoFillStarters={participationStats ? handleAutoFillStarters : undefined}
                                onClearRoster={handleClearRoster}
                              />
                          </TabContent>
                      )}
                      {activeTab === 'visit' && (
                          <TabContent>
                               <RosterTab
                                 roster={rosterVisit}
                                 teamKey="visit"
                                 teamName={match?.visitante?.name || "Visitante"}
                                 players={visitPlayers}
                                 isWalkover={isWalkover}
                                 minPlayers={minPlayers}
                                  onUpdate={handleUpdateRoster}
                                  onCreatePlayer={handleCreateRosterPlayer}
                                  savingPlayerSlot={savingPlayerSlot}
                                  searchDrafts={playerSearchDrafts.visit}
                                  onSearchDraftChange={handlePlayerSearchDraftChange}
                                  onAutoFillStarters={participationStats ? handleAutoFillStarters : undefined}
                                  onClearRoster={handleClearRoster}
                                 />
                          </TabContent>
                      )}
                      {activeTab === 'penalties' && (
                          <TabContent>
                              <PenaltiesTab penalties={penalties} match={match} setPenalties={setPenalties} />
                          </TabContent>
                      )}
                  </ContentBody>
              </>
              )}

            </ResultBody>
            <ModalFooter>
              <button type="button" className="cancel-btn" onClick={onClose} disabled={isSaving || cedulaPhoto.busy || Boolean(savingPlayerSlot)}>Cancelar</button>
              <Btnsave titulo="Guardar Marcador" bgcolor={v.colorPrincipal} icono={<RiCheckDoubleLine/>} funcion={handleSaveAttempt} disabled={Boolean(savingPlayerSlot)} loading={loading || cedulaPhoto.busy} />
            </ModalFooter>
          </>
        )}
      </Container>

      {showConfirm && (
         <ConfirmResultOverlay match={match} selectedReferee={selectedReferee} isWalkover={isWalkover} isDoubleWalkover={woWinnerId === DOUBLE_WALKOVER_ID} matchDate={matchDate} matchTime={matchTime} totalGoalsLocal={totalGoalsLocal} totalGoalsVisit={totalGoalsVisit} penalties={penalties} isExtraPointEnabled={isExtraPointEnabled}
           pendingCount={pendingSlots.size} onReview={reviewPendingNames} handleFinalSave={handleFinalSave}
           loading={loading || isSaving} isOnlyDateUpdate={isOnlyDateUpdate} />
      )}

    </TournamentModal>
    <ScanExitConfirmation isOpen={isConfirmationOpen} onContinue={continueScan} onExit={confirmExit} />
    </>
  );
}

const Container = styled.div`
  --result-modal-action-height: 38px;
  --result-modal-action-padding: 6px 14px;

  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  width: 100%;
  min-height: 0;
  min-width: 0;

  @media (max-width: 560px) {
    --result-modal-action-height: 44px;
    --result-modal-action-padding: 6px 10px;
  }
`;
const ResultBody = styled.div`
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
  min-height: 0;
  padding: 12px clamp(12px, 2vw, 20px);
  overflow-y: auto;

  @media (max-height: 550px) {
    > [tabindex] { flex: 0 0 auto; overflow: visible; }
  }
`;
const ContentBody = styled.div`
  width: 100%;
  flex: 1 1 0;
  min-height: 0;
  max-height: none;
  box-sizing: border-box;
  position: relative;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  touch-action: pan-y;
  scroll-padding-block: 8px;
  padding-right: 6px;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: ${({ theme }) => theme.colorScroll} transparent;

  &::-webkit-scrollbar {
    width: 7px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
    border-radius: 999px;
    margin-block: 4px;
  }

  &::-webkit-scrollbar-thumb {
    min-height: 36px;
    background: ${({ theme }) => theme.colorScroll};
    background-clip: padding-box;
    border: 1px solid transparent;
    border-radius: 999px;
  }

  &::-webkit-scrollbar-thumb:hover {
    background: ${({ theme }) => theme.text};
    background-clip: padding-box;
  }

  &:focus-visible {
    outline: 3px solid ${v.colorPrincipal}44;
    outline-offset: 2px;
  }
`;
const LoadingState = styled.div` display: flex; flex: 1 1 auto; justify-content: center; align-items: center; min-height: 180px; color: ${({theme})=>theme.text}; opacity: 0.7; `;
const ResultTitle = styled.span`
  display: flex;
  margin-block: -7px;
  align-items: center;
  gap: 10px;
`;
const BackHeaderButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 44px;
  width: 44px;
  min-height: 44px;
  padding: 0;
  border: 1px solid ${({ theme }) => theme.bg4};
  border-radius: 9px;
  background: transparent;
  color: ${({ theme }) => theme.text};
  font-size: 1.25rem;
  cursor: pointer;

  &:hover:not(:disabled) { background: ${({ theme }) => theme.bg3}; }
  &:focus-visible { outline: 3px solid ${v.colorPrincipal}44; outline-offset: 2px; }
  &:disabled { cursor: not-allowed; opacity: 0.55; }
`;
const CedulaHeaderActions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  justify-content: flex-end;
  @container modal (max-width: 640px) {
    flex: 1;
    > button { flex: 1; justify-content: center; }
  }
`;
const ScanHeaderButton = styled.button`
  min-height: 34px;
  padding: 7px 12px;
  border: 1px solid ${({theme})=>theme.bg4};
  border-radius: 9px;
  background: transparent;
  color: ${({theme})=>theme.text};
  font: inherit;
  font-size: 0.82rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;

  &:hover:not(:disabled) { background: ${({theme})=>theme.bg3}; }
  &:focus-visible { outline: 3px solid ${v.colorPrincipal}44; outline-offset: 2px; }
  &:disabled { cursor: not-allowed; opacity: 0.55; }

  @media (max-width: 560px) {
    min-width: 0;
    min-height: 44px;
    padding: 7px 9px;
    font-size: 0.76rem;
    svg { flex-shrink: 0; }
  }
`;
