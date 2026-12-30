"use client";

import { useCallback, useMemo, useState } from "react";
import { supabase } from "../lib/supabase/browserClient.js";
import { useAuthStore } from "../store/AuthStore.jsx";
import { useDivisionStore } from "../store/DivisionStore.jsx";
import { useEquiposStore } from "../store/EquiposStore.jsx";
import { getDelegateAssignments } from "../services/delegates.js";
import { ACTIVE_TOURNAMENT_STATUSES, ROLES } from "../utils/constants.js";

const CACHE_TTL_MS = 45_000;

let cachedScope = "";
let cachedPayload = null;
let cachedExpiresAt = 0;
let inFlightScope = "";
let inFlightPromise = null;

const uniqueIds = (values = []) => [
  ...new Set(values.filter((value) => value !== null && value !== undefined && value !== "")),
];

const emptyRemoteData = () => ({
  categories: [],
  divisions: [],
  tournaments: [],
  jornadas: [],
  teams: [],
  players: [],
  matches: [],
  referees: [],
  sponsors: [],
  managers: [],
});

async function safeQuery(promise) {
  try {
    const result = await promise;
    if (result?.error) return [];
    return result?.data || [];
  } catch {
    return [];
  }
}

async function fetchSearchIndex({ userId, role }) {
  if (!userId) return emptyRemoteData();

  if (role === ROLES.DELEGATE) {
    try {
      const assignedTeams = await getDelegateAssignments(userId);
      const divisionsById = new Map();
      for (const team of assignedTeams || []) {
        if (team?.division?.id) {
          divisionsById.set(String(team.division.id), team.division);
        }
      }
      const assignedIds = uniqueIds((assignedTeams || []).map((team) => team.id));
      const players =
        assignedIds.length > 0
          ? await safeQuery(
              supabase
                .from("players")
                .select("id, first_name, last_name, dorsal, position, team_id")
                .in("team_id", assignedIds)
                .order("first_name", { ascending: true }),
            )
          : [];
      return {
        ...emptyRemoteData(),
        divisions: Array.from(divisionsById.values()),
        teams: assignedTeams || [],
        players,
      };
    } catch {
      return emptyRemoteData();
    }
  }

  const divisionStore = useDivisionStore.getState();
  let divisions = divisionStore.divisiones || [];
  let categories = divisionStore.categorias || [];

  if (divisions.length === 0) {
    await divisionStore.fetchDivisiones();
    const updated = useDivisionStore.getState();
    divisions = updated.divisiones || [];
    categories = updated.categorias || [];
  }

  const divisionIds = uniqueIds(divisions.map((div) => div.id));
  const leagueIds = uniqueIds(divisions.map((div) => div.league_id));

  const [teams, tournaments, referees, sponsors, managers] = await Promise.all([
    divisionIds.length > 0
      ? safeQuery(
          supabase
            .from("teams")
            .select("id, name, division_id")
            .in("division_id", divisionIds)
            .order("name", { ascending: true }),
        )
      : Promise.resolve([]),
    divisionIds.length > 0
      ? safeQuery(
          supabase
            .from("tournaments")
            .select("id, season, division_id, status")
            .in("division_id", divisionIds)
            .in("status", ACTIVE_TOURNAMENT_STATUSES)
            .order("id", { ascending: false }),
        )
      : Promise.resolve([]),
    leagueIds.length > 0
      ? safeQuery(
          supabase
            .from("referees")
            .select("id, full_name, phone, league_id")
            .in("league_id", leagueIds)
            .order("full_name", { ascending: true }),
        )
      : Promise.resolve([]),
    leagueIds.length > 0
      ? safeQuery(
          supabase
            .from("league_sponsors")
            .select("id, name, league_id")
            .in("league_id", leagueIds)
            .order("sort_order", { ascending: true }),
        )
      : Promise.resolve([]),
    role === ROLES.ADMIN
      ? safeQuery(
          supabase
            .from("profiles")
            .select("id, full_name, email, leagues:leagues(id, name)")
            .eq("role", ROLES.MANAGER)
            .order("created_at", { ascending: false }),
        )
      : Promise.resolve([]),
  ]);

  const teamIds = uniqueIds(teams.map((team) => team.id));
  const tournamentIds = uniqueIds(tournaments.map((tournament) => tournament.id));
  const [players, jornadas] = await Promise.all([
    teamIds.length > 0
      ? safeQuery(
          supabase
            .from("players")
            .select("id, first_name, last_name, dorsal, position, team_id")
            .in("team_id", teamIds)
            .order("first_name", { ascending: true }),
        )
      : Promise.resolve([]),
    tournamentIds.length > 0
      ? safeQuery(
          supabase
            .from("jornadas")
            .select("id, name, status, start_date, end_date, tournament_id")
            .in("tournament_id", tournamentIds)
            .order("id", { ascending: true }),
        )
      : Promise.resolve([]),
  ]);

  const jornadaIds = uniqueIds(jornadas.map((jornada) => jornada.id));
  const matches =
    jornadaIds.length > 0
      ? await safeQuery(
          supabase
            .from("matches")
            .select("id, jornada_id, team1_id, team2_id, date, status, goals1, goals2")
            .in("jornada_id", jornadaIds),
        )
      : [];

  return {
    categories,
    divisions,
    tournaments,
    jornadas,
    teams,
    players,
    matches,
    referees,
    sponsors,
    managers,
  };
}

export function usePanelSearchData() {
  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);
  const categorias = useDivisionStore((state) => state.categorias);
  const divisiones = useDivisionStore((state) => state.divisiones);
  const selectedDivision = useDivisionStore((state) => state.selectedDivision);
  const storeTeams = useEquiposStore((state) => state.equipos);

  const userId = user?.id || "";
  const role = profile?.role || null;
  const scope = userId ? `${userId}:${role || "none"}` : "";

  const [remoteSnapshot, setRemoteSnapshot] = useState(() => ({
    scope: cachedScope,
    payload: cachedPayload,
  }));
  const [loadingScope, setLoadingScope] = useState("");

  const ensureLoaded = useCallback(() => {
    if (!scope) return Promise.resolve();

    if (cachedScope === scope && cachedPayload && cachedExpiresAt > Date.now()) {
      if (remoteSnapshot.scope !== scope || remoteSnapshot.payload !== cachedPayload) {
        setRemoteSnapshot({ scope, payload: cachedPayload });
      }
      return Promise.resolve();
    }

    if (inFlightScope === scope && inFlightPromise) {
      return inFlightPromise;
    }

    setLoadingScope(scope);
    inFlightScope = scope;
    const currentScope = scope;
    inFlightPromise = fetchSearchIndex({ userId, role })
      .then((payload) => {
        if (inFlightScope !== currentScope) return;
        cachedScope = currentScope;
        cachedPayload = payload;
        cachedExpiresAt = Date.now() + CACHE_TTL_MS;
        setRemoteSnapshot({ scope: currentScope, payload });
      })
      .finally(() => {
        if (inFlightScope === currentScope) {
          inFlightScope = "";
          inFlightPromise = null;
          setLoadingScope("");
        }
      });

    return inFlightPromise;
  }, [remoteSnapshot.payload, remoteSnapshot.scope, role, scope, userId]);

  const data = useMemo(() => {
    const remote =
      remoteSnapshot.scope === scope && remoteSnapshot.payload
        ? remoteSnapshot.payload
        : emptyRemoteData();

    const divisionsById = new Map();
    for (const div of [...(divisiones || []), ...(remote.divisions || [])]) {
      if (div?.id !== undefined && div?.id !== null) {
        divisionsById.set(String(div.id), div);
      }
    }

    const teamsById = new Map();
    for (const team of [...(remote.teams || []), ...(storeTeams || [])]) {
      if (team?.id !== undefined && team?.id !== null) {
        teamsById.set(String(team.id), { ...(teamsById.get(String(team.id)) || {}), ...team });
      }
    }

    return {
      ...remote,
      categories: remote.categories.length > 0 ? remote.categories : categorias || [],
      divisions: Array.from(divisionsById.values()),
      selectedDivisionId: selectedDivision?.id ?? "",
      teams: Array.from(teamsById.values()),
    };
  }, [categorias, divisiones, remoteSnapshot, scope, selectedDivision?.id, storeTeams]);

  return {
    data,
    loading: Boolean(scope) && loadingScope === scope,
    ensureLoaded,
  };
}
