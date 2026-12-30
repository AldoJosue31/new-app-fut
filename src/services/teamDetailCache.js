import { supabase } from "../lib/supabase/browserClient.js";
import { useAuthStore } from "../store/AuthStore.jsx";
import { createRequestCache } from "../utils/requestCache.js";
import { ACTIVE_TOURNAMENT_STATUSES } from "../utils/constants.js";
import { getTeamTournamentStats } from "./estadisticas.js";

const CACHE_TTL_MS = 20_000;
const tournamentStatusCache = createRequestCache({ ttlMs: CACHE_TTL_MS, maxEntries: 24 });
const teamPlayersCache = createRequestCache({ ttlMs: CACHE_TTL_MS, maxEntries: 32 });
const teamStatsCache = createRequestCache({ ttlMs: CACHE_TTL_MS, maxEntries: 32 });

const getScope = () => useAuthStore.getState().user?.id || "anon";

const makeKey = (...parts) => JSON.stringify([getScope(), ...parts.map((part) => String(part ?? ""))]);

export const readTeamActiveTournament = async (
  divisionId,
  { signal = null, force = false, onCachedData } = {},
) => {
  if (!divisionId) return null;

  const key = makeKey("tournament", divisionId);
  const load = async (requestSignal) => {
    let query = supabase
      .from("tournaments")
      .select("id, config")
      .eq("division_id", divisionId)
      .in("status", ACTIVE_TOURNAMENT_STATUSES)
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (requestSignal) query = query.abortSignal(requestSignal);
    const { data, error } = await query;
    if (error) throw error;
    return data || null;
  };

  if (force) {
    const data = await load(signal);
    tournamentStatusCache.set(key, data);
    return data;
  }

  return tournamentStatusCache.read(key, load, { signal, onCachedData });
};

export const readTeamPlayers = async (
  teamId,
  { signal = null, force = false, onCachedData } = {},
) => {
  if (!teamId) return [];

  const key = makeKey("players", teamId);
  const load = async (requestSignal) => {
    let query = supabase
      .from("players")
      .select("*")
      .eq("team_id", teamId);

    if (requestSignal) query = query.abortSignal(requestSignal);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  };

  if (force) {
    const data = await load(signal);
    teamPlayersCache.set(key, data);
    return data;
  }

  return teamPlayersCache.read(key, load, { signal, onCachedData });
};

export const readTeamStats = async (
  teamId,
  divisionId,
  { tournament = null, signal = null, force = false, onCachedData } = {},
) => {
  if (!teamId || !divisionId) return null;

  const key = makeKey("stats", divisionId, teamId);
  const load = async (requestSignal) => {
    const resolvedTournament =
      tournament || (await readTeamActiveTournament(divisionId, { signal: requestSignal }));
    if (!resolvedTournament) return null;

    const data = await getTeamTournamentStats(teamId, divisionId, {
      tournament: resolvedTournament,
      signal: requestSignal,
    });
    const safeData =
      data && data.hasTournament
        ? data
        : {
            hasTournament: true,
            matchHistory: [],
            upcomingRivals: [],
            playerStats: [],
          };

    return {
      ...safeData,
      tournamentId: resolvedTournament.id,
    };
  };

  if (force) {
    const data = await load(signal);
    teamStatsCache.set(key, data);
    return data;
  }

  return teamStatsCache.read(key, load, { signal, onCachedData });
};

export const prefetchTeamDetailTarget = ({
  teamId,
  divisionId,
  targetView = "",
} = {}) => {
  if (!teamId) return;

  if (targetView === "players") {
    void readTeamPlayers(teamId).catch(() => {});
    return;
  }

  if (targetView === "stats" && divisionId) {
    void readTeamStats(teamId, divisionId).catch(() => {});
    return;
  }

  if (divisionId) {
    void readTeamActiveTournament(divisionId).catch(() => {});
  }
};
