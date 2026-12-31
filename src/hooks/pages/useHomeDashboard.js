import { useCallback, useEffect, useState } from 'react';
import { supabase } from "../../lib/supabase/browserClient.js";
import { UserAuth } from '../../context/AuthContent';
import { useAuthStore } from '../../store/AuthStore';
import { ACTIVE_TOURNAMENT_STATUSES } from '../../utils/constants';
import { isAbortError } from '../../utils/errorUtils';

const EMPTY_STATS = {
  divisiones: [],
  totalTeams: 0,
  activeTournaments: 0,
};

const FRESH_TTL_MS = 15_000;
const DASHBOARD_TOURNAMENT_STATUSES = [
  ...new Set([...ACTIVE_TOURNAMENT_STATUSES, 'Ongoing']),
];

let dashboardCache = {
  userId: null,
  stats: null,
  fetchedAt: 0,
};

export function invalidateHomeDashboardCache() {
  dashboardCache = {
    userId: null,
    stats: null,
    fetchedAt: 0,
  };
}

export const useHomeDashboard = () => {
  const { user } = UserAuth();
  const serverAuthStatus = useAuthStore((state) => state.serverAuthStatus);
  const userId = user?.id || null;

  const hasCachedForUser = Boolean(
    userId && dashboardCache.userId === userId && dashboardCache.stats,
  );

  const [stats, setStats] = useState(() =>
    hasCachedForUser ? dashboardCache.stats : EMPTY_STATS,
  );
  const [loading, setLoading] = useState(() => !hasCachedForUser);
  const [error, setError] = useState(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const retry = useCallback(() => {
    invalidateHomeDashboardCache();
    setError(null);
    setLoading(true);
    setRefreshNonce((current) => current + 1);
  }, []);

  useEffect(() => {
    if (!userId) {
      if (serverAuthStatus !== 'pending') {
        setLoading(false);
      }
      return undefined;
    }

    const cachedMatchesUser =
      dashboardCache.userId === userId && Boolean(dashboardCache.stats);
    const isFresh =
      cachedMatchesUser &&
      Date.now() - dashboardCache.fetchedAt < FRESH_TTL_MS &&
      refreshNonce === 0;

    if (cachedMatchesUser) {
      setStats(dashboardCache.stats);
      setError(null);
      setLoading(false);
      if (isFresh) {
        return undefined;
      }
    } else {
      setLoading(true);
      setError(null);
    }

    const controller = new AbortController();
    let isMounted = true;

    const fetchDashboardData = async () => {
      try {
        // PASO 1: Obtener Divisiones y contar equipos
        const { data: divisionsData, error: divError } = await supabase
          .from('divisions')
          .select('*, leagues!inner(owner_id), teams(count)')
          .eq('leagues.owner_id', userId)
          .abortSignal(controller.signal);

        if (controller.signal.aborted || !isMounted) return;
        if (divError) throw divError;

        if (!divisionsData || divisionsData.length === 0) {
          const emptyResult = {
            divisiones: [],
            totalTeams: 0,
            activeTournaments: 0,
          };
          dashboardCache = {
            userId,
            stats: emptyResult,
            fetchedAt: Date.now(),
          };
          setStats(emptyResult);
          setError(null);
          return;
        }

        const divisionIds = divisionsData.map((d) => d.id);
        let activeTournamentsData = [];
        let activeJornadasData = [];

        // PASO 2: Obtener Torneos Activos
        const { data: tournaments, error: tourError } = await supabase
          .from('tournaments')
          .select('id, season, division_id, status')
          .in('division_id', divisionIds)
          .in('status', DASHBOARD_TOURNAMENT_STATUSES)
          .abortSignal(controller.signal);

        if (controller.signal.aborted || !isMounted) return;
        if (tourError) throw tourError;

        if (tournaments) {
          activeTournamentsData = tournaments;

          // PASO 3: Obtener Jornadas de esos torneos
          const tournamentIds = tournaments.map((t) => t.id);
          if (tournamentIds.length > 0) {
            const { data: jornadas, error: jError } = await supabase
              .from('jornadas')
              .select('name, status, tournament_id')
              .in('tournament_id', tournamentIds)
              .in('status', ['En Curso', 'Pendiente'])
              .order('id', { ascending: true })
              .abortSignal(controller.signal);

            if (controller.signal.aborted || !isMounted) return;
            if (!jError && jornadas) {
              activeJornadasData = jornadas;
            }
          }
        }

        // PASO 4: Unir y procesar los datos
        const processedDivisions = divisionsData.map((div) => {
          const activeTournament = activeTournamentsData.find(
            (t) => t.division_id === div.id,
          );

          let activeJornadaInfo = null;

          if (activeTournament) {
            const torneoJornadas = activeJornadasData.filter(
              (j) => j.tournament_id === activeTournament.id,
            );
            const currentJornada =
              torneoJornadas.find((j) => j.status === 'En Curso') ||
              torneoJornadas[0];

            activeJornadaInfo = {
              id: activeTournament.id,
              name: activeTournament.season || 'Torneo Actual',
              jornada: currentJornada ? currentJornada.name : 'Iniciando...',
              status: activeTournament.status,
            };
          }

          return {
            ...div,
            teamCount: div.teams ? div.teams[0]?.count : 0,
            activeTournament: activeJornadaInfo,
          };
        });

        const totalTeams = processedDivisions.reduce(
          (acc, curr) => acc + (curr.teamCount || 0),
          0,
        );

        const nextStats = {
          divisiones: processedDivisions,
          totalTeams,
          activeTournaments: activeTournamentsData.length,
        };

        dashboardCache = {
          userId,
          stats: nextStats,
          fetchedAt: Date.now(),
        };

        if (isMounted && !controller.signal.aborted) {
          setStats(nextStats);
          setError(null);
        }
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        console.error('Error fetching dashboard:', err);
        if (isMounted && !cachedMatchesUser) {
          setError(err);
        }
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void fetchDashboardData();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [refreshNonce, serverAuthStatus, userId]);

  return { stats, loading, error, retry, user };
};
