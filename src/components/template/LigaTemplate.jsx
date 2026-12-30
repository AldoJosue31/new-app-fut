import React, { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import styled from "styled-components";
import {
  RiBookLine,
  RiBuilding2Line,
  RiSettings4Line,
  RiShakeHandsLine,
} from "react-icons/ri";
import { GiWhistle } from "react-icons/gi";
import { ContentContainer } from "../atomos/ContentContainer";
import { PageHeader } from "../moleculas/PageHeader";
import { SegmentedViewSelector } from "../moleculas/TabsNavigation";
import { EmptyState } from "../organismos/EmptyState";
import { Skeleton } from "../atomos/Skeleton";
import { LigaConfigTab } from "../organismos/tabs/liga/LigaConfigTab";
import { LigaDivisionsTab } from "../organismos/tabs/liga/LigaDivisionsTab";
import { LigaRefereesTab } from "../organismos/tabs/liga/LigaRefereesTab";
import { LigaRulesTab } from "../organismos/tabs/liga/LigaRulesTab";

const importSponsorsTab = () =>
  import("../organismos/tabs/liga/LigaSponsorsTab").then((module) => ({
    default: module.LigaSponsorsTab,
  }));

const LigaSponsorsTab = lazy(importSponsorsTab);

const preloadLigaTab = (tabId) => {
  if (tabId === "sponsors") {
    void importSponsorsTab().catch(() => {});
  }
};

const leagueTabs = [
  { id: "general", label: "Configuración", mobileLabel: "Config.", icon: <RiSettings4Line /> },
  { id: "rules", label: "Plantilla Reglas", mobileLabel: "Reglas", icon: <RiBookLine /> },
  { id: "divisions", label: "Divisiones", icon: <RiBuilding2Line /> },
  { id: "referees", label: "Árbitros", icon: <GiWhistle /> },
  { id: "sponsors", label: "Patrocinadores", mobileLabel: "Sponsors", icon: <RiShakeHandsLine /> },
];

function getLeagueTab(pathname, routeTab) {
  try {
    const tab = pathname ? decodeURIComponent(pathname.split("/")[2] ?? "") : routeTab;
    return leagueTabs.some(({ id }) => id === tab) ? tab : "general";
  } catch {
    return "general";
  }
}

export function LigaTemplate({
  routeTab,
  loading,
  leagueData,
  referees = [],
  onUpdateLeague,
  onAddCategory,
  onEditCategory,
  onDeleteCategory,
  onAddDivision,
  onEditDivision,
  onDeleteDivision,
  onAddReferee,
  onEditReferee,
  onDeleteReferee,
  state,
  setState,
}) {
  const pathname = usePathname();
  const routeActiveTab = getLeagueTab(pathname, routeTab);
  const [optimisticTab, setOptimisticTab] = useState(null);
  const activeTab =
    optimisticTab && optimisticTab.sourcePathname === pathname
      ? optimisticTab.tabId
      : routeActiveTab;
  const [hasVisitedSponsors, setHasVisitedSponsors] = useState(
    () => activeTab === "sponsors",
  );

  useEffect(() => {
    const syncFromHistory = () => {
      const nextTab = getLeagueTab(window.location.pathname, routeTab);
      setOptimisticTab({ sourcePathname: pathname, tabId: nextTab });
      if (nextTab === "sponsors") {
        setHasVisitedSponsors(true);
      }
    };

    window.addEventListener("popstate", syncFromHistory);
    return () => window.removeEventListener("popstate", syncFromHistory);
  }, [pathname, routeTab]);

  const handleTabChange = useCallback(
    (newTabId) => {
      if (newTabId === activeTab && newTabId === getLeagueTab(window.location.pathname, routeTab)) {
        return;
      }
      if (activeTab === "sponsors" || newTabId === "sponsors") {
        setHasVisitedSponsors(true);
      }
      setOptimisticTab({ sourcePathname: pathname, tabId: newTabId });
      window.history.pushState(null, "", `/liga/${newTabId}`);
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    },
    [activeTab, pathname, routeTab],
  );

  if (!loading && !leagueData) {
    return (
      <ContentContainer>
        <EmptyState
          title="Liga no encontrada"
          description="No pudimos cargar la información de tu liga. Intenta recargar la página."
        />
      </ContentContainer>
    );
  }

  return (
    <>
      <PageHeader
        title="Mi Liga"
        marginBottom="0"
        state={state}
        setState={setState}
        searchContext={{
          view: `liga-${activeTab}`,
          ligaTab: activeTab,
          leagueData,
          referees,
          onSelectLigaTab: handleTabChange,
        }}
        tabs={
          <SegmentedViewSelector
            tabs={leagueTabs}
            activeTab={activeTab}
            setActiveTab={handleTabChange}
            onTabPreload={preloadLigaTab}
            ariaLabel="Vistas de la liga"
          />
        }
      />

      <StyledContentContainer>
        <ContentGrid>
          <LigaConfigTab
            active={activeTab === "general"}
            data={leagueData}
            onUpdate={onUpdateLeague}
            loading={loading}
          />

          <LigaRulesTab
            active={activeTab === "rules"}
            data={leagueData}
            onUpdate={onUpdateLeague}
            loading={loading}
          />

          {activeTab === "divisions" && (
            <LigaDivisionsTab
              onAddCategory={onAddCategory}
              onEditCategory={onEditCategory}
              onDeleteCategory={onDeleteCategory}
              onAddDivision={onAddDivision}
              onEditDivision={onEditDivision}
              onDeleteDivision={onDeleteDivision}
              loading={loading}
            />
          )}

          {activeTab === "referees" && (
            <LigaRefereesTab
              referees={referees}
              onAdd={onAddReferee}
              onEdit={onEditReferee}
              onDelete={onDeleteReferee}
              loading={loading}
            />
          )}

          {(hasVisitedSponsors || activeTab === "sponsors") && leagueData && (
            <Suspense
              fallback={
                activeTab === "sponsors" ? (
                  <Skeleton width="100%" height="420px" radius="14px" />
                ) : null
              }
            >
              <LigaSponsorsTab
                key={leagueData.id}
                active={activeTab === "sponsors"}
                league={leagueData}
              />
            </Suspense>
          )}
        </ContentGrid>
      </StyledContentContainer>
    </>
  );
}

const StyledContentContainer = styled(ContentContainer)`
  && {
    padding-top: 0 !important;
    margin-top: 0 !important;
  }
`;

const ContentGrid = styled.div`
  display: flex;
  justify-content: center;
  width: 100%;
  gap: 20px;
  margin-top: 20px;
`;
