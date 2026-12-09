import React, { useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styled from "styled-components";
import {
  RiAddLine, RiArrowRightUpLine, RiCloseLine, RiDraggable, RiSearchLine, RiSubtractLine, RiTeamLine,
} from "react-icons/ri";
import { TeamLogo } from "../../../teamDetailModal/TeamLogo";
import { TEAM_STATUS } from "../../../../../utils/constants";
import { getModalRoot } from "../../../../../lib/dom/getModalRoot.js";

const DRAG_DISTANCE = 6;
const TOUCH_HOLD_MS = 220;

const normalizeTeamSearch = (value) => value
  .normalize("NFD")
  .replace(/\p{M}/gu, "")
  .toLowerCase()
  .trim();

function TeamCrest({ team }) {
  const [failedLogo, setFailedLogo] = useState(null);
  const name = team.name?.trim().replace(/\s+/g, " ") || "Equipo";
  const logo = team.logo_url?.trim() || team.logo?.trim();

  return (
    <Crest aria-hidden="true" onErrorCapture={() => setFailedLogo(logo)}>
      <TeamLogo club={{ name, color: team.color, logo_url: failedLogo === logo ? null : logo }} />
    </Crest>
  );
}

export function TournamentTeamsPanel({
  allTeams, participatingIds, participatingTeams, onApply, maxTeams, minPlayers,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef(null);
  const dialogId = useId();
  const capacity = Number.parseInt(maxTeams, 10) || 0;
  const minimumPlayers = Number.parseInt(minPlayers, 10) || 0;
  const count = participatingTeams.length;

  return (
    <>
      <PanelHeader>
        <div>
          <h3><RiTeamLine aria-hidden="true" /> Equipos del Torneo</h3>
          <p>{count} {count === 1 ? "equipo participante" : "equipos participantes"}
            {capacity > 0 && ` · ${capacity} cupos`}</p>
        </div>
        <ManageButton
          ref={triggerRef}
          type="button"
          aria-haspopup="dialog"
          aria-controls={isOpen ? dialogId : undefined}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            setIsOpen(true);
          }}
        >
          Gestionar equipos <RiArrowRightUpLine aria-hidden="true" />
        </ManageButton>
      </PanelHeader>
      {count > 0 && (
        <Roster aria-label="Equipos participantes">
          {participatingTeams.map((team) => (
            <li key={team.id}>
              <TeamCrest team={team} />
              <span>{team.name}</span>
            </li>
          ))}
        </Roster>
      )}
      {count < 2 && <PanelNote>Agrega al menos 2 equipos para iniciar el torneo.</PanelNote>}
      {isOpen && (
        <TournamentTeamsDialog
          id={dialogId}
          allTeams={allTeams}
          participatingIds={participatingIds}
          onApply={onApply}
          capacity={capacity}
          minimumPlayers={minimumPlayers}
          onClose={() => {
            setIsOpen(false);
            triggerRef.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </>
  );
}

function TournamentTeamsDialog({
  id, allTeams, participatingIds, onApply, capacity, minimumPlayers, onClose,
}) {
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const boardRef = useRef(null);
  const ghostRef = useRef(null);
  const dragRef = useRef(null);
  const focusAfterMove = useRef(null);
  const participantsHeadingRef = useRef(null);
  const excludedBodyRef = useRef(null);
  const searchRef = useRef(null);
  const [draggedItem, setDraggedItem] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [announcement, setAnnouncement] = useState("");
  const [search, setSearch] = useState("");
  const [draftIds, setDraftIds] = useState(() => new Set(participatingIds));
  const [applyError, setApplyError] = useState("");
  const { participatingTeams, excludedTeams } = useMemo(() => {
    const participatingTeams = [];
    const excludedTeams = [];
    for (const team of allTeams) {
      (draftIds.has(team.id) ? participatingTeams : excludedTeams).push(team);
    }
    return { participatingTeams, excludedTeams };
  }, [allTeams, draftIds]);

  const committedIds = new Set(participatingIds);
  const addedCount = [...draftIds].filter((teamId) => !committedIds.has(teamId)).length;
  const removedCount = participatingIds.filter((teamId) => !draftIds.has(teamId)).length;
  const changeCount = addedCount + removedCount;
  const isFull = capacity > 0 && participatingTeams.length >= capacity;
  const query = normalizeTeamSearch(search);
  const filteredExcludedTeams = query
    ? excludedTeams.filter((team) => normalizeTeamSearch(team.name || "").includes(query))
    : excludedTeams;

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const page = document.documentElement;
    const previousOverflow = page.style.overflow;
    dialog.showModal();
    closeRef.current.focus({ preventScroll: true });
    page.style.overflow = "hidden";
    return () => {
      dialog.close();
      page.style.overflow = previousOverflow;
    };
  }, []);

  useLayoutEffect(() => {
    if (!focusAfterMove.current) return;

    const { teamId, destination } = focusAfterMove.current;
    focusAfterMove.current = null;
    const column = boardRef.current.querySelector(`[data-roster-column="${destination}"]`);
    const action = Array.from(column.querySelectorAll("[data-team-action]:enabled"))
      .find((button) => button.dataset.teamAction === String(teamId));
    (action || column.querySelector("h3")).focus();
  }, [participatingTeams, excludedTeams]);

  const getBlockedReason = (team) => {
    if (team.status === TEAM_STATUS.SUSPENDED) return "Equipo suspendido";
    const playerCount = team.playerCount || 0;
    if (playerCount < minimumPlayers) {
      return `${playerCount} de ${minimumPlayers} jugadores requeridos`;
    }
    return isFull ? "Cupo lleno" : "";
  };

  const moveTeam = (team, destination, restoreFocus = false) => {
    const isAdding = destination === "participating";
    if (isAdding && getBlockedReason(team)) return;

    if (restoreFocus) focusAfterMove.current = { teamId: team.id, destination };
    setDraftIds((current) => {
      const next = new Set(current);
      if (isAdding) next.add(team.id);
      else next.delete(team.id);
      return next;
    });
    setApplyError("");
    setAnnouncement(isAdding
      ? `${team.name} se agregó a participantes.`
      : `${team.name} pasó a no participantes.`);
  };

  const excludeAllTeams = () => {
    setDraftIds(new Set());
    setApplyError("");
    setAnnouncement("Todos los equipos pasaron a no participantes.");
    participantsHeadingRef.current?.focus({ preventScroll: true });
  };

  const updateSearch = (value) => {
    setSearch(value);
    excludedBodyRef.current.scrollTop = 0;
  };

  const closeDialog = () => {
    dialogRef.current.close();
    onClose();
  };

  const applyChanges = () => {
    const error = onApply([...draftIds]);
    if (error) {
      setApplyError(error);
      return;
    }
    closeDialog();
  };

  const getDropTarget = ({ clientX, clientY }, destination) => {
    const column = document.elementFromPoint(clientX, clientY)?.closest("[data-roster-column]");
    return column?.dataset.rosterColumn === destination ? destination : null;
  };

  const startPointerDrag = (event, team, destination) => {
    if (event.pointerType === "touch" || !event.isPrimary || event.button !== 0 || dragRef.current) return;

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      team, destination, element: event.currentTarget, pointerId: event.pointerId,
      x: event.clientX, y: event.clientY, active: false,
    };
  };

  const updateDragPosition = (position, drag) => {
    const nearRightEdge = position.clientX > window.innerWidth - 240;
    const horizontalOffset = nearRightEdge ? -10 : 10;
    const horizontalAlignment = nearRightEdge ? "translateX(-100%)" : "";
    ghostRef.current.style.transform =
      `translate3d(${position.clientX + horizontalOffset}px, ${position.clientY + 12}px, 0) ${horizontalAlignment}`;
    setDropTarget(getDropTarget(position, drag.destination));
  };

  const activateDrag = (position, drag) => {
    drag.active = true;
    setDraggedItem({ team: drag.team, destination: drag.destination });
    updateDragPosition(position, drag);
  };

  const updatePointerDrag = (event) => {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) return;

    if (drag.active) {
      updateDragPosition(event, drag);
    } else if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) >= DRAG_DISTANCE) {
      activateDrag(event, drag);
    }
  };

  const startTouchDrag = (event, team, destination) => {
    if (event.touches.length !== 1 || dragRef.current) return;

    const { identifier, clientX, clientY } = event.touches[0];
    const drag = {
      team, destination, touchId: identifier, x: clientX, y: clientY, active: false,
    };
    dragRef.current = drag;
    drag.holdTimer = window.setTimeout(() => {
      if (dragRef.current === drag) activateDrag({ clientX, clientY }, drag);
    }, TOUCH_HOLD_MS);
  };

  const clearDrag = () => {
    const drag = dragRef.current;
    if (!drag) return;

    dragRef.current = null;
    window.clearTimeout(drag.holdTimer);
    if (drag.element?.hasPointerCapture(drag.pointerId)) {
      drag.element.releasePointerCapture(drag.pointerId);
    }
    setDraggedItem(null);
    setDropTarget(null);
  };

  const finishDrag = (position, drag) => {
    const destination = drag.active && getDropTarget(position, drag.destination);
    clearDrag();
    if (destination) moveTeam(drag.team, destination);
  };

  const finishPointerDrag = (event) => {
    const drag = dragRef.current;
    if (drag?.pointerId === event.pointerId) finishDrag(event, drag);
  };

  const cancelPointerDrag = (event) => {
    if (dragRef.current?.pointerId === event.pointerId) clearDrag();
  };

  const handleTouchMove = useEffectEvent((event) => {
    const drag = dragRef.current;
    if (drag?.touchId == null) return;
    if (event.touches.length !== 1) {
      clearDrag();
      return;
    }

    const touch = event.touches[0];
    if (touch.identifier !== drag.touchId) return;

    if (drag.active) {
      if (event.cancelable) event.preventDefault();
      updateDragPosition(touch, drag);
    } else if (Math.hypot(touch.clientX - drag.x, touch.clientY - drag.y) >= DRAG_DISTANCE) {
      clearDrag();
    }
  });

  const handleTouchEnd = (event) => {
    const drag = dragRef.current;
    if (drag?.touchId == null) return;

    const touch = Array.from(event.changedTouches).find(({ identifier }) => identifier === drag.touchId);
    if (!touch) return;

    if (event.type === "touchcancel") clearDrag();
    else finishDrag(touch, drag);
  };

  useLayoutEffect(() => {
    const board = boardRef.current;
    // Keep native scrolling available until a long press turns the gesture into a drag.
    const onTouchMove = (event) => handleTouchMove(event);
    board.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      board.removeEventListener("touchmove", onTouchMove);
      window.clearTimeout(dragRef.current?.holdTimer);
    };
  }, []);

  const excludedEmptyMessage = query
    ? "No se encontraron equipos con ese nombre."
    : "Aquí aparecerán los equipos que quites.";

  const renderColumn = (group, title, teams, emptyMessage) => {
    const isParticipating = group === "participating";
    const destination = isParticipating ? "excluded" : "participating";
    const headingId = `${id}-${group}`;
    const displayTotal = isParticipating ? capacity > 0 : Boolean(query);
    const total = isParticipating ? capacity : excludedTeams.length;

    return (
      <Column
        aria-labelledby={headingId}
        data-roster-column={group}
        $dropTarget={dropTarget === group}
      >
        <div className="column-header">
          <div className="column-title">
            <h3 ref={isParticipating ? participantsHeadingRef : undefined} id={headingId} tabIndex={-1}>{title}</h3>
            {draggedItem?.destination === group ? <span className="drop-label">Suelta aquí</span> : (
              <span className="team-count">
                {displayTotal ? `${teams.length} / ${total}` : teams.length}
              </span>
            )}
          </div>
          {isParticipating ? (
            <BulkRemoveButton type="button" onClick={excludeAllTeams} disabled={!teams.length || Boolean(draggedItem)}>
              <RiSubtractLine aria-hidden="true" />
              Quitar todos
            </BulkRemoveButton>
          ) : (
            <SearchField>
              <RiSearchLine aria-hidden="true" />
              <input
                ref={searchRef}
                type="search"
                value={search}
                aria-label="Buscar equipos no participantes"
                placeholder="Buscar equipo"
                onChange={(event) => updateSearch(event.target.value)}
              />
              {search && (
                <button type="button" aria-label="Limpiar búsqueda" onClick={() => {
                  updateSearch("");
                  searchRef.current?.focus();
                }}>
                  <RiCloseLine aria-hidden="true" />
                </button>
              )}
            </SearchField>
          )}
        </div>
        <div className="column-body" ref={isParticipating ? undefined : excludedBodyRef}>
          {teams.length ? (
            <ul>
              {teams.map((team) => {
                const reason = isParticipating ? "" : getBlockedReason(team);
                const action = isParticipating ? "Quitar" : "Agregar";
                return (
                  <TeamRow key={team.id} $dragging={draggedItem?.team.id === team.id}>
                    <DragSurface
                      $canDrag={!reason}
                      onPointerDown={reason ? undefined : (event) => startPointerDrag(event, team, destination)}
                      onPointerMove={updatePointerDrag}
                      onPointerUp={finishPointerDrag}
                      onPointerCancel={cancelPointerDrag}
                      onLostPointerCapture={cancelPointerDrag}
                      onTouchStart={reason ? undefined : (event) => startTouchDrag(event, team, destination)}
                      onTouchEnd={handleTouchEnd}
                      onTouchCancel={handleTouchEnd}
                      onContextMenu={reason ? undefined : (event) => {
                        if (dragRef.current?.touchId != null) event.preventDefault();
                      }}
                    >
                      <Grip aria-hidden="true">{!reason && <RiDraggable />}</Grip>
                      <TeamCrest team={team} />
                      <div className="team-info">
                        <strong>{team.name}</strong>
                        {reason && <small>{reason}</small>}
                      </div>
                    </DragSurface>
                    <MoveButton
                      type="button"
                      data-team-action={team.id}
                      disabled={Boolean(reason)}
                      aria-label={`${action} a ${team.name}`}
                      onClick={(event) => moveTeam(team, destination, event.detail === 0)}
                    >
                      {isParticipating ? <RiSubtractLine aria-hidden="true" /> : <RiAddLine aria-hidden="true" />}
                      {action}
                    </MoveButton>
                  </TeamRow>
                );
              })}
            </ul>
          ) : (
            <p className="empty-column">{emptyMessage}</p>
          )}
        </div>
      </Column>
    );
  };

  return createPortal(
    <Dialog
      ref={dialogRef}
      id={id}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-instructions`}
      onCancel={(event) => {
        event.preventDefault();
        if (dragRef.current) clearDrag();
        else closeDialog();
      }}
    >
      <DialogHeader>
        <h2 id={`${id}-title`}>Gestionar equipos</h2>
        <CloseButton ref={closeRef} type="button" aria-label="Cerrar ventana" onClick={closeDialog}>
          <RiCloseLine aria-hidden="true" />
        </CloseButton>
      </DialogHeader>
      <DialogBody>
        <p id={`${id}-instructions`}>
          Arrastra un equipo a la otra sección o usa Agregar y Quitar.
          <span className="touch-instructions"> En pantallas táctiles, mantén presionado el equipo para arrastrarlo.</span>
        </p>
        <Board ref={boardRef}>
          {renderColumn("participating", "Participantes", participatingTeams, "Agrega equipos para inscribirlos.")}
          {renderColumn("excluded", "No participantes", filteredExcludedTeams, excludedEmptyMessage)}
        </Board>
      </DialogBody>
      <DialogFooter>
        {applyError ? <p role="alert">{applyError}</p> : (
          <p>{changeCount
            ? `${changeCount} ${changeCount === 1 ? "cambio pendiente" : "cambios pendientes"}`
            : "Sin cambios pendientes"}</p>
        )}
        <div className="footer-actions">
          <button type="button" onClick={closeDialog}>Cancelar</button>
          <button type="button" className="apply" onClick={applyChanges} disabled={!changeCount || Boolean(draggedItem)}>
            Aplicar cambios
          </button>
        </div>
      </DialogFooter>
      <LiveStatus role="status">{announcement}</LiveStatus>
      <DragPreview ref={ghostRef} aria-hidden="true" data-drag-preview hidden={!draggedItem}>
        {draggedItem && <><TeamCrest team={draggedItem.team} /><strong>{draggedItem.team.name}</strong></>}
      </DragPreview>
    </Dialog>,
    getModalRoot(),
  );
}

const PanelHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 20px;
  margin-bottom: 16px;

  h3 {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  h3 svg { color: ${({ theme }) => theme.tournamentDashboard.jornada.accentStrong}; }
  p { margin: 4px 0 0; color: var(--panel-muted); font-size: 0.83rem; }
`;

const ManageButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: ${({ theme }) => theme.tournamentDashboard.jornada.accentSoft};
  color: ${({ theme }) => theme.tournamentDashboard.jornada.accentStrong};
  font: inherit;
  font-size: 0.86rem;
  font-weight: 700;
  cursor: pointer;

  @media (hover: hover) {
    &:hover { border-color: currentColor; }
  }

  &:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }

  @media (prefers-reduced-motion: no-preference) {
    transition: transform 140ms cubic-bezier(0.23, 1, 0.32, 1);
    &:active { transform: scale(0.97); }
  }
`;

const Crest = styled.span`
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: 0 0 32px;
  pointer-events: none;

  img { width: 100%; height: 100%; object-fit: contain; }
`;

const Roster = styled.ul`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr));
  gap: 0 20px;
  padding: 0;
  margin: 0;
  list-style: none;

  li {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 50px;
    min-width: 0;
    border-top: 1px solid var(--panel-border);
    font-size: 0.86rem;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
`;

const PanelNote = styled.p`
  margin: 8px 0 0;
  color: var(--panel-muted);
  font-size: 0.84rem;
`;

const Dialog = styled.dialog`
  --team-surface: ${({ theme }) => theme.tournamentDashboard.surface};
  --team-inset: ${({ theme }) => theme.tournamentDashboard.itemSurface};
  --team-border: ${({ theme }) => theme.tournamentDashboard.border};
  --team-muted: color-mix(in srgb, ${({ theme }) => theme.tournamentDashboard.muted} 90%, currentColor);
  --team-accent: ${({ theme }) => theme.tournamentDashboard.jornada.accentStrong};
  --team-accent-soft: ${({ theme }) => theme.tournamentDashboard.jornada.accentSoft};
  position: fixed;
  inset: 0;
  box-sizing: border-box;
  width: min(960px, calc(100% - 32px));
  height: calc(100dvh - 32px);
  max-height: none;
  margin: auto;
  padding: 0;
  border: 0;
  border-radius: 16px;
  background: var(--team-surface);
  color: ${({ theme }) => theme.text};
  box-shadow: 0 18px 64px rgba(0, 0, 0, 0.24);
  overflow: hidden;

  &[open] { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; }
  &::backdrop { width: 100vw; height: 100dvh; background: rgba(5, 14, 23, 0.64); }

  @media (max-width: 640px) {
    width: calc(100% - 16px);
    height: calc(100dvh - 8px);
  }
`;

const DialogHeader = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 16px 10px 24px;
  border-bottom: 1px solid var(--team-border);

  h2 { margin: 0; font-size: 1.14rem; font-weight: 700; }
`;

const CloseButton = styled.button`
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  height: 44px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font-size: 1.35rem;
  cursor: pointer;

  &:focus-visible { outline: 2px solid var(--team-accent); outline-offset: -2px; }
  @media (hover: hover) { &:hover { background: var(--team-inset); } }
`;

const DialogBody = styled.div`
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 16px;
  padding: 16px 24px 24px;

  > p { margin: 0; color: var(--team-muted); font-size: 0.84rem; line-height: 1.45; }
  .touch-instructions { display: none; }
  @media (pointer: coarse) { .touch-instructions { display: inline; } }

  @media (max-width: 640px) { padding: 14px; gap: 12px; }
`;

const DialogFooter = styled.footer`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 12px 24px;
  border-top: 1px solid var(--team-border);
  background: var(--team-surface);

  p { margin: 0; color: var(--team-muted); font-size: 0.84rem; }
  p[role="alert"] { color: inherit; font-weight: 600; }
  .footer-actions { display: flex; gap: 8px; margin-left: auto; }

  button {
    min-height: 44px;
    border: 1px solid var(--team-border);
    border-radius: 8px;
    padding: 0 14px;
    background: var(--team-inset);
    color: inherit;
    font: inherit;
    font-size: 0.86rem;
    font-weight: 700;
    cursor: pointer;
  }

  button:focus-visible { outline: 2px solid var(--team-accent); outline-offset: 2px; }
  .apply { border-color: transparent; background: var(--team-accent); color: var(--team-surface); }
  .apply:disabled { border-color: var(--team-border); background: var(--team-inset); color: var(--team-muted); cursor: not-allowed; }

  @media (hover: hover) {
    button:not(:disabled):hover { border-color: var(--team-accent); }
    .apply:not(:disabled):hover { filter: brightness(0.94); }
  }

  @media (max-width: 640px) { padding: 10px 14px; }
`;

const Board = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;

  @media (max-width: 640px) {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }
`;

const Column = styled.section`
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  min-height: 0;
  border: 1px solid ${({ $dropTarget }) => $dropTarget ? "var(--team-accent)" : "var(--team-border)"};
  border-radius: 12px;
  background: ${({ $dropTarget }) => $dropTarget ? "var(--team-accent-soft)" : "var(--team-inset)"};

  .column-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    min-height: 61px;
    padding: 8px 14px;
    border-bottom: 1px solid var(--team-border);
  }

  .column-title { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
  h3 { margin: 0; font-size: 0.9rem; font-weight: 700; }
  h3:focus-visible { outline: 2px solid var(--team-accent); outline-offset: 3px; }
  .team-count { color: var(--team-muted); font-size: 0.81rem; font-variant-numeric: tabular-nums; }
  .drop-label { color: var(--team-accent); font-size: 0.81rem; font-weight: 700; }

  .column-body {
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--team-muted) transparent;
  }

  ul { list-style: none; margin: 0; padding: 0 12px; }
  .empty-column { margin: 0; padding: 18px 14px; color: var(--team-muted); font-size: 0.84rem; }
`;

const SearchField = styled.div`
  display: flex;
  align-items: center;
  flex: 1 1 152px;
  max-width: 216px;
  min-width: 0;
  min-height: 44px;
  padding-left: 10px;
  gap: 8px;
  border: 1px solid var(--team-border);
  border-radius: 8px;
  background: var(--team-surface);
  color: var(--team-muted);

  &:focus-within { outline: 2px solid var(--team-accent); outline-offset: -1px; }
  > svg { flex-shrink: 0; }

  input {
    width: 100%;
    min-width: 0;
    min-height: 42px;
    padding: 0 6px 0 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: ({ theme }) => theme.text;
    font: inherit;
    font-size: 1rem;
  }

  input::placeholder { color: var(--team-muted); }
  input::-webkit-search-cancel-button { display: none; }

  button {
    display: grid;
    place-items: center;
    align-self: stretch;
    flex: 0 0 44px;
    padding: 0;
    background: transparent;
    border: 0;
    border-radius: 7px;
    color: var(--team-muted);
    font-size: 1rem;
    cursor: pointer;
  }

  button:focus-visible { outline: 2px solid var(--team-accent); outline-offset: -3px; }
  @media (hover: hover) { button:hover { color: var(--team-accent); } }
  @media (max-width: 800px) { flex-basis: 100%; max-width: none; }
`;

const TeamRow = styled.li`
  display: flex;
  align-items: center;
  min-height: 64px;
  gap: 7px;
  opacity: ${({ $dragging }) => $dragging ? 0.48 : 1};

  & + & { border-top: 1px solid var(--team-border); }
`;

const DragSurface = styled.div`
  display: flex;
  flex: 1;
  align-self: stretch;
  align-items: center;
  min-width: 0;
  gap: 7px;
  cursor: ${({ $canDrag }) => $canDrag ? "grab" : "default"};
  user-select: ${({ $canDrag }) => $canDrag ? "none" : "auto"};
  -webkit-touch-callout: none;

  &:active { cursor: ${({ $canDrag }) => $canDrag ? "grabbing" : "default"}; }
  .team-info { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  strong { display: block; font-size: 0.87rem; line-height: 1.25; }
  small { display: block; margin-top: 3px; color: var(--team-muted); font-size: 0.76rem; }
`;

const Grip = styled.span`
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  color: var(--team-muted);
  font-size: 1.15rem;
`;

const MoveButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 44px;
  flex-shrink: 0;
  border: 0;
  border-radius: 7px;
  padding: 0 7px;
  background: transparent;
  color: var(--team-accent);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 650;
  cursor: pointer;

  &:disabled { color: var(--team-muted); cursor: not-allowed; }
  &:focus-visible { outline: 2px solid var(--team-accent); outline-offset: -2px; }
  @media (hover: hover) { &:hover:not(:disabled) { background: var(--team-accent-soft); } }
`;

const BulkRemoveButton = styled(MoveButton)`
  padding: 0 10px;
  border: 1px solid var(--team-border);
  background: var(--team-surface);
  color: inherit;
`;

const DragPreview = styled.div`
  position: fixed;
  z-index: 1;
  top: 0;
  left: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  max-width: 220px;
  border-radius: 8px;
  background: var(--team-surface);
  box-shadow: 0 5px 20px rgba(0, 0, 0, 0.2);
  font-size: 0.83rem;
  pointer-events: none;

  &[hidden] { display: none; }
  strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`;

const LiveStatus = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
`;
