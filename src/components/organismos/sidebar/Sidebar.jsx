import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import styled from "styled-components";
import { Icon } from "@iconify/react";
import { useAuthStore } from "../../../store/AuthStore";
import { useDivisionStore } from "../../../store/DivisionStore";
import { useEquiposStore } from "../../../store/EquiposStore";
import { prefetchDivisionWorkspace } from "../../../services/divisionWorkspace.js";
import { prefetchLeagueCapacity } from "../../../services/leagueCapacity.js";
import { prefetchLigaData } from "../../../hooks/pages/useLigaLogic.js";
import { preloadTournamentTabs } from "../../template/TorneosTemplate.jsx";
import { v } from "../../../styles/variables";
import { Device } from "../../../styles/breakpoints";
import { BrandLogo } from "../../atomos/BrandLogo.jsx";
import { ToggleTema } from "../ToggleTema";
import { DivisionSelector } from "../../moleculas/DivisionSelector";
import { ConfirmModal } from "../ConfirmModal";
import { ROLES } from "../../../utils/constants";
import { useNavigationProgress } from "../../app/NavigationProgress";
import { APP_NAME } from "../../../lib/brand.js";
import { buildSettingsPath, ROUTES, SETTINGS_TABS } from "../../../lib/navigation/routes.js";
import { CompactAccountMenu } from "./CompactAccountMenu";

const SIDEBAR_LAYER = 200;
export const SIDEBAR_OPEN_WIDTH = 236;
export const SIDEBAR_COLLAPSED_WIDTH = 88;
const SIDEBAR_TOGGLE_SIZE = 44;
const SIDEBAR_DURATION = "200ms";
export const sidebarTransition = `${SIDEBAR_DURATION} cubic-bezier(0.23, 1, 0.32, 1)`;

const ManagerLinksArray = [
  { label: "Partidos", icon: "mdi:soccer-field", to: "/partidos" },
  { label: "Torneos", icon: "ph:trophy-fill", to: "/torneos" },
  { label: "Equipos", icon: "fluent:people-team-24-filled", to: "/equipos" },
  { label: "Mi Liga", icon: "material-symbols:leaderboard", to: "/liga" },
];

const AccountLinks = [
  { label: "Mi cuenta", icon: "material-symbols:account-circle-outline", tab: SETTINGS_TABS.ACCOUNT },
];

const SettingsLinks = [
  { label: "Configuración", icon: "material-symbols:settings-outline", tab: SETTINGS_TABS.PREFERENCES },
];

const DelegateLinksArray = [
  { label: "Mis Equipos", icon: "fluent:people-team-24-filled", to: "/equipos" },
];

const AdminLinksArray = [
  { label: "Gestion Managers", icon: "eos-icons:admin-outlined", to: "/admin/managers" },
];

export function Sidebar({ state, setState, currentPath = "/" }) {
  const user = useAuthStore((authState) => authState.user);
  const profile = useAuthStore((authState) => authState.profile);
  const cerrarSesion = useAuthStore((authState) => authState.cerrarSesion);
  const authLoadingAction = useAuthStore((authState) => authState.authLoadingAction);
  const selectedDivision = useDivisionStore(
    (divisionState) => divisionState.selectedDivision
  );
  const { startNavigation } = useNavigationProgress();
  const settingsTab = useSearchParams().get("tab") === SETTINGS_TABS.ACCOUNT
    ? SETTINGS_TABS.ACCOUNT
    : SETTINGS_TABS.PREFERENCES;
  const accountName = profile?.full_name?.trim();
  const accountInitial = accountName?.match(/\p{L}\p{M}*/u)?.[0].toUpperCase();
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const isAdmin = profile?.role === ROLES.ADMIN;
  const isDelegate = profile?.role === ROLES.DELEGATE;
  const isManager = profile?.role === ROLES.MANAGER;
  const hasResolvedRole = isAdmin || isDelegate || isManager;
  const showAccount = isManager || isDelegate;
  const showLogout = state && hasResolvedRole;
  const logoutPending = authLoadingAction || isLoggingOut;
  const sidebarHomePath = isDelegate
    ? "/equipos"
    : isAdmin || isManager
      ? "/dashboard"
      : currentPath;

  useEffect(() => {
    if (!isManager || (!selectedDivision?.league_id && !user?.id)) return;
    void prefetchLeagueCapacity({
      userId: user?.id ?? null,
      leagueId: selectedDivision?.league_id ?? null,
      divisionId: selectedDivision?.id ?? null,
    });
  }, [isManager, selectedDivision?.id, selectedDivision?.league_id, user?.id]);

  const openLogoutModal = () => {
    if (logoutPending) return;

    setLogoutError("");
    setShowLogoutModal(true);
  };

  const handleLogout = async () => {
    if (logoutPending) return;

    setLogoutError("");
    setIsLoggingOut(true);
    setState(false);

    try {
      await cerrarSesion();
      window.location.replace("/login");
    } catch (error) {
      setIsLoggingOut(false);
      console.error("Error al cerrar sesión:", error);
      setLogoutError("No se pudo cerrar la sesión. Revisa tu conexión e inténtalo de nuevo.");
    }
  };

  const getManagerLinkTo = (to) => {
    if (to === "/torneos" && selectedDivision?.id) {
      return `/division/${selectedDivision.id}/torneos`;
    }

    if (to === "/equipos" && selectedDivision?.id) {
      return `/division/${selectedDivision.id}/equipos`;
    }

    return to;
  };

  const isTorneosRoute = /^\/(?:division\/\d+\/)?torneos(?:\/|$)/.test(currentPath);
  const isEquiposRoute = /^\/(?:division\/\d+\/)?equipos(?:\/|$)/.test(currentPath);
  const getManagerLinkClass = (label, isActive) =>
    `Links${
      isActive ||
      (label === "Torneos" && isTorneosRoute) ||
      (label === "Equipos" && isEquiposRoute)
        ? " active"
        : ""
    }`;

  const handleNavigationStart = (event, { destination, label }) => {
    setState(false);

    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const destinationPath = String(destination).split(/[?#]/, 1)[0] || "/";
    const normalizedCurrentPath =
      currentPath.length > 1 ? currentPath.replace(/\/+$/, "") : currentPath;
    const normalizedDestinationPath =
      destinationPath.length > 1
        ? destinationPath.replace(/\/+$/, "")
        : destinationPath;

    if (normalizedCurrentPath === normalizedDestinationPath) return;

    startNavigation({
      doneLabel: `${label} abierta`,
      kind: "view",
      label: `Abriendo ${label}`,
      targetPath: destinationPath,
    });
  };

  const renderLinks = (
    links,
    getClassName = (_label, { isActive }) => `Links${isActive ? " active" : ""}`,
    getTo = (to) => to
  ) =>
    links.map(({ icon, label, to, tab }) => {
      const destination = tab ? buildSettingsPath(tab) : getTo(to);
      const isAccount = tab === SETTINGS_TABS.ACCOUNT;
      const isActive = tab
        ? currentPath === ROUTES.CONFIGURATION && settingsTab === tab
        : currentPath === destination || currentPath.startsWith(`${destination}/`);
      const className = getClassName(label, { isActive });
      const onNavigate = (event) => handleNavigationStart(event, { destination, label });
      const handlePrewarm =
        isManager && to === "/equipos"
          ? () => {
              void prefetchLeagueCapacity({
                userId: user?.id ?? null,
                leagueId: selectedDivision?.league_id ?? null,
                divisionId: selectedDivision?.id ?? null,
              });
              if (selectedDivision?.id) {
                void useEquiposStore.getState().fetchEquipos(selectedDivision.id);
              }
            }
          : isManager && to === "/torneos"
            ? () => {
                if (selectedDivision?.id) {
                  void prefetchDivisionWorkspace(selectedDivision.id).catch(() => {});
                }
                preloadTournamentTabs();
              }
            : isManager && to === "/liga"
              ? () => {
                  if (user?.id) {
                    void prefetchLigaData(user.id);
                  }
                }
              : undefined;
      const content = (
        <span className="content">
          {isAccount && accountInitial ? (
            <AccountInitial aria-hidden="true">{accountInitial}</AccountInitial>
          ) : (
            <Icon aria-hidden="true" className="Linkicon" icon={icon} />
          )}
          {isAccount ? (
            <span className="link-label account-details">
              <span>{label}</span>
              {accountName && <span className="account-name">{accountName}</span>}
            </span>
          ) : (
            <span className="link-label">{label}</span>
          )}
        </span>
      );

      return (
        <div className="LinkContainer" key={label}>
          {isAccount && !state ? (
            <CompactAccountMenu
              className={className}
              destination={destination}
              isActive={isActive}
              onNavigate={onNavigate}
              onLogout={openLogoutModal}
              logoutPending={logoutPending}
            >
              {content}
            </CompactAccountMenu>
          ) : (
            <Link
              href={destination}
              className={className}
              aria-current={isActive ? "page" : undefined}
              aria-label={label}
              title={isAccount ? accountName : undefined}
              onClick={onNavigate}
              onPointerEnter={handlePrewarm}
              onFocus={handlePrewarm}
            >
              {content}
            </Link>
          )}
        </div>
      );
    });

  return (
    <Main $isOpen={state}>
      <Overlay $isOpen={state} aria-hidden="true" onClick={() => setState(false)} />
      <button
        type="button"
        className="Sidebarbutton"
        onClick={() => setState((isOpen) => !isOpen)}
        aria-controls="app-sidebar"
        aria-expanded={state}
        aria-label={state ? "Cerrar menú" : "Abrir menú"}
        title={state ? "Cerrar menú" : "Abrir menú"}
      >
        <v.iconoflechaderecha aria-hidden="true" />
      </button>

      <Container id="app-sidebar" data-open={state}>
        <div className="sidebar-content" data-center-navigation={isManager}>
          <div className="Logocontent">
            <Link
              href={sidebarHomePath}
              className="logo-link"
              aria-label={APP_NAME}
              onClick={(event) =>
                handleNavigationStart(event, {
                  destination: sidebarHomePath,
                  label: "Panel",
                })
              }
            >
              <BrandLogo alt="" variant="mark" className="logo-mark" />
              <BrandLogo alt="" variant="horizontal" className="logo-wordmark" />
            </Link>
          </div>

          {isAdmin ? (
            <>
              <MenuLabel>Administracion</MenuLabel>
              {renderLinks(AdminLinksArray)}
            </>
          ) : isDelegate ? (
            <>
              <MenuLabel>Delegado</MenuLabel>
              {renderLinks(DelegateLinksArray)}
            </>
          ) : isManager ? (
            <nav className="manager-navigation" aria-label="Navegación principal">
              {renderLinks(
                ManagerLinksArray,
                (label, { isActive }) => getManagerLinkClass(label, isActive),
                getManagerLinkTo
              )}
            </nav>
          ) : null}
        </div>

        <div className="sidebar-utilities">
          {hasResolvedRole && <Divider />}
          <div className="theme-toggle-row">
            <ToggleTema />
          </div>

          {isManager && (
            <>
              <Divider />
              <div role="group" aria-label="División actual">
                <DivisionSelector isOpen={state} currentPath={currentPath} />
              </div>
            </>
          )}

          {showAccount && <div className="sidebar-settings">{renderLinks(SettingsLinks)}</div>}
        </div>

        {(showAccount || showLogout) && (
          <div className="account-panel">
            <div className="account-controls" data-combined={showAccount && showLogout}>
              {showAccount && renderLinks(AccountLinks)}
              {showLogout && (
                <button
                  type="button"
                  className="Links logoutButton"
                  aria-label="Cerrar sesión"
                  title="Cerrar sesión"
                  disabled={logoutPending}
                  onClick={openLogoutModal}
                >
                  <span className="content">
                    <Icon aria-hidden="true" className="Linkicon" icon="material-symbols:logout-rounded" />
                    <span className="link-label">Cerrar sesión</span>
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </Container>

      <ConfirmModal
        isOpen={showLogoutModal}
        onClose={() => !logoutPending && setShowLogoutModal(false)}
        onConfirm={handleLogout}
        title="Cerrar sesión"
        message="¿Estás seguro de que deseas salir?"
        subMessage="Tendrás que iniciar sesión nuevamente para acceder."
        confirmText="Salir"
        confirmColor={v.rojo}
        confirmDisabled={logoutPending}
        loading={isLoggingOut}
        loadingMessage="Cerrando sesión..."
      >
        {logoutError && <LogoutError role="alert">{logoutError}</LogoutError>}
      </ConfirmModal>
    </Main>
  );
}

const Main = styled.div`
  .Sidebarbutton {
    display: none;
    position: absolute;
    top: 72px;
    left: 100%;
    width: ${SIDEBAR_TOGGLE_SIZE}px;
    height: ${SIDEBAR_TOGGLE_SIZE}px;
    border-radius: 50%;
    background: ${({ theme }) => theme.bgcards};
    border: 1px solid ${({ theme }) => theme.bg5};
    box-shadow: 0 8px 22px rgba(4, 31, 48, 0.18);
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transform: translateX(-50%);
    transition: background-color 150ms ease, border-color 150ms ease, transform 120ms ease-out;
    z-index: ${SIDEBAR_LAYER + 1};
    color: ${({ theme }) => theme.primary};
    padding: 0;

    svg {
      font-size: 1.45rem;
      transform: rotate(${({ $isOpen }) => ($isOpen ? "180deg" : "0deg")});
      transition: transform ${sidebarTransition};
    }

    &:hover {
      background: ${({ theme }) => theme.bg6};
      border-color: ${({ theme }) => theme.primary};
      box-shadow: 0 10px 24px rgba(4, 31, 48, 0.24);
    }

    &:active {
      transform: translateX(-50%) scale(0.97);
    }

    &:focus-visible {
      outline: 3px solid ${({ theme }) => theme.primary};
      outline-offset: 3px;
    }
  }

  @media ${Device.tablet} {
    position: fixed;
    inset: 0 auto 0 0;
    width: ${({ $isOpen }) => ($isOpen ? SIDEBAR_OPEN_WIDTH : SIDEBAR_COLLAPSED_WIDTH)}px;
    z-index: ${SIDEBAR_LAYER};
    transition: width ${sidebarTransition};

    .Sidebarbutton {
      display: flex;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;

    .Sidebarbutton,
    .Sidebarbutton svg {
      transition: none;
    }
  }
`;

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  touch-action: none;
  background: rgba(0, 0, 0, 0.5);
  z-index: ${SIDEBAR_LAYER - 1};
  opacity: ${({ $isOpen }) => ($isOpen ? 1 : 0)};
  visibility: ${({ $isOpen }) => ($isOpen ? "visible" : "hidden")};
  pointer-events: ${({ $isOpen }) => ($isOpen ? "auto" : "none")};
  transition: opacity 160ms ease-out, visibility 0s linear ${({ $isOpen }) => ($isOpen ? "0s" : "160ms")};

  @media ${Device.tablet} {
    display: none;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;

const Container = styled.div`
  --sidebar-surface: ${({ theme }) => theme.bgNav || theme.bgtotal};
  --sidebar-top-surface: color-mix(in srgb, ${({ theme }) => theme.bg3 || "#fff"} 34%, var(--sidebar-surface));
  --sidebar-bottom-surface: color-mix(in srgb, ${({ theme }) => theme.bgtotal || "#fff"} 72%, var(--sidebar-surface));
  background-color: var(--sidebar-surface);
  background-image: linear-gradient(
    180deg,
    var(--sidebar-top-surface) 0%,
    var(--sidebar-surface) 42%,
    var(--sidebar-bottom-surface) 100%
  );
  color: ${(props) => props.theme.text};
  position: fixed;
  top: 0;
  left: 0;
  z-index: ${SIDEBAR_LAYER};
  height: 100%;
  width: ${SIDEBAR_OPEN_WIDTH}px;
  transform: translateX(-100%);
  visibility: hidden;
  pointer-events: none;
  transition: transform ${sidebarTransition}, visibility 0s linear ${SIDEBAR_DURATION};
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  overflow-x: hidden;
  scroll-padding-block-end: calc(68px + env(safe-area-inset-bottom, 0px));
  border-right: 2px solid ${({ theme }) => theme.color2};

  @supports (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)) {
    background-color: transparent;
    background-image: linear-gradient(
      180deg,
      color-mix(in srgb, var(--sidebar-top-surface) 76%, transparent) 0%,
      color-mix(in srgb, var(--sidebar-surface) 76%, transparent) 42%,
      color-mix(in srgb, var(--sidebar-bottom-surface) 76%, transparent) 100%
    );
    -webkit-backdrop-filter: blur(14px);
    backdrop-filter: blur(14px);
  }

  .sidebar-content {
    flex: none;

    &[data-center-navigation="true"] {
      display: flex;
      flex: 1 0 auto;
      flex-direction: column;
    }
  }

  .sidebar-utilities {
    flex: none;
    margin-block-start: auto;
  }

  .theme-toggle-row {
    display: flex;
    justify-content: center;
    width: 100%;
  }

  &[data-open="true"] {
    transform: translateX(0);
    visibility: visible;
    pointer-events: auto;
    transition-delay: 0s;
    box-shadow: ${({ theme }) => theme.boxshadowGray};
  }

  &::-webkit-scrollbar {
    width: 6px;
    border-radius: 10px;
  }

  &::-webkit-scrollbar-thumb {
    background-color: ${(props) => props.theme.colorScroll};
    border-radius: 10px;
  }

  @media not all and ${Device.tablet} {
    height: 100dvh;
    overscroll-behavior-y: contain;
  }

  @media ${Device.tablet} {
    position: absolute;
    width: 100%;

    &[data-open] {
      transform: none;
      visibility: visible;
      pointer-events: auto;
      transition: none;
      box-shadow: none;
    }
  }

  .Logocontent {
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 108px;
    padding: 18px 16px 30px;
    box-sizing: border-box;

    .logo-link {
      display: grid;
      align-items: center;
      text-decoration: none;
      color: inherit;
      width: 100%;
      min-width: 0;
      border-radius: 12px;

      &:focus-visible {
        outline: 3px solid ${({ theme }) => theme.primary};
        outline-offset: 4px;
      }
    }

    img {
      grid-area: 1 / 1;
      object-fit: contain;
      filter: drop-shadow(0 5px 8px rgba(4, 31, 48, 0.16));
      transition: opacity 140ms ease-out;
    }

    .logo-mark {
      width: 48px;
      height: 48px;
      margin-inline-start: 3px;
    }

    .logo-wordmark {
      width: min(100%, 166px);
      height: 54px;
      object-position: left center;
      opacity: 0;
    }
  }

  &[data-open="true"] .logo-mark {
    opacity: 0;
  }

  &[data-open="true"] .logo-wordmark {
    opacity: 1;
  }

  .LinkContainer {
    margin: 9px 10px 9px 8px;
    position: relative;
    text-transform: uppercase;
    font-weight: 700;
  }

  .Links {
    border-radius: 12px;
    display: flex;
    align-items: center;
    text-decoration: none;
    width: 100%;
    color: ${(props) => props.theme.text};
    height: 60px;
    position: relative;
    cursor: pointer;

    .content {
      display: flex;
      width: 100%;
      align-items: center;
      gap: 20px;
      padding-inline: 17px 12px;

      .Linkicon {
        display: flex;
        flex: none;
        font-size: 33px;
      }
    }

    &:hover {
      background: ${(props) => props.theme.bgAlpha};
    }

    &.active {
      background: ${(props) => props.theme.bg6};
      border: 2px solid ${(props) => props.theme.bg5};
      color: ${(props) => props.theme.color1};
      font-weight: 600;
    }
  }

  .link-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    opacity: 0;
    transition: opacity 140ms ease-out;
  }

  &[data-open="true"] .link-label {
    opacity: 1;
  }

  .manager-navigation {
    margin-block: auto;

    .LinkContainer + .LinkContainer {
      margin-block-start: 20px;
    }

    .Linkicon {
      width: 1em;
      height: 1em;
    }
  }

  &[data-open="false"] .manager-navigation {
    .LinkContainer {
      margin-inline: 9px;
    }

    .content {
      justify-content: center;
      gap: 0;
      padding-inline: 0;
    }

    .link-label {
      display: none;
    }
  }

  :is(.sidebar-settings, .account-panel) .Links .content {
    gap: 14px;
    padding-inline-end: 6px;
  }

  .account-details > span {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .account-name {
    margin-block-start: 2px;
    color: ${({ theme }) => theme.text};
    font-size: 0.75rem;
    font-weight: 500;
    line-height: 1.25;
    text-transform: none;
  }

  .account-panel {
    position: sticky;
    bottom: 0;
    z-index: 1;
    flex: none;
    padding: 4px 10px max(4px, env(safe-area-inset-bottom, 0px)) 8px;
    background-color: var(--sidebar-bottom-surface);
    @supports (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)) {
      background-color: color-mix(in srgb, var(--sidebar-bottom-surface) 76%, transparent);
    }
    -webkit-backdrop-filter: inherit;
    backdrop-filter: inherit;

    .LinkContainer {
      min-width: 0;
      margin: 0;
    }

    .account-controls {
      border: 1px solid ${({ theme }) => theme.color2};
      border-radius: 12px;
    }

    .account-menu-trigger {
      border: 0;
      background: transparent;
      font: inherit;
      text-align: start;
      padding: 0;

      &:hover,
      &[aria-expanded="true"],
      &.active {
        background: ${({ theme }) => theme.bg6};
      }

      &:focus-visible {
        outline: 2px solid ${({ theme }) => theme.primary};
        outline-offset: -2px;
      }
    }

    .logoutButton {
      border: 0;
      background: transparent;
      color: ${v.rojo};
      font: inherit;
      padding: 0;

      .Linkicon {
        font-size: 28px;
      }

      &:hover:not(:disabled) {
        background: ${({ theme }) => theme.bgAlpha};
      }

      &:focus-visible {
        outline: 2px solid ${({ theme }) => theme.primary};
        outline-offset: -2px;
      }

      &:disabled {
        opacity: 0.65;
        cursor: wait;
      }
    }

    .account-controls[data-combined="true"] {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 44px;
      align-items: center;
      gap: 4px;
      padding-inline-end: 4px;

      .logoutButton {
        height: 44px;

        .content {
          justify-content: center;
          padding: 0;
        }

        .link-label {
          display: none;
        }
      }
    }
  }

  @media not all and ${Device.tablet} {
    width: min(${SIDEBAR_OPEN_WIDTH}px, calc(100vw - 48px));
    scroll-padding-block-end: calc(clamp(56px, 8dvh, 68px) + env(safe-area-inset-bottom, 0px));

    .Logocontent {
      min-height: 0;
      padding: max(clamp(10px, 1.8dvh, 18px), env(safe-area-inset-top, 0px)) 16px clamp(6px, 1.2dvh, 14px);

      .logo-mark {
        width: clamp(34px, 5dvh, 44px);
        height: clamp(34px, 5dvh, 44px);
      }

      .logo-wordmark {
        width: min(100%, 152px);
        height: clamp(32px, 5dvh, 44px);
      }
    }

    .LinkContainer {
      margin: clamp(3px, 0.7dvh, 7px) 10px clamp(3px, 0.7dvh, 7px) 8px;
    }

    .Links {
      height: clamp(44px, 6.4dvh, 52px);

      .content {
        gap: clamp(12px, 3vw, 16px);
        padding-inline: 14px 12px;

        .Linkicon {
          font-size: clamp(22px, 3.4dvh, 28px);
        }
      }
    }

    .link-label {
      font-size: clamp(0.84rem, 1.65dvh, 0.94rem);
    }

    .manager-navigation {
      .LinkContainer + .LinkContainer {
        margin-block-start: clamp(4px, 1.1dvh, 12px);
      }
    }

    .theme-toggle-row {
      .toggle {
        width: clamp(40px, 5.6dvh, 44px);
        height: clamp(40px, 5.6dvh, 44px);
        margin-top: 0;
      }

      .icon svg {
        width: clamp(24px, 3.6dvh, 28px);
        height: clamp(24px, 3.6dvh, 28px);
      }

      .w-8 {
        width: clamp(24px, 3.6dvh, 28px);
      }
    }

    :is(.sidebar-settings, .account-panel) .Links .content {
      gap: 12px;
      padding-inline: 12px 6px;
    }

    .account-panel {
      padding: 4px 10px max(6px, env(safe-area-inset-bottom, 0px)) 8px;

      .Links {
        height: clamp(48px, 7dvh, 56px);
      }

      .account-name {
        margin-block-start: 1px;
        font-size: clamp(0.7rem, 1.2dvh, 0.75rem);
        line-height: 1.2;
      }

      .account-controls[data-combined="true"] {
        grid-template-columns: minmax(0, 1fr) 44px;

        .logoutButton {
          height: clamp(40px, 6dvh, 44px);

          .Linkicon {
            font-size: clamp(22px, 3.4dvh, 26px);
          }
        }
      }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;

    .Logocontent img,
    .link-label {
      transition: none;
    }
  }
`;

const AccountInitial = styled.span`
  display: grid;
  flex: 0 0 33px;
  width: 33px;
  height: 33px;
  place-items: center;
  border: 1px solid ${({ theme }) => theme.bg5};
  border-radius: 50%;
  background: ${({ theme }) => theme.bg6};
  color: ${({ theme }) => theme.text};
  font-size: 1rem;
  font-weight: 700;

  @media not all and ${Device.tablet} {
    flex-basis: clamp(28px, 4.2dvh, 33px);
    width: clamp(28px, 4.2dvh, 33px);
    height: clamp(28px, 4.2dvh, 33px);
    font-size: clamp(0.85rem, 1.55dvh, 1rem);
  }
`;

const Divider = styled.div`
  height: 1px;
  width: 100%;
  background: ${(props) => props.theme.bg4};
  margin: ${() => v.lgSpacing} 0;

  @media not all and ${Device.tablet} {
    margin: clamp(5px, 1.1dvh, 12px) 0;
  }
`;

const MenuLabel = styled.span`
  display: block;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  color: ${({ theme }) => theme.text};
  opacity: 0.5;
  margin: 10px 0 5px 20px;

  @media ${Device.tablet} {
    display: none;
  }
`;

const LogoutError = styled.p`
  margin: 0;
  color: ${v.rojo};
  font-size: 0.85rem;
  font-weight: 600;
`;
