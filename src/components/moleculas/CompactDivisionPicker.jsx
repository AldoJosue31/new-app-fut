import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IoIosCheckmark } from "react-icons/io";
import styled from "styled-components";
import { Device } from "../../styles/breakpoints";
import { v } from "../../styles/variables";

function getInitials(name) {
  return name?.trim().split(/\s+/).map((word) => word[0]).slice(0, 2).join("").toUpperCase() || "??";
}

export function CompactDivisionPicker({
  divisions,
  selectedDivision,
  isCompact,
  isSwitching,
  onCreate,
  onSelect,
}) {
  const menuId = useId();
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const openingPress = useRef(null);
  const [open, setOpen] = useState(null);
  const hasDivisions = divisions.length > 0;
  const canOpen = isCompact && hasDivisions && !isSwitching;
  const menuOpen = canOpen && open === true;

  if (!canOpen && open) setOpen(false);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    const trigger = triggerRef.current;
    let pointedOption = null;

    function updatePosition() {
      const anchor = trigger.getBoundingClientRect();
      const viewportHeight = document.documentElement.clientHeight;
      menu.style.left = `${anchor.right + 24}px`;
      menu.style.top = `${Math.max(8, Math.min(anchor.top, viewportHeight - menu.offsetHeight - 8))}px`;
    }

    function handlePointerDown(event) {
      openingPress.current = null;
      if (menuOpen && !trigger.contains(event.target) && !menu.contains(event.target)) {
        setOpen(false);
      }
    }

    function getOption(target) {
      const option = target?.closest('[role="menuitemradio"]');
      return menu.contains(option) ? option : null;
    }

    function updatePointerHighlight(isHeld, option = null) {
      menu.toggleAttribute("data-pointer-held", isHeld);
      if (pointedOption === option) return;
      pointedOption?.removeAttribute("data-pointed");
      option?.setAttribute("data-pointed", "");
      pointedOption = option;
    }

    function handlePointerMove(event) {
      if (event.pointerType !== "mouse") return;
      const isHeld = (event.buttons & 3) !== 0;
      const target = isHeld ? document.elementFromPoint(event.clientX, event.clientY) : null;
      updatePointerHighlight(isHeld, getOption(target));
    }

    function handlePointerUp(event) {
      if (menuOpen) updatePointerHighlight(false);
      const press = openingPress.current;
      if (!press || press.pointerId !== event.pointerId || event.button !== press.button) return;
      press.released = true;
      if (!menuOpen) return;

      const target = document.elementFromPoint(event.clientX, event.clientY);
      const option = getOption(target);
      if (option) {
        option.click();
      } else if (!trigger.contains(target)) {
        trigger.focus({ preventScroll: true });
        setOpen(false);
      }
    }

    function handleContextMenu(event) {
      if (event.button === 2 && (openingPress.current?.button === 2 || (menuOpen && menu.contains(event.target)))) {
        event.preventDefault();
      }
    }

    function cancelGesture() {
      if (menuOpen) updatePointerHighlight(false);
      if (openingPress.current?.released === false) setOpen(false);
      openingPress.current = null;
    }

    if (menuOpen) {
      updatePosition();
      const activeOption = menu.querySelector('[aria-checked="true"]') || menu.querySelector("button");
      activeOption?.focus();
      document.addEventListener("pointermove", handlePointerMove, true);
      window.addEventListener("resize", updatePosition);
      window.addEventListener("scroll", updatePosition, true);
    }

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("pointerup", handlePointerUp, true);
    document.addEventListener("pointercancel", cancelGesture, true);
    document.addEventListener("contextmenu", handleContextMenu, true);
    window.addEventListener("blur", cancelGesture);
    return () => {
      if (menuOpen) updatePointerHighlight(false);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("pointermove", handlePointerMove, true);
      document.removeEventListener("pointerup", handlePointerUp, true);
      document.removeEventListener("pointercancel", cancelGesture, true);
      document.removeEventListener("contextmenu", handleContextMenu, true);
      window.removeEventListener("blur", cancelGesture);
    };
  }, [menuOpen]);

  function closeWithFocus() {
    triggerRef.current.focus({ preventScroll: true });
    setOpen(false);
  }

  function handleMenuKeyDown(event) {
    if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
      }
      closeWithFocus();
      return;
    }

    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const options = Array.from(event.currentTarget.querySelectorAll("button"));
    const index = options.indexOf(document.activeElement);
    const step = event.key === "ArrowUp" ? -1 : 1;
    const next = (index + step + options.length) % options.length;
    const destination = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 : next;
    options[destination]?.focus();
  }

  return (
    <>
      <InitialsButton
        ref={triggerRef}
        type="button"
        aria-label={hasDivisions ? `Cambiar división${selectedDivision?.name ? ` (${selectedDivision.name})` : ""}` : "Crear división"}
        aria-haspopup={hasDivisions ? "menu" : undefined}
        aria-expanded={hasDivisions ? menuOpen : undefined}
        aria-controls={menuOpen ? menuId : undefined}
        title={isSwitching ? "Cambiando división" : undefined}
        disabled={isSwitching}
        $isEmpty={!hasDivisions}
        $isSwitching={isSwitching}
        onClick={(event) => {
          // A click that follows the opening press must leave the menu open.
          if (event.detail > 0 && openingPress.current) {
            openingPress.current = null;
            return;
          }
          if (hasDivisions) setOpen(!menuOpen);
          else onCreate();
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" || !canOpen) return;
          event.preventDefault();
          setOpen(true);
        }}
        onPointerDown={(event) => {
          const { button, pointerId, pointerType } = event;
          if (!canOpen || pointerType !== "mouse" || (button !== 0 && button !== 2)) return;
          if (menuOpen && button === 0) return;
          event.preventDefault();
          openingPress.current = { button, pointerId, released: false };
          setOpen(true);
        }}
      >
        <span className="initials">{hasDivisions ? getInitials(selectedDivision?.name) : "+"}</span>
        {isSwitching && <span className="compact-spinner" aria-hidden="true" />}
      </InitialsButton>

      {open !== null && createPortal(
        <DivisionMenu
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Divisiones"
          aria-hidden={!menuOpen}
          inert={!menuOpen}
          data-open={menuOpen}
          onKeyDown={handleMenuKeyDown}
        >
          {divisions.map((division) => {
            const isSelected = division.id === selectedDivision?.id;
            return (
              <button
                key={division.id}
                type="button"
                role="menuitemradio"
                aria-checked={isSelected}
                tabIndex={-1}
                onClick={() => {
                  closeWithFocus();
                  onSelect(division);
                }}
              >
                <span className="division-initials" aria-hidden="true">{getInitials(division.name)}</span>
                <span className="division-name">{division.name}</span>
                {isSelected && <IoIosCheckmark className="selected-mark" aria-hidden="true" />}
              </button>
            );
          })}
        </DivisionMenu>,
        document.body,
      )}
    </>
  );
}

const InitialsButton = styled.button`
  position: relative;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: ${({ theme, $isEmpty }) =>
    $isEmpty ? theme.bg4 : `linear-gradient(135deg, ${theme.primary} 0%, ${v.colorselector} 100%)`};
  color: ${({ theme, $isEmpty }) => ($isEmpty ? theme.text : "white")};
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 0.95rem;
  cursor: ${({ $isSwitching }) => ($isSwitching ? "wait" : "pointer")};
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.15);
  transition: box-shadow 140ms ease, transform 140ms ease;
  user-select: none;
  border: 2px solid ${({ theme }) => theme.bgtotal};

  &:hover:enabled,
  &[aria-expanded="true"] {
    box-shadow: 0 0 0 2px ${({ theme }) => theme.bg5};
  }

  &:active:enabled {
    transform: scale(0.95);
  }

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.primary};
    outline-offset: 3px;
  }

  .initials {
    opacity: ${({ $isSwitching }) => ($isSwitching ? 0.35 : 1)};
  }

  .compact-spinner {
    position: absolute;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 2px solid rgba(255, 255, 255, 0.35);
    border-top-color: #fff;
    animation: divisionSpinner 0.7s linear infinite;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;

const DivisionMenu = styled.div`
  position: fixed;
  z-index: 250;
  width: 15rem;
  max-height: min(20rem, calc(100dvh - 16px));
  overflow: auto;
  overscroll-behavior: contain;
  padding: 5px;
  border: 1px solid ${({ theme }) => theme.color2};
  border-radius: 12px;
  background: ${({ theme }) => theme.bgcards};
  color: ${({ theme }) => theme.text};
  box-shadow: 0 8px 24px rgba(4, 31, 48, 0.24);
  user-select: none;
  opacity: 0;
  visibility: hidden;
  transform: translateX(-5px);
  transition: opacity 110ms ease-in, transform 110ms ease-in, visibility 0s 110ms;
  pointer-events: none;

  &[data-open="true"] {
    opacity: 1;
    visibility: visible;
    transform: translateX(0);
    transition: opacity 140ms ease-out, transform 140ms ease-out;
    pointer-events: auto;

    @starting-style {
      opacity: 0;
      transform: translateX(-5px);
    }
  }

  button {
    display: grid;
    grid-template-columns: 28px minmax(0, 1fr) 20px;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 40px;
    border: 0;
    border-radius: 7px;
    padding: 5px 7px;
    background: transparent;
    color: inherit;
    cursor: pointer;
    font: 500 0.82rem / 1.3 Poppins, sans-serif;
    text-align: left;

    &[aria-checked="true"] {
      background: ${({ theme }) => theme.bg6};
      font-weight: 650;
    }

    &:focus-visible {
      background: ${({ theme }) => theme.bgtotal};
      outline: 2px solid ${({ theme }) => theme.primary};
      outline-offset: -2px;
    }
  }

  &:not([data-pointer-held]) button:hover,
  button[data-pointed] {
    background: ${({ theme }) => theme.bgtotal};
    box-shadow: inset 0 0 0 1px ${({ theme }) => theme.bg5};
  }

  .division-initials {
    display: grid;
    place-items: center;
    height: 28px;
    border-radius: 6px;
    background: ${({ theme }) => theme.bg6};
    font-size: 0.7rem;
    font-weight: 700;
  }

  .division-name {
    overflow-wrap: anywhere;
  }

  .selected-mark {
    color: ${({ theme }) => theme.primary};
    font-size: 1.25rem;
  }

  @media not all and ${Device.tablet} {
    display: none;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;

    &[data-open="true"] {
      transition: none;
    }
  }
`;
