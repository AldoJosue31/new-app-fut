import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { TbLogout, TbUser } from "react-icons/tb";
import styled from "styled-components";
import { CompactSidebarMenu, positionCompactSidebarMenu } from "../../moleculas/CompactSidebarMenu";
import { Device } from "../../../styles/breakpoints";

const menuItemSelector = '[role="menuitem"]:not(:disabled)';

export function CompactAccountMenu({ children, className, destination, isActive, onNavigate, onLogout, logoutPending }) {
  const menuId = useId();
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    if (!open) return;

    const trigger = triggerRef.current;
    const menu = menuRef.current;
    const desktop = window.matchMedia(Device.tablet);

    const updatePosition = () => {
      if (desktop.matches) positionCompactSidebarMenu(menu, trigger);
      else setOpen(false);
    };

    const closeOutside = (event) => {
      if (!trigger.contains(event.target) && !menu.contains(event.target)) setOpen(false);
    };

    updatePosition();
    menu.querySelector(menuItemSelector)?.focus({ preventScroll: true });
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("focusin", closeOutside);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  const closeMenu = () => {
    triggerRef.current?.focus({ preventScroll: true });
    setOpen(false);
  };

  const handleMenuKeys = (event) => {
    const { key, currentTarget } = event;
    if (key === "Escape" || key === "Tab") {
      if (key === "Escape") event.preventDefault();
      closeMenu();
      return;
    }

    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) return;
    event.preventDefault();

    const items = Array.from(currentTarget.querySelectorAll(menuItemSelector));
    const current = items.indexOf(document.activeElement);
    const step = key === "ArrowUp" ? -1 : 1;
    const next = (current + step + items.length) % items.length;
    const index = key === "Home" ? 0 : key === "End" ? items.length - 1 : next;
    items[index]?.focus({ preventScroll: true });
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`${className} account-menu-trigger`}
        aria-label="Mi cuenta"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((visible) => !visible)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          setOpen(true);
        }}
      >
        {children}
      </button>

      {open && createPortal(
        <AccountMenu ref={menuRef} id={menuId} role="menu" aria-label="Cuenta" data-open="true" onKeyDown={handleMenuKeys}>
          <Link
            href={destination}
            role="menuitem"
            tabIndex={-1}
            aria-current={isActive ? "page" : undefined}
            onClick={(event) => {
              closeMenu();
              onNavigate(event);
            }}
          >
            <TbUser aria-hidden="true" />
            Mi cuenta
          </Link>
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            disabled={logoutPending}
            onClick={() => {
              closeMenu();
              onLogout();
            }}
          >
            <TbLogout aria-hidden="true" />
            Cerrar sesión
          </button>
        </AccountMenu>,
        document.body,
      )}
    </>
  );
}

const AccountMenu = styled(CompactSidebarMenu)`
  width: 11rem;

  [role="menuitem"] {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 40px;
    border: 0;
    border-radius: 7px;
    padding: 5px 9px;
    background: transparent;
    color: inherit;
    cursor: pointer;
    font: 500 0.82rem / 1.3 Poppins, sans-serif;
    text-align: start;
    text-decoration: none;

    svg {
      flex: none;
      font-size: 1.2rem;
    }

    &:hover:not(:disabled) {
      background: ${({ theme }) => theme.bgtotal};
      box-shadow: inset 0 0 0 1px ${({ theme }) => theme.bg5};
    }

    &:focus-visible {
      background: ${({ theme }) => theme.bgtotal};
      outline: 2px solid ${({ theme }) => theme.primary};
      outline-offset: -2px;
    }

    &:disabled {
      cursor: wait;
      opacity: 0.65;
    }
  }
`;
