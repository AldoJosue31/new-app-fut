import { normalizePlayerSearch, normalizeText } from "./entityValidation.js";

export const getRosterPlayerName = player =>
  normalizeText(`${player?.first_name || ""} ${player?.last_name || ""}`) || normalizeText(player?.full_name);

export const getRosterPlayerLabel = player => {
  const name = getRosterPlayerName(player);
  return player?.dorsal ? `${name} (${player.dorsal})` : name;
};

export const isUnlinkedPlayerDraft = (draft, player) => {
  const search = normalizePlayerSearch(draft);
  return Boolean(search)
    && search !== normalizePlayerSearch(getRosterPlayerLabel(player))
    && search !== normalizePlayerSearch(getRosterPlayerName(player));
};

export const getUnlinkedScanNames = (players = []) => {
  const names = { local: [], visit: [] };
  for (const player of players) {
    if (player.matched || !Object.hasOwn(names, player.side)) continue;
    if (player.reviewStatus === "taken" || player.matchReason === "candidate-conflict") continue;
    const name = normalizeText(player.observedName) || normalizeText(player.name);
    if (/\p{L}/u.test(name)) names[player.side].push(name);
  }
  return names;
};

const isEmptyRosterSlot = slot => (
  !slot.playerId && !Number(slot.goals) && !Number(slot.ownGoals) && !slot.yellow && !slot.red
);

const makeEmptySubstitute = idTemp => ({
  idTemp,
  playerId: "",
  isStarter: false,
  goals: 0,
  ownGoals: 0,
  yellow: false,
  red: false,
});

export const addUnassignedGoalsToRoster = (roster, goals, prefix, drafts = {}) => {
  const unassignedGoals = Math.max(0, Number.parseInt(goals, 10) || 0);
  if (!unassignedGoals) return roster;

  const lastEmptyIndex = roster.findLastIndex(slot => (
    isEmptyRosterSlot(slot) && !normalizeText(drafts[slot.idTemp])
  ));
  if (lastEmptyIndex === -1) {
    return [...roster, { ...makeEmptySubstitute(`${prefix}-unassigned-goals`), goals: unassignedGoals }];
  }

  const nextRoster = [...roster];
  nextRoster[lastEmptyIndex] = { ...nextRoster[lastEmptyIndex], goals: unassignedGoals };
  return nextRoster;
};

export const placeScannedNameDrafts = (roster, names, side) => {
  const nextRoster = [...roster];
  const drafts = {};
  let nameIndex = 0;
  for (const slot of nextRoster) {
    if (nameIndex === names.length) break;
    if (!isEmptyRosterSlot(slot)) continue;
    drafts[slot.idTemp] = names[nameIndex++];
  }

  for (; nameIndex < names.length; nameIndex++) {
    const idTemp = `${side}-scan-name-${nameIndex}`;
    nextRoster.push(makeEmptySubstitute(idTemp));
    drafts[idTemp] = names[nameIndex];
  }
  return { roster: nextRoster, drafts };
};

export const getUnlinkedRosterDrafts = (roster, drafts, players) => {
  if (!drafts) return [];
  const playersById = new Map(players.map(player => [String(player.id), player]));
  return roster.filter(slot => isUnlinkedPlayerDraft(drafts[slot.idTemp], playersById.get(String(slot.playerId))));
};
