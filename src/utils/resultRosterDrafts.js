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

export const getUnlinkedScanPlayers = (players = [], { includeGoals = true } = {}) => {
  const bySide = { local: [], visit: [] };
  for (const player of players) {
    if (player.matched || !Object.hasOwn(bySide, player.side)) continue;
    if (player.reviewStatus === "taken" || player.matchReason === "candidate-conflict") continue;
    const name = normalizeText(player.observedName) || normalizeText(player.name);
    if (/\p{L}/u.test(name)) {
      bySide[player.side].push({
        side: player.side,
        name,
        goals: includeGoals ? Math.max(0, Number.parseInt(player.goals, 10) || 0) : 0,
      });
    }
  }
  return bySide;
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

export const placeScannedPlayerDrafts = (roster, players, side) => {
  const nextRoster = [...roster];
  const drafts = {};
  let playerIndex = 0;
  for (let index = 0; index < nextRoster.length && playerIndex < players.length; index++) {
    const slot = nextRoster[index];
    if (!isEmptyRosterSlot(slot)) continue;
    const { name, goals } = players[playerIndex++];
    nextRoster[index] = { ...slot, goals };
    drafts[slot.idTemp] = name;
  }

  for (; playerIndex < players.length; playerIndex++) {
    const { name, goals } = players[playerIndex];
    const idTemp = `${side}-scan-name-${playerIndex}`;
    nextRoster.push({ ...makeEmptySubstitute(idTemp), goals });
    drafts[idTemp] = name;
  }
  return { roster: nextRoster, drafts };
};

export const getUnlinkedRosterDrafts = (roster, drafts, players) => {
  if (!drafts) return [];
  const playersById = new Map(players.map(player => [String(player.id), player]));
  return roster.filter(slot => isUnlinkedPlayerDraft(drafts[slot.idTemp], playersById.get(String(slot.playerId))));
};
