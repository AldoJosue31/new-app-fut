import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";

export function useScanExitConfirmation({ modalOpen, onClose }) {
  const scanActive = useRef(false);
  const pendingExit = useRef(null);
  const returnFocus = useRef(null);
  const [isConfirmationOpen, setConfirmationOpen] = useState(false);

  const setScanActive = useCallback((active) => {
    scanActive.current = active;
  }, []);

  const requestExit = useCallback((action) => {
    if (pendingExit.current || typeof action !== "function") return;
    if (!scanActive.current) {
      action();
      return;
    }
    returnFocus.current = document.activeElement;
    pendingExit.current = action;
    setConfirmationOpen(true);
  }, []);

  const continueScan = useCallback(() => {
    pendingExit.current = null;
    setConfirmationOpen(false);
  }, []);

  const confirmExit = useCallback(() => {
    const action = pendingExit.current;
    scanActive.current = false;
    pendingExit.current = null;
    returnFocus.current = null;
    setConfirmationOpen(false);
    action?.();
  }, []);

  const resetScanExit = useCallback(() => {
    scanActive.current = false;
    pendingExit.current = null;
    returnFocus.current = null;
    setConfirmationOpen(false);
  }, []);

  useLayoutEffect(() => {
    if (!isConfirmationOpen && returnFocus.current) {
      const trigger = returnFocus.current;
      returnFocus.current = null;
      if (trigger.isConnected) trigger.focus?.({ preventScroll: true });
    }
  }, [isConfirmationOpen]);

  const receiveEscape = useEffectEvent((event) => {
    if (event.key !== "Escape" || event.repeat || event.defaultPrevented || !scanActive.current || pendingExit.current) return;
    event.preventDefault();
    requestExit(onClose);
  });

  useEffect(() => {
    if (!modalOpen) return undefined;
    const handleKeyDown = (event) => receiveEscape(event);
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [modalOpen]);

  return { isConfirmationOpen, setScanActive, requestExit, continueScan, confirmExit, resetScanExit };
}
