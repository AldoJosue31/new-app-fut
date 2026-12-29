import { create } from "zustand";

export const useSearchHighlightStore = create((set) => ({
  matchId: "",
  jornadaId: "",
  token: 0,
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
}));
