const toGoalCount = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : 0;
};

export const readCedulaScore = (value) =>
  Number.isInteger(value) && value >= 0 && value <= 99 ? value : null;

export const getScannedPlayerScoreTotals = (players = []) => players.reduce(
  (totals, player) => {
    if (player?.side === "local") {
      totals.local += toGoalCount(player.goals);
      totals.visit += toGoalCount(player.ownGoals);
    } else if (player?.side === "visit") {
      totals.visit += toGoalCount(player.goals);
      totals.local += toGoalCount(player.ownGoals);
    }
    return totals;
  },
  { local: 0, visit: 0 },
);

export const getCedulaWalkoverWinnerSide = (absentSide, scores) => {
  if (absentSide === "both") return "both";
  if (absentSide === "local") return "visit";
  if (absentSide === "visit") return "local";
  // Con un W.O. explícito, el marcador reglamentario también identifica al ganador.
  if (scores.local === 3 && scores.visit === 0) return "local";
  if (scores.local === 0 && scores.visit === 3) return "visit";
  return null;
};

export const getCedulaScoreDiscrepancies = (scores = {}, players = [], walkover = {}) => {
  if (walkover.detected) return [];
  const teamScores = {
    local: readCedulaScore(scores.local),
    visit: readCedulaScore(scores.visit),
  };
  const assignablePlayers = players.filter(player => (
    !Object.hasOwn(player || {}, "matched") || Boolean(player?.matched)
  ));
  const playerScores = getScannedPlayerScoreTotals(assignablePlayers);
  const sidesWithMatchedContributions = new Set();
  for (const player of assignablePlayers) {
    if (player?.side === "local") {
      sidesWithMatchedContributions.add("local");
      if (toGoalCount(player.ownGoals) > 0) sidesWithMatchedContributions.add("visit");
    } else if (player?.side === "visit") {
      sidesWithMatchedContributions.add("visit");
      if (toGoalCount(player.ownGoals) > 0) sidesWithMatchedContributions.add("local");
    }
  }

  return ["local", "visit"].flatMap(side => (
    teamScores[side] === null || !sidesWithMatchedContributions.has(side) || teamScores[side] === playerScores[side]
      ? []
      : [{
          side,
          teamScore: teamScores[side],
          playerScore: playerScores[side],
          difference: Math.abs(teamScores[side] - playerScores[side]),
        }]
  ));
};

export const resolveCedulaScores = (scores = {}, players = [], resolutions = {}, walkover = {}) => {
  if (walkover.detected) {
    return {
      local: walkover.winnerSide === "local" ? 3 : 0,
      visit: walkover.winnerSide === "visit" ? 3 : 0,
    };
  }
  const playerScores = getScannedPlayerScoreTotals(players.filter(player => (
    !Object.hasOwn(player || {}, "matched") || Boolean(player?.matched)
  )));
  return {
    local: scores.local == null ? null : resolutions.local === "players" ? playerScores.local : readCedulaScore(scores.local),
    visit: scores.visit == null ? null : resolutions.visit === "players" ? playerScores.visit : readCedulaScore(scores.visit),
  };
};

export const getCedulaShootoutResult = (scores, penalties, isExtraPointEnabled, walkover = {}) => {
  if (walkover.detected || !isExtraPointEnabled || scores.local == null || scores.local !== scores.visit) return null;
  if (penalties?.local == null || penalties?.visit == null) return null;
  const local = toGoalCount(penalties?.local);
  const visit = toGoalCount(penalties?.visit);
  if (!local && !visit) return null;

  return {
    local,
    visit,
    winnerSide: local === visit ? null : local > visit ? "local" : "visit",
  };
};

const trimGoalField = (roster, field, available) => {
  let remaining = available;
  for (const player of roster) {
    const current = toGoalCount(player[field]);
    const kept = Math.min(current, remaining);
    player[field] = kept;
    remaining -= kept;
  }
  return remaining;
};

export const reconcileRostersToScores = (localRoster = [], visitRoster = [], scores = {}) => {
  const local = localRoster.map(player => ({ ...player }));
  const visit = visitRoster.map(player => ({ ...player }));
  const before = {
    local: local.reduce((total, player) => total + toGoalCount(player.goals), 0)
      + visit.reduce((total, player) => total + toGoalCount(player.ownGoals), 0),
    visit: visit.reduce((total, player) => total + toGoalCount(player.goals), 0)
      + local.reduce((total, player) => total + toGoalCount(player.ownGoals), 0),
  };

  let remainingLocal = trimGoalField(local, "goals", toGoalCount(scores.local));
  remainingLocal = trimGoalField(visit, "ownGoals", remainingLocal);
  let remainingVisit = trimGoalField(visit, "goals", toGoalCount(scores.visit));
  remainingVisit = trimGoalField(local, "ownGoals", remainingVisit);

  return {
    localRoster: local,
    visitRoster: visit,
    unassignedGoals: { local: remainingLocal, visit: remainingVisit },
    discardedIndividualGoals: {
      local: Math.max(0, before.local - toGoalCount(scores.local)),
      visit: Math.max(0, before.visit - toGoalCount(scores.visit)),
    },
  };
};
