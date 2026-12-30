"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import styled from "styled-components";
import {
  RiCalendarEventLine,
  RiCloseLine,
  RiCompass3Line,
  RiEqualizerLine,
  RiFolderLine,
  RiGroupLine,
  RiPlayList2Line,
  RiSearchLine,
  RiSettings3Line,
  RiShakeHandsLine,
  RiShieldUserLine,
  RiStarLine,
  RiTrophyLine,
  RiUserLine,
} from "react-icons/ri";
import { GiWhistle } from "react-icons/gi";
import { v } from "../../styles/variables";
import { useAuthStore } from "../../store/AuthStore.jsx";
import { useDivisionStore } from "../../store/DivisionStore.jsx";
import { useSearchHighlightStore } from "../../store/SearchHighlightStore.jsx";
import { prefetchTeamDetailTarget } from "../../services/teamDetailCache.js";
import {
  preloadTeamDetailPlayersView,
  preloadTeamDetailStatsView,
} from "../organismos/TeamDetailModal.jsx";
import { useNavigationProgress } from "../app/NavigationProgress.jsx";
import { usePanelSearchData } from "../../hooks/usePanelSearchData.js";
import {
  buildPanelSearchCatalog,
  detectPanelContext,
  searchPanelCatalog,
} from "../../lib/search/panelSearch.js";

const EMPTY_SEARCH_CONTEXT = Object.freeze({});

const RESULT_ICONS = Object.freeze({
  section: RiCompass3Line,
  setting: RiSettings3Line,
  "view-action": RiEqualizerLine,
  division: RiFolderLine,
  category: RiFolderLine,
  tournament: RiTrophyLine,
  jornada: RiCalendarEventLine,
  team: RiGroupLine,
  match: RiPlayList2Line,
  player: RiUserLine,
  scorer: RiStarLine,
  referee: GiWhistle,
  sponsor: RiShakeHandsLine,
  manager: RiShieldUserLine,
});

const normalizePath = (href) => String(href || "").split(/[?#]/, 1)[0] || "/";

export function PanelSearch({ searchContext = EMPTY_SEARCH_CONTEXT }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const role = useAuthStore((state) => state.profile?.role ?? null);
  const { startNavigation } = useNavigationProgress();
  const { data, loading, ensureLoaded } = usePanelSearchData();

  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [openState, setOpenState] = useState({ open: false, pathname });
  const [activeIndex, setActiveIndex] = useState(0);

  const isOpen = openState.open && openState.pathname === pathname;

  const setOpen = useCallback(
    (nextOpen) => {
      setOpenState({ open: Boolean(nextOpen), pathname });
      if (nextOpen) {
        setActiveIndex(0);
      }
    },
    [pathname],
  );

  const context = useMemo(
    () =>
      detectPanelContext({
        pathname,
        role,
        searchContext,
      }),
    [pathname, role, searchContext],
  );

  const catalog = useMemo(
    () =>
      buildPanelSearchCatalog({
        context,
        role,
        data,
        searchContext,
      }),
    [context, data, role, searchContext],
  );

  const results = useMemo(
    () => searchPanelCatalog(catalog, query, context, { limit: 10 }),
    [catalog, context, query],
  );

  const clampedActiveIndex =
    results.length > 0 ? Math.min(activeIndex, results.length - 1) : -1;

  // Global Ctrl/⌘ + K shortcut
  useEffect(() => {
    const handleGlobalKeyDown = (event) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== "k"
      ) {
        return;
      }

      event.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
      setOpen(true);
      void ensureLoaded();
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [ensureLoaded, setOpen]);

  // Close popover when clicking outside
  useEffect(() => {
    if (!isOpen) return undefined;

    const handlePointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        setOpenState({ open: false, pathname });
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isOpen, pathname]);

  const handleSelect = useCallback(
    (item) => {
      if (!item) return;

      setOpenState({ open: false, pathname });
      setQuery("");
      setActiveIndex(0);
      inputRef.current?.blur();

      if (typeof item.onSelect === "function") {
        item.onSelect();
        return;
      }

      if (item.kind === "match" && item.matchId) {
        useSearchHighlightStore.getState().highlightMatch({
          matchId: item.matchId,
          jornadaId: item.jornadaId,
        });
      }

      if (item.kind === "player" && item.playerId) {
        const targetView = item.targetView || "";
        useSearchHighlightStore.getState().highlightPlayer({
          playerId: item.playerId,
          teamId: item.teamId,
          targetView,
        });
        if (targetView === "stats") {
          preloadTeamDetailStatsView();
        } else if (targetView === "players") {
          preloadTeamDetailPlayersView();
        } else {
          preloadTeamDetailStatsView();
          preloadTeamDetailPlayersView();
        }
        prefetchTeamDetailTarget({
          teamId: item.teamId,
          divisionId: item.divisionId,
          targetView,
        });
      }

      if (item.divisionId) {
        const divisionStore = useDivisionStore.getState();
        const match = (divisionStore.divisiones || []).find(
          (division) => String(division.id) === String(item.divisionId),
        );
        if (match && String(divisionStore.selectedDivision?.id) !== String(match.id)) {
          divisionStore.setDivision(match);
        }
      }

      if (item.ligaTab && pathname.startsWith("/liga") && typeof searchContext.onSelectLigaTab === "function") {
        searchContext.onSelectLigaTab(item.ligaTab);
        return;
      }

      if (!item.href) return;

      if (item.sameModule && typeof searchContext.onNavigate === "function") {
        searchContext.onNavigate(item.href);
        return;
      }

      const targetPath = normalizePath(item.href);
      if (targetPath !== normalizePath(pathname)) {
        startNavigation({
          doneLabel: `${item.title} abierta`,
          kind: "view",
          label: `Abriendo ${item.title}`,
          targetPath,
        });
      }

      router.push(item.href);
    },
    [pathname, router, searchContext, setActiveIndex, startNavigation],
  );

  const handleKeyDown = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!isOpen) {
        setOpen(true);
        void ensureLoaded();
        return;
      }
      if (results.length > 0) {
        setActiveIndex((current) => (current + 1) % results.length);
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) {
        setOpen(true);
        void ensureLoaded();
        return;
      }
      if (results.length > 0) {
        setActiveIndex((current) => (current - 1 + results.length) % results.length);
      }
      return;
    }

    if (event.key === "Enter" && isOpen && clampedActiveIndex >= 0) {
      event.preventDefault();
      handleSelect(results[clampedActiveIndex]);
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      if (query) {
        setQuery("");
        setActiveIndex(0);
      } else {
        setOpen(false);
        inputRef.current?.blur();
      }
    }
  };

  const activeDescendantId =
    isOpen && clampedActiveIndex >= 0 && results[clampedActiveIndex]
      ? `${listId}-opt-${clampedActiveIndex}`
      : undefined;

  return (
    <SearchRoot ref={rootRef}>
      <SearchBox role="search" aria-label="Búsqueda global del panel">
        <RiSearchLine aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={isOpen ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={activeDescendantId}
          aria-label={context.placeholder}
          aria-keyshortcuts="Control+K Meta+K"
          placeholder={context.placeholder}
          value={query}
          onFocus={() => {
            setOpen(true);
            void ensureLoaded();
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
            if (!isOpen) setOpen(true);
            void ensureLoaded();
          }}
          onKeyDown={handleKeyDown}
        />
        {query ? (
          <ClearButton
            type="button"
            aria-label="Limpiar búsqueda"
            onClick={() => {
              setQuery("");
              setActiveIndex(0);
              inputRef.current?.focus();
            }}
          >
            <RiCloseLine aria-hidden="true" />
          </ClearButton>
        ) : (
          <kbd aria-hidden="true">Ctrl / ⌘ K</kbd>
        )}
      </SearchBox>

      {isOpen && (
        <ResultsPopover>
          <ResultsHeading>
            <span>{query.trim() ? "Resultados" : "Accesos rápidos"}</span>
            {loading && <LoadingHint>Actualizando…</LoadingHint>}
          </ResultsHeading>

          {results.length > 0 ? (
            <ResultsList id={listId} role="listbox" aria-label="Resultados de búsqueda">
              {results.map((item, index) => {
                const Icon = RESULT_ICONS[item.kind] || RiSearchLine;
                const isActive = index === clampedActiveIndex;
                return (
                  <ResultOption
                    key={item.id}
                    id={`${listId}-opt-${index}`}
                    role="option"
                    aria-selected={isActive}
                    $active={isActive}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      handleSelect(item);
                    }}
                  >
                    <OptionIcon $kind={item.kind} aria-hidden="true">
                      <Icon />
                    </OptionIcon>
                    <OptionBody>
                      <OptionTitle>{item.title}</OptionTitle>
                      {item.subtitle && <OptionSubtitle>{item.subtitle}</OptionSubtitle>}
                    </OptionBody>
                    {item.badge && <OptionBadge>{item.badge}</OptionBadge>}
                  </ResultOption>
                );
              })}
            </ResultsList>
          ) : (
            <EmptyResults>
              {loading
                ? "Buscando en tu liga…"
                : `Sin resultados para “${query.trim()}”.`}
            </EmptyResults>
          )}

          <PopoverFooter aria-hidden="true">
            <span>↑↓ navegar</span>
            <span>↵ abrir</span>
            <span>Esc cerrar</span>
          </PopoverFooter>
        </ResultsPopover>
      )}
    </SearchRoot>
  );
}

const SearchRoot = styled.div`
  position: relative;
  width: 100%;
  min-width: 0;

  @container (max-width: 46.25rem) {
    width: min(100%, 540px);
    justify-self: end;
  }
`;

const SearchBox = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  min-height: 34px;
  padding-inline: 10px;
  border: 1px solid color-mix(in srgb, ${({ theme }) => theme.text} 14%, transparent);
  border-radius: 8px;
  background: ${({ theme }) => theme.bg3};
  color: ${({ theme }) => theme.text};

  > svg {
    flex-shrink: 0;
    width: 16px;
    height: 16px;
    opacity: 0.72;
  }

  input {
    width: 100%;
    min-width: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 0.8125rem;

    &::placeholder {
      color: inherit;
      opacity: 0.72;
    }

    &::-webkit-search-cancel-button {
      display: none;
    }

    &:focus {
      outline: none;
    }
  }

  &:focus-within {
    outline: 2px solid ${v.colorPrincipal};
    outline-offset: 2px;
  }

  kbd {
    flex-shrink: 0;
    padding: 2px 5px;
    border-radius: 4px;
    background: color-mix(in srgb, currentColor 7%, transparent);
    font: inherit;
    font-size: 0.6875rem;
    white-space: nowrap;
  }

  @container (max-width: 46.25rem) {
    kbd {
      display: none;
    }
  }

  @media (pointer: coarse) {
    min-height: 44px;

    input {
      font-size: 1rem;
    }

    kbd {
      display: none;
    }
  }
`;

const ClearButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  opacity: 0.68;
  cursor: pointer;

  svg {
    width: 15px;
    height: 15px;
  }

  &:hover {
    opacity: 1;
    background: color-mix(in srgb, currentColor 10%, transparent);
  }

  &:focus-visible {
    outline: 2px solid ${v.colorPrincipal};
    outline-offset: 1px;
  }
`;

const ResultsPopover = styled.div`
  position: absolute;
  top: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
  width: min(640px, calc(100vw - 24px));
  max-height: min(420px, 65dvh);
  display: flex;
  flex-direction: column;
  z-index: 300;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, ${({ theme }) => theme.text} 14%, transparent);
  border-radius: 12px;
  background: ${({ theme }) => theme.bgcards || theme.bg3};
  color: ${({ theme }) => theme.text};
  box-shadow:
    0 12px 32px rgba(0, 0, 0, 0.18),
    0 2px 6px rgba(0, 0, 0, 0.08);

  @container (max-width: 46.25rem) {
    left: auto;
    right: 0;
    transform: none;
    width: min(540px, calc(100vw - 24px));
  }
`;

const ResultsHeading = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px 6px;
  border-bottom: 1px solid color-mix(in srgb, ${({ theme }) => theme.text} 8%, transparent);
  font-size: 0.6875rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  opacity: 0.68;
`;

const LoadingHint = styled.span`
  font-weight: 500;
  text-transform: none;
  letter-spacing: 0;
`;

const ResultsList = styled.ul`
  margin: 0;
  padding: 6px;
  list-style: none;
  overflow-y: auto;
  flex: 1 1 auto;
`;

const ResultOption = styled.li`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  cursor: pointer;
  background: ${({ $active }) =>
    $active ? `color-mix(in srgb, ${v.colorPrincipal} 14%, transparent)` : "transparent"};
  transition: background-color 120ms ease;
`;

const OptionIcon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  background: color-mix(in srgb, ${({ theme }) => theme.text} 7%, transparent);
  color: ${({ theme }) => theme.text};

  svg {
    width: 15px;
    height: 15px;
    opacity: 0.85;
  }
`;

const OptionBody = styled.div`
  min-width: 0;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 1px;
`;

const OptionTitle = styled.span`
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const OptionSubtitle = styled.span`
  font-size: 0.72rem;
  line-height: 1.25;
  opacity: 0.68;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const OptionBadge = styled.span`
  flex-shrink: 0;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, ${({ theme }) => theme.text} 12%, transparent);
  font-size: 0.6875rem;
  font-weight: 600;
  opacity: 0.72;
  white-space: nowrap;
`;

const EmptyResults = styled.div`
  padding: 20px 14px;
  text-align: center;
  font-size: 0.8125rem;
  opacity: 0.7;
`;

const PopoverFooter = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 12px;
  border-top: 1px solid color-mix(in srgb, ${({ theme }) => theme.text} 8%, transparent);
  font-size: 0.6875rem;
  opacity: 0.62;

  @media (pointer: coarse) {
    display: none;
  }
`;
