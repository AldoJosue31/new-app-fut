import { useSyncExternalStore } from "react";

export const canonicalPasskeyOrigin = "https://bracketunity.com";
const passkeyOrigin = process.env.NEXT_PUBLIC_PASSKEY_ORIGIN || canonicalPasskeyOrigin;

export const matchesPasskeyOrigin = (origin, secure, configured = passkeyOrigin) =>
  secure === true && origin === configured &&
  (origin === canonicalPasskeyOrigin || origin === "https://futbolapp.vercel.app" ||
    origin === "http://localhost:3000");

// Supabase lists credentials across the RP change without exposing their RP ID.
// Only protect pre-cutover entries in the migration UI. Never infer RP from a name.
export const isProtectedPasskey = (
  createdAt,
  cutoff = process.env.NEXT_PUBLIC_PASSKEY_PROTECT_BEFORE,
) => Boolean(cutoff) && !(Date.parse(createdAt) >= Date.parse(cutoff));

const subscribe = () => () => {};
const getServerSnapshot = () => false;
const isPasskeyOrigin = () =>
  matchesPasskeyOrigin(window.location.origin, window.isSecureContext);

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
