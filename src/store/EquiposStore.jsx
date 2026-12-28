import { create } from 'zustand';
import { supabase } from "../lib/supabase/browserClient.js";

let divisionRequest;
const playerCountRequests = new Map();

export const useEquiposStore = create((set, get) => ({
  equipos: [],
  loading: false,
  cachedDivisionId: null,

  fetchEquipos: async (divisionId) => {
    const { cachedDivisionId, equipos } = get();

    // Si ya tenemos los datos de esta división en memoria, no recargamos
    if (divisionId === cachedDivisionId && (get().loading || equipos.length > 0)) {
      return;
    }

    const request = Symbol();
    divisionRequest = request;
    playerCountRequests.clear();
    set({
      loading: true,
      cachedDivisionId: divisionId,
      equipos: [],
    });

    try {
      const { data, error } = await supabase
        .from('teams')
        .select('*, players(count)')
        .eq('division_id', divisionId)
        .order('name', { ascending: true });

      if (divisionRequest !== request) return;
      if (error) throw error;
      set({
        equipos: data.map(({ players, ...team }) => ({
          ...team,
          playerCount: players?.[0]?.count ?? 0,
        })),
      });
    } catch (error) {
      if (divisionRequest !== request) return;
      console.error("Error fetching equipos:", error);
      // En caso de error, aseguramos que loading sea false
      set({ equipos: [] });
    } finally {
      if (divisionRequest === request) set({ loading: false });
    }
  },

  refreshPlayerCount: async (teamId) => {
    if (!get().equipos.some((team) => team.id === teamId)) return;

    const request = Symbol();
    playerCountRequests.set(teamId, request);
    try {
      const { count, error } = await supabase
        .from('players')
        .select('id', { count: 'exact', head: true })
        .eq('team_id', teamId);

      if (playerCountRequests.get(teamId) !== request) return;
      if (error) throw error;
      if (count !== null) get().updateEquipoLocal({ id: teamId, playerCount: count });
    } catch (error) {
      console.error("Error al contar jugadores:", error);
    } finally {
      if (playerCountRequests.get(teamId) === request) playerCountRequests.delete(teamId);
    }
  },

  // ACCIONES LOCALES
  addEquipoLocal: (team) => set((state) => ({
    equipos: [...state.equipos, { playerCount: 0, ...team }].sort((a, b) => a.name.localeCompare(b.name))
  })),

  updateEquipoLocal: (updatedTeam) => set((state) => ({
    equipos: state.equipos.map((t) => (t.id === updatedTeam.id ? { ...t, ...updatedTeam } : t))
  })),

  deleteEquipoLocal: (id) => set((state) => ({
    equipos: state.equipos.filter((t) => t.id !== id)
  })),

  // NUEVA FUNCIÓN: Limpieza total del store (para el Logout)
  resetStore: () => {
    divisionRequest = undefined;
    playerCountRequests.clear();
    set({ equipos: [], loading: false, cachedDivisionId: null });
  },
}));
