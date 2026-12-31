import React, {
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
} from "react";
import { flushSync } from "react-dom";
import styled, { css, keyframes } from "styled-components";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  RiAddLine,
  RiFileList3Line,
  RiGroupLine,
  RiMailLine,
} from "react-icons/ri";
import { IoMdFootball } from "react-icons/io";
import { ContentContainer } from "../atomos/ContentContainer";
import { HeaderAction, HeaderActions, PageHeader } from "../moleculas/PageHeader";
import { BtnNormal } from "../moleculas/BtnNormal";
import { TabsNavigation, TabContent } from "../moleculas/TabsNavigation";
import { Skeleton } from "../atomos/Skeleton";
import {
  TeamCard,
  TeamCardSkeleton,
} from "../organismos/equipos/TeamCard";
import { TeamForm } from "../organismos/formularios/TeamForm";
import { TeamTransferModal } from "../organismos/equipos/TeamTransferModal";
import { ActiveDelegateInvitationsModal } from "../organismos/equipos/ActiveDelegateInvitationsModal";
import {
  TeamDetailModal,
  preloadTeamDetailPlayersView,
} from "../organismos/TeamDetailModal";
import { PlayerManager } from "../organismos/formularios/PlayerManager";
import { Card } from "../moleculas/Card";
import { Modal } from "../organismos/Modal";
import { ConfirmModal } from "../organismos/ConfirmModal";
import { EmptyState } from "../organismos/EmptyState";
import { DelegateTeamDetailPanel } from "../organismos/equipos/DelegateTeamDetailPanel";
import { LigaDelegateRequestsTab } from "../organismos/tabs/liga/LigaDelegateRequestsTab";
import { supabase } from "../../lib/supabase/browserClient.js";
import {
  createDelegateInvitation,
  getDelegateInvitations,
  getTeamDelegateBindings,
  getTeamsDelegateChangeRequests,
  reviewDelegateChangeRequest,
  settleInvitationBatches,
} from "../../services/delegates";
import {
  adjustCachedLeaguePlayers,
  computeAvailablePlayerSlots,
  peekLeagueCapacity,
  readLeagueCapacity,
} from "../../services/leagueCapacity.js";
import { prefetchTeamDetailTarget } from "../../services/teamDetailCache.js";
import { useAuthStore } from "../../store/AuthStore";
import { useDivisionStore } from "../../store/DivisionStore";
import { useEquiposStore } from "../../store/EquiposStore";
import {
  buildTeamsPath,
  TEAM_DETAIL_VIEWS,
} from "../../lib/navigation/teamRoutes.js";
import { ROLES } from "../../utils/constants";
import { v } from "../../styles/variables";
import { useDivisionNavigationCompletion } from "../../hooks/useDivisionNavigationCompletion";
import { notify } from "../../lib/notifications/notify.js";

const teamNameCollator = new Intl.Collator("es", {
  sensitivity: "base",
  numeric: true,
});

const NEW_TEAM_POP_DELAY_MS = 100;
const NEW_TEAM_POP_DURATION_MS = 210;

const isDelegateAccountLinked = (delegateAssignment) =>
  Boolean(delegateAssignment?.delegate_profile_id);

const isDelegateInvitationActive = (invitation, now = Date.now()) => {
  const expiresAt = new Date(invitation?.expires_at).getTime();

  return (
    !invitation?.is_used &&
    !invitation?.revoked_at &&
    Number.isFinite(expiresAt) &&
    expiresAt > now
  );
};

const orderTeamsOnlyWhenNeeded = (teams) => {
  if (!Array.isArray(teams) || teams.length < 2) return teams || [];

  const needsReorder = teams.some(
    (team, index) =>
      index > 0 &&
      teamNameCollator.compare(teams[index - 1]?.name || "", team?.name || "") > 0
  );

  return needsReorder
    ? [...teams].sort((first, second) =>
        teamNameCollator.compare(first?.name || "", second?.name || "")
      )
    : teams;
};

const navigateWithBrowser = (href, { replace = false } = {}) => {
  if (replace) {
    window.location.replace(href);
  } else {
    window.location.assign(href);
  }
};

export const EquiposTemplate = ({
  equipos,
  division,
  loading,
  isUploading,
  form,
  preview,
  file,
  originalFile,
  isFormOpen,
  setIsFormOpen,
  teamToEdit,
  isDeleteModalOpen,
  setIsDeleteModalOpen,
  onFormChange,
  onFileChange,
  onClearImage,
  onGenerateLogo,
  onRemoveBg,
  onSave,
  onTeamCreated,
  onDelete,
  onCreate,
  onEdit,
  onConfirmDelete,
  onDelegateLinkStateChanged,
  onDelegateRequestSubmitted,
  onTeamTransferred,
  tabs,
  participatingIds = [],
  participationLoading = false,
  delegateBindingsLoading = false,
  delegateBindingsError = "",
  state,
  setState,
  routeDivisionId,
  teamId,
  initialView,
  navigate = navigateWithBrowser,
  accessRole,
  canCreateTeams = true,
  canDeleteTeams = true,
  canTransferTeams = true,
  requestSummariesLoading = false,
  delegateRequestOverview = {
    pendingCount: 0,
    pendingTeamsCount: 0,
    pendingTeamNames: [],
    approvedTeamsCount: 0,
    rejectedTeamsCount: 0,
  },
}) => {
  const shouldReduceMotion = useReducedMotion();
  const userId = useAuthStore((store) => store.user?.id || null);
  const divisiones = useDivisionStore((store) => store.divisiones);
  const selectedStoreDivision = useDivisionStore((store) => store.selectedDivision);
  const refreshPlayerCount = useEquiposStore((store) => store.refreshPlayerCount);
  const [globalRequests, setGlobalRequests] = useState([]);
  const [loadingGlobalRequests, setLoadingGlobalRequests] = useState(false);
  const [isGlobalRequestsOpen, setIsGlobalRequestsOpen] = useState(false);
  const visibleDivisionId = routeDivisionId || division?.id;
  const isCreateRoute = teamId === "crear";
  const isDelegateView = accessRole === ROLES.DELEGATE;
  const matchedStoreDivision = useMemo(() => {
    if (visibleDivisionId) {
      return (
        (divisiones || []).find(
          (item) => String(item?.id) === String(visibleDivisionId),
        ) || null
      );
    }
    return selectedStoreDivision || null;
  }, [divisiones, selectedStoreDivision, visibleDivisionId]);
  const leagueId = isDelegateView
    ? null
    : division?.league_id ?? matchedStoreDivision?.league_id ?? null;
  const [fetchedCapacity, setFetchedCapacity] = useState(() =>
    isDelegateView ? null : peekLeagueCapacity({ userId, leagueId }),
  );
  const cachedCapacity = useMemo(
    () => (isDelegateView ? null : peekLeagueCapacity({ userId, leagueId })),
    [isDelegateView, leagueId, userId],
  );
  const activeCapacity = useMemo(() => {
    if (isDelegateView) return null;

    const isFetchedValid = Boolean(
      fetchedCapacity &&
        (!userId || !fetchedCapacity.userId || fetchedCapacity.userId === userId) &&
        (leagueId == null || String(fetchedCapacity.leagueId) === String(leagueId)),
    );

    if (
      isFetchedValid &&
      (!cachedCapacity || (fetchedCapacity.updatedAt ?? 0) >= (cachedCapacity.updatedAt ?? 0))
    ) {
      return fetchedCapacity;
    }

    return cachedCapacity;
  }, [cachedCapacity, fetchedCapacity, isDelegateView, leagueId, userId]);
  const availablePlayerSlots = computeAvailablePlayerSlots(activeCapacity);
  const delegateTeam = isDelegateView ? equipos?.[0] : null;
  const delegateChangesRequireApproval =
    delegateTeam?.league?.delegate_changes_require_approval ?? true;
  const editedTeamChangesRequireApproval =
    teamToEdit?.league?.delegate_changes_require_approval ??
    delegateChangesRequireApproval;
  const teamFromUrl = isCreateRoute
    ? null
    : equipos?.find((team) => String(team.id) === String(teamId));
  const teamFromUrlDivision = teamFromUrl?.division || division;

  useEffect(() => {
    if (isDelegateView || (!leagueId && !userId && !visibleDivisionId)) {
      return undefined;
    }

    const controller = new AbortController();
    let active = true;

    const syncCapacity = async ({ force = false } = {}) => {
      try {
        const snapshot = await readLeagueCapacity({
          userId,
          leagueId,
          divisionId: visibleDivisionId,
          signal: controller.signal,
          force,
          onCachedData: (cached) => {
            if (active && cached) setFetchedCapacity(cached);
          },
        });
        if (active && snapshot) {
          setFetchedCapacity(snapshot);
        }
      } catch (error) {
        if (controller.signal.aborted || error?.name === "AbortError" || !active) {
          return;
        }
        console.error("Error al cargar el cupo de jugadores:", error);
      }
    };

    void syncCapacity();
    const handleFocus = () => {
      void syncCapacity({ force: true });
    };
    window.addEventListener("focus", handleFocus);

    return () => {
      active = false;
      controller.abort();
      window.removeEventListener("focus", handleFocus);
    };
  }, [isDelegateView, leagueId, userId, visibleDivisionId]);
  const hasPendingDelegateRequests = delegateRequestOverview.pendingCount > 0;

  const formatPendingTeamsNames = (names) => {
    if (!names || names.length === 0) return "";
    if (names.length === 1) return names[0];
    if (names.length === 2) return `${names[0]} y ${names[1]}`;
    return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
  };

  const pendingTeamsText = formatPendingTeamsNames(delegateRequestOverview.pendingTeamNames);

  const modalTabs = [
    { id: "info", label: "Datos del Equipo", icon: <RiFileList3Line /> },
    { id: "players", label: "Jugadores", icon: <RiGroupLine /> },
  ];

  const [activeTab, setActiveTab] = useState("info");
  const nextFormTabRef = useRef("info");
  const [teamFilter, setTeamFilter] = useState("all");
  const [loadedTeamsDivisionId, setLoadedTeamsDivisionId] = useState(null);
  const [createdTeamId, setCreatedTeamId] = useState(null);
  const [isInvitePanelActive, setIsInvitePanelActive] = useState(false);
  const [isInvitationsModalOpen, setIsInvitationsModalOpen] = useState(false);
  const [delegateInvitations, setDelegateInvitations] = useState([]);
  const [invitationsResolvedKey, setInvitationsResolvedKey] = useState("");
  const [bulkInvitationPromptDismissed, setBulkInvitationPromptDismissed] =
    useState(false);
  const [generatingBasicInvitations, setGeneratingBasicInvitations] =
    useState(false);
  const [basicInvitationGenerationCount, setBasicInvitationGenerationCount] =
    useState(0);
  const [invitationStatusClock, setInvitationStatusClock] = useState(0);
  const [loadingInvitations, setLoadingInvitations] = useState(false);
  const [invitationsError, setInvitationsError] = useState("");
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [teamToTransfer, setTeamToTransfer] = useState(null);
  const hasOpenedCreateRouteRef = useRef(false);
  const detailScrollPositionRef = useRef(0);
  const pendingDetailScrollPreserveOnOpenRef = useRef(false);
  const pendingDetailScrollRestoreRef = useRef(false);
  const teamsGridRef = useRef(null);
  const pendingTeamFilterRef = useRef("all");
  const pendingTeamFilterCommitRef = useRef(null);
  const teamGridPrewarmFrameRef = useRef(null);
  const teamGridReadyFrameRef = useRef(null);
  const teamGridCleanupTimeoutRef = useRef(null);
  const teamGridLayersReadyRef = useRef(false);
  const invitationRequestSequenceRef = useRef(0);
  const basicInvitationGenerationRef = useRef(false);
  const visibleTeamIdSetRef = useRef(new Set());
  const loadDelegateInvitationsRef = useRef(null);

  useEffect(() => {
    pendingTeamFilterRef.current = "all";
    setTeamFilter("all");
    setIsInvitationsModalOpen(false);
    setIsGlobalRequestsOpen(false);
    setIsTransferModalOpen(false);
    setTeamToTransfer(null);
  }, [visibleDivisionId]);

  const showToast = (msg, type = "success") =>
    notify.show(msg, { type });

  const getEquiposPath = useCallback(
    (nextTeamId = "", nextView = "") =>
      buildTeamsPath({
        divisionId: visibleDivisionId,
        teamId: nextTeamId,
        view: nextView,
      }),
    [visibleDivisionId],
  );

  const participatingTeamIds = useMemo(
    () => new Set(participatingIds.map((id) => String(id))),
    [participatingIds]
  );
  const orderedTeams = useMemo(() => orderTeamsOnlyWhenNeeded(equipos), [equipos]);
  const visibleTeamIdsKey = useMemo(
    () =>
      JSON.stringify(
        [...new Set((equipos || []).map((team) => team?.id).filter(Boolean))]
      ),
    [equipos]
  );
  const visibleTeamIds = useMemo(
    () => JSON.parse(visibleTeamIdsKey),
    [visibleTeamIdsKey]
  );
  const invitationsRequestKey =
    !isDelegateView && !loading && visibleTeamIds.length > 0
      ? `${visibleDivisionId || "all"}:${visibleTeamIdsKey}`
      : "";
  const invitationsInitialLoading = Boolean(
    invitationsRequestKey && invitationsResolvedKey !== invitationsRequestKey
  );
  const hasTeams = orderedTeams.length > 0;
  const teamCardsLoading =
    loading ||
    (hasTeams &&
      (participationLoading ||
        delegateBindingsLoading ||
        requestSummariesLoading ||
        invitationsInitialLoading));
  const teamsDivisionKey = String(visibleDivisionId ?? "");
  const hasLoadedTeamCards = loadedTeamsDivisionId === teamsDivisionKey;
  useLayoutEffect(() => {
    if (!teamCardsLoading && !hasLoadedTeamCards) {
      setLoadedTeamsDivisionId(teamsDivisionKey);
    }
  }, [hasLoadedTeamCards, teamCardsLoading, teamsDivisionKey]);
  const showTeamSkeletons = loading || (teamCardsLoading && !hasLoadedTeamCards);
  const isDivisionContentReady =
    !teamCardsLoading &&
    Boolean(division) &&
    String(division?.id || "") === String(visibleDivisionId || "");

  useDivisionNavigationCompletion({
    divisionId: division?.id,
    isReady: isDivisionContentReady,
  });
  const allTeamsStatLoading = loading;
  const competitionStatLoading = loading || (hasTeams && participationLoading);
  const delegateStatsLoading = loading ||
    (hasTeams && delegateBindingsLoading && !hasLoadedTeamCards);
  const participatingTeamCount = useMemo(
    () =>
      orderedTeams.reduce(
        (count, team) =>
          count + (participatingTeamIds.has(String(team.id)) ? 1 : 0),
        0
      ),
    [orderedTeams, participatingTeamIds]
  );
  const delegateLinkCounts = useMemo(
    () =>
      orderedTeams.reduce(
        (counts, team) => {
          const isLinked = isDelegateAccountLinked(team?.delegateAssignment);
          counts[isLinked ? "linked" : "unlinked"] += 1;
          return counts;
        },
        { linked: 0, unlinked: 0 }
      ),
    [orderedTeams]
  );
  const filteredTeams = useMemo(() => {
    if (teamFilter === "participating") {
      return orderedTeams.filter((team) =>
        participatingTeamIds.has(String(team.id))
      );
    }

    if (teamFilter === "linked") {
      return orderedTeams.filter((team) =>
        isDelegateAccountLinked(team?.delegateAssignment)
      );
    }

    if (teamFilter === "unlinked") {
      return orderedTeams.filter(
        (team) => !isDelegateAccountLinked(team?.delegateAssignment)
      );
    }

    return orderedTeams;
  }, [orderedTeams, participatingTeamIds, teamFilter]);
  const teamLayoutDependency = useMemo(
    () => `${teamFilter}:${filteredTeams.map((team) => team.id).join(",")}`,
    [filteredTeams, teamFilter]
  );
  const teamsWithPendingInvitation = useMemo(() => {
    const pendingTeamIds = new Set();

    delegateInvitations.forEach((invitation) => {
      if (
        isDelegateInvitationActive(invitation, invitationStatusClock) &&
        invitation.team_id
      ) {
        pendingTeamIds.add(String(invitation.team_id));
      }
    });

    return pendingTeamIds;
  }, [delegateInvitations, invitationStatusClock]);
  const unlinkedTeamsWithoutInvitation = useMemo(
    () =>
      orderedTeams.filter(
        (team) =>
          team?.id != null &&
          !isDelegateAccountLinked(team?.delegateAssignment) &&
          !teamsWithPendingInvitation.has(String(team.id))
      ),
    [orderedTeams, teamsWithPendingInvitation]
  );
  const basicInvitationFooterCount = generatingBasicInvitations
    ? basicInvitationGenerationCount
    : unlinkedTeamsWithoutInvitation.length;
  const showBasicInvitationFooter =
    !bulkInvitationPromptDismissed &&
    (generatingBasicInvitations ||
      (!delegateBindingsLoading &&
        !delegateBindingsError &&
        !loadingInvitations &&
        !invitationsError &&
        unlinkedTeamsWithoutInvitation.length > 0));

  const loadDelegateInvitations = useCallback(async ({ silent = false } = {}) => {
    const requestSequence = invitationRequestSequenceRef.current + 1;
    invitationRequestSequenceRef.current = requestSequence;

    if (!invitationsRequestKey) {
      setDelegateInvitations([]);
      setInvitationsResolvedKey("");
      return;
    }

    if (!silent) {
      setLoadingInvitations(true);
      setInvitationsError("");
    }

    try {
      const invitations = await getDelegateInvitations(visibleTeamIds);
      if (requestSequence !== invitationRequestSequenceRef.current) return;

      setDelegateInvitations(invitations);
      setInvitationStatusClock(Date.now());
      setInvitationsError("");
    } catch (error) {
      if (
        requestSequence === invitationRequestSequenceRef.current &&
        !silent
      ) {
        setInvitationsError(
          error.message || "No se pudieron cargar las invitaciones."
        );
      }
    } finally {
      if (!silent) setLoadingInvitations(false);
      if (requestSequence === invitationRequestSequenceRef.current) {
        setInvitationsResolvedKey(invitationsRequestKey);
      }
    }
  }, [invitationsRequestKey, visibleTeamIds]);

  const handleInvitationUpdated = ({ deletedIds, revokedIds } = {}) => {
    if (deletedIds?.size || revokedIds?.size) {
      const revokedAt = new Date().toISOString();
      setDelegateInvitations((current) =>
        current
          .filter((invitation) => !deletedIds?.has(invitation.id))
          .map((invitation) =>
            revokedIds?.has(invitation.id)
              ? { ...invitation, revoked_at: invitation.revoked_at || revokedAt }
              : invitation
          )
      );
    }

    return loadDelegateInvitations({ silent: true });
  };

  const handleGenerateBasicInvitations = async () => {
    if (basicInvitationGenerationRef.current) return;

    const teamsSnapshot = orderedTeams.filter((team) => team?.id != null);
    if (!teamsSnapshot.length) return;

    basicInvitationGenerationRef.current = true;
    setBasicInvitationGenerationCount(unlinkedTeamsWithoutInvitation.length);
    setGeneratingBasicInvitations(true);

    try {
      const teamIds = teamsSnapshot.map((team) => team.id);
      const [freshInvitations, freshBindings] = await Promise.all([
        getDelegateInvitations(teamIds),
        getTeamDelegateBindings(teamIds),
      ]);
      const validationTime = Date.now();
      const freshActiveInvitationTeamIds = new Set(
        freshInvitations
          .filter(
            (invitation) =>
              invitation?.team_id != null &&
              isDelegateInvitationActive(invitation, validationTime)
          )
          .map((invitation) => String(invitation.team_id))
      );
      const eligibleTeams = teamsSnapshot.filter(
        (team) =>
          !isDelegateAccountLinked(freshBindings[team.id]) &&
          !freshActiveInvitationTeamIds.has(String(team.id))
      );

      setDelegateInvitations(freshInvitations);
      setInvitationStatusClock(Date.now());
      setInvitationsError("");

      if (!eligibleTeams.length) {
        setBulkInvitationPromptDismissed(true);
        showToast(
          "Los equipos pendientes ya cuentan con delegado o invitación activa.",
          "success"
        );
        return;
      }

      setBasicInvitationGenerationCount(eligibleTeams.length);

      const results = await settleInvitationBatches(
        eligibleTeams,
        (team) => createDelegateInvitation({ teamId: team.id })
      );
      const generatedCount = results.filter(
        (result) => result.status === "fulfilled"
      ).length;
      const failedCount = eligibleTeams.length - generatedCount;
      const generatedAt = new Date().toISOString();
      const createdInvitations = results.flatMap((result, index) =>
        result.status === "fulfilled"
          ? [
              {
                id: result.value.invitation_id,
                team_id: result.value.team_id || eligibleTeams[index].id,
                token: result.value.token,
                invited_name: null,
                invited_email: null,
                invited_phone: null,
                is_used: false,
                used_at: null,
                revoked_at: null,
                created_at: generatedAt,
                duration_started_at: generatedAt,
                expires_at: result.value.expires_at,
              },
            ]
          : []
      );

      if (createdInvitations.length) {
        const createdInvitationIds = new Set(
          createdInvitations.map((invitation) => String(invitation.id))
        );
        setDelegateInvitations((current) => [
          ...createdInvitations,
          ...current.filter(
            (invitation) =>
              !createdInvitationIds.has(String(invitation.id))
          ),
        ]);
        setInvitationStatusClock(Date.now());
      }

      await loadDelegateInvitations({ silent: true });

      if (failedCount === 0) {
        setBulkInvitationPromptDismissed(true);
        showToast(
          generatedCount === 1
            ? "Se generó 1 invitación básica con vencimiento de 7 días."
            : `Se generaron ${generatedCount} invitaciones básicas con vencimiento de 7 días.`,
          "success"
        );
      } else if (generatedCount > 0) {
        showToast(
          `Se generaron ${generatedCount} de ${eligibleTeams.length} invitaciones. ${failedCount} no pudieron crearse; puedes intentarlo de nuevo.`,
          "error"
        );
      } else {
        showToast(
          eligibleTeams.length === 1
            ? "No se pudo generar la invitación. Inténtalo de nuevo."
            : `No se pudieron generar las ${eligibleTeams.length} invitaciones. Inténtalo de nuevo.`,
          "error"
        );
      }
    } catch (generationError) {
      showToast(
        generationError?.message ||
          "No se pudieron validar ni generar las invitaciones.",
        "error"
      );
    } finally {
      basicInvitationGenerationRef.current = false;
      setGeneratingBasicInvitations(false);
    }
  };

  const handleOpenInvitations = useCallback(() => {
    setBulkInvitationPromptDismissed(false);
    setIsInvitationsModalOpen(true);
    loadDelegateInvitations();
  }, [loadDelegateInvitations]);

  const handleCloseInvitations = () => {
    setIsInvitationsModalOpen(false);
  };

  useEffect(() => {
    loadDelegateInvitations({ silent: true });
  }, [loadDelegateInvitations]);

  useEffect(() => {
    const now = Date.now();
    const nearestExpiration = delegateInvitations.reduce((nearest, invitation) => {
      if (invitation.is_used || invitation.revoked_at) return nearest;

      const expiresAt = new Date(invitation.expires_at).getTime();
      if (!Number.isFinite(expiresAt) || expiresAt <= now) return nearest;

      return Math.min(nearest, expiresAt);
    }, Number.POSITIVE_INFINITY);

    if (!Number.isFinite(nearestExpiration)) return undefined;

    const maximumTimeout = 2147483647;
    const timeoutId = window.setTimeout(
      () => setInvitationStatusClock(Date.now()),
      Math.min(Math.max(nearestExpiration - now + 100, 0), maximumTimeout)
    );

    return () => window.clearTimeout(timeoutId);
  }, [delegateInvitations, invitationStatusClock]);

  useEffect(() => {
    visibleTeamIdSetRef.current = new Set(visibleTeamIds.map((id) => String(id)));
  }, [visibleTeamIds]);

  useEffect(() => {
    loadDelegateInvitationsRef.current = loadDelegateInvitations;
  }, [loadDelegateInvitations]);

  const hasVisibleTeamIds = visibleTeamIds.length > 0;

  useEffect(() => {
    if (isDelegateView || !hasVisibleTeamIds) {
      return undefined;
    }

    let refreshTimeoutId;
    let isActive = true;

    const refreshFromRealtime = (payload) => {
      if (!isActive) return;

      const changedTeamId = payload.new?.team_id || payload.old?.team_id;
      if (
        changedTeamId &&
        !visibleTeamIdSetRef.current.has(String(changedTeamId))
      ) {
        return;
      }

      window.clearTimeout(refreshTimeoutId);
      refreshTimeoutId = window.setTimeout(() => {
        loadDelegateInvitationsRef.current?.({ silent: true });
      }, 120);
    };

    const channel = supabase
      .channel(`delegate-invitations-${visibleDivisionId || "all"}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "delegate_invitations",
        },
        refreshFromRealtime
      )
      .subscribe();

    return () => {
      isActive = false;
      window.clearTimeout(refreshTimeoutId);
      supabase.removeChannel(channel);
    };
  }, [hasVisibleTeamIds, isDelegateView, visibleDivisionId]);

  useEffect(() => {
    if (!isInvitationsModalOpen || !invitationsError) return undefined;

    const retryIntervalId = window.setInterval(() => {
      loadDelegateInvitations({ silent: true });
    }, 5000);

    return () => window.clearInterval(retryIntervalId);
  }, [invitationsError, isInvitationsModalOpen, loadDelegateInvitations]);

  const teamMotion = useMemo(
    () =>
      shouldReduceMotion
        ? {
            initial: false,
            animate: { opacity: 1 },
            exit: { opacity: 0 },
            transition: { duration: 0.01 },
          }
        : {
            initial: { opacity: 0, y: 4 },
            animate: { opacity: 1, y: 0 },
            exit: {
              opacity: 0,
              transition: { duration: 0.1, ease: [0.4, 0, 1, 1] },
            },
            transition: {
              layout: { duration: 0.24, ease: [0.25, 0.1, 0.25, 1] },
              opacity: { duration: 0.12, ease: [0.22, 1, 0.36, 1] },
              y: { duration: 0.16, ease: [0.22, 1, 0.36, 1] },
            },
          },
    [shouldReduceMotion]
  );

  const clearTeamGridAnimation = useCallback(() => {
    if (teamGridPrewarmFrameRef.current !== null) {
      window.cancelAnimationFrame(teamGridPrewarmFrameRef.current);
      teamGridPrewarmFrameRef.current = null;
    }

    if (teamGridReadyFrameRef.current !== null) {
      window.cancelAnimationFrame(teamGridReadyFrameRef.current);
      teamGridReadyFrameRef.current = null;
    }

    if (teamGridCleanupTimeoutRef.current !== null) {
      window.clearTimeout(teamGridCleanupTimeoutRef.current);
      teamGridCleanupTimeoutRef.current = null;
    }

    pendingTeamFilterCommitRef.current = null;
    teamGridLayersReadyRef.current = false;
    teamsGridRef.current?.removeAttribute("data-team-grid-animating");
  }, []);

  const prepareTeamGridLayers = useCallback(() => {
    if (shouldReduceMotion) return;

    const grid = teamsGridRef.current;
    if (!grid) return;

    grid.setAttribute("data-team-grid-animating", "");

    if (
      teamGridLayersReadyRef.current ||
      teamGridPrewarmFrameRef.current !== null ||
      teamGridReadyFrameRef.current !== null
    ) {
      return;
    }

    if (teamGridCleanupTimeoutRef.current !== null) {
      window.clearTimeout(teamGridCleanupTimeoutRef.current);
    }

    teamGridCleanupTimeoutRef.current = window.setTimeout(() => {
      if (!pendingTeamFilterCommitRef.current) {
        clearTeamGridAnimation();
      }
    }, 500);

    teamGridPrewarmFrameRef.current = window.requestAnimationFrame(() => {
      teamGridPrewarmFrameRef.current = null;
      teamGridReadyFrameRef.current = window.requestAnimationFrame(() => {
        teamGridReadyFrameRef.current = null;
        teamGridLayersReadyRef.current = true;

        const pendingCommit = pendingTeamFilterCommitRef.current;
        pendingTeamFilterCommitRef.current = null;
        pendingCommit?.();
      });
    });
  }, [clearTeamGridAnimation, shouldReduceMotion]);

  const handleTeamFilterPrewarm = useCallback(
    (nextFilter) => {
      if (nextFilter === pendingTeamFilterRef.current) return;
      prepareTeamGridLayers();
    },
    [prepareTeamGridLayers]
  );

  const handleTeamFilterChange = useCallback(
    (nextFilter) => {
      if (nextFilter === pendingTeamFilterRef.current) return;

      pendingTeamFilterRef.current = nextFilter;

      const commitFilter = () => {
        setTeamFilter(nextFilter);

        if (teamGridCleanupTimeoutRef.current !== null) {
          window.clearTimeout(teamGridCleanupTimeoutRef.current);
        }

        teamGridCleanupTimeoutRef.current = window.setTimeout(
          clearTeamGridAnimation,
          300
        );
      };

      if (shouldReduceMotion || !teamsGridRef.current) {
        clearTeamGridAnimation();
        commitFilter();
        return;
      }

      if (teamGridLayersReadyRef.current) {
        commitFilter();
        return;
      }

      pendingTeamFilterCommitRef.current = commitFilter;
      prepareTeamGridLayers();
    },
    [clearTeamGridAnimation, prepareTeamGridLayers, shouldReduceMotion]
  );

  useEffect(
    () => () => {
      clearTeamGridAnimation();
    },
    [clearTeamGridAnimation]
  );

  useEffect(() => {
    if (createdTeamId === null) return undefined;

    const timeoutId = window.setTimeout(
      () => setCreatedTeamId(null),
      NEW_TEAM_POP_DELAY_MS + NEW_TEAM_POP_DURATION_MS
    );
    return () => window.clearTimeout(timeoutId);
  }, [createdTeamId]);

  useEffect(() => {
    if (!routeDivisionId && division?.id && !isDelegateView) {
      navigate(getEquiposPath(teamId, initialView), {
        clientOnly: true,
        replace: true,
        preventScrollReset: true,
      });
    }
  }, [
    division?.id,
    getEquiposPath,
    initialView,
    isDelegateView,
    navigate,
    routeDivisionId,
    teamId,
  ]);

  useEffect(() => {
    if (
      !isDelegateView &&
      !loading &&
      !teamCardsLoading &&
      !isCreateRoute &&
      teamId &&
      division &&
      String(division.id) === String(visibleDivisionId) &&
      !teamFromUrl
    ) {
      navigate(getEquiposPath(), {
        clientOnly: true,
        replace: true,
        preventScrollReset: true,
      });
    }
  }, [
    division,
    getEquiposPath,
    isCreateRoute,
    isDelegateView,
    loading,
    navigate,
    teamCardsLoading,
    teamFromUrl,
    teamId,
    visibleDivisionId,
  ]);

  useEffect(() => {
    if (!isCreateRoute) {
      if (hasOpenedCreateRouteRef.current) setIsFormOpen(false);
      hasOpenedCreateRouteRef.current = false;
      return;
    }

    if (isDelegateView) {
      navigate(visibleDivisionId ? `/division/${visibleDivisionId}/equipos` : "/equipos", {
        replace: true,
      });
      return;
    }

    if (isFormOpen) {
      hasOpenedCreateRouteRef.current = true;
      return;
    }

    if (!hasOpenedCreateRouteRef.current && !isFormOpen) {
      hasOpenedCreateRouteRef.current = true;
      onCreate();
    }
  }, [isCreateRoute, isDelegateView, isFormOpen, navigate, onCreate, setIsFormOpen, visibleDivisionId]);

  useLayoutEffect(() => {
    if (isFormOpen) {
      setActiveTab(nextFormTabRef.current);
      nextFormTabRef.current = "info";
      setIsInvitePanelActive(false);
    }
  }, [isFormOpen]);

  useLayoutEffect(() => {
    if (teamFromUrl && pendingDetailScrollPreserveOnOpenRef.current) {
      pendingDetailScrollPreserveOnOpenRef.current = false;
      window.scrollTo({
        top: detailScrollPositionRef.current,
        left: 0,
        behavior: "auto",
      });
      return;
    }

    if (teamFromUrl || !pendingDetailScrollRestoreRef.current) return;

    pendingDetailScrollRestoreRef.current = false;
    window.scrollTo({
      top: detailScrollPositionRef.current,
      left: 0,
      behavior: "auto",
    });
  }, [teamFromUrl]);

  const loadGlobalRequests = useCallback(async () => {
    setLoadingGlobalRequests(true);
    try {
      const reqs = await getTeamsDelegateChangeRequests(visibleTeamIds);
      setGlobalRequests(reqs);
    } catch (e) {
      console.error(e);
      setGlobalRequests([]);
    } finally {
      setLoadingGlobalRequests(false);
    }
  }, [visibleTeamIds]);

  useEffect(() => {
    if (isGlobalRequestsOpen && visibleTeamIds.length > 0) {
      loadGlobalRequests();
    }
  }, [visibleTeamIds.length, isGlobalRequestsOpen, loadGlobalRequests]);

  const handleRosterChange = useCallback(
    async (changedTeamId) => {
      if (!changedTeamId) return;

      const previousTeam = useEquiposStore
        .getState()
        .equipos.find((team) => String(team.id) === String(changedTeamId));
      const previousCount = previousTeam?.playerCount ?? 0;

      await refreshPlayerCount(changedTeamId);

      const updatedTeam = useEquiposStore
        .getState()
        .equipos.find((team) => String(team.id) === String(changedTeamId));
      const targetLeagueId = leagueId ?? activeCapacity?.leagueId ?? null;

      if (!isDelegateView && updatedTeam && targetLeagueId) {
        const delta = (updatedTeam.playerCount ?? 0) - previousCount;
        if (delta !== 0) {
          const adjusted = adjustCachedLeaguePlayers({
            userId,
            leagueId: targetLeagueId,
            delta,
          });
          if (adjusted) setFetchedCapacity(adjusted);
        }

        void readLeagueCapacity({
          userId,
          leagueId: targetLeagueId,
          force: true,
        })
          .then((fresh) => {
            if (fresh) setFetchedCapacity(fresh);
          })
          .catch(() => {});
      }
    },
    [activeCapacity?.leagueId, isDelegateView, leagueId, refreshPlayerCount, userId],
  );

  const handleRequestReviewed = (result, reviewedTeamId) => {
    if (reviewedTeamId && result.status === "applied" && result.player_id) {
      void handleRosterChange(reviewedTeamId);
    }
    onDelegateRequestSubmitted?.(result);
  };

  const handleGlobalRequestReview = async ({ requestId, decision, reviewNotes = null }) => {
    const request = globalRequests.find((item) => item.id === requestId);
    const result = await reviewDelegateChangeRequest({ requestId, decision, reviewNotes });
    await loadGlobalRequests();
    handleRequestReviewed(result, request?.team_id);
    return result;
  };

  const handlePreloadTeamPlayers = useCallback(
    (targetTeam) => {
      if (!targetTeam?.id) return;
      preloadTeamDetailPlayersView();
      prefetchTeamDetailTarget({
        teamId: targetTeam.id,
        divisionId: visibleDivisionId,
        targetView: TEAM_DETAIL_VIEWS.PLAYERS,
      });
    },
    [visibleDivisionId],
  );

  const handleViewTeam = useCallback((team) => {
    detailScrollPositionRef.current =
      window.scrollY || document.documentElement.scrollTop || 0;
    pendingDetailScrollPreserveOnOpenRef.current = true;
    navigate(getEquiposPath(team.id), {
      clientOnly: true,
      preventScrollReset: true,
    });
  }, [getEquiposPath, navigate]);

  const handleViewTeamPlayers = useCallback(
    (targetTeam) => {
      if (!targetTeam?.id) return;
      handlePreloadTeamPlayers(targetTeam);
      detailScrollPositionRef.current =
        window.scrollY || document.documentElement.scrollTop || 0;
      pendingDetailScrollPreserveOnOpenRef.current = true;
      navigate(getEquiposPath(targetTeam.id, TEAM_DETAIL_VIEWS.PLAYERS), {
        clientOnly: true,
        preventScrollReset: true,
      });
    },
    [getEquiposPath, handlePreloadTeamPlayers, navigate],
  );

  const handleTransferTeam = useCallback((currentTeam) => {
    setTeamToTransfer(currentTeam);
    setIsTransferModalOpen(true);
  }, []);

  const handleCloseDetail = () => {
    pendingDetailScrollRestoreRef.current = true;
    navigate(getEquiposPath(), {
      clientOnly: true,
      preventScrollReset: true,
    });
  };

  const handleOpenCreate = useCallback(() => {
    if (!canCreateTeams) return;
    hasOpenedCreateRouteRef.current = true;
    onCreate();
    navigate(getEquiposPath("crear"), {
      clientOnly: true,
      preventScrollReset: true,
    });
  }, [canCreateTeams, getEquiposPath, navigate, onCreate]);

  const handleCloseForm = () => {
    setIsFormOpen(false);
    if (isCreateRoute) {
      navigate(getEquiposPath(), {
        clientOnly: true,
        preventScrollReset: true,
        replace: true,
      });
    }
  };

  const handleSaveWrapper = async (event) => {
    try {
      const result = await onSave(event);
      if (!result?.successMessage) return;

      if (result.createdTeam) {
        // Close the dialog and apply the new layout in the same commit.
        flushSync(() => {
          handleCloseForm();
          setLoadedTeamsDivisionId(teamsDivisionKey);
          if (["participating", "linked"].includes(pendingTeamFilterRef.current)) {
            clearTeamGridAnimation();
            pendingTeamFilterRef.current = "all";
            setTeamFilter("all");
          }
          if (!shouldReduceMotion) setCreatedTeamId(result.createdTeam.id);
          onTeamCreated(result.createdTeam);
        });
      }

      showToast(result.successMessage);
    } catch (error) {
      showToast("Error al guardar: " + error.message, "error");
    }
  };

  const handleTransferSubmit = async (targetId, team) => {
    if (!targetId) {
      showToast("Selecciona una division", "error");
      return;
    }

    try {
      const { error } = await supabase
        .from("teams")
        .update({ division_id: targetId })
        .eq("id", team.id);

      if (error) throw error;

      showToast("Equipo transferido correctamente", "success");
      setIsTransferModalOpen(false);
      onTeamTransferred?.(team.id, targetId);
    } catch (error) {
      showToast("Error: " + error.message, "error");
    }
  };

  const handleConfirmDelete = async () => {
    const beforeTotal = useEquiposStore
      .getState()
      .equipos.reduce((total, team) => total + (team.playerCount ?? 0), 0);
    try {
      await onConfirmDelete();
      const targetLeagueId = leagueId ?? activeCapacity?.leagueId ?? null;
      if (!isDelegateView && targetLeagueId) {
        const afterTotal = useEquiposStore
          .getState()
          .equipos.reduce((total, team) => total + (team.playerCount ?? 0), 0);
        const delta = afterTotal - beforeTotal;
        if (delta !== 0) {
          const adjusted = adjustCachedLeaguePlayers({
            userId,
            leagueId: targetLeagueId,
            delta,
          });
          if (adjusted) setFetchedCapacity(adjusted);
        }
        void readLeagueCapacity({
          userId,
          leagueId: targetLeagueId,
          force: true,
        })
          .then((fresh) => {
            if (fresh) setFetchedCapacity(fresh);
          })
          .catch(() => {});
      }
      showToast("Equipo eliminado", "success");
    } catch (error) {
      showToast("Error al eliminar: " + error.message, "error");
    }
  };

  const emptyDescription = isDelegateView
    ? "Aun no tienes equipos asignados. Pide al manager que te vincule a un equipo."
    : division
      ? `No hay equipos en ${division.name}`
      : "Selecciona una division";
  const filteredEmptyDescription = {
    participating: "No hay equipos registrados en la competencia activa.",
    linked: "No hay equipos con un delegado vinculado.",
    unlinked: "Todos los equipos ya tienen un delegado vinculado.",
  }[teamFilter];

  const viewMaxWidth = "1400px";

  const equiposLocalItems = useMemo(() => {
    const items = [];

    if (!isDelegateView && !teamId) {
      if (canCreateTeams && division) {
        items.push({
          id: "act-equipos-invitations",
          kind: "view-action",
          title: "Invitaciones",
          subtitle: "Equipos › Invitaciones de delegados",
          badge: "Acción",
          primaryAliases: ["invitaciones", "invitar delegado", "qr"],
          keywords: ["equipos", "delegados", "enlaces"],
          onSelect: handleOpenInvitations,
        });
        items.push({
          id: "act-equipos-create",
          kind: "view-action",
          title: "Crear equipo",
          subtitle: `Equipos › ${division.name}`,
          badge: "Acción",
          primaryAliases: ["crear equipo", "nuevo equipo", "agregar equipo"],
          keywords: ["equipos", "registro"],
          onSelect: handleOpenCreate,
        });
      }

      if (canCreateTeams || hasPendingDelegateRequests) {
        items.push({
          id: "act-equipos-requests",
          kind: "view-action",
          title: "Solicitudes",
          subtitle: hasPendingDelegateRequests
            ? `Equipos › ${delegateRequestOverview.pendingCount} pendientes`
            : "Equipos › Solicitudes de delegados",
          badge: "Bandeja",
          primaryAliases: ["solicitudes", "bandeja", "cambios de delegados"],
          keywords: ["equipos", "delegados", "pendientes", "revisar"],
          onSelect: () => setIsGlobalRequestsOpen(true),
        });
      }

      items.push(
        {
          id: "act-equipos-filter-all",
          kind: "view-action",
          title: "Todos los equipos",
          subtitle: `Equipos · Filtro (${orderedTeams.length})`,
          badge: "Filtro",
          primaryAliases: ["todos los equipos", "todos"],
          keywords: ["equipos", "filtro"],
          onSelect: () => handleTeamFilterChange("all"),
        },
        {
          id: "act-equipos-filter-participating",
          kind: "view-action",
          title: "En competencia",
          subtitle: "Equipos · Filtro del torneo activo",
          badge: "Filtro",
          primaryAliases: ["en competencia", "participantes", "activos"],
          keywords: ["equipos", "filtro", "torneo"],
          onSelect: () => handleTeamFilterChange("participating"),
        },
        {
          id: "act-equipos-filter-linked",
          kind: "view-action",
          title: "Con delegado",
          subtitle: "Equipos · Filtro vinculados",
          badge: "Filtro",
          primaryAliases: ["con delegado", "vinculados"],
          keywords: ["equipos", "filtro", "delegados"],
          onSelect: () => handleTeamFilterChange("linked"),
        },
        {
          id: "act-equipos-filter-unlinked",
          kind: "view-action",
          title: "Sin vincular",
          subtitle: "Equipos · Filtro sin delegado",
          badge: "Filtro",
          primaryAliases: ["sin vincular", "sin delegado"],
          keywords: ["equipos", "filtro", "delegados"],
          onSelect: () => handleTeamFilterChange("unlinked"),
        },
      );
    } else if (teamId && teamId !== "crear") {
      items.push(
        {
          id: "act-team-plantilla",
          kind: "view-action",
          title: "Plantilla",
          subtitle: "Ficha del equipo › Jugadores",
          badge: "Apartado",
          primaryAliases: ["plantilla", "jugadores", "roster"],
          keywords: ["equipo", "dorsal"],
          onSelect: () =>
            navigate(getEquiposPath(teamId, TEAM_DETAIL_VIEWS.PLAYERS), {
              clientOnly: true,
              preventScrollReset: true,
            }),
        },
        {
          id: "act-team-stats",
          kind: "view-action",
          title: "Estadísticas",
          subtitle: "Ficha del equipo › Estadísticas",
          badge: "Apartado",
          primaryAliases: ["estadisticas", "resultados", "rendimiento"],
          keywords: ["equipo", "goles", "partidos"],
          onSelect: () =>
            navigate(getEquiposPath(teamId, TEAM_DETAIL_VIEWS.STATS), {
              clientOnly: true,
              preventScrollReset: true,
            }),
        },
      );

      if (!isDelegateView) {
        items.push({
          id: "act-team-requests",
          kind: "view-action",
          title: "Solicitudes",
          subtitle: "Ficha del equipo › Solicitudes de delegado",
          badge: "Apartado",
          primaryAliases: ["solicitudes", "cambios"],
          keywords: ["equipo", "delegado"],
          onSelect: () =>
            navigate(
              getEquiposPath(teamId, TEAM_DETAIL_VIEWS.DELEGATE_REQUESTS),
              { clientOnly: true, preventScrollReset: true },
            ),
        });
      }
    }

    return items;
  }, [
    canCreateTeams,
    delegateRequestOverview.pendingCount,
    division,
    getEquiposPath,
    handleOpenCreate,
    handleOpenInvitations,
    handleTeamFilterChange,
    hasPendingDelegateRequests,
    isDelegateView,
    navigate,
    orderedTeams.length,
    teamId,
  ]);

  const equiposSearchContext = useMemo(
    () => ({
      view: isDelegateView || (teamId && teamId !== "crear") ? "team-detail" : "equipos",
      divisionId: visibleDivisionId,
      divisionName: division?.name || "",
      teamId: teamId && teamId !== "crear" ? teamId : "",
      teams: orderedTeams,
      participatingIds,
      localItems: equiposLocalItems,
      onNavigate: (href) =>
        navigate(href, { clientOnly: true, preventScrollReset: true }),
    }),
    [
      division?.name,
      equiposLocalItems,
      isDelegateView,
      navigate,
      orderedTeams,
      participatingIds,
      teamId,
      visibleDivisionId,
    ],
  );

  return (
    <>
      <PageHeader
        title={isDelegateView ? "Mi equipo" : "Equipos"}
        tabs={tabs}
        marginBottom="0"
        state={state}
        setState={setState}
        searchContext={equiposSearchContext}
      >
        {canCreateTeams && (
          <HeaderActions>
            <HeaderAction type="button" onClick={handleOpenInvitations} disabled={!division}>
              <RiMailLine aria-hidden="true" />
              Invitaciones
            </HeaderAction>
            <HeaderAction $primary type="button" onClick={handleOpenCreate} disabled={!division}>
              <RiAddLine aria-hidden="true" />
              Crear equipo
            </HeaderAction>
          </HeaderActions>
        )}
      </PageHeader>

      <StyledContentContainer>
        <MainContainer $maxWidth={viewMaxWidth}>
          {!isDelegateView && (
            <StatsStrip
              role="group"
              aria-label="Resumen de equipos"
              aria-busy={showTeamSkeletons}
            >
              <CompactStat
                type="button"
                $active={teamFilter === "all"}
                $tone={v.colorPrincipal}
                onPointerDown={() => handleTeamFilterPrewarm("all")}
                onClick={() => handleTeamFilterChange("all")}
                aria-pressed={teamFilter === "all"}
                aria-controls="teams-grid"
                aria-label={
                  allTeamsStatLoading
                    ? "Cargando total de equipos"
                    : `Mostrar todos los equipos: ${orderedTeams.length}`
                }
                disabled={showTeamSkeletons}
              >
                <StatValue>
                  {allTeamsStatLoading ? (
                    <StatNumberSkeleton />
                  ) : (
                    orderedTeams.length
                  )}
                </StatValue>
                <StatLabel>Equipos</StatLabel>
              </CompactStat>

              <CompactStat
                type="button"
                $active={teamFilter === "participating"}
                $tone={v.verde}
                onPointerDown={() => handleTeamFilterPrewarm("participating")}
                onClick={() => handleTeamFilterChange("participating")}
                aria-pressed={teamFilter === "participating"}
                aria-controls="teams-grid"
                aria-label={
                  competitionStatLoading
                    ? "Cargando equipos en competencia"
                    : `Mostrar equipos en competencia: ${participatingTeamCount}`
                }
                disabled={showTeamSkeletons}
              >
                <StatValue $tone={v.verde}>
                  {competitionStatLoading ? (
                    <StatNumberSkeleton />
                  ) : (
                    participatingTeamCount
                  )}
                </StatValue>
                <StatLabel>En competencia</StatLabel>
              </CompactStat>

              <CompactStat
                type="button"
                $active={teamFilter === "linked"}
                $tone={v.verde}
                onPointerDown={() => handleTeamFilterPrewarm("linked")}
                onClick={() => handleTeamFilterChange("linked")}
                aria-pressed={teamFilter === "linked"}
                aria-controls="teams-grid"
                aria-label={
                  delegateStatsLoading
                    ? "Cargando equipos vinculados"
                    : `Mostrar equipos vinculados: ${delegateLinkCounts.linked}`
                }
                disabled={showTeamSkeletons}
              >
                <StatValue>
                  {delegateStatsLoading ? (
                    <StatNumberSkeleton />
                  ) : (
                    delegateLinkCounts.linked
                  )}
                </StatValue>
                <StatLabel>Vinculados</StatLabel>
              </CompactStat>

              <CompactStat
                type="button"
                $active={teamFilter === "unlinked"}
                $tone={v.rojo}
                onPointerDown={() => handleTeamFilterPrewarm("unlinked")}
                onClick={() => handleTeamFilterChange("unlinked")}
                aria-pressed={teamFilter === "unlinked"}
                aria-controls="teams-grid"
                aria-label={
                  delegateStatsLoading
                    ? "Cargando equipos sin vincular"
                    : `Mostrar equipos sin vincular: ${delegateLinkCounts.unlinked}`
                }
                disabled={showTeamSkeletons}
              >
                <StatValue $tone={v.rojo}>
                  {delegateStatsLoading ? (
                    <StatNumberSkeleton />
                  ) : (
                    delegateLinkCounts.unlinked
                  )}
                </StatValue>
                <StatLabel>Sin vincular</StatLabel>
              </CompactStat>
            </StatsStrip>
          )}

          {!isDelegateView && !showTeamSkeletons && hasPendingDelegateRequests && (
            <RequestBanner>
              <div style={{ flex: 1 }}>
                Hay {delegateRequestOverview.pendingCount} solicitud
                {delegateRequestOverview.pendingCount === 1 ? "" : "es"} pendiente
                {delegateRequestOverview.pendingCount === 1 ? "" : "s"} de delegados en{" "}
                {delegateRequestOverview.pendingTeamsCount === 1 ? "el equipo" : "los equipos"}{" "}
                <strong style={{ color: "#fff" }}>{pendingTeamsText}</strong>.
              </div>
              <BtnReviewSlim
                onClick={() => {
                  if (delegateRequestOverview.pendingTeamsCount >= 2) {
                    setIsGlobalRequestsOpen(true);
                  } else {
                    const firstPendingTeam = equipos?.find(
                      (t) => Number(t?.delegateRequestSummary?.pendingCount || 0) > 0
                    );
                    if (firstPendingTeam) {
                      detailScrollPositionRef.current =
                        window.scrollY || document.documentElement.scrollTop || 0;
                      pendingDetailScrollPreserveOnOpenRef.current = true;
                      navigate(
                        getEquiposPath(
                          firstPendingTeam.id,
                          TEAM_DETAIL_VIEWS.DELEGATE_REQUESTS,
                        ),
                        {
                          clientOnly: true,
                          preventScrollReset: true,
                        },
                      );
                    }
                  }
                }}
              >
                Revisar
              </BtnReviewSlim>
            </RequestBanner>
          )}

          {/* === MODO DELEGADO: pantalla completa para el unico equipo del delegado === */}
          {isDelegateView ? (
            <DelegateSurface>
                {loading || requestSummariesLoading ? (
                  <DelegatePageSkeleton>
                    <DelegateSkeletonHeader />
                    <DelegateSkeletonBody />
                  </DelegatePageSkeleton>
                ) : !equipos || equipos.length === 0 ? (
                  <EmptyState
                    icon={<IoMdFootball size={48} />}
                    title="Sin Equipos Asignados"
                    description={emptyDescription}
                  />
                ) : (
                  (() => {
                    const delegateTeam = equipos[0];
                    return (
                      <DelegateFullView>
                        <DelegateTeamDetailPanel
                          team={delegateTeam}
                          division={delegateTeam?.division || division}
                          canReviewDelegateRequests={false}
                          onDelegateRequestsUpdated={onDelegateRequestSubmitted}
                          onEdit={() => {
                            setActiveTab("info");
                            onEdit(delegateTeam);
                          }}
                          onManagePlayers={() => {
                            nextFormTabRef.current = "players";
                            setActiveTab("players");
                            onEdit(delegateTeam);
                          }}
                          changesRequireApproval={delegateChangesRequireApproval}
                        />
                      </DelegateFullView>
                    );
                  })()
                )}
            </DelegateSurface>
          ) : (
            /* === MODO MANAGER/NORMAL: grid de cards === */
            <TeamGridContainer maxWidth="100%">
              <Grid
                ref={teamsGridRef}
                id="teams-grid"
                aria-busy={showTeamSkeletons}
                aria-label={showTeamSkeletons ? "Cargando equipos" : undefined}
              >
                {showTeamSkeletons ? (
                  Array.from({ length: 8 }).map((_, index) => (
                    <TeamCardSkeleton key={index} />
                  ))
                ) : (
                  <>
                    <AnimatePresence initial={false} mode="popLayout">
                      {filteredTeams.map((team) => {
                        const isParticipating = participatingTeamIds.has(String(team.id));
                        const isNewTeam = team.id === createdTeamId;

                        return (
                          <AnimatedTeamCard
                            key={team.id}
                            data-team-card=""
                            layout={shouldReduceMotion ? false : "position"}
                            layoutDependency={teamLayoutDependency}
                            {...teamMotion}
                            initial={isNewTeam ? false : teamMotion.initial}
                          >
                            <TeamCardEntrance $isNew={isNewTeam}>
                              <TeamCard
                                team={team}
                                availablePlayerSlots={availablePlayerSlots}
                                animateEntrance={false}
                                hasPendingDelegateInvitation={teamsWithPendingInvitation.has(
                                  String(team.id)
                                )}
                                onEdit={onEdit}
                                onView={handleViewTeam}
                                onViewPlayers={handleViewTeamPlayers}
                                onPreloadPlayers={handlePreloadTeamPlayers}
                                onDelete={onDelete}
                                onTransfer={handleTransferTeam}
                                isParticipating={isParticipating}
                                showTransferAction={canTransferTeams}
                                showDeleteAction={canDeleteTeams}
                                requestStatusMode="manager"
                              />
                            </TeamCardEntrance>
                          </AnimatedTeamCard>
                        );
                      })}
                    </AnimatePresence>

                    {(!equipos || equipos.length === 0) && (
                      <div style={{ gridColumn: "1 / -1", width: "100%" }}>
                        <EmptyState
                          icon={<IoMdFootball size={48} />}
                          title="Sin Equipos"
                          description={emptyDescription}
                          actionComponent={
                            canCreateTeams ? (
                              <BtnNormal
                                funcion={handleOpenCreate}
                                titulo="Crear Primer Equipo"
                                disabled={!division}
                              />
                            ) : null
                          }
                        />
                      </div>
                    )}

                    {orderedTeams.length > 0 && filteredTeams.length === 0 && (
                      <div style={{ gridColumn: "1 / -1", width: "100%" }}>
                        <EmptyState
                          icon={<RiGroupLine size={48} />}
                          title="Sin equipos en este filtro"
                          description={filteredEmptyDescription}
                          actionComponent={
                            <BtnNormal
                              funcion={() => handleTeamFilterChange("all")}
                              titulo="Ver todos los equipos"
                            />
                          }
                        />
                      </div>
                    )}
                  </>
                )}
              </Grid>
            </TeamGridContainer>
          )}
        </MainContainer>

        <Modal
          isOpen={isFormOpen}
          onClose={handleCloseForm}
          closeDisabled={isUploading}
          title={
            teamToEdit
              ? `Editar: ${teamToEdit.name}`
              : isDelegateView
                ? "Actualizar equipo"
                : "Nuevo Equipo"
          }
          closeOnOverlayClick={false}
          width={isInvitePanelActive ? "900px" : "500px"}
        >
          {teamToEdit && !isInvitePanelActive && (
            <TabsWrapper>
              <TabsNavigation
                tabs={modalTabs}
                activeTab={activeTab}
                setActiveTab={setActiveTab}
              />
            </TabsWrapper>
          )}

          {activeTab === "info" && (
            <TeamFormContent $animate={Boolean(teamToEdit)}>
              <TeamForm
                form={form}
                onFormChange={onFormChange}
                onSave={handleSaveWrapper}
                isUploading={isUploading}
                preview={preview}
                file={file}
                originalFile={originalFile}
                onFileChange={onFileChange}
                onClearImage={onClearImage}
                onGenerateLogo={onGenerateLogo}
                onRemoveBg={onRemoveBg}
                showToast={showToast}
                teamToEdit={teamToEdit}
                allowStatusEdit={!isDelegateView}
                canManageDelegateLink={!isDelegateView}
                teamId={teamToEdit?.id || null}
                linkedDelegateAssignment={teamToEdit?.delegateAssignment || null}
                onDelegateLinkStateChanged={onDelegateLinkStateChanged}
                onInvitePanelChange={setIsInvitePanelActive}
                saveLabel={
                  isDelegateView
                    ? editedTeamChangesRequireApproval
                      ? "Enviar cambios"
                      : "Guardar cambios"
                    : teamToEdit
                      ? "Guardar Equipo"
                      : "Crear equipo"
                }
              />
            </TeamFormContent>
          )}

          {activeTab === "players" && teamToEdit && (
            <TabContent>
              <PlayerManager
                teamId={teamToEdit.id}
                onRosterChange={handleRosterChange}
                leagueId={teamToEdit?.league?.id || division?.league_id}
                showToast={showToast}
                mode={isDelegateView ? "delegate" : "manager"}
                requiresDelegateApproval={editedTeamChangesRequireApproval}
                onDelegateRequestSubmitted={onDelegateRequestSubmitted}
              />
            </TabContent>
          )}
        </Modal>

        {teamFromUrl && (
          <TeamDetailModal
            isOpen
            onClose={handleCloseDetail}
            team={teamFromUrl}
            division={teamFromUrlDivision}
            initialView={initialView}
            canReviewDelegateRequests={!isDelegateView}
            onDelegateRequestsUpdated={(result) => handleRequestReviewed(result, teamFromUrl.id)}
          />
        )}

        <Modal
          isOpen={isGlobalRequestsOpen}
          onClose={() => setIsGlobalRequestsOpen(false)}
          title="Todas las solicitudes de la division"
          width="960px"
          bodyPadding="0"
        >
          <div style={{ height: "70vh", overflow: "hidden", display: "flex", flexDirection: "column" }}>
            <LigaDelegateRequestsTab
              requests={globalRequests}
              loading={loadingGlobalRequests}
              onReview={handleGlobalRequestReview}
              onRefresh={loadGlobalRequests}
              canReview={!isDelegateView}
              title=""
              subtitle="Revisa todas las solicitudes de todos los equipos de la division al mismo tiempo."
            />
          </div>
        </Modal>

        <ActiveDelegateInvitationsModal
          isOpen={isInvitationsModalOpen}
          onClose={handleCloseInvitations}
          invitations={delegateInvitations}
          teams={equipos}
          loading={loadingInvitations}
          error={invitationsError}
          onInvitationUpdated={handleInvitationUpdated}
          showBasicInvitationFooter={showBasicInvitationFooter}
          basicInvitationTeamsCount={basicInvitationFooterCount}
          generatingBasicInvitations={generatingBasicInvitations}
          onGenerateBasicInvitations={handleGenerateBasicInvitations}
          onDismissBasicInvitationFooter={() =>
            setBulkInvitationPromptDismissed(true)
          }
        />

        <TeamTransferModal
          isOpen={isTransferModalOpen}
          onClose={() => setIsTransferModalOpen(false)}
          team={teamToTransfer}
          divisiones={divisiones}
          currentDivision={division}
          onConfirm={handleTransferSubmit}
        />

        <ConfirmModal
          isOpen={isDeleteModalOpen}
          onClose={() => setIsDeleteModalOpen(false)}
          onConfirm={handleConfirmDelete}
          title="Eliminar Equipo"
          message="Deseas eliminar este equipo?"
        />

      </StyledContentContainer>
    </>
  );
};

const StyledContentContainer = styled(ContentContainer)`
  && {
    padding-top: 0 !important;
    margin-top: 0 !important;
  }
`;

const MainContainer = styled.div`
  width: 100%;
  max-width: ${(props) => props.$maxWidth || "1400px"};
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  margin-top: 10px;
  position: relative;

  @media (min-width: 768px) {
    margin-top: 12px;
  }
`;

const StatsStrip = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  width: 100%;
  margin-bottom: 8px;

  @media (max-width: 480px) {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-self: center;
    max-width: 350px;
  }
`;

const CompactStat = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 28px;
  padding: 4px 10px;
  border: 1px solid color-mix(in srgb, ${({ $active, $tone, theme }) =>
    $active ? $tone : theme.text} ${({ $active }) => $active ? "40%" : "13%"}, transparent);
  border-radius: 999px;
  background: ${({ $active, $tone, theme }) =>
    $active ? `color-mix(in srgb, ${$tone} 7%, ${theme.bgtotal})` : theme.bgtotal};
  color: ${({ theme }) => theme.text};
  font: inherit;
  cursor: pointer;

  @media (hover: hover) {
    &:hover:not(:disabled) {
      border-color: ${({ $tone }) => $tone};
    }
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 2px solid ${v.colorPrincipal};
    outline-offset: 2px;
  }

  &:disabled {
    cursor: wait;
  }

  @media (pointer: coarse) {
    min-height: 44px;
  }
`;

const StatValue = styled.strong`
  flex-shrink: 0;
  min-inline-size: 1ch;
  color: ${({ $tone, theme }) => $tone
    ? `color-mix(in srgb, ${$tone} 55%, ${theme.text})`
    : theme.text};
  font-size: 0.75rem;
  line-height: 1;
  font-variant-numeric: tabular-nums;
`;

const StatNumberSkeleton = () => (
  <Skeleton as="span" width="2ch" height="0.85em" radius="4px" />
);

const StatLabel = styled.span`
  font-size: 0.75rem;
  line-height: 1.2;
  opacity: 0.78;
`;

const TeamGridContainer = styled(Card)`
  padding-top: 8px;
`;

const RequestBanner = styled.div`
  margin-bottom: 18px;
  padding: 10px 16px;
  border-radius: 12px;
  background: linear-gradient(135deg, rgba(255, 184, 0, 0.16), rgba(255, 184, 0, 0.06));
  border: 1px solid rgba(255, 184, 0, 0.28);
  color: ${({ theme }) => theme.text};
  font-size: 0.92rem;
  line-height: 1.5;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
`;

const BtnReviewSlim = styled.button`
  background-color: rgba(255, 184, 0, 0.15);
  color: #ffb800;
  border: 1px solid rgba(255, 184, 0, 0.3);
  padding: 6px 14px;
  border-radius: 8px;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
  white-space: nowrap;

  &:hover {
    background-color: rgba(255, 184, 0, 0.25);
    border-color: rgba(255, 184, 0, 0.5);
  }

  &:active {
    transform: scale(0.97);
  }
`;

const Grid = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 25px;
  width: 100%;
  position: relative;

  &[data-team-grid-animating] > [data-team-card] {
    will-change: transform, opacity;
  }

  &[data-team-grid-animating] .team-card-continuous-motion {
    animation-play-state: paused !important;
  }
`;

const AnimatedTeamCard = styled(motion.div)`
  width: 250px;
  max-width: 100%;
  flex-shrink: 0;
  display: flex;
`;

const popCreatedTeam = keyframes`
  0% { opacity: 0; transform: scale(0.94); }
  62% { opacity: 1; transform: scale(1.025); }
  100% { opacity: 1; transform: scale(1); }
`;

const TeamCardEntrance = styled.div`
  display: flex;
  width: 100%;

  ${({ $isNew }) => $isNew && css`
    animation: ${popCreatedTeam} ${NEW_TEAM_POP_DURATION_MS}ms
      cubic-bezier(0.22, 1, 0.36, 1) ${NEW_TEAM_POP_DELAY_MS}ms backwards;
  `}

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const TeamFormContent = styled(TabContent)`
  animation: ${({ $animate }) => !$animate && "none"};
`;

const TabsWrapper = styled.div`
  width: 100%;
  display: flex;
  flex-direction: column;
  margin-bottom: 20px;
`;

/* ===== Delegate full-width layout ===== */

const DelegateFullView = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0;
`;

const DelegateSurface = styled.div`
  width: 100%;
  min-width: 0;
  padding: 24px;
  border-radius: 16px;
  background: ${({ theme }) => theme.bgcards};
  color: ${({ theme }) => theme.text};

  @media (max-width: 640px) {
    padding: 18px;
  }
`;


const DelegatePageSkeleton = styled.div`
  display: flex;
  flex-direction: column;
  gap: 20px;
`;

const DelegateSkeletonHeader = styled.div`
  height: 52px;
  border-radius: 12px;
  width: 260px;
  background: ${({ theme }) => theme.bg4};
  opacity: 0.5;
`;

const DelegateSkeletonBody = styled.div`
  height: 420px;
  border-radius: 16px;
  background: ${({ theme }) => theme.bgtotal};
  border: 1px solid ${({ theme }) => theme.bg4};
  opacity: 0.6;
`;

