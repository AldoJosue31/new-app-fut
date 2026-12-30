"use client";

import React, { useCallback } from "react";
import { TorneosTemplate } from "../components/template/TorneosTemplate";
import { useTorneosLogic } from "../hooks/pages/useTorneosLogic"; 
import { useDivisionNavigationCompletion } from "../hooks/useDivisionNavigationCompletion";
import { invalidateHomeDashboardCache } from "../hooks/pages/useHomeDashboard";

export function Torneos({
  jornadaId,
  navigate,
  pathname,
  routeDivisionId,
  state: sidebarState,
  setState: setSidebarState,
  tab,
  tournamentOrTab,
  view,
}) {
  const { state, actions, formData } = useTorneosLogic({
    routeDivisionId,
  });
  const targetDivisionId = routeDivisionId || state.divisionId;
  const isDivisionContentReady =
    !state.isLoadingData &&
    state.hasResolvedDivision &&
    Boolean(targetDivisionId) &&
    String(state.divisionId || "") === String(targetDivisionId);

  useDivisionNavigationCompletion({
    divisionId: targetDivisionId,
    isReady: isDivisionContentReady,
  });

  const handleRefreshStandings = useCallback(
    () => actions.refreshData({ silent: true }),
    [actions],
  );
  const handleTournamentReset = useCallback(() => {
    invalidateHomeDashboardCache();
    return actions.refreshData({ silent: false });
  }, [actions]);

  return (
    <TorneosTemplate
        state={sidebarState}
        setState={setSidebarState}
        jornadaId={jornadaId}
        navigate={navigate}
        pathname={pathname}
        routeDivisionId={routeDivisionId}
        tab={tab}
        tournamentOrTab={tournamentOrTab}
        view={view}

        loading={state.loading}
        isLoadingData={state.isLoadingData}
        currentDivisionId={state.divisionId}
        divisionName={state.divisionName}
        activeTournament={state.activeTournament}
        standings={state.standings}
        partidos={state.partidos}
        
        // <-- NUEVO: Pasamos la data de la liga a la plantilla
        leagueData={state.leagueData} 
        
        allTeams={state.allTeams}
        participatingIds={state.participatingIds}
        
        form={formData.form}
        reglas={formData.reglas}
        minPlayers={formData.minPlayers}
        
        onChange={actions.handleChange}
        onSubmit={actions.handleSubmit}
        setReglas={actions.setReglas}
        onApplyParticipants={actions.applyParticipants}
        refreshStandings={handleRefreshStandings}
        onTournamentReset={handleTournamentReset}
        onResetSetupDraft={actions.resetDraftToLeagueRules}
    />
  );
}
