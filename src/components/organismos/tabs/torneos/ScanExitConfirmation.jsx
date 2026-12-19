import { useLayoutEffect, useRef } from "react";
import { ConfirmModal } from "../../ConfirmModal";

export function ScanExitConfirmation({ isOpen, onContinue, onExit }) {
  const dialogRef = useRef(null);
  const continueButtonRef = useRef(null);

  useLayoutEffect(() => {
    if (!isOpen || !dialogRef.current) return undefined;
    const dialog = dialogRef.current;
    continueButtonRef.current?.focus({ preventScroll: true });

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onContinue();
      } else if (event.key === "Tab") {
        const buttons = [...dialog.querySelectorAll("button:not(:disabled)")];
        const first = buttons[0];
        const last = buttons.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    dialog.addEventListener("keydown", handleKeyDown);
    return () => dialog.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onContinue]);

  return (
    <ConfirmModal
      isOpen={isOpen}
      dialogRef={dialogRef}
      confirmButtonRef={continueButtonRef}
      onClose={onContinue}
      onConfirm={onContinue}
      onCancel={onExit}
      title="¿Salir del escaneo?"
      message="Si sales ahora, el resultado de esta lectura no se aplicará. Puedes quedarte para continuar y revisar los datos."
      confirmText="Continuar escaneando"
      cancelText="Salir del escaneo"
      variant="review"
      width="460px"
    />
  );
}
