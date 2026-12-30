import { create } from "zustand";

export const useSearchHighlightStore = create((set) => ({
  matchId: "",
  jornadaId: "",
  token: 0,
  playerId: "",
  playerTeamId: "",
  playerTargetView: "",
  playerToken: 0,
  highlightMatch: ({ matchId, jornadaId = "" } = {}) =>
    set({
      matchId: matchId !== undefined && matchId !== null && matchId !== "" ? String(matchId) : "",
      jornadaId: jornadaId !== undefined && jornadaId !== null && jornadaId !== "" ? String(jornadaId) : "",
      token: Date.now(),
    }),
  clearHighlight: () =>
    set({
      matchId: "",
      jornadaId: "",
      token: 0,
    }),
  highlightPlayer: ({ playerId, teamId = "", targetView = "" } = {}) =>
    set({
      playerId: playerId !== undefined && playerId !== null && playerId !== "" ? String(playerId) : "",
      playerTeamId: teamId !== undefined && teamId !== null && teamId !== "" ? String(teamId) : "",
      playerTargetView: targetView === "stats" || targetView === "players" ? targetView : "",
      playerToken: Date.now(),
    }),
  clearPlayerHighlight: () =>
    set({
      playerId: "",
      playerTeamId: "",
      playerTargetView: "",
      playerToken: 0,
    }),
}));
