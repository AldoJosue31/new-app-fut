import React, { memo } from "react";
import styled, { keyframes, css } from "styled-components";
import {
  RiCheckboxCircleLine,
  RiCloseCircleLine,
  RiQrCodeLine,
  RiVerifiedBadgeFill,
} from "react-icons/ri";
import {
  LuCircleUserRound,
  LuPencil,
  LuPhone,
  LuRefreshCw,
  LuTrash2,
  LuTrophy,
  LuUsers,
} from "react-icons/lu";
import { v } from "../../../styles/variables";
import { normalizeHexColor, readableAccent } from "../../../utils/leagueColors.js";
import { Skeleton } from "../../atomos/Skeleton";
import { DynamicTeamLogo } from "./DynamicTeamLogo";

const fadeIn = keyframes`
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
`;

const statusBadgeCycle = keyframes`
  0%, 44% { opacity: 0; transform: translateY(-5px) scale(0.95); }
  50%, 94% { opacity: 1; transform: translateY(0) scale(1); }
  100% { opacity: 0; transform: translateY(-5px) scale(0.95); }
`;

const tournamentBadgeCycle = keyframes`
  0%, 44% { opacity: 1; transform: translateY(0) scale(1); }
  50%, 94% { opacity: 0; transform: translateY(-5px) scale(0.95); }
  100% { opacity: 1; transform: translateY(0) scale(1); }
`;

const clockHandCycle = keyframes`
  0%, 10% { transform: translateX(-50%) rotate(30deg); }
  20%, 30% { transform: translateX(-50%) rotate(90deg); }
  40%, 50% { transform: translateX(-50%) rotate(180deg); }
  60%, 70% { transform: translateX(-50%) rotate(270deg); }
  80%, 90% { transform: translateX(-50%) rotate(360deg); }
  100% { transform: translateX(-50%) rotate(390deg); }
`;

const capacityTrackReveal = keyframes`
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
`;

const capacityFillReveal = keyframes`
  from { transform: scaleX(0); }
`;

function TeamCardComponent({
  team,
  availablePlayerSlots = null,
  onEdit,
  onDelete,
  onTransfer,
  onView,
  onViewPlayers,
  onPreloadPlayers,
  onInviteDelegate,
  isParticipating,
  animateEntrance = true,
  hasPendingDelegateInvitation = false,
  showTransferAction = true,
  showDeleteAction = true,
  showInviteAction = false,
  requestStatusMode = "manager",
}) {
  const isActive = team.status === "Activo";
  const playerCount = team.playerCount ?? 0;
  const playerCapacity = availablePlayerSlots === null ? null : playerCount + availablePlayerSlots;
  const capacityUsed = playerCapacity > 0 ? playerCount / playerCapacity : 0;
  const fillRatio = availablePlayerSlots === 0 ? 1 : Math.min(Math.max(capacityUsed, 0), 1);
  const capacityTone = availablePlayerSlots === 0 ? "full" : playerCount === 0 ? "empty" : "used";
  const playerUnitLabel = playerCapacity === null && playerCount === 1 ? "jugador" : "jugadores";
  const playerBarAriaLabel = `Ver plantilla de ${team.name}: ${playerCount}${
    playerCapacity === null ? "" : ` de ${playerCapacity}`
  } ${playerUnitLabel}`;
  const playerBarTitle =
    playerCapacity === null
      ? `Ver plantilla de ${team.name}`
      : `Ver plantilla · ${availablePlayerSlots} lugares disponibles para toda la liga`;
  const teamColor = normalizeHexColor(team.color) || "#344656";
  const phone = team.contact_phone?.trim().replace(/^(\d{3})(\d{3})(\d{4})$/, "$1 $2 $3");
  const requestSummary = team?.delegateRequestSummary || null;
  const isLinkedDelegate = Boolean(team?.delegateAssignment?.delegate_profile_id);
  const delegateLabel = team?.delegate_name || "Sin delegado";
  const requestBadges = [];

  if (requestSummary?.pendingCount > 0) {
    requestBadges.push({
      key: "pending",
      tone: "warning",
      label:
        requestStatusMode === "delegate"
          ? `${requestSummary.pendingCount} en revision`
          : `${requestSummary.pendingCount} pendiente${
              requestSummary.pendingCount === 1 ? "" : "s"
            }`,
    });
  }

  if (requestStatusMode === "delegate" && requestSummary?.latestReviewedStatus === "applied") {
    requestBadges.push({
      key: "approved",
      tone: "success",
      label: "Ultimo cambio aprobado",
      title: requestSummary.latestReviewNotes || undefined,
    });
  }

  if (requestStatusMode === "delegate" && requestSummary?.latestReviewedStatus === "rejected") {
    requestBadges.push({
      key: "rejected",
      tone: "danger",
      label: "Ultimo cambio rechazado",
      title: requestSummary.latestReviewNotes || undefined,
    });
  }

  return (
    <CardContainer
      $animateEntrance={animateEntrance}
      style={{ "--team-color": readableAccent(teamColor, "#ffffff") }}
      onClick={() => onView(team)}
    >
      <div className="card-top">
        <div className="toolbar">
          <ActionButtons>
            <button type="button"
              aria-label={`Editar ${team.name}`}
              className="btn-edit"
              onClick={(event) => {
                event.stopPropagation();
                onEdit(team);
              }}
              title="Editar"
            >
              <LuPencil />
            </button>

            {showInviteAction && (
              <button type="button"
                aria-label={`Invitar delegado a ${team.name}`}
                className="btn-invite"
                onClick={(event) => {
                  event.stopPropagation();
                  onInviteDelegate?.(team);
                }}
                title="Invitar delegado"
              >
                <RiQrCodeLine />
              </button>
            )}

            {showTransferAction && (
              <button type="button"
                aria-label={`Transferir ${team.name}`}
                className="btn-transfer"
                onClick={(event) => {
                  event.stopPropagation();
                  onTransfer(team);
                }}
                title="Transferir"
              >
                <LuRefreshCw />
              </button>
            )}

            {showDeleteAction && (
              <button type="button"
                aria-label={`Eliminar ${team.name}`}
                className="btn-delete"
                onClick={(event) => {
                  event.stopPropagation();
                  onDelete(team.id);
                }}
                title="Eliminar"
              >
                <LuTrash2 />
              </button>
            )}
          </ActionButtons>

          <BadgeStack>
            <StatusBadge
              className="team-card-continuous-motion"
              $visible={!isParticipating}
              $alternates={isParticipating}
              $isActive={isActive}
            >
              {isActive ? <RiCheckboxCircleLine size={11} /> : <RiCloseCircleLine size={11} />}
              <span>{team.status}</span>
            </StatusBadge>

            {isParticipating && (
              <TournamentBadge
                className="team-card-continuous-motion"
                $visible
                $alternates
              >
                <LuTrophy size={13} />
                <span>En Torneo</span>
              </TournamentBadge>
            )}
          </BadgeStack>
        </div>

        <LogoWrapper>
          {team.logo_url ? (
            <img src={team.logo_url} alt={team.name} />
          ) : (
            <DynamicTeamLogo name={team.name} color={teamColor} size="85px" />
          )}
        </LogoWrapper>
      </div>

      <div className="card-body">
        <h3>
          <button
            type="button"
            aria-label={`Ver ${team.name}`}
            onClick={(event) => {
              event.stopPropagation();
              onView(team);
            }}
          >
            {team.name}
          </button>
        </h3>
        <DelegateInfoRow title={delegateLabel} $hasDelegate={Boolean(team.delegate_name)}>
          <LuCircleUserRound aria-hidden="true" strokeWidth={2.4} />
          <span>{delegateLabel}</span>
          {isLinkedDelegate ? (
            <DelegateVerifiedIcon role="img" aria-label="Delegado vinculado" />
          ) : hasPendingDelegateInvitation && (
            <PendingInviteClock
              className="team-card-continuous-motion"
              role="img"
              title="Invitación de registro pendiente"
              aria-label="Invitación de registro pendiente"
            >
              <span className="clock-hand" />
            </PendingInviteClock>
          )}
        </DelegateInfoRow>
        <InfoRow title={phone || undefined} $muted={!phone}>
          <LuPhone aria-label={phone ? "Teléfono" : undefined} aria-hidden={!phone} />
          <span>{phone || "Sin teléfono"}</span>
        </InfoRow>
        {requestBadges.length > 0 && (
          <RequestBadgeRow>
            {requestBadges.map((badge) => (
              <RequestBadge key={badge.key} $tone={badge.tone} title={badge.title}>
                <span>{badge.label}</span>
              </RequestBadge>
            ))}
          </RequestBadgeRow>
        )}
      </div>
      <PlayerBar
        type="button"
        $tone={playerCapacity === null ? null : capacityTone}
        aria-label={playerBarAriaLabel}
        title={playerBarTitle}
        onPointerEnter={() => onPreloadPlayers?.(team)}
        onFocus={() => onPreloadPlayers?.(team)}
        onPointerDown={() => onPreloadPlayers?.(team)}
        onClick={(event) => {
          event.stopPropagation();
          if (onViewPlayers) {
            onViewPlayers(team);
          } else {
            onView?.(team);
          }
        }}
      >
        <PlayerTotal>
          <LuUsers aria-hidden="true" />
          <span>
            <strong>{playerCount}</strong>
            {playerCapacity === null ? null : ` / ${playerCapacity}`}
            {" "}
            {playerCapacity === null && playerCount === 1 ? "Jugador" : "Jugadores"}
          </span>
        </PlayerTotal>
        {playerCapacity !== null && (
          <>
            {availablePlayerSlots === 0 && <CapacityCaption>Liga sin cupo</CapacityCaption>}
            <CapacityTrack aria-hidden="true">
              <CapacityFill style={{ "--capacity-ratio": fillRatio }} />
            </CapacityTrack>
          </>
        )}
      </PlayerBar>
    </CardContainer>
  );
}

export const TeamCard = memo(TeamCardComponent);

export const TeamCardSkeleton = () => (
  <SkeletonContainer aria-hidden="true">
    <div className="header-sk">
      <Skeleton width="100%" height="100%" radius="0" />
      <div className="logo-sk">
        <Skeleton type="circle" width="85px" height="85px" />
      </div>
    </div>
    <div className="body-sk">
      <Skeleton width="70%" height="20px" />
      <div className="delegate-sk">
        <Skeleton type="circle" width="14px" height="14px" />
        <Skeleton width="52%" height="14px" />
      </div>
      <Skeleton width="62%" height="12px" />
    </div>
    <div className="footer-sk">
      <Skeleton width="38%" height="13px" />
    </div>
  </SkeletonContainer>
);

const CardContainer = styled.div`
  --team-card-title-color: #fff;
  --team-card-info: #c4ced8;
  --team-card-icon: #9aa8b8;
  --team-card-footer: #1b2631;
  --team-card-footer-border: rgba(255, 255, 255, 0.12);
  --team-card-footer-text: #a1afbf;
  --team-card-footer-icon: #bdc9d6;
  --team-card-verified: #45c7ff;
  --team-card-verified-glow: rgba(20, 153, 255, 0.55);
  --team-card-action: rgba(255, 255, 255, 0.92);
  --team-card-action-bg: rgba(255, 255, 255, 0.14);
  --team-card-action-border: rgba(255, 255, 255, 0.2);
  --team-card-request-success: #69df99;
  --team-card-request-danger: #ff9288;
  --team-card-request-warning: #ffc46b;
  --team-card-clock: #f5a623;
  --team-card-title-shadow: 0 1px 4px rgba(0, 0, 0, 0.32);
  --team-card-capacity-empty: #ff9898;
  --team-card-capacity-used: #ffca53;
  --team-card-capacity-full: #59d9ac;
  width: 100%;
  min-height: 260px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  overflow: hidden;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.19);
  color: var(--team-card-title-color);
  background-color: var(--team-color);
  background-origin: border-box;
  background-image:
    linear-gradient(transparent 40px, #0c141b 175px),
    linear-gradient(115deg, rgba(0, 0, 0, 0.1) 10%, rgba(0, 0, 0, 0.5) 85%);

  ${({ theme }) => theme.bodyRgba === "255, 255, 255" && css`
    --team-card-title-color: #172639;
    --team-card-info: #465568;
    --team-card-icon: #52657a;
    --team-card-footer: #edf3fb;
    --team-card-footer-border: #d8e1ec;
    --team-card-footer-text: #465568;
    --team-card-footer-icon: #52657a;
    --team-card-verified: #0075c8;
    --team-card-verified-glow: rgba(0, 117, 200, 0.26);
    --team-card-action: #26374a;
    --team-card-action-bg: rgba(255, 255, 255, 0.7);
    --team-card-action-border: rgba(38, 55, 74, 0.2);
    --team-card-request-success: #12643b;
    --team-card-request-danger: #9c3025;
    --team-card-request-warning: #80500a;
    --team-card-clock: #966006;
    --team-card-title-shadow: none;
    --team-card-capacity-empty: #b8404b;
    --team-card-capacity-used: #80530b;
    --team-card-capacity-full: #147459;
    border-color: #d8e1ec;
    background-color: ${theme.bgcards};
    background-image: linear-gradient(
      165deg,
      color-mix(in srgb, var(--team-color) 34%, ${theme.bgcards}),
      ${theme.bgcards} 175px
    );
  `}

  cursor: pointer;
  transition: transform 0.2s, box-shadow 0.2s;
  ${({ $animateEntrance }) =>
    $animateEntrance &&
    css`
      animation: ${fadeIn} 0.5s ease-out;
    `}

  @media (hover: hover) {
    &:hover {
      transform: translateY(-4px);
      box-shadow: 0 10px 20px rgba(0, 0, 0, 0.18);
    }
  }

  button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }

  .card-top {
    padding: 10px 10px 0;
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
  }

  .card-body {
    padding: 11px 12px 10px;
    text-align: center;
    flex: 1;
  }

  h3 {
    margin: 0 0 8px;
    font-size: 1.125rem;
    font-weight: 700;
    line-height: 24px;
    text-shadow: var(--team-card-title-shadow);

    button {
      display: block;
      width: 100%;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-shadow: inherit;
      overflow-wrap: anywhere;
      cursor: pointer;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    &, &:hover {
      animation: none;
      transition: none;
      transform: none;
    }
  }
`;

const InfoRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--team-card-info);
  font-size: 0.8125rem;
  line-height: 16px;

  & + & {
    margin-top: 6px;
  }

  svg {
    flex: none;
    font-size: 14px;
  }

  svg:first-child {
    color: var(--team-card-icon);
  }

  > span:first-of-type {
    opacity: ${({ $muted }) => ($muted ? 0.83 : 1)};
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

const DelegateInfoRow = styled(InfoRow)`
  font-weight: ${({ $hasDelegate }) => ($hasDelegate ? 600 : 400)};

  svg {
    display: block;
    width: 16px;
    height: 16px;
  }
`;

const DelegateVerifiedIcon = styled(RiVerifiedBadgeFill)`
  color: var(--team-card-verified);
  filter: drop-shadow(0 0 3px var(--team-card-verified-glow));
`;

const PlayerBar = styled.button`
  --capacity-accent: ${({ $tone }) =>
    $tone ? `var(--team-card-capacity-${$tone})` : "var(--team-card-title-color)"};
  appearance: none;
  width: 100%;
  margin: 0;
  border: 0;
  border-top: 1px solid var(--team-card-footer-border);
  font: inherit;
  text-align: center;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 32px;
  position: relative;
  padding: ${({ $tone }) => ($tone ? "4px 8px 7px" : "0 8px")};
  background: var(--team-card-footer);
  font-size: 0.8125rem;
  color: var(--team-card-footer-text);
  transition:
    background-color 160ms ease,
    color 160ms ease,
    border-color 160ms ease;

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--capacity-accent) 11%, var(--team-card-footer));
      border-top-color: color-mix(in srgb, var(--capacity-accent) 30%, var(--team-card-footer-border));
      color: var(--team-card-title-color);
    }
  }

  &:active > div {
    transform: scale(0.98);
  }

  &&:focus-visible {
    outline: 2px solid var(--capacity-accent);
    outline-offset: -2px;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;

    &:active > div {
      transform: none;
    }
  }
`;

const PlayerTotal = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  transition: transform 140ms cubic-bezier(0.22, 1, 0.36, 1);

  svg {
    font-size: 14px;
    color: var(--capacity-accent, var(--team-card-footer-icon));
  }

  strong {
    color: var(--capacity-accent);
    font-variant-numeric: tabular-nums;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;

const CapacityCaption = styled.span`
  font-size: 10px;
  line-height: 12px;
`;

const CapacityTrack = styled.span`
  position: absolute;
  inset: auto 0 0;
  height: 4px;
  overflow: hidden;
  pointer-events: none;

  &::before {
    content: "";
    position: absolute;
    inset: 0;
    background: var(--team-card-footer-border);
    transform-origin: left center;
    animation: ${capacityTrackReveal} 320ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  @media (prefers-reduced-motion: reduce) {
    &::before {
      animation: none;
    }
  }
`;

const CapacityFill = styled.span`
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  background: var(--capacity-accent);
  transform-origin: left center;
  transform: scaleX(var(--capacity-ratio, 0));
  animation: ${capacityFillReveal} 520ms cubic-bezier(0.22, 1, 0.36, 1);
  transition:
    transform 380ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 180ms ease;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
    transition: none;
  }
`;

const RequestBadgeRow = styled.div`
  margin-top: 12px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
`;

const RequestBadge = styled.div`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 6px 10px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  border: 1px solid transparent;
  background: ${({ $tone }) => {
    if ($tone === "success") return "rgba(39, 174, 96, 0.14)";
    if ($tone === "danger") return "rgba(192, 57, 43, 0.14)";
    return "rgba(243, 156, 18, 0.14)";
  }};
  color: ${({ $tone }) => {
    if ($tone === "success") return "var(--team-card-request-success)";
    if ($tone === "danger") return "var(--team-card-request-danger)";
    return "var(--team-card-request-warning)";
  }};
  border-color: ${({ $tone }) => {
    if ($tone === "success") return "rgba(39, 174, 96, 0.28)";
    if ($tone === "danger") return "rgba(192, 57, 43, 0.28)";
    return "rgba(243, 156, 18, 0.28)";
  }};
`;

const LogoWrapper = styled.div`
  width: 85px;
  height: 85px;
  margin: 12px auto 0;
  filter: drop-shadow(0 0 9px color-mix(in srgb, var(--team-color) 75%, white));

  @media (hover: hover) and (prefers-reduced-motion: no-preference) {
    transition: transform 0.3s;

    ${CardContainer}:hover & {
      transform: scale(1.06);
    }
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    background-color: transparent;
    border: none;
  }
`;

const ActionButtons = styled.div`
  display: flex;
  gap: 7px;

  button {
    width: 28px;
    height: 28px;
    padding: 0;
    border-radius: 50%;
    border: 1px solid var(--team-card-action-border);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    font-size: 14px;
    color: var(--team-card-action);
    background: var(--team-card-action-bg);
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.18);
    transition: background 0.2s;
  }

  .btn-edit:hover {
    background: ${({ theme }) => theme.primary || v.colorPrincipal};
  }

  .btn-invite:hover {
    background: #1cb0f6;
  }

  .btn-delete:hover {
    background: #ff4757;
  }

  .btn-transfer:hover {
    background: #f39c12;
  }
`;

const BadgeStack = styled.div`
  display: grid;
  grid-template-areas: "stack";
  align-items: center;
  justify-items: end;

  > * {
    grid-area: stack;
  }
`;

const sharedBadgeStyles = css`
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 27px;
  padding: 4px 9px;
  border-radius: 20px;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  color: white;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
  border: 1px solid rgba(255, 255, 255, 0.15);
  transition:
    opacity 0.6s cubic-bezier(0.4, 0, 0.2, 1),
    transform 0.6s cubic-bezier(0.4, 0, 0.2, 1);
  opacity: ${({ $visible }) => ($visible ? 1 : 0)};
  transform: ${({ $visible }) =>
    $visible ? "translateY(0) scale(1)" : "translateY(-5px) scale(0.95)"};
  visibility: ${({ $visible, $alternates }) =>
    $visible || $alternates ? "visible" : "hidden"};
  pointer-events: ${({ $visible }) => ($visible ? "auto" : "none")};

  svg {
    flex-shrink: 0;
  }
`;

const StatusBadge = styled.div`
  ${sharedBadgeStyles}
  background: ${({ $isActive }) => ($isActive ? "#157347" : "#c0392b")};
  ${({ $alternates }) =>
    $alternates &&
    css`
      animation: ${statusBadgeCycle} 5s linear infinite;
    `}

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const SkeletonContainer = styled.div`
  width: 250px;
  max-width: 100%;
  height: 260px;
  background-color: ${({ theme }) => theme.bgtotal};
  border: 1px solid ${({ theme }) => theme.bg4};
  border-radius: 16px;
  overflow: hidden;

  .header-sk {
    height: 110px;
    position: relative;
  }

  .logo-sk {
    position: absolute;
    bottom: -25px;
    left: 50%;
    transform: translateX(-50%);
    border: 4px solid ${({ theme }) => theme.bgtotal};
    border-radius: 50%;
  }

  .body-sk {
    padding: 38px 15px 12px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }

  .footer-sk {
    display: grid;
    place-items: center;
    height: 32px;
    border-top: 1px solid ${({ theme }) => theme.bg4};
  }

  .delegate-sk {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
  }
`;

const PendingInviteClock = styled.span`
  position: relative;
  width: 1em;
  height: 1em;
  flex: 0 0 1em;
  box-sizing: border-box;
  color: var(--team-card-clock);
  border: 1.4px solid currentColor;
  border-radius: 50%;

  &::after {
    content: "";
    position: absolute;
    top: 50%;
    left: 50%;
    width: 2.5px;
    height: 2.5px;
    background: currentColor;
    border-radius: 50%;
    transform: translate(-50%, -50%);
  }

  .clock-hand {
    position: absolute;
    bottom: 50%;
    left: 50%;
    width: 1.4px;
    height: 0.32em;
    background: currentColor;
    border-radius: 999px;
    transform: translateX(-50%) rotate(30deg);
    transform-origin: 50% 100%;
    animation: ${clockHandCycle} 4s cubic-bezier(0.22, 1, 0.36, 1) infinite;
  }

  @media (prefers-reduced-motion: reduce) {
    .clock-hand {
      animation: none;
      opacity: 1;
      transform: translateX(-50%) rotate(30deg);
    }
  }
`;

const TournamentBadge = styled.div`
  ${sharedBadgeStyles}
  background: linear-gradient(115deg, #f2a80b, #cf6504);
  border-color: rgba(255, 222, 148, 0.5);
  color: #211304;
  ${({ $alternates }) =>
    $alternates &&
    css`
      animation: ${tournamentBadgeCycle} 5s linear infinite;
    `}

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;
