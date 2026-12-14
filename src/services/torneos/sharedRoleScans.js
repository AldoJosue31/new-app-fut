import { supabase, ACTIVE_TOURNAMENT_STATUSES } from "./shared";
import { parseTournamentConfig } from "./config";
import { findSharedRoleJornada, isEditableOfficialJornada } from "../../utils/sharedRoleScan.js";

const DRAFT_TABLE = "shared_role_scan_drafts";

export const getSharedRoleScanTargets = async (tournament, sourceJornada) => {
  const leagueId = tournament.division?.league_id ?? tournament.divisions?.league_id;
  const divisionId = tournament.division_id ?? tournament.division?.id ?? tournament.divisions?.id;
  if (!leagueId || !divisionId || !tournament.start_date || !ACTIVE_TOURNAMENT_STATUSES.includes(tournament.status) ||
    !isEditableOfficialJornada(sourceJornada)) return [];

  const { data: divisions, error } = await supabase.from("divisions")
    .select(`id, name, tournaments(id, season, start_date, config, jornadas(id, name, status, start_date, end_date))`)
    .eq("league_id", leagueId)
    .neq("id", divisionId)
    .in("tournaments.status", ACTIVE_TOURNAMENT_STATUSES)
    .order("id", { referencedTable: "tournaments", ascending: false })
    .limit(1, { referencedTable: "tournaments" });
  if (error) throw error;

  const candidates = divisions.flatMap((division) => {
    const sibling = division.tournaments?.[0];
    if (sibling?.start_date !== tournament.start_date) return [];
    const jornada = findSharedRoleJornada(sibling.jornadas || [], sourceJornada);
    const ids = parseTournamentConfig(sibling.config).participatingIds;
    if (!jornada || !Array.isArray(ids) || ids.length < 2 || ids.length > 80) return [];
    return [{ division, sibling, jornada, ids: new Set(ids.map(String)) }];
  }).slice(0, 12);
  if (!candidates.length) return [];

  const { data: teams, error: teamsError } = await supabase.from("teams")
    .select("id, name, division_id")
    .in("id", [...new Set(candidates.flatMap(({ ids }) => [...ids]))]);
  if (teamsError) throw teamsError;

  return candidates.flatMap(({ division, sibling, jornada, ids }) => {
    const participants = teams.filter((team) =>
      String(team.division_id) === String(division.id) && ids.has(String(team.id)));
    if (participants.length !== ids.size) return [];
    return [{
      jornadaId: String(jornada.id),
      divisionName: division.name,
      tournamentName: sibling.season,
      roundTitle: jornada.name,
      roundStartDate: jornada.start_date || "",
      roundEndDate: jornada.end_date || "",
      teams: participants.map(({ id, name }) => ({ id: String(id), name })),
    }];
  });
};

export const getSharedRoleDrafts = async (jornadas) => {
  const ids = jornadas.filter(isEditableOfficialJornada).map((jornada) => jornada.id);
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from(DRAFT_TABLE)
    .select("destination_jornada_id, revision, payload")
    .in("destination_jornada_id", ids);
  if (error) throw error;
  return data;
};

export const saveSharedRoleDraft = async (draft) => {
  const { error } = await supabase.from(DRAFT_TABLE).upsert(draft);
  if (error) throw error;
};

export const consumeSharedRoleDraft = async ({ destination_jornada_id, revision }) => {
  const { error } = await supabase.from(DRAFT_TABLE).delete()
    .eq("destination_jornada_id", destination_jornada_id)
    .eq("revision", revision);
  if (error) throw error;
};
