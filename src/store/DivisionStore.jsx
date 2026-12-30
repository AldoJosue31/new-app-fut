import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { supabase } from "../lib/supabase/browserClient.js";

let latestStructureRequest = 0;

export const useDivisionStore = create(
  persist(
    (set, get) => ({
      // ESTADO
      categorias: [],
      divisiones: [],
      selectedDivision: null,
      isLoading: false,

      // ACCIONES
      fetchDivisiones: async () => {
        const requestId = ++latestStructureRequest;
        set({ isLoading: true });
        try {
          const { data: { user } } = await supabase.auth.getUser();
          if (!user) {
            if (requestId === latestStructureRequest) {
              set({ categorias: [], divisiones: [], selectedDivision: null });
            }
            return false;
          }

          // 1. Traer Categorías y Divisiones en paralelo
          const [
            { data: catData, error: catError },
            { data: divData, error: divError },
          ] = await Promise.all([
            supabase
              .from('categories')
              .select('*, leagues!inner(owner_id)')
              .eq('leagues.owner_id', user.id)
              .order('tier', { ascending: true }),
            supabase
              .from('divisions')
              .select('*, categories(name), leagues!inner(owner_id)')
              .eq('leagues.owner_id', user.id)
              .order('tier', { ascending: true }),
          ]);

          if (catError) throw catError;
          if (divError) throw divError;

          if (requestId === latestStructureRequest) {
            const selectedDivision = divData.find(d => d.id === get().selectedDivision?.id) ?? divData[0] ?? null;
            set({ categorias: catData, divisiones: divData, selectedDivision });
          }
          return true;
        } catch (error) {
          console.error("Error cargando estructura:", error.message);
          return false;
        } finally {
          if (requestId === latestStructureRequest) set({ isLoading: false });
        }
      },

      setDivision: (divisionObject) => {
        set({ selectedDivision: divisionObject });
      },

      updateDivisionTiers: async (reorderedDivisions) => {
        const currentDivisions = new Map(get().divisiones.map((division) => [division.id, division]));
        const changes = reorderedDivisions
          .filter((division) => currentDivisions.get(division.id)?.tier !== division.tier)
          .map(({ id, category_id, tier }) => ({
            id,
            category_id,
            tier,
            previous_tier: currentDivisions.get(id)?.tier ?? null,
          }));
        if (changes.length === 0) return;

        const { error } = await supabase.rpc('update_division_tiers', { changes });
        if (error) throw error;
      },

      resetStore: () => {
        latestStructureRequest++;
        set({ categorias: [], divisiones: [], selectedDivision: null, isLoading: false });
      }
    }),
    {
      name: 'division-storage',
      skipHydration: true,
    }
  )
);
