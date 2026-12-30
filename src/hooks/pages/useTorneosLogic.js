import { useState, useEffect, useCallback, useRef } from "react";
import { 
    iniciarTorneoService, 
    updateJornadaFechas, 
    bulkUpdateJornadaFechas
} from "../../services/torneos"; 
import { getDivisionWorkspace } from "../../services/divisionWorkspace";
import { useDivisionStore } from "../../store/DivisionStore";
import { 
  TOURNAMENT_FORMAT, 
  TEAM_STATUS 
} from "../../utils/constants";
import { addDaysToDate, isValidDate } from "../../utils/dateUtils";
import {
  getTournamentParticipantsDraftKey,
  LEGACY_TOURNAMENT_RULES_DRAFT_STORAGE_KEY,
  TOURNAMENT_RULES_DRAFT_STORAGE_KEY,
} from "../../utils/storageKeys";
import { notify } from "../../lib/notifications/notify";
import { invalidateHomeDashboardCache } from "./useHomeDashboard";

const getParsedLeagueConfig = (leagueData) => {
  if (!leagueData?.default_config) return {};
  if (typeof leagueData.default_config === "string") {
    try {
      return JSON.parse(leagueData.default_config);
    } catch {
      return {};
    }
  }
  return leagueData.default_config || {};
};

const createLeagueRuleDraft = (leagueData) => {
  const parsed = getParsedLeagueConfig(leagueData);

  return {
    form: {
      season: "",
      startDate: "",
      vueltas: "1",
      minPlayers: parsed.minPlayers ?? 7,
      minPlayersToRegister: parsed.minPlayersToRegister ?? parsed.minPlayers ?? 7,
      maxPlayers: parsed.maxPlayers ?? 25,
      maxTeams: parsed.maxTeams ?? 20,
      format: TOURNAMENT_FORMAT.LEAGUE,
      tieBreakType: parsed.tieBreakType ?? "normal",
      winPoints: parsed.winPoints ?? 3,
      drawPoints: parsed.drawPoints ?? 1,
      lossPoints: parsed.lossPoints ?? 0,
      zonaLiguilla: false,
      clasificados: 4,
      hasRepechaje: false,
      repechajeTeams: 0,
      playoffReseed: true,
      playoffTieBreaker: "bestSeed",
      repechajeLegs: "single",
      playoffLegsRound32: "single",
      playoffLegsRound16: "single",
      playoffLegsQuarterfinals: "single",
      playoffLegsSemifinals: "single",
      playoffLegsFinal: "single",
      countGoalsPlayoffs: false,
      countGoalsRepechaje: false,
      ascensos: 0,
      descensos: 0,
    },
    reglas: {
      horaInicio: parsed.horaInicio ?? "08:00",
      horaFin: parsed.horaFin ?? "22:00",
      minutosPorTiempo: parsed.minutosPorTiempo ?? 45,
      minutosDescanso: parsed.minutosDescanso ?? 15,
      jornadaDurationDays: parsed.jornadaDurationDays ?? 7,
      cambios: parsed.cambios ?? "Ilimitados",
      observaciones: parsed.observaciones ?? "",
    },
  };
};

const createDefaultTournamentRules = () => ({
  horaInicio: "08:00",
  horaFin: "22:00",
  minutosPorTiempo: "",
  minutosDescanso: "",
  jornadaDurationDays: 7,
  cambios: "Ilimitados",
  observaciones: "",
});

const createDefaultTournamentForm = () => ({
  season: "",
  startDate: new Date().toISOString().split("T")[0],
  vueltas: "1",
  minPlayers: 7,
  minPlayersToRegister: 7,
  maxPlayers: 25,
  format: TOURNAMENT_FORMAT.LEAGUE,
  tieBreakType: "normal",
  winPoints: 3,
  drawPoints: 1,
  lossPoints: 0,
  zonaLiguilla: false,
  clasificados: 4,
  hasRepechaje: false,
  repechajeTeams: 0,
  playoffReseed: true,
  playoffTieBreaker: "bestSeed",
  repechajeLegs: "single",
  playoffLegsRound32: "single",
  playoffLegsRound16: "single",
  playoffLegsQuarterfinals: "single",
  playoffLegsSemifinals: "single",
  playoffLegsFinal: "single",
  countGoalsPlayoffs: false,
  countGoalsRepechaje: false,
  maxTeams: 16,
  ascensos: 0,
  descensos: 0,
});

const readStoredTournamentRulesDraft = () => {
  if (typeof window === "undefined") return null;

  try {
    const savedData =
      window.localStorage.getItem(TOURNAMENT_RULES_DRAFT_STORAGE_KEY) ||
      window.localStorage.getItem(LEGACY_TOURNAMENT_RULES_DRAFT_STORAGE_KEY);
    if (!savedData) return null;

    const parsed = JSON.parse(savedData);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : null;
  } catch {
    return null;
  }
};

const clearStoredTournamentRulesDraft = () => {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.removeItem(TOURNAMENT_RULES_DRAFT_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_TOURNAMENT_RULES_DRAFT_STORAGE_KEY);
  } catch {
    // The in-memory draft remains usable when browser storage is unavailable.
  }
};

const writeStoredTournamentRulesDraft = (draftData) => {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(
      TOURNAMENT_RULES_DRAFT_STORAGE_KEY,
      JSON.stringify(draftData),
    );
  } catch {
    // Persisting the draft is optional and must not block tournament creation.
  }
};

const readStoredTournamentParticipants = (divisionId) => {
  try {
    const saved = JSON.parse(window.localStorage.getItem(getTournamentParticipantsDraftKey(divisionId)));
    return Array.isArray(saved) ? saved : null;
  } catch {
    return null;
  }
};

const writeStoredTournamentParticipants = (divisionId, teamIds) => {
  try {
    const key = getTournamentParticipantsDraftKey(divisionId);
    if (teamIds === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(teamIds));
  } catch {
    // The selection remains usable in memory when browser storage is unavailable.
  }
};

export const useTorneosLogic = ({ routeDivisionId } = {}) => {
  const [loading, setLoading] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const { selectedDivision, setDivision } = useDivisionStore();
  const routeDivisionIdNumber = Number(routeDivisionId);
  const activeDivisionId =
    Number.isInteger(routeDivisionIdNumber) && routeDivisionIdNumber > 0
      ? routeDivisionIdNumber
      : selectedDivision?.id;
  
  const [activeTournament, setActiveTournament] = useState(null);
  const [leagueData, setLeagueData] = useState(null); 
  const [divisionContext, setDivisionContext] = useState(null);
  const [resolvedDivisionId, setResolvedDivisionId] = useState(null);
  const [allTeams, setAllTeams] = useState([]);
  const [participatingIds, setParticipatingIds] = useState([]); 
  const [hasAppliedParticipants, setHasAppliedParticipants] = useState(false);
  const [standings, setStandings] = useState([]);
  const [partidos, setPartidos] = useState([]);

  const [reglas, setReglas] = useState(createDefaultTournamentRules);

  const [form, setForm] = useState(createDefaultTournamentForm);
  const selectedDivisionRef = useRef(selectedDivision);
  const formRef = useRef(form);
  const latestFetchIdRef = useRef(0);
  const resolvedDivisionIdRef = useRef(null);
  const isDivisionMismatch = Boolean(
    activeDivisionId &&
      String(resolvedDivisionId ?? "") !== String(activeDivisionId),
  );
  const effectiveDivision =
    divisionContext ||
    (activeDivisionId && selectedDivision?.id !== activeDivisionId ? null : selectedDivision);

  const showToast = (message, type = "error") =>
    notify.show(message, { type });

  useEffect(() => {
    selectedDivisionRef.current = selectedDivision;
  }, [selectedDivision]);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    const parsed = readStoredTournamentRulesDraft();
    if (!parsed) return;

    if (
      parsed.reglasDraft &&
      typeof parsed.reglasDraft === "object" &&
      !Array.isArray(parsed.reglasDraft)
    ) {
      setReglas((current) => ({ ...current, ...parsed.reglasDraft }));
    }

    const parsedRepechajeTeams = parseInt(parsed.repechajeTeams, 10) || 0;
    setForm((current) => ({
      ...current,
      ...parsed,
      hasRepechaje: parsed.hasRepechaje ?? parsedRepechajeTeams > 0,
      season: "",
      startDate: current.startDate,
    }));
  }, []);

  useEffect(() => {
    if (!form.hasRepechaje && form.repechajeTeams !== 0) {
        setForm(prev => ({ ...prev, repechajeTeams: 0 }));
    }
  }, [form.hasRepechaje, form.repechajeTeams]);

  useEffect(() => {
    if (hasAppliedParticipants) return;

    const max = parseInt(form.maxTeams || 0);
    if (max > 0 && participatingIds.length > max) {
        const excessCount = participatingIds.length - max;
        setParticipatingIds(prev => prev.slice(0, max));
        showToast(`Se movieron ${excessCount} equipos a 'No Participantes' por límite de cupo (${max}).`, "warning");
    }
  }, [form.maxTeams, hasAppliedParticipants, participatingIds.length]);

  useEffect(() => {
    if (activeTournament || hasAppliedParticipants) return;

    const minToRegister = parseInt(form.minPlayersToRegister, 10) || 0;
    if (minToRegister <= 0 || participatingIds.length === 0) return;

    const underMinimumIds = new Set(
      allTeams
        .filter((team) => participatingIds.includes(team.id) && (team.playerCount || 0) < minToRegister)
        .map((team) => team.id)
    );

    if (underMinimumIds.size === 0) return;

    setParticipatingIds((prev) => prev.filter((teamId) => !underMinimumIds.has(teamId)));
    showToast(
      `Se movieron ${underMinimumIds.size} equipo(s) a 'No Participantes' por falta de jugadores (${minToRegister}).`,
      "warning"
    );
  }, [activeTournament, allTeams, form.minPlayersToRegister, hasAppliedParticipants, participatingIds]);

  const fetchData = useCallback(async ({ silent = false } = {}) => {
    const requestId = ++latestFetchIdRef.current;
    const targetDivisionId = activeDivisionId;

    if (!targetDivisionId) {
      resolvedDivisionIdRef.current = null;
      setResolvedDivisionId(null);
      setIsLoadingData(false);
      return;
    }

    const isSameResolvedDivision =
      String(resolvedDivisionIdRef.current ?? "") === String(targetDivisionId);
    if (!silent || !isSameResolvedDivision) {
      setIsLoadingData(true);
    }

    try {
      const workspace = await getDivisionWorkspace(targetDivisionId);
      if (requestId !== latestFetchIdRef.current) return;

      const selectedDivisionSnapshot = selectedDivisionRef.current;
      const resolvedDivision = workspace?.division || selectedDivisionSnapshot;
      const torneo = workspace?.activeTournament || null;
      const teams = workspace?.teams || [];
      const lData = workspace?.league || resolvedDivision?.league || null;

      setDivisionContext(resolvedDivision);
      if (
        resolvedDivision &&
        selectedDivisionSnapshot?.id !== resolvedDivision.id
      ) {
        setDivision(resolvedDivision);
      }
      setActiveTournament(torneo);
      setLeagueData(lData);

      const processedTeams = teams.map(t => ({
        ...t,
        playerCount: t.players?.length || 0
      }));
      setAllTeams(processedTeams);

      if (torneo) {
        setHasAppliedParticipants(false);
        setForm(prev => ({
            ...prev,
            season: torneo.season,
            startDate: torneo.start_date,
            vueltas: torneo.config?.vueltas || "1",
            format: torneo.config?.format || TOURNAMENT_FORMAT.LEAGUE,
            maxTeams: torneo.config?.maxTeams || prev.maxTeams,
            minPlayers: torneo.config?.minPlayers || prev.minPlayers, 
            minPlayersToRegister: torneo.config?.minPlayersToRegister ?? torneo.config?.minPlayers ?? prev.minPlayersToRegister,
            maxPlayers: torneo.config?.maxPlayers || prev.maxPlayers, 
            winPoints: torneo.config?.winPoints ?? 3,
            drawPoints: torneo.config?.drawPoints ?? 1,
            lossPoints: torneo.config?.lossPoints ?? 0,
            zonaLiguilla: torneo.config?.zonaLiguilla || false,
            clasificados: torneo.config?.clasificados || 4,
            hasRepechaje: torneo.config?.hasRepechaje ?? (parseInt(torneo.config?.repechajeTeams, 10) || 0) > 0,
            repechajeTeams: torneo.config?.repechajeTeams || 0,
            playoffReseed: torneo.config?.playoffReseed ?? true,
            playoffTieBreaker: torneo.config?.playoffTieBreaker || "bestSeed",
            repechajeLegs: torneo.config?.repechajeLegs || "single",
            playoffLegsRound32: torneo.config?.playoffLegsRound32 || "single",
            playoffLegsRound16: torneo.config?.playoffLegsRound16 || "single",
            playoffLegsQuarterfinals: torneo.config?.playoffLegsQuarterfinals || "single",
            playoffLegsSemifinals: torneo.config?.playoffLegsSemifinals || "single",
            playoffLegsFinal: torneo.config?.playoffLegsFinal || "single",
            countGoalsPlayoffs: torneo.config?.countGoalsPlayoffs ?? false,
            countGoalsRepechaje: torneo.config?.countGoalsRepechaje ?? false,
            ascensos: torneo.config?.ascensos || 0, 
            descensos: torneo.config?.descensos || 0
        }));
        
        if (torneo.config) {
          setReglas({
            horaInicio: torneo.config.horaInicio || "08:00",
            horaFin: torneo.config.horaFin || "22:00",
            minutosPorTiempo: torneo.config.minutosPorTiempo || "45",
            minutosDescanso: torneo.config.minutosDescanso || "15",
            jornadaDurationDays: torneo.config.jornadaDurationDays || 7,
            cambios: torneo.config.cambios || "Ilimitados",
            observaciones: torneo.config.observaciones || ""
          });
          if (Array.isArray(torneo.config.participatingIds)) {
             setParticipatingIds(torneo.config.participatingIds);
          }
        }

        setStandings(workspace?.standings || []);
        setPartidos(workspace?.matches || []);

      } else {
        setStandings([]);
        setPartidos([]);
        const storedIds = readStoredTournamentParticipants(targetDivisionId);
        setHasAppliedParticipants(storedIds !== null);

        if (storedIds !== null) {
          const availableTeamIds = new Set(processedTeams.map((team) => team.id));
          setParticipatingIds([...new Set(storedIds)].filter((teamId) => availableTeamIds.has(teamId)));
        } else {
          const minPlayersToRegister = parseInt(formRef.current.minPlayersToRegister, 10) || 0;
          const defaultParticipating = processedTeams
              .filter(
                (team) =>
                  team.status === TEAM_STATUS.ACTIVE &&
                  team.playerCount >= minPlayersToRegister,
              )
              .map((team) => team.id);
          setParticipatingIds(defaultParticipating);
        }
      }

      resolvedDivisionIdRef.current = targetDivisionId;
      setResolvedDivisionId(targetDivisionId);
    } catch (error) {
      if (requestId !== latestFetchIdRef.current) return;
      console.error("Error fetching data:", error);
      if (String(resolvedDivisionIdRef.current ?? "") !== String(targetDivisionId)) {
        setDivisionContext(null);
        setActiveTournament(null);
        setAllTeams([]);
        setParticipatingIds([]);
        setStandings([]);
        setPartidos([]);
      }
      resolvedDivisionIdRef.current = targetDivisionId;
      setResolvedDivisionId(targetDivisionId);
      showToast("Error al cargar datos: " + error.message, "error");
    } finally {
      if (requestId === latestFetchIdRef.current) {
        setIsLoadingData(false);
      }
    }
  }, [activeDivisionId, setDivision]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);


  const syncTournamentDates = async (tournamentId, startDateString) => {
    if (!tournamentId || !startDateString || !activeTournament?.jornadas) return;

    try {
        setLoading(true);
        if (!isValidDate(startDateString)) throw new Error("Fecha de inicio inválida");

        const jornadaDurationDays = parseInt(activeTournament?.config?.jornadaDurationDays || reglas?.jornadaDurationDays, 10) || 7;
        const updates = activeTournament.jornadas.map((jornada, index) => {
            const weekStartStr = addDaysToDate(startDateString, index * jornadaDurationDays);
            const weekEndStr = addDaysToDate(weekStartStr, jornadaDurationDays - 1);
            
            return {
                id: jornada.id,
                start_date: weekStartStr,
                end_date: weekEndStr
            };
        });

        await bulkUpdateJornadaFechas(updates);
        await fetchData(); 
        showToast("Fechas calculadas y guardadas automáticamente", "success");
    } catch (error) {
        console.error("Error sync dates:", error);
        showToast("Error al sincronizar fechas", "error");
    } finally {
        setLoading(false);
    }
  };

  const updateJornadaDatesLocal = async (jornadaId, field, value) => {
    try {
        const jornada = activeTournament?.jornadas?.find(j => j.id === jornadaId);
        if (!jornada) return;

        const newStart = field === 'start_date' ? value : jornada.start_date;
        const newEnd = field === 'end_date' ? value : jornada.end_date;

        await updateJornadaFechas(jornadaId, newStart, newEnd);
        
        setActiveTournament(prev => ({
            ...prev,
            jornadas: prev.jornadas.map(j => j.id === jornadaId ? { ...j, [field]: value } : j)
        }));

    } catch (error) {
        console.error("Error updating single jornada date:", error);
        showToast("Error al actualizar fecha", "error");
    }
  };

  const applyParticipants = (teamIds) => {
    if (activeTournament) return "El torneo ya está activo.";

    const nextIds = [...new Set(teamIds)];
    const max = parseInt(form.maxTeams, 10) || 0;
    if (max > 0 && nextIds.length > max) {
      return `El cupo del torneo es de ${max} equipos.`;
    }

    const minToRegister = parseInt(form.minPlayersToRegister, 10) || 0;
    const teamsById = new Map(allTeams.map((team) => [team.id, team]));
    for (const teamId of nextIds) {
      const team = teamsById.get(teamId);
      if (!team) return "Uno de los equipos seleccionados ya no está disponible.";
      if (team.status === TEAM_STATUS.SUSPENDED) return `${team.name} está suspendido.`;
      if ((team.playerCount || 0) < minToRegister) {
        return `${team.name} necesita al menos ${minToRegister} jugadores para participar.`;
      }
    }

    writeStoredTournamentParticipants(activeDivisionId, nextIds);
    setHasAppliedParticipants(true);
    setParticipatingIds(nextIds);
    return null;
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    const val = type === 'checkbox' ? checked : value;
    setForm(prevForm => ({ ...prevForm, [name]: val }));
  };

  const resetDraftToLeagueRules = useCallback(() => {
    const nextDraft = createLeagueRuleDraft(leagueData);
    clearStoredTournamentRulesDraft();
    setForm(nextDraft.form);
    setReglas(nextDraft.reglas);
  }, [leagueData]);

  const handleSubmit = async (fixtureData = null) => {
    if (activeTournament) return; 

    const draftData = { ...form, reglasDraft: reglas };
    writeStoredTournamentRulesDraft(draftData);

    const max = parseInt(form.maxTeams || 0);
    if (max > 0 && participatingIds.length > max) {
        showToast(`Error: Hay más equipos (${participatingIds.length}) que el cupo permitido (${max}).`, "error");
        return;
    }

    const minToRegister = parseInt(form.minPlayersToRegister, 10) || 0;
    const underMinimumIds = new Set(
      allTeams
        .filter((team) => participatingIds.includes(team.id) && (team.playerCount || 0) < minToRegister)
        .map((team) => team.id)
    );

    if (underMinimumIds.size > 0) {
        if (hasAppliedParticipants) {
          showToast(`Hay equipos participantes que necesitan al menos ${minToRegister} jugadores. Revisa la selección.`, "warning");
          return;
        }
        setParticipatingIds((prev) => prev.filter((teamId) => !underMinimumIds.has(teamId)));
        showToast(`Se movieron ${underMinimumIds.size} equipo(s) a 'No Participantes' por falta de jugadores.`, "warning");
        return;
    }

    const suspendedParticipant = allTeams.find(
      (team) => participatingIds.includes(team.id) && team.status === TEAM_STATUS.SUSPENDED,
    );
    if (suspendedParticipant) {
      showToast(`${suspendedParticipant.name} está suspendido. Revisa la selección.`, "warning");
      return;
    }

    if (!effectiveDivision || !form.startDate) {
      showToast("Faltan datos: División o Fecha", "warning");
      return;
    }

    setLoading(true);
    try {
      if (participatingIds.length < 2) throw new Error("Mínimo 2 equipos requeridos.");

      let jornadasArray = [];
      if (!fixtureData) {
          const jornadasPorVuelta = participatingIds.length % 2 === 0 ? participatingIds.length - 1 : participatingIds.length;
          const totalJornadasCalc = form.vueltas === "2" ? jornadasPorVuelta * 2 : jornadasPorVuelta;
          jornadasArray = Array.from({ length: totalJornadasCalc }, (_, i) => ({
            name: `Jornada ${i + 1}`
          }));
      }

      await iniciarTorneoService({
        divisionId: effectiveDivision.id,
        divisionName: effectiveDivision.name,
        season: form.season,
        startDate: form.startDate,
        config: {
          format: form.format,
          vueltas: form.vueltas,
          tieBreakType: form.tieBreakType,
          participatingIds,
          minPlayers: parseInt(form.minPlayers) || 7, 
          minPlayersToRegister: parseInt(form.minPlayersToRegister) || 0,
          maxPlayers: parseInt(form.maxPlayers) || 25, 
          maxTeams: parseInt(form.maxTeams) || 16,
          jornadaDurationDays: parseInt(reglas.jornadaDurationDays) || 7,
          winPoints: form.winPoints,
          drawPoints: form.drawPoints,
          lossPoints: form.lossPoints,
          zonaLiguilla: form.zonaLiguilla,
          clasificados: form.clasificados,
          hasRepechaje: form.hasRepechaje || (parseInt(form.repechajeTeams, 10) || 0) > 0,
          repechajeTeams: parseInt(form.repechajeTeams, 10) || 0,
          playoffReseed: form.playoffReseed !== false,
          playoffTieBreaker: form.playoffTieBreaker || "bestSeed",
          repechajeLegs: form.repechajeLegs || "single",
          playoffLegsRound32: form.playoffLegsRound32 || "single",
          playoffLegsRound16: form.playoffLegsRound16 || "single",
          playoffLegsQuarterfinals: form.playoffLegsQuarterfinals || "single",
          playoffLegsSemifinals: form.playoffLegsSemifinals || "single",
          playoffLegsFinal: form.playoffLegsFinal || "single",
          countGoalsPlayoffs: !!form.countGoalsPlayoffs,
          countGoalsRepechaje: !!form.countGoalsRepechaje,
          ascensos: form.ascensos,
          descensos: form.descensos,
          ...reglas 
        },
        jornadas: jornadasArray 
      }, fixtureData);

      writeStoredTournamentParticipants(effectiveDivision.id, null);
      invalidateHomeDashboardCache();
      showToast("¡Torneo iniciado correctamente!", "success");
      await fetchData(); 

    } catch (error) {
      console.error(error);
      showToast(error.message || "Error al iniciar torneo", "error");
    } finally {
      setLoading(false);
    }
  };

  return {
    state: {
      loading,
      isLoadingData: isLoadingData || isDivisionMismatch,
      hasResolvedDivision: !isDivisionMismatch && !isLoadingData,
      activeTournament: isDivisionMismatch ? null : activeTournament,
      leagueData, 
      allTeams: isDivisionMismatch ? [] : allTeams,
      participatingIds: isDivisionMismatch ? [] : participatingIds,
      standings: isDivisionMismatch ? [] : standings,
      partidos: isDivisionMismatch ? [] : partidos,
      divisionId: isDivisionMismatch ? activeDivisionId : (effectiveDivision?.id || activeDivisionId),
      divisionName: isDivisionMismatch ? "" : effectiveDivision?.name
    },
    actions: {
      handleSubmit, 
      handleChange,
      applyParticipants,
      setReglas,
      resetDraftToLeagueRules,
      refreshData: fetchData,
      syncTournamentDates,
      updateJornadaDatesLocal
    },
    formData: {
      form,
      reglas,
      minPlayers: form.minPlayers
    }
  };
};
