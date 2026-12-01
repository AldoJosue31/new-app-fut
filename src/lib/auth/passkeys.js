import { useSyncExternalStore } from "react";

const passkeyOrigin =
  process.env.NEXT_PUBLIC_PASSKEY_ORIGIN || "https://futbolapp.vercel.app";

const subscribe = () => () => {};
const getServerSnapshot = () => false;
const isPasskeyOrigin = () =>
  window.isSecureContext && window.location.origin === passkeyOrigin;

export const usePasskeyOrigin = () =>
  useSyncExternalStore(subscribe, isPasskeyOrigin, getServerSnapshot);

export const supportsPasskeys = () =>
  typeof window.PublicKeyCredential === "function" &&
  typeof navigator.credentials?.create === "function" &&
  typeof navigator.credentials?.get === "function";

export const getPasskeyErrorMessage = (error, fallback) => {
  if (error?.status === 429 || error?.code === "over_request_rate_limit") {
    return "Demasiados intentos. Espera unos minutos y vuelve a intentarlo.";
  }

  switch (error?.code) {
    case "passkey_disabled":
      return "Las llaves de acceso no están disponibles en este momento.";
    case "webauthn_challenge_expired":
      return "La solicitud caducó. Vuelve a intentarlo.";
    case "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED":
      return "Ya tienes una llave de acceso registrada con este proveedor.";
    default:
      return fallback;
  }
};
