import { create } from 'zustand';
import { supabase } from "../lib/supabase/browserClient.js";
import { invalidateHomeDashboardCache } from "../hooks/pages/useHomeDashboard.js";
import {
  normalizeDivisionKey,
  removeDivisionCacheEntry,
  resolveDivisionFetchPlan,
  setBoundedDivisionEntry,
  syncActiveCacheEntry,
} from "./equiposCache.js";

let divisionRequest;
const playerCountRequests = new Map();

export const useEquiposStore = create((set, get) => ({
  equipos: [],
  loading: false,
  cachedDivisionId: null,
  equiposByDivision: {},

  fetchEquipos: async (divisionId, { force = false } = {}) => {
    const plan = resolveDivisionFetchPlan(get(), divisionId, { force });
    if (plan.action === "skip") return;

    const { key } = plan;
    if (plan.action === "cache-hit" || plan.action === "revalidate-silent") {
      if (plan.needsSync) {
        set({
          cachedDivisionId: divisionId,
          equipos: plan.cachedEquipos,
          loading: false,
        });
      }
      if (plan.action === "cache-hit") return;
    }

    const isSilent = plan.action === "revalidate-silent";
    const request = Symbol();
    divisionRequest = request;
    if (!isSilent) {
      playerCountRequests.clear();
      set({
        loading: true,
        cachedDivisionId: divisionId,
        equipos: [],
      });
    }

    try {
      const { data, error } = await supabase
        .from('teams')
        .select('*, players(count)')
        .eq('division_id', divisionId)
        .order('name', { ascending: true });

      if (divisionRequest !== request) return;
      if (error) throw error;

      const mapped = (data || []).map(({ players, ...team }) => ({
        ...team,
        playerCount: players?.[0]?.count ?? 0,
      }));

      set((state) => {
        const nextCache = setBoundedDivisionEntry(
          state.equiposByDivision,
          key,
          mapped,
        );
        if (normalizeDivisionKey(state.cachedDivisionId) !== key) {
          return { equiposByDivision: nextCache };
        }
        return {
          equipos: mapped,
          equiposByDivision: nextCache,
        };
      });
    } catch (error) {
      if (divisionRequest !== request) return;
      console.error("Error fetching equipos:", error);
      if (!isSilent) {
        set((state) =>
          normalizeDivisionKey(state.cachedDivisionId) === key
            ? { equipos: [] }
            : state,
        );
      }
    } finally {
      if (divisionRequest === request && !isSilent) {
        set({ loading: false });
      }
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
  addEquipoLocal: (team) => {
    invalidateHomeDashboardCache();
    set((state) => {
      const nextEquipos = [...state.equipos, { playerCount: 0, ...team }].sort(
        (a, b) => a.name.localeCompare(b.name),
      );
      return {
        equipos: nextEquipos,
        equiposByDivision: syncActiveCacheEntry(state, nextEquipos),
      };
    });
  },

  updateEquipoLocal: (updatedTeam) =>
    set((state) => {
      const nextEquipos = state.equipos.map((t) =>
        t.id === updatedTeam.id ? { ...t, ...updatedTeam } : t,
      );
      return {
        equipos: nextEquipos,
        equiposByDivision: syncActiveCacheEntry(state, nextEquipos),
      };
    }),

  deleteEquipoLocal: (id) => {
    invalidateHomeDashboardCache();
    set((state) => {
      const nextEquipos = state.equipos.filter((t) => t.id !== id);
      return {
        equipos: nextEquipos,
        equiposByDivision: syncActiveCacheEntry(state, nextEquipos),
      };
    });
  },

  invalidateDivisionCache: (divisionId) => {
    set((state) => removeDivisionCacheEntry(state, divisionId));
  },

  // NUEVA FUNCIÓN: Limpieza total del store (para el Logout)
  resetStore: () => {
    divisionRequest = undefined;
    playerCountRequests.clear();
    set({
      equipos: [],
      loading: false,
      cachedDivisionId: null,
      equiposByDivision: {},
    });
  },
}));
