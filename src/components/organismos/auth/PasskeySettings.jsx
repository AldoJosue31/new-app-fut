import { useEffect, useState } from "react";
import { RiFingerprintLine } from "react-icons/ri";
import styled from "styled-components";

import { getPasskeyErrorMessage, isProtectedPasskey, supportsPasskeys } from "../../../lib/auth/passkeys.js";
import { supabase } from "../../../lib/supabase/browserClient.js";
import { BtnNormal } from "../../moleculas/BtnNormal.jsx";

const dateFormat = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" });

export default function PasskeySettings() {
  const [passkeys, setPasskeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [pendingAction, setPendingAction] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const canRegister = supportsPasskeys();

  useEffect(() => {
    let active = true;
    async function loadPasskeys() {
      try {
        const { data, error } = await supabase.auth.passkey.list();
        if (error) throw error;
        if (active) setPasskeys(data);
      } catch (error) {
        if (active) setLoadError(getPasskeyErrorMessage(error, "No pudimos cargar tus llaves de acceso."));
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadPasskeys();
    return () => { active = false; };
  }, [retryCount]);

  const register = async () => {
    setPendingAction("register");
    setFeedback(null);
    try {
      const { data, error } = await supabase.auth.registerPasskey();
      if (error) throw error;
      setPasskeys((current) => [data, ...current.filter(({ id }) => id !== data.id)]);
      setFeedback({ message: "Llave de acceso guardada." });
    } catch (error) {
      setFeedback({
        error: true,
        message: getPasskeyErrorMessage(error, "No se guardó la llave. Puedes volver a intentarlo."),
      });
    } finally {
      setPendingAction(null);
    }
  };

  const remove = async (id) => {
    const selected = passkeys.find((key) => key.id === id);
    if (!selected || isProtectedPasskey(selected.created_at)) return;
    if (!window.confirm("¿Eliminar esta llave de acceso de tu cuenta?")) return;
    setPendingAction(id);
    setFeedback(null);
    try {
      const { error } = await supabase.auth.passkey.delete({ passkeyId: id });
      if (error) throw error;
      setPasskeys((current) => current.filter((passkey) => passkey.id !== id));
      setFeedback({ message: "Llave de acceso eliminada." });
    } catch (error) {
      setFeedback({
        error: true,
        message: getPasskeyErrorMessage(error, "No se pudo eliminar la llave. Vuelve a intentarlo."),
      });
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <Section aria-labelledby="passkeys-heading">
      <h4 id="passkeys-heading">Llaves de acceso</h4>
      <p>Inicia sesión con Face ID, huella o el PIN de tu dispositivo.</p>
      {loading && <p role="status">Cargando tus llaves…</p>}
      {loadError && (
        <>
          <p role="alert">{loadError}</p>
          <BtnNormal titulo="Volver a cargar" funcion={() => {
            setLoadError("");
            setLoading(true);
            setRetryCount((count) => count + 1);
          }} />
        </>
      )}
      {!loading && !loadError && (
        <>
          {passkeys.length > 0 && (
            <ul aria-label="Llaves registradas">
              {passkeys.map((passkey) => {
                const name = passkey.friendly_name || "Llave de acceso";
                const createdAt = dateFormat.format(new Date(passkey.created_at));
                const protectedKey = isProtectedPasskey(passkey.created_at);
                return (
                  <li key={passkey.id}>
                    <div>
                      <strong>{name}</strong>
                      <small>Creada el {createdAt}</small>
                      {protectedKey && <small>Conservada durante la migración. Crea y prueba una llave nueva para este dominio.</small>}
                    </div>
                    <RemoveButton type="button" disabled={protectedKey || !!pendingAction}
                      aria-label={`Eliminar ${name}, creada el ${createdAt}`}
                      onClick={() => remove(passkey.id)}>
                      {pendingAction === passkey.id ? "Eliminando…" : "Eliminar"}
                    </RemoveButton>
                  </li>
                );
              })}
            </ul>
          )}
          {canRegister ? (
            <BtnNormal
              titulo={pendingAction === "register" ? "Esperando confirmación…" : "Crear llave de acceso"}
              icono={<RiFingerprintLine aria-hidden="true" />}
              disabled={!!pendingAction}
              funcion={register}
            />
          ) : (
            <p>Usa un navegador compatible para crear una llave de acceso.</p>
          )}
        </>
      )}
      {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.message}</p>}
    </Section>
  );
}

const Section = styled.section`
  display: grid;
  justify-items: start;
  gap: 12px;

  h4, p, ul { margin: 0; }
  h4 { font-size: 16px; }
  p, small { font-size: 14px; }

  ul {
    list-style: none;
    padding: 0;
    width: 100%;
  }

  li {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1px solid ${({ theme }) => theme.bg4};
    padding: 8px 0;
    overflow-wrap: anywhere;
  }

  small { display: block; }
  button:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
`;

const RemoveButton = styled.button`
  min-height: 44px;
  background: transparent;
  border: 0;
  border-radius: 6px;
  color: inherit;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;

  &:disabled { cursor: not-allowed; opacity: 0.7; }
`;
