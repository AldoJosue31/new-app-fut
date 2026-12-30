import dynamic from "next/dynamic";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";
import { Skeleton } from "../atomos/Skeleton";
import { useSort } from "../../hooks/useSort";
import {
  readTeamActiveTournament,
  readTeamPlayers,
  readTeamStats,
} from "../../services/teamDetailCache.js";
import { resolveTeamDivisionId } from "../../utils/teamDivision";
import {
  getTeamDelegateChangeRequests,
  reviewDelegateChangeRequest,
} from "../../services/delegates";
import { useSearchHighlightStore } from "../../store/SearchHighlightStore.jsx";
import {
  PLAYER_SORT_OPTIONS,
  STATS_TABS,
  TEAM_DETAIL_VIEWS,
} from "./teamDetailModal/constants";
import { TeamDetailOverviewView } from "./teamDetailModal/submenus/TeamDetailOverviewView";
import { DetailContainer } from "./teamDetailModal/styles";

function TeamDetailViewLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Cargando vista del equipo"
      style={{ display: "grid", gap: "12px", width: "100%" }}
    >
      <Skeleton width="34%" height="36px" />
      <Skeleton width="100%" height="92px" />
      <Skeleton width="100%" height="92px" />
      <Skeleton width="100%" height="92px" />
    </div>
  );
}

const TeamDetailDelegateRequestsView = dynamic(
  () =>
    import(
      "./teamDetailModal/submenus/TeamDetailDelegateRequestsView"
    ).then((module) => module.TeamDetailDelegateRequestsView),
  { loading: TeamDetailViewLoading, ssr: false },
);
const importPlayersView = () =>
  import("./teamDetailModal/submenus/TeamDetailPlayersView").then(
    (module) => module.TeamDetailPlayersView,
  );
const importStatsView = () =>
  import("./teamDetailModal/submenus/TeamDetailStatsView").then(
    (module) => module.TeamDetailStatsView,
  );

export const preloadTeamDetailPlayersView = () => {
  void importPlayersView().catch(() => {});
};

export const preloadTeamDetailStatsView = () => {
  void importStatsView().catch(() => {});
};

const TeamDetailPlayersView = dynamic(importPlayersView, {
  loading: TeamDetailViewLoading,
  ssr: false,
});
const TeamDetailStatsView = dynamic(importStatsView, {
  loading: TeamDetailViewLoading,
  ssr: false,
});

const playerSortOptions = Object.freeze(
  PLAYER_SORT_OPTIONS.map((option) => {
    const OptionIcon = option.Icon;
    return {
      ...option,
      icon: <OptionIcon />,
    };
  }),
);

const statsTabs = Object.freeze(
  STATS_TABS.map((tab) => {
    const TabIcon = tab.Icon;
    return {
      ...tab,
      icon: <TabIcon />,
    };
  }),
);

const resolveTargetDetailView = ({
  activeHighlightedPlayerId,
  highlightedPlayerTargetView,
  initialView,
}) => {
  if (activeHighlightedPlayerId && highlightedPlayerTargetView === "players") {
    return TEAM_DETAIL_VIEWS.PLAYERS;
  }
  if (activeHighlightedPlayerId && highlightedPlayerTargetView === "stats") {
    return TEAM_DETAIL_VIEWS.STATS;
  }
  if (initialView === TEAM_DETAIL_VIEWS.PLAYERS) {
    return TEAM_DETAIL_VIEWS.PLAYERS;
  }
  if (initialView === TEAM_DETAIL_VIEWS.STATS) {
    return TEAM_DETAIL_VIEWS.STATS;
  }
  if (initialView === TEAM_DETAIL_VIEWS.DELEGATE_REQUESTS) {
    return TEAM_DETAIL_VIEWS.DELEGATE_REQUESTS;
  }
  return TEAM_DETAIL_VIEWS.OVERVIEW;
};

export function TeamDetailModal({
  isOpen,
  onClose,
  team,
  division,
  initialView,
  canReviewDelegateRequests = false,
  onDelegateRequestsUpdated,
}) {
  const highlightedPlayerId = useSearchHighlightStore((state) => state.playerId);
  const highlightedPlayerTeamId = useSearchHighlightStore((state) => state.playerTeamId);
  const highlightedPlayerTargetView = useSearchHighlightStore((state) => state.playerTargetView);
  const playerHighlightToken = useSearchHighlightStore((state) => state.playerToken);
  const clearPlayerHighlight = useSearchHighlightStore((state) => state.clearPlayerHighlight);
  const divisionId = resolveTeamDivisionId(team, division);
  const activeHighlightedPlayerId =
    isOpen &&
    highlightedPlayerId &&
    (!highlightedPlayerTeamId || String(team?.id || "") === String(highlightedPlayerTeamId))
      ? highlightedPlayerId
      : "";

  const [activeView, setActiveView] = useState(() =>
    isOpen && team
      ? resolveTargetDetailView({
          activeHighlightedPlayerId,
          highlightedPlayerTargetView,
          initialView,
        })
      : TEAM_DETAIL_VIEWS.OVERVIEW,
  );
  const [players, setPlayers] = useState([]);
  const [loadingPlayers, setLoadingPlayers] = useState(() =>
    Boolean(
      isOpen &&
        team &&
        resolveTargetDetailView({
          activeHighlightedPlayerId,
          highlightedPlayerTargetView,
          initialView,
        }) === TEAM_DETAIL_VIEWS.PLAYERS,
    ),
  );

  const [activeStatsTab, setActiveStatsTab] = useState("results");
  const [statsData, setStatsData] = useState(null);
  const [hasActiveTournament, setHasActiveTournament] = useState(false);
  const [loadingTournamentStatus, setLoadingTournamentStatus] = useState(false);
  const [loadingStats, setLoadingStats] = useState(false);
  const [delegateRequests, setDelegateRequests] = useState([]);
  const [loadingDelegateRequests, setLoadingDelegateRequests] = useState(false);

  const initializedForTeamRef = useRef(null);
  const appliedInitialViewRef = useRef("");
  const wasOpenRef = useRef(false);
  const activeTournamentRef = useRef(null);
  const playersLoadedForTeamRef = useRef(null);
  const statsLoadedForTeamRef = useRef(null);
  const delegateRequestsLoadedForTeamRef = useRef(null);
  const playersRef = useRef([]);
  const statsDataRef = useRef(null);
  const delegateRequestsRef = useRef([]);
  const requestAbortControllerRef = useRef(null);
  const resultsRailRef = useRef(null);
  const upcomingRailRef = useRef(null);
  const resolvedPlayerTokenRef = useRef(0);

  const { items: sortedPlayers, requestSort, sortConfig } = useSort(players, {
    key: "dorsal",
    direction: "ascending",
  });

  const {
    items: sortedStats,
    requestSort: requestStatSort,
    sortConfig: statSortConfig,
  } = useSort(statsData?.playerStats || [], {
    key: "goals",
    direction: "descending",
  });

  const loadTournamentStatus = useCallback(async () => {
    const teamId = team?.id;
    if (!teamId || !divisionId) return null;
    if (activeTournamentRef.current) return activeTournamentRef.current;

    const signal = requestAbortControllerRef.current?.signal;
    setLoadingTournamentStatus(true);
    try {
      const torneoSel = await readTeamActiveTournament(divisionId, {
        signal,
        onCachedData: (cached) => {
          if (initializedForTeamRef.current !== teamId) return;
          activeTournamentRef.current = cached;
          setHasActiveTournament(Boolean(cached));
        },
      });

      if (signal?.aborted || initializedForTeamRef.current !== teamId) {
        return null;
      }

      if (!torneoSel) {
        activeTournamentRef.current = null;
        setHasActiveTournament(false);
        setStatsData(null);
        return null;
      }

      activeTournamentRef.current = torneoSel;
      setHasActiveTournament(true);
      return torneoSel;
    } catch (error) {
      if (error?.name === "AbortError") return null;
      if (initializedForTeamRef.current === teamId) {
        console.error(
          "TeamDetailModal.loadTournamentStatus - unexpected error:",
          error,
        );
        activeTournamentRef.current = null;
        setHasActiveTournament(false);
        setStatsData(null);
      }
      return null;
    } finally {
      if (initializedForTeamRef.current === teamId) {
        setLoadingTournamentStatus(false);
      }
    }
  }, [divisionId, team?.id]);

  const loadPlayers = useCallback(async (force = false) => {
    const teamId = team?.id;
    if (!teamId) return [];
    if (!force && playersLoadedForTeamRef.current === teamId) {
      return playersRef.current;
    }

    const signal = requestAbortControllerRef.current?.signal;
    let showedCached = false;
    setLoadingPlayers(true);
    try {
      const nextPlayers = await readTeamPlayers(teamId, {
        signal,
        force,
        onCachedData: (cached) => {
          if (initializedForTeamRef.current !== teamId) return;
          showedCached = true;
          playersRef.current = cached;
          setPlayers(cached);
          setLoadingPlayers(false);
        },
      });

      if (signal?.aborted || initializedForTeamRef.current !== teamId) {
        return [];
      }

      playersLoadedForTeamRef.current = teamId;
      playersRef.current = nextPlayers;
      setPlayers(nextPlayers);
      return nextPlayers;
    } catch (error) {
      if (error?.name === "AbortError") return [];
      if (initializedForTeamRef.current === teamId && !showedCached) {
        console.error("Error cargando la plantilla:", error);
        setPlayers([]);
      }
      return [];
    } finally {
      if (initializedForTeamRef.current === teamId) {
        setLoadingPlayers(false);
      }
    }
  }, [team?.id]);

  const loadStats = useCallback(async (knownTournament = null, force = false) => {
    const teamId = team?.id;
    if (!teamId || !divisionId) return null;
    if (!force && statsLoadedForTeamRef.current === teamId) {
      return statsDataRef.current;
    }

    const signal = requestAbortControllerRef.current?.signal;
    let showedCached = false;
    setLoadingStats(true);
    try {
      const nextStatsData = await readTeamStats(teamId, divisionId, {
        tournament: knownTournament || activeTournamentRef.current || null,
        signal,
        force,
        onCachedData: (cached) => {
          if (initializedForTeamRef.current !== teamId) return;
          showedCached = true;
          statsDataRef.current = cached;
          setStatsData(cached);
          setHasActiveTournament(Boolean(cached));
          setLoadingStats(false);
        },
      });
      if (signal?.aborted || initializedForTeamRef.current !== teamId) {
        return null;
      }

      if (!nextStatsData) {
        activeTournamentRef.current = null;
        setHasActiveTournament(false);
        setStatsData(null);
        return null;
      }

      setHasActiveTournament(true);
      statsLoadedForTeamRef.current = teamId;
      statsDataRef.current = nextStatsData;
      setStatsData(nextStatsData);
      return nextStatsData;
    } catch (error) {
      if (error?.name === "AbortError") return null;
      if (initializedForTeamRef.current === teamId && !showedCached) {
        console.error("Error cargando las estadísticas:", error);
        setStatsData(null);
      }
      return null;
    } finally {
      if (initializedForTeamRef.current === teamId) {
        setLoadingStats(false);
      }
    }
  }, [divisionId, team?.id]);

  const loadDelegateRequests = useCallback(async (force = false) => {
    const teamId = team?.id;
    if (!teamId) return [];
    if (
      !force &&
      delegateRequestsLoadedForTeamRef.current === teamId
    ) {
      return delegateRequestsRef.current;
    }

    const signal = requestAbortControllerRef.current?.signal;
    setLoadingDelegateRequests(true);
    try {
      const requests = await getTeamDelegateChangeRequests(teamId, { signal });
      if (signal?.aborted || initializedForTeamRef.current !== teamId) {
        return [];
      }

      delegateRequestsLoadedForTeamRef.current = teamId;
      delegateRequestsRef.current = requests;
      setDelegateRequests(requests);
      return requests;
    } catch (error) {
      if (initializedForTeamRef.current === teamId) {
        console.error("Error cargando solicitudes del delegado:", error);
        setDelegateRequests([]);
      }
      return [];
    } finally {
      if (initializedForTeamRef.current === teamId) {
        setLoadingDelegateRequests(false);
      }
    }
  }, [team?.id]);

  useEffect(() => {
    if (!isOpen) {
      if (!wasOpenRef.current) return;

      wasOpenRef.current = false;
      requestAbortControllerRef.current?.abort();
      requestAbortControllerRef.current = null;
      initializedForTeamRef.current = null;
      appliedInitialViewRef.current = "";
      activeTournamentRef.current = null;
      playersLoadedForTeamRef.current = null;
      statsLoadedForTeamRef.current = null;
      delegateRequestsLoadedForTeamRef.current = null;
      playersRef.current = [];
      statsDataRef.current = null;
      delegateRequestsRef.current = [];
      setActiveView(TEAM_DETAIL_VIEWS.OVERVIEW);
      setActiveStatsTab("results");
      setPlayers([]);
      setStatsData(null);
      setHasActiveTournament(false);
      setLoadingPlayers(false);
      setLoadingStats(false);
      setLoadingTournamentStatus(false);
      setDelegateRequests([]);
      setLoadingDelegateRequests(false);
      return;
    }

    if (!team) return;

    // Si ya se inicializó para este equipo, solo responder si cambió initialView
    // (evita que cambiar de pestaña/ventana regrese a OVERVIEW)
    const normalizedInitialView = initialView || "";
    if (initializedForTeamRef.current === team.id) {
      if (appliedInitialViewRef.current === normalizedInitialView) return;
      appliedInitialViewRef.current = normalizedInitialView;

      if (normalizedInitialView === TEAM_DETAIL_VIEWS.PLAYERS) {
        setActiveView(TEAM_DETAIL_VIEWS.PLAYERS);
        void loadPlayers();
      } else if (normalizedInitialView === TEAM_DETAIL_VIEWS.STATS) {
        setActiveStatsTab("results");
        setActiveView(TEAM_DETAIL_VIEWS.STATS);
        void loadStats();
      } else if (normalizedInitialView === TEAM_DETAIL_VIEWS.DELEGATE_REQUESTS) {
        setActiveView(TEAM_DETAIL_VIEWS.DELEGATE_REQUESTS);
        void loadDelegateRequests();
      } else {
        setActiveView(TEAM_DETAIL_VIEWS.OVERVIEW);
        void loadTournamentStatus();
      }
      return;
    }

    wasOpenRef.current = true;
    requestAbortControllerRef.current?.abort();
    requestAbortControllerRef.current = new AbortController();
    initializedForTeamRef.current = team.id;
    appliedInitialViewRef.current = normalizedInitialView;

    activeTournamentRef.current = null;
    playersLoadedForTeamRef.current = null;
    statsLoadedForTeamRef.current = null;
    delegateRequestsLoadedForTeamRef.current = null;
    playersRef.current = [];
    statsDataRef.current = null;
    delegateRequestsRef.current = [];
    setPlayers([]);
    setStatsData(null);
    setHasActiveTournament(false);
    setLoadingPlayers(false);
    setLoadingStats(false);
    setDelegateRequests([]);
    setLoadingDelegateRequests(false);

    preloadTeamDetailPlayersView();
    preloadTeamDetailStatsView();

    if (activeHighlightedPlayerId && highlightedPlayerTargetView === "players") {
      setActiveView(TEAM_DETAIL_VIEWS.PLAYERS);
      setActiveStatsTab("results");
    } else if (activeHighlightedPlayerId && highlightedPlayerTargetView === "stats") {
      setActiveStatsTab("performance");
      setActiveView(TEAM_DETAIL_VIEWS.STATS);
    } else if (initialView === TEAM_DETAIL_VIEWS.PLAYERS) {
      setActiveView(TEAM_DETAIL_VIEWS.PLAYERS);
      setActiveStatsTab("results");
      void loadPlayers();
    } else if (initialView === "stats") {
      setActiveView(TEAM_DETAIL_VIEWS.STATS);
      setActiveStatsTab("results");
    } else if (initialView === "delegate-requests") {
      setActiveView(TEAM_DETAIL_VIEWS.DELEGATE_REQUESTS);
      setActiveStatsTab("results");
      void loadDelegateRequests();
    } else {
      setActiveView(TEAM_DETAIL_VIEWS.OVERVIEW);
      setActiveStatsTab("results");
    }

  }, [
    activeHighlightedPlayerId,
    highlightedPlayerTargetView,
    initialView,
    isOpen,
    loadDelegateRequests,
    loadPlayers,
    loadStats,
    loadTournamentStatus,
    team,
  ]);

  useEffect(() => {
    if (
      !isOpen ||
      !team?.id ||
      !divisionId ||
      initializedForTeamRef.current !== team.id
    ) {
      return;
    }

    if (activeHighlightedPlayerId && highlightedPlayerTargetView) {
      return;
    }

    if (initialView === "stats") {
      void loadStats();
      return;
    }

    void loadTournamentStatus();
  }, [
    activeHighlightedPlayerId,
    divisionId,
    highlightedPlayerTargetView,
    initialView,
    isOpen,
    loadStats,
    loadTournamentStatus,
    team?.id,
  ]);

  useEffect(
    () => () => {
      requestAbortControllerRef.current?.abort();
      requestAbortControllerRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (
      !activeHighlightedPlayerId ||
      !playerHighlightToken ||
      !team?.id ||
      initializedForTeamRef.current !== team.id ||
      resolvedPlayerTokenRef.current === playerHighlightToken
    ) {
      return undefined;
    }

    let cancelled = false;

    const navigateToPlayer = async () => {
      await Promise.resolve();
      if (cancelled || initializedForTeamRef.current !== team.id) return;

      if (
        !requestAbortControllerRef.current ||
        requestAbortControllerRef.current.signal.aborted
      ) {
        requestAbortControllerRef.current = new AbortController();
      }

      if (highlightedPlayerTargetView === "players") {
        resolvedPlayerTokenRef.current = playerHighlightToken;
        setActiveView(TEAM_DETAIL_VIEWS.PLAYERS);
        await loadPlayers();
        return;
      }

      if (highlightedPlayerTargetView === "stats") {
        resolvedPlayerTokenRef.current = playerHighlightToken;
        setActiveStatsTab("performance");
        setActiveView(TEAM_DETAIL_VIEWS.STATS);
        const nextStats = await loadStats();
        if (cancelled || initializedForTeamRef.current !== team.id) return;

        const inTournamentStats = Boolean(
          nextStats?.hasTournament &&
            nextStats.playerStats?.some(
              (player) => String(player.id) === String(activeHighlightedPlayerId),
            ),
        );

        if (!inTournamentStats) {
          setActiveView(TEAM_DETAIL_VIEWS.PLAYERS);
          await loadPlayers();
        }
        return;
      }

      const tournament = await loadTournamentStatus();
      if (cancelled || initializedForTeamRef.current !== team.id) return;

      if (tournament) {
        const nextStats = await loadStats(tournament);
        if (cancelled || initializedForTeamRef.current !== team.id) return;

        const inTournamentStats = Boolean(
          nextStats?.hasTournament &&
            nextStats.playerStats?.some(
              (player) => String(player.id) === String(activeHighlightedPlayerId),
            ),
        );

        if (inTournamentStats) {
          resolvedPlayerTokenRef.current = playerHighlightToken;
          setActiveStatsTab("performance");
          setActiveView(TEAM_DETAIL_VIEWS.STATS);
          return;
        }
      }

      resolvedPlayerTokenRef.current = playerHighlightToken;
      setActiveView(TEAM_DETAIL_VIEWS.PLAYERS);
      await loadPlayers();
    };

    void navigateToPlayer();

    return () => {
      cancelled = true;
    };
  }, [
    activeHighlightedPlayerId,
    highlightedPlayerTargetView,
    loadPlayers,
    loadStats,
    loadTournamentStatus,
    playerHighlightToken,
    team?.id,
  ]);

  const handleShowPlayers = () => {
    if (!team) return;

    setActiveView(TEAM_DETAIL_VIEWS.PLAYERS);
    void loadPlayers();
  };

  const handleShowStats = () => {
    setActiveStatsTab("results");
    setActiveView(TEAM_DETAIL_VIEWS.STATS);
    void loadStats();
  };

  const handleShowDelegateRequests = () => {
    setActiveView(TEAM_DETAIL_VIEWS.DELEGATE_REQUESTS);
    void loadDelegateRequests();
  };

  const handleReviewDelegateRequest = async ({
    requestId,
    decision,
    reviewNotes = null,
  }) => {
    const result = await reviewDelegateChangeRequest({
      requestId,
      decision,
      reviewNotes,
    });

    await loadDelegateRequests(true);
    onDelegateRequestsUpdated?.(result);
    return result;
  };

  if (!team) return null;

  const getModalTitle = () => {
    if (activeView === TEAM_DETAIL_VIEWS.DELEGATE_REQUESTS) {
      return `Solicitudes del delegado${team.name ? `: ${team.name}` : ""}`;
    }
    if (activeView === TEAM_DETAIL_VIEWS.PLAYERS) return "Plantilla";
    if (activeView === TEAM_DETAIL_VIEWS.STATS) {
      return `Estadísticas:${team.name ? ` ${team.name}` : ""}`;
    }
    return "Ficha del Equipo";
  };

  const getModalWidth = () => {
    if (activeView === TEAM_DETAIL_VIEWS.DELEGATE_REQUESTS) return "960px";
    return activeView === TEAM_DETAIL_VIEWS.OVERVIEW ? "550px" : "850px";
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={getModalTitle()}
      closeOnOverlayClick={true}
      width={getModalWidth()}
    >
      <DetailContainer>
        {activeView === TEAM_DETAIL_VIEWS.PLAYERS && (
          <TeamDetailPlayersView
            highlightedPlayerId={activeHighlightedPlayerId}
            highlightToken={playerHighlightToken}
            onHighlightComplete={clearPlayerHighlight}
            loadingPlayers={loadingPlayers}
            onBack={() => setActiveView(TEAM_DETAIL_VIEWS.OVERVIEW)}
            onSortChange={requestSort}
            players={players}
            sortConfig={sortConfig}
            sortOptions={playerSortOptions}
            sortedPlayers={sortedPlayers}
          />
        )}

        {activeView === TEAM_DETAIL_VIEWS.STATS && (
          <TeamDetailStatsView
            activeStatsTab={activeStatsTab}
            highlightedPlayerId={activeHighlightedPlayerId}
            highlightToken={playerHighlightToken}
            onHighlightComplete={clearPlayerHighlight}
            loadingStats={loadingStats}
            matchHistory={statsData?.matchHistory || []}
            onBack={() => setActiveView(TEAM_DETAIL_VIEWS.OVERVIEW)}
            onStatsTabChange={setActiveStatsTab}
            requestStatSort={requestStatSort}
            resultsRailRef={resultsRailRef}
            sortedStats={sortedStats}
            statSortConfig={statSortConfig}
            statsTabs={statsTabs}
            upcomingRailRef={upcomingRailRef}
            upcomingRivals={statsData?.upcomingRivals || []}
          />
        )}

        {activeView === TEAM_DETAIL_VIEWS.DELEGATE_REQUESTS && (
          <TeamDetailDelegateRequestsView
            canReview={canReviewDelegateRequests}
            loading={loadingDelegateRequests}
            onBack={() => setActiveView(TEAM_DETAIL_VIEWS.OVERVIEW)}
            onRefresh={() => loadDelegateRequests(true)}
            onReview={handleReviewDelegateRequest}
            requests={delegateRequests}
            team={team}
          />
        )}

        {activeView === TEAM_DETAIL_VIEWS.OVERVIEW && (
          <TeamDetailOverviewView
            division={division}
            hasActiveTournament={hasActiveTournament}
            loadingStats={loadingTournamentStatus}
            onShowDelegateRequests={handleShowDelegateRequests}
            onShowPlayers={handleShowPlayers}
            onShowStats={handleShowStats}
            team={team}
          />
        )}
      </DetailContainer>
    </Modal>
  );
}
