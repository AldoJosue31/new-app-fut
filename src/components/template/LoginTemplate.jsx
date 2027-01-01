"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { RiArrowLeftLine, RiFingerprintLine } from "react-icons/ri";
import styled from "styled-components";
import { BrandLogo } from "../atomos/BrandLogo.jsx";
import { LegalLinks } from "../organismos/auth/LegalLinks.jsx";
import PasswordRecoveryRequest from "../organismos/auth/PasswordRecoveryRequest.jsx";
import { getPasskeyErrorMessage, supportsPasskeys, usePasskeyOrigin } from "../../lib/auth/passkeys.js";
import { APP_NAME } from "../../lib/brand.js";
import { ROUTES, sanitizeInternalPath } from "../../lib/navigation/routes.js";
import { notify } from "../../lib/notifications/notify.js";
import { useAuthStore } from "../../store/AuthStore";
import { v } from "../../styles/variables";

const GoogleIcon = v.iconogoogle;

const storedLoginErrors = {
  unlinked_google: "Tu cuenta de Google no está vinculada. Usa el correo y la contraseña de tu cuenta.",
  unauthorized_role: "No tienes permisos de acceso.",
  profile_unavailable: "No fue posible validar tu perfil. Inténtalo de nuevo.",
};

const getReturnPath = () => sanitizeInternalPath(
  new URLSearchParams(window.location.search).get("next"),
  ROUTES.DASHBOARD,
);

const getLoginErrorMessage = (error, usingPasskey = false) => {
  const code = error?.code;
  const message = String(error?.message || "").toLowerCase();

  if (code === "PROFILE_UNAVAILABLE") return "No fue posible validar tu acceso. Inténtalo de nuevo.";
  if (code === "UNAUTHORIZED_ROLE") return "No tienes permisos de acceso.";
  if (code === "ACCOUNT_SUSPENDED") return "Esta cuenta se encuentra bloqueada temporalmente.";
  if (usingPasskey) {
    return getPasskeyErrorMessage(error, "No se completó el acceso con llave. Puedes usar tu contraseña o Google.");
  }
  if (code === "invalid_credentials" || message.includes("invalid login credentials")) {
    return "Correo o contraseña incorrectos.";
  }
  if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return "Confirma tu correo antes de iniciar sesión.";
  }
  if (error?.status === 429 || message.includes("too many requests") || message.includes("rate limit")) {
    return "Demasiados intentos. Espera unos minutos antes de volver a intentarlo.";
  }
  if (error?.name === "AuthRetryableFetchError" || /fetch|network/.test(message)) {
    return "No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.";
  }

  return "No fue posible iniciar sesión. Inténtalo de nuevo.";
};

const getOAuthErrorMessage = (errorCode, errorDescription) => {
  const description = String(errorDescription || "").toLowerCase();

  if (
    description.includes("no se permite el registro directo") ||
    description.includes("database error saving new user")
  ) {
    return "Esta cuenta de Google no está registrada. Usa tu cuenta registrada o solicita acceso a tu administrador.";
  }

  if (errorCode === "access_denied") {
    return "Se canceló el inicio de sesión con Google. Puedes volver a intentarlo o usar tu contraseña.";
  }
  return "No fue posible iniciar sesión con Google. Inténtalo de nuevo.";
};

export function LoginTemplate({ initialRecovery = false }) {
  const { loginWithEmail, loginWithPasskey, loginGoogle, authLoadingAction } = useAuthStore();
  const canUsePasskeys = usePasskeyOrigin() && supportsPasskeys();
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const authActionInFlight = useRef(false);
  const restoreEmailFocus = useRef(false);
  const [recoveringPassword, setRecoveringPassword] = useState(initialRecovery);
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [authError, setAuthError] = useState(null);
  const isBusy = Boolean(pendingAction || authLoadingAction);

  useEffect(() => {
    if (!recoveringPassword && restoreEmailFocus.current) {
      emailRef.current?.focus({ preventScroll: true });
      restoreEmailFocus.current = false;
    }
  }, [recoveringPassword]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      const errorDescription = url.searchParams.get("error_description");
      const errorCode = url.searchParams.get("error");
      const storedError = localStorage.getItem("auth_error");

      if (errorDescription || errorCode) {
        url.searchParams.delete("error");
        url.searchParams.delete("error_description");
        window.history.replaceState(null, "", url);
        setAuthError({ method: "alternative", message: getOAuthErrorMessage(errorCode, errorDescription) });
      } else if (storedError && Object.hasOwn(storedLoginErrors, storedError)) {
        setAuthError({
          method: storedError === "unlinked_google" ? "alternative" : "email",
          message: storedLoginErrors[storedError],
        });
      }

      if (storedError) localStorage.removeItem("auth_error");
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  const beginAuthAction = (method) => {
    if (authActionInFlight.current || isBusy) return false;
    authActionInFlight.current = true;
    setAuthError(null);
    setFieldErrors({});
    setPendingAction(method);
    return true;
  };

  const finishFailedAction = (method, message) => {
    authActionInFlight.current = false;
    setPendingAction(null);
    setAuthError({ method, message });
  };

  const clearFieldError = (field) => {
    if (fieldErrors[field]) setFieldErrors((previous) => ({ ...previous, [field]: undefined }));
    if (authError?.method === "email") setAuthError(null);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (authActionInFlight.current || isBusy) return;

    const emailInput = emailRef.current;
    const passwordInput = passwordRef.current;
    const email = emailInput.value.trim().toLowerCase();
    const password = passwordInput.value;
    const emailError = !email
      ? "Ingresa tu correo electrónico."
      : emailInput.validity.typeMismatch ? "Ingresa un correo electrónico válido." : undefined;
    const passwordError = !password ? "Ingresa tu contraseña." : undefined;

    setShowPassword(false);

    if (emailError || passwordError) {
      setAuthError(null);
      setFieldErrors({ email: emailError, password: passwordError });
      if (!email && !password) notify.error("Ingresa correo y contraseña.", { duration: 6000 });
      window.requestAnimationFrame(() => (emailError ? emailRef : passwordRef).current?.focus());
      return;
    }

    if (!beginAuthAction("email")) return;

    try {
      await loginWithEmail(email, password);
      window.location.replace(getReturnPath());
    } catch (error) {
      finishFailedAction("email", getLoginErrorMessage(error));
    }
  };

  const handlePasskeyLogin = async () => {
    if (!beginAuthAction("passkey")) return;
    setShowPassword(false);

    try {
      await loginWithPasskey();
      window.location.replace(getReturnPath());
    } catch (error) {
      finishFailedAction("alternative", getLoginErrorMessage(error, true));
    }
  };

  const handleGoogleLogin = async () => {
    if (!beginAuthAction("google")) return;
    setShowPassword(false);

    try {
      await loginGoogle(getReturnPath());
    } catch {
      finishFailedAction("alternative", "No se pudo conectar con Google. Inténtalo de nuevo o usa tu contraseña.");
    }
  };

  const openRecovery = () => {
    setRecoveryEmail(emailRef.current.value);
    setFieldErrors({});
    setAuthError(null);
    setShowPassword(false);
    setRecoveringPassword(true);
  };

  const closeRecovery = (email) => {
    restoreEmailFocus.current = true;
    setRecoveryEmail(email);
    setRecoveringPassword(false);
    const url = new URL(window.location.href);
    if (url.searchParams.has("recovery")) {
      url.searchParams.delete("recovery");
      window.history.replaceState(null, "", url);
    }
  };

  if (recoveringPassword) {
    return <PasswordRecoveryRequest initialEmail={recoveryEmail} onBack={closeRecovery} />;
  }

  return (
    <Page>
      <Frame>
        <HomeLink href={ROUTES.LANDING}>
          <RiArrowLeftLine aria-hidden="true" />
          Volver al inicio
        </HomeLink>

        <Card aria-labelledby="login-heading">
          <Header>
            <BrandLogo priority />
            <h1 id="login-heading">Ingresar</h1>
            <p>Usa el correo asociado a tu cuenta.</p>
          </Header>

          <Form method="post" noValidate onSubmit={handleSubmit} aria-busy={pendingAction === "email" || undefined}>
            <Field>
              <label htmlFor="login-email">Correo electrónico</label>
              <input
                ref={emailRef}
                id="login-email"
                name="email"
                defaultValue={recoveryEmail}
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                inputMode="email"
                required
                readOnly={isBusy}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
                onChange={() => clearFieldError("email")}
              />
              {fieldErrors.email && <FieldError id="login-email-error">{fieldErrors.email}</FieldError>}
            </Field>

            <Field>
              <label htmlFor="login-password">Contraseña</label>
              <PasswordInput>
                <input
                  ref={passwordRef}
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  readOnly={isBusy}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
                  onChange={() => clearFieldError("password")}
                />
                <TextButton
                  type="button"
                  aria-controls="login-password"
                  aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  disabled={isBusy}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? "Ocultar" : "Mostrar"}
                </TextButton>
              </PasswordInput>
              {fieldErrors.password && <FieldError id="login-password-error">{fieldErrors.password}</FieldError>}
              <RecoveryButton type="button" disabled={isBusy} onClick={openRecovery}>
                ¿Olvidaste tu contraseña?
              </RecoveryButton>
            </Field>

            {authError?.method === "email" && <InlineError role="alert">{authError.message}</InlineError>}

            <PrimaryButton type="submit" disabled={isBusy}>
              {pendingAction === "email" ? "Ingresando…" : "Ingresar"}
            </PrimaryButton>
          </Form>

          <Divider aria-hidden="true">o</Divider>

          <Alternatives>
            <ActionButton
              type="button"
              onClick={handleGoogleLogin}
              disabled={isBusy}
              aria-busy={pendingAction === "google" || undefined}
            >
              <GoogleIcon aria-hidden="true" />
              {pendingAction === "google" ? "Conectando con Google…" : "Continuar con Google"}
            </ActionButton>
            {canUsePasskeys && (
              <ActionButton
                type="button"
                onClick={handlePasskeyLogin}
                disabled={isBusy}
                aria-busy={pendingAction === "passkey" || undefined}
              >
                <RiFingerprintLine aria-hidden="true" />
                {pendingAction === "passkey" ? "Esperando confirmación…" : "Usar llave de acceso"}
              </ActionButton>
            )}
            {authError?.method === "alternative" && <InlineError role="alert">{authError.message}</InlineError>}
          </Alternatives>

          <InvitationNote>
            Si recibiste una invitación, abre el enlace que te enviaron para completar el registro.
          </InvitationNote>
        </Card>
        <LoginFooter>
          <LegalLinks />
          <p>© {new Date().getFullYear()} {APP_NAME}</p>
        </LoginFooter>
      </Frame>
    </Page>
  );
}

export default LoginTemplate;

const Page = styled.main`
  --login-muted: ${({ theme }) => `rgba(${theme.textRgba}, 0.76)`};
  --login-accent: ${({ theme }) => theme.body === "#202020" ? "#69ccfa" : "#08638f"};
  --login-border: ${({ theme }) => theme.body === "#202020" ? "#617d89" : "#7c8b9a"};
  --login-rule: ${({ theme }) => `rgba(${theme.textRgba}, 0.15)`};
  --login-error: ${({ theme }) => theme.body === "#202020" ? "#ffa399" : "#a52620"};

  display: grid;
  align-items: center;
  min-height: 100vh;
  min-height: 100dvh;
  padding: clamp(16px, 4.5vw, 40px);
  background: radial-gradient(800px 400px at 10% 10%, ${({ theme }) => theme.primary}10, transparent 5%),
    linear-gradient(135deg, ${({ theme }) => theme.primary}10, ${({ theme }) => theme.bgtotal});
  color: ${({ theme }) => theme.text};

  :where(a, button, input):focus-visible {
    outline: 2px solid var(--login-accent);
    outline-offset: 3px;
  }
`;

const Frame = styled.div`
  width: 100%;
  max-width: 440px;
  margin-inline: auto;
`;

const HomeLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  margin-bottom: 6px;
  color: var(--login-muted);
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;

  &:hover { color: var(--login-accent); text-decoration: underline; }
  svg { flex: none; width: 18px; height: 18px; }
`;

const Card = styled.section`
  padding: clamp(18px, 5.5vw, 32px);
  border: 1px solid var(--login-rule);
  border-radius: 18px;
  background: ${({ theme }) => theme.bgcards};
  box-shadow: 0 14px 42px ${({ theme }) => `rgba(${theme.textRgba}, 0.06)`};
`;

const Header = styled.header`
  img { display: block; width: 154px; max-width: 100%; height: auto; }

  h1 {
    margin: 16px 0 4px;
    font-size: clamp(28px, 6vw, 34px);
    font-weight: 700;
    letter-spacing: -0.035em;
    line-height: 1.2;
  }

  p { margin: 0; color: var(--login-muted); font-size: 14px; line-height: 1.55; }
`;

const Form = styled.form`
  display: grid;
  gap: 14px;
  margin-top: 22px;
`;

const Field = styled.div`
  display: grid;
  gap: 6px;

  label { font-size: 14px; font-weight: 600; line-height: 1.5; }

  input {
    --field-highlight: var(--login-accent);
    display: block;
    width: 100%;
    min-width: 0;
    min-height: 48px;
    padding: 10px 12px;
    border: 1px solid var(--login-border);
    border-radius: 9px;
    background: ${({ theme }) => theme.bgcards};
    color: inherit;
    font: inherit;
    font-size: 16px;
    transition: border-color 140ms ease-out, box-shadow 140ms ease-out;
  }

  input[aria-invalid="true"] {
    --field-highlight: var(--login-error);
    border-color: var(--field-highlight);
  }

  input:focus {
    border-color: var(--field-highlight);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--field-highlight) 18%, transparent);
  }

  input:focus-visible { outline-color: var(--field-highlight); }

  @media (prefers-reduced-motion: reduce) {
    input { transition: none; }
  }
`;

const PasswordInput = styled.div`
  position: relative;

  input { padding-inline-end: 90px; }

  button {
    position: absolute;
    inset-block: 2px;
    inset-inline-end: 3px;
    padding-inline: 9px;
  }
`;

const TextButton = styled.button`
  min-height: 44px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--login-accent);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  text-underline-offset: 3px;
  cursor: pointer;

  &:hover:not(:disabled) { text-decoration: underline; }
  &:disabled { opacity: 0.7; cursor: wait; }
`;

const RecoveryButton = styled(TextButton)`
  justify-self: end;
  margin-block: -2px -6px;
  padding: 6px 0;
`;

const ActionButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  min-height: 48px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--login-border);
  border-radius: 9px;
  background: ${({ theme }) => theme.bgcards};
  color: inherit;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  cursor: pointer;

  svg { width: 18px; height: 18px; flex: none; }
  &:hover:not(:disabled) { background: ${({ theme }) => theme.bgtotal}; }
  &:disabled { opacity: 0.7; cursor: wait; }
`;

const PrimaryButton = styled(ActionButton)`
  border-color: transparent;
  background: ${({ theme }) => theme.primary};
  color: #062d43;

  &:hover:not(:disabled) { background: #48bef8; }
`;

const Divider = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  margin-block: 14px;
  color: var(--login-muted);
  font-size: 13px;

  &::before,
  &::after {
    content: "";
    flex: 1;
    height: 1px;
    background: var(--login-rule);
  }
`;

const Alternatives = styled.div`
  display: grid;
  gap: 8px;
`;

const FieldError = styled.p`
  margin: 0;
  color: var(--login-error);
  font-size: 13px;
  line-height: 1.5;
`;

const InlineError = styled(FieldError)`
  padding: 9px 11px;
  border-inline-start: 2px solid currentColor;
  border-radius: 4px;
  background: color-mix(in srgb, var(--login-error) 9%, transparent);
`;

const InvitationNote = styled.p`
  margin: 18px 0 0;
  color: var(--login-muted);
  font-size: 13px;
  line-height: 1.55;
`;

const LoginFooter = styled.footer`
  margin-top: 12px;
  color: var(--login-muted);
  font-size: 12px;
  text-align: center;

  p { margin: 6px 0 0; }
`;
