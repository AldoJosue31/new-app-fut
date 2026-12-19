import { isOfficialJornadaName, parseJornadaNumber } from "./jornadaUtils.js";
import { normalizeRoleScanSchedule } from "./scannedScheduleUtils.js";

export const isEditableOfficialJornada = (jornada) =>
  Boolean(jornada?.id && isOfficialJornadaName(jornada.name) &&
    !["Confirmada", "Finalizada"].includes(jornada.status));

export const findSharedRoleJornada = (jornadas, source) => {
  if (!isEditableOfficialJornada(source)) return null;
  const roundNumber = parseJornadaNumber(source.name);
  const matching = jornadas.filter((jornada) =>
    isOfficialJornadaName(jornada.name) && parseJornadaNumber(jornada.name) === roundNumber);
  return matching.length === 1 && isEditableOfficialJornada(matching[0]) ? matching[0] : null;
};

export const hasCompleteSharedRoleRoster = (scan, teams) => {
  if (teams.length < 2 || !Array.isArray(scan?.matches) ||
    scan.matches.length !== Math.floor(teams.length / 2)) return false;
  const roster = new Set(teams.map((team) => String(team.id)));
  const participants = scan.matches.flatMap((match) => [match?.localTeamId, match?.visitorTeamId]);
  if (scan.byeTeamId) participants.push(scan.byeTeamId);
  return roster.size === teams.length && participants.length === roster.size &&
    new Set(participants.map(String)).size === roster.size &&
    participants.every((id) => id != null && roster.has(String(id)));
};

export const isSharedRoleDraftCurrent = (draft, jornada, teams) =>
  isEditableOfficialJornada(jornada) &&
  draft?.payload?.roundNumber === parseJornadaNumber(jornada.name) &&
  hasCompleteSharedRoleRoster(draft.payload.scan, teams);

export const getSharedRoleWindow = (jornada) => ({
  start: jornada?.start_date || "",
  end: jornada?.end_date || "",
});

export const sameSharedRoleWindow = (left, right) =>
  left?.start === right?.start && left?.end === right?.end;

export const buildSharedRoleDraft = (target, scan, source, sourceDivision) => {
  if (!hasCompleteSharedRoleRoster(scan, target.teams)) return null;
  return {
    destination_jornada_id: target.jornadaId,
    source_jornada_id: source.id,
    revision: globalThis.crypto.randomUUID(),
    payload: {
      sourceDivision,
      roundNumber: parseJornadaNumber(source.name),
      sourceWindow: getSharedRoleWindow(source),
      destinationWindow: { start: target.roundStartDate, end: target.roundEndDate },
      scan: {
        matches: scan.matches.map((match) => {
          const schedule = normalizeRoleScanSchedule(match);
          return {
            localTeamId: String(match.localTeamId),
            visitorTeamId: String(match.visitorTeamId),
            date: schedule.date,
            time: schedule.time,
            ...(match.schedulePending === true ? { schedulePending: true } : {}),
          };
        }),
        byeTeamId: scan.byeTeamId ? String(scan.byeTeamId) : "",
      },
    },
  };
};
