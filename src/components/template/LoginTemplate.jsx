"use client";

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { RiArrowLeftLine, RiFingerprintLine } from 'react-icons/ri';
import styled, { keyframes, css } from 'styled-components';
import { Btnsave } from "../moleculas/Btnsave";
import { BtnNormal } from "../moleculas/BtnNormal";
import { InputText2 } from "../organismos/formularios/InputText2";
import { Title } from "../atomos/Title";
import { BrandLogo } from "../atomos/BrandLogo.jsx";
import { Footer } from "../organismos/Footer";
import { v } from "../../styles/variables";
import { Device } from "../../styles/breakpoints";
import { useAuthStore } from "../../store/AuthStore";
import {
  ROUTES,
  sanitizeInternalPath,
} from "../../lib/navigation/routes.js";
import { notify } from "../../lib/notifications/notify.js";
import PasswordRecoveryRequest from "../organismos/auth/PasswordRecoveryRequest.jsx";
import { getPasskeyErrorMessage, supportsPasskeys, usePasskeyOrigin } from "../../lib/auth/passkeys.js";

const GoogleIcon = v.iconogoogle;
const showLoginError = (message) => notify.error(message, { duration: 6000 });

const getLoginErrorMessage = (error, usingPasskey) => {
    const code = error?.code;
    const message = String(error?.message || '').toLowerCase();

    if (code === 'PROFILE_UNAVAILABLE') return 'No fue posible validar tu acceso. Inténtalo nuevamente.';
    if (code === 'UNAUTHORIZED_ROLE') return 'No tienes permisos de acceso.';
    if (code === 'ACCOUNT_SUSPENDED') return 'Esta cuenta se encuentra bloqueada temporalmente.';
    if (usingPasskey) {
        return getPasskeyErrorMessage(error, 'No se completó el acceso con llave. Puedes usar tu contraseña o Google.');
    }
    if (message.includes('invalid login credentials')) return 'Correo o contraseña incorrectos.';
    if (message.includes('email not confirmed')) return 'Confirma tu correo antes de iniciar sesión.';
    if (message.includes('too many requests') || message.includes('rate limit')) {
        return 'Demasiados intentos. Espera unos minutos antes de volver a intentarlo.';
    }

    return 'No fue posible iniciar sesión. Inténtalo de nuevo.';
};

const getOAuthErrorMessage = (errorCode, errorDescription) => {
    const description = String(errorDescription || '').toLowerCase();

    if (
        description.includes('no se permite el registro directo') ||
        description.includes('database error saving new user')
    ) {
        return 'Esta cuenta de Google no está registrada en el sistema. Solicita acceso a tu administrador.';
    }

    if (errorCode === 'access_denied') return 'Cancelaste el inicio de sesión con Google.';
    return 'No fue posible iniciar sesión con Google. Inténtalo nuevamente.';
};

export function LoginTemplate({ initialRecovery = false }) {
    const { loginWithEmail, loginWithPasskey, loginGoogle, authLoadingAction } = useAuthStore();
    const canUsePasskeys = usePasskeyOrigin() && supportsPasskeys();
    const emailRef = useRef(null);
    const passRef = useRef(null);
    const authActionInFlight = useRef(false);
    const [returnPath, setReturnPath] = useState(ROUTES.DASHBOARD);
    const [recoveringPassword, setRecoveringPassword] = useState(initialRecovery);
    const [recoveryEmail, setRecoveryEmail] = useState("");
    const [usingPasskey, setUsingPasskey] = useState(false);
    const [passkeyError, setPasskeyError] = useState("");

    useEffect(() => {
        if (!recoveringPassword) emailRef.current?.focus();
    }, [recoveringPassword]);

    useEffect(() => {
        const queryParams = new URLSearchParams(window.location.search);
        setReturnPath(
            sanitizeInternalPath(
                queryParams.get("next"),
                ROUTES.DASHBOARD,
            ),
        );

        // El callback PKCE devuelve errores como query params.
        const errorDescription = queryParams.get('error_description');
        const errorCode = queryParams.get('error');

        if (errorDescription || errorCode) {
            queryParams.delete('error');
            queryParams.delete('error_description');
            const remainingQuery = queryParams.toString();
            window.history.replaceState(
                null,
                '',
                `${window.location.pathname}${remainingQuery ? `?${remainingQuery}` : ''}`,
            );

            showLoginError(getOAuthErrorMessage(errorCode, errorDescription));
        }

        // --- B. DETECCIÓN DE ERRORES LOCALES (AuthContext) ---
        const localError = localStorage.getItem('auth_error');
        if (localError) {
            if (localError === 'unlinked_google') showLoginError("Cuenta no vinculada.");
            else if (localError === 'unauthorized_role') showLoginError("No tienes permisos de acceso.");
            else if (localError === 'profile_unavailable') showLoginError("No fue posible validar tu perfil.");
            localStorage.removeItem('auth_error');
        }
        
        if (emailRef.current) emailRef.current.focus();
    }, []);

    const beginAuthAction = () => {
        if (authActionInFlight.current || authLoadingAction) return false;
        authActionInFlight.current = true;
        setPasskeyError("");
        return true;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!beginAuthAction()) return;

        const email = emailRef.current?.value?.trim().toLowerCase();
        const password = passRef.current?.value;
        
        if (!email || !password) {
            authActionInFlight.current = false;
            return showLoginError('Ingresa correo y contraseña.');
        }
        
        try {
            await loginWithEmail(email, password);
            window.location.replace(returnPath);
        } catch (err) {
            showLoginError(getLoginErrorMessage(err));
        } finally {
            authActionInFlight.current = false;
        }
    };

    const handlePasskeyLogin = async () => {
        if (!beginAuthAction()) return;
        setUsingPasskey(true);

        try {
            await loginWithPasskey();
            window.location.replace(returnPath);
        } catch (error) {
            setPasskeyError(getLoginErrorMessage(error, true));
        } finally {
            setUsingPasskey(false);
            authActionInFlight.current = false;
        }
    };

    const handleGoogleLogin = async () => {
        if (!beginAuthAction()) return;

        try {
            await loginGoogle(returnPath);
        } catch (err) {
            console.error("Google Login Error:", err);
            showLoginError('No se pudo iniciar la conexión con Google.');
            authActionInFlight.current = false;
        }
    };

    if (recoveringPassword) return (
        <PasswordRecoveryRequest initialEmail={recoveryEmail} onBack={(email) => {
            setRecoveryEmail(email);
            setRecoveringPassword(false);
            const url = new URL(window.location.href);
            url.searchParams.delete("recovery");
            window.history.replaceState(null, "", `${url.pathname}${url.search}`);
        }} />
    );

    return (
        <Container>
            <BackgroundLayer />
            
            <Card>
                <HomeLink href={ROUTES.LANDING}>
                    <RiArrowLeftLine aria-hidden="true" />
                    <span>Volver al inicio</span>
                </HomeLink>

                <ContentLogo>
                    <BrandLogo variant="stacked" />
                </ContentLogo>

                <Title $paddingbottom="20px">Ingresar</Title>

                <Form onSubmit={handleSubmit}>
                    <InputWrapper>
                        <InputText2>
                            <input
                                ref={emailRef}
                                defaultValue={recoveryEmail}
                                className="form__field"
                                placeholder="Correo electrónico"
                                type="email"
                                autoComplete="email"
                                autoCapitalize="none"
                                autoCorrect="off"
                                spellCheck="false"
                                inputMode="email"
                                aria-label="Correo electrónico"
                            />
                        </InputText2>
                    </InputWrapper>

                    <InputWrapper>
                        <InputText2>
                            <input
                                ref={passRef}
                                className="form__field"
                                placeholder="Contraseña"
                                type="password"
                                autoComplete="current-password"
                                aria-label="Contraseña"
                            />
                        </InputText2>
                    </InputWrapper>

                    <ForgotPasswordButton type="button" disabled={authLoadingAction}
                        onClick={() => {
                            setRecoveryEmail(emailRef.current?.value || "");
                            setRecoveringPassword(true);
                        }}>¿Olvidaste tu contraseña?</ForgotPasswordButton>

                    <div className="actions">
                        <Btnsave
                            tipo="primary"
                            titulo={authLoadingAction && !usingPasskey ? "Cargando..." : "Ingresar"}
                            bgcolor="#1CB0F6"
                            color="255, 255, 255"
                            width="100%"
                            disabled={authLoadingAction}
                        />
                    </div>
                </Form>

                <Divider aria-hidden="true">
                    <span>o</span>
                </Divider>

                {canUsePasskeys && (
                    <>
                        <AlternativeWrap>
                            <BtnNormal
                                funcion={handlePasskeyLogin}
                                titulo={usingPasskey ? "Esperando confirmación…" : "Usar llave de acceso"}
                                icono={<RiFingerprintLine aria-hidden="true" />}
                                disabled={authLoadingAction}
                            />
                        </AlternativeWrap>
                        {passkeyError && <PasskeyError role="alert">{passkeyError}</PasskeyError>}
                    </>
                )}

                <AlternativeWrap>
                    <Btnsave
                        funcion={handleGoogleLogin}
                        titulo="Continuar con Google"
                        icono={<GoogleIcon />}
                        disabled={authLoadingAction}
                    />
                </AlternativeWrap>

                <Footer style={{ marginTop: 16 }} />
            </Card>
        </Container>
    );
}

export default LoginTemplate;

/* ---------------------- Styled components ---------------------- */

const fadeUp = keyframes`
  from { opacity: 0; transform: translateY(12px); }
  to   { opacity: 1; transform: translateY(0); }
`;

const floatY = keyframes`
  0% { transform: translateY(0); }
  50% { transform: translateY(-6px); }
  100% { transform: translateY(0); }
`;

const scaleIn = keyframes`
  from { opacity: 0; transform: scale(.98); }
  to { opacity: 1; transform: scale(1); }
`;

const reducedMotion = css`
  @media (prefers-reduced-motion: reduce) {
    animation: none !important;
    transition: none !important;
  }
`;

const Container = styled.div`
  min-height: 100vh;
  display:flex;
  align-items:center;
  justify-content:center;
  padding: 24px;
  position: relative;
  color: ${({ theme }) => theme.text};
  overflow: hidden;
`;

const BackgroundLayer = styled.div`
  position: absolute;
  inset: 0;
  /* Mantenemos el fondo sutil, pero ajustamos para que funcione en ambos modos si es necesario */
  background: radial-gradient(800px 400px at 10% 10%, ${({theme})=>theme.primary}10, transparent 5%),
              linear-gradient(135deg, ${({theme})=>theme.primary}10, ${({theme})=>theme.bgtotal});
  z-index: 0;
  pointer-events: none;
`;

const Card = styled.div`
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 420px;
  margin: 20px;
  padding: 28px;
  border-radius: 16px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  backdrop-filter: blur(8px);
  
  /* CORRECCIÓN: Usar variables del tema para el fondo */
  background: ${({ theme }) => theme.bgcards};
  box-shadow: ${({ theme }) => theme.boxshadowGray || '0 10px 30px rgba(0,0,0,0.1)'};
  
  transform-origin: center;
  animation: ${fadeUp} 420ms ease-out, ${scaleIn} 380ms ease-out;
  ${reducedMotion}

  @media ${Device.tablet} {
    padding: 36px;
  }
`;

const HomeLink = styled(Link)`
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid color-mix(in srgb, currentColor 60%, transparent);
  border-radius: 10px;
  background: ${({ theme }) => theme.bgcards};
  color: ${({ theme }) => theme.text};
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
  transition: background-color .18s ease, border-color .18s ease;

  svg {
    width: 18px;
    height: 18px;
    flex-shrink: 0;
  }

  &:hover {
    background: ${({ theme }) => theme.bg2};
    border-color: currentColor;
  }

  &:active {
    background: ${({ theme }) => theme.bg4};
  }

  &:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 4px;
  }

  ${reducedMotion}
`;

const ContentLogo = styled.section`
  display: flex;
  justify-content: center;
  margin-bottom: 6px;

  img {
    width: 116px;
    max-width: 100%;
    height: auto;
    filter: drop-shadow(0 4px 16px rgba(16,20,40,0.06));
    transform-origin: center;
    animation: ${floatY} 3.6s ease-in-out infinite;
    ${reducedMotion}
  }
`;

const Form = styled.form`
  display:flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 6px;
`;

const ForgotPasswordButton = styled.button`
  align-self: flex-end;
  min-height: 44px;
  margin-top: -4px;
  padding: 8px 0;
  border: 0;
  background: transparent;
  color: ${({ theme }) => theme.body === "#202020" ? "#69ccfa" : "#0874a8"};
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  text-underline-offset: 4px;
  &:hover { text-decoration: underline; }
  &:focus-visible { outline: 2px solid currentColor; outline-offset: 4px; border-radius: 4px; }
  &:disabled { opacity: 0.7; cursor: wait; }
`;

const InputWrapper = styled.div`
  .form__field {
    width: 100%;
    padding: 12px 14px;
    border-radius: 10px;
    
    /* CORRECCIÓN: Colores dinámicos para el input */
    border: 1px solid ${({ theme }) => theme.bg4};
    background: ${({ theme }) => theme.bgtotal};
    color: ${({ theme }) => theme.text};
    
    box-shadow: 0 1px 0 rgba(16,20,40,0.02) inset;
    transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease;
    font-size: 14px;
    outline: none;
    -webkit-appearance: none;
    appearance: none;
  }

  .form__field::placeholder {
    color: ${({ theme }) => theme.text};
    opacity: 0.5;
  }

  .form__field:focus {
    transform: translateY(-2px);
    border-color: ${({ theme }) => theme.primary || '#1CB0F6'};
    box-shadow: 0 6px 18px rgba(28,176,246,0.12);
  }

  ${reducedMotion}
`;

const Divider = styled.div`
  display:flex;
  align-items:center;
  gap: 12px;
  margin: 8px 0;
  color: ${({ theme }) => theme.text};
  opacity: 0.6;
  font-size: 13px;
  width: 100%;

  &::before, &::after {
    content: "";
    height: 1px;
    flex: 1;
    /* CORRECCIÓN: Color de línea dinámico */
    background: ${({ theme }) => theme.bg4};
    border-radius: 2px;
  }

  span {
    padding: 6px 8px;
    border-radius: 999px;
    /* CORRECCIÓN: Fondo y texto dinámico para el separador 'o' */
    background: ${({ theme }) => theme.bgtotal};
    box-shadow: 0 1px 0 rgba(16,20,40,0.02);
    font-weight: 600;
    color: ${({ theme }) => theme.text};
    font-size: 12px;
  }
`;

const AlternativeWrap = styled.div`
  display:flex;
  justify-content: center;
  margin-top: 6px;

  button, 
  .btn {
    width: 100%;
    max-width: 100%;
    transition: transform .14s ease, box-shadow .14s ease;
    border-radius: 10px;
  }

  button:hover,
  .btn:hover {
    transform: translateY(-3px) scale(1.01);
    box-shadow: 0 8px 20px rgba(24,24,40,0.08);
  }

  ${reducedMotion}
`;

const PasskeyError = styled.p`
  margin: 0;
  font-size: 14px;
  line-height: 1.5;
`;
