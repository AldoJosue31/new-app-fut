import { useEffect, useEffectEvent } from "react";

export function useScanEnterShortcut({ enabled, canScan, onScan }) {
  const startScan = useEffectEvent((event) => {
    if (
      event.key !== "Enter" || event.repeat || event.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      event.defaultPrevented || !canScan()
    ) return;

    const target = event.target;
    if (target instanceof HTMLElement && (
      target.isContentEditable || ["BUTTON", "INPUT", "SELECT", "TEXTAREA", "A"].includes(target.tagName)
    )) return;

    event.preventDefault();
    void onScan();
  });

  useEffect(() => {
    if (!enabled) return undefined;
    const handleKeyDown = event => startScan(event);
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled]);
}
