import React, { useEffect, useId, useRef, useState } from "react";
import styled from "styled-components";
import QRCode from "react-qr-code";
import {
  BiArrowBack,
  BiBadgeCheck,
  BiCheckCircle,
  BiChevronRight,
  BiCopy,
  BiEnvelope,
  BiLink,
  BiLockAlt,
  BiPhone,
  BiPrinter,
  BiQr,
  BiRefresh,
  BiTrash,
  BiUnlink,
  BiUser,
} from "react-icons/bi";
import { PhotoUploader } from "../../moleculas/PhotoUploader";
import { InputText2 } from "./InputText2";
import { Btnsave } from "../../moleculas/Btnsave";
import { v } from "../../../styles/variables";
import { Modal } from "../Modal";
import {
  createDelegateInvitation,
  getActiveDelegateInvitation,
  getLinkedDelegateAccountService,
  revokeDelegateInvitation,
  unlinkTeamDelegateService,
  updateLinkedDelegateAccountService,
} from "../../../services/delegates";
import { FIELD_LIMITS, validateOptionalEmail } from "../../../utils/entityValidation";
import { maxLengthFeedback } from "../../../utils/maxLengthFeedback";
import { addCalendarMonth } from "../../../utils/dateUtils.js";

const TEAM_FORM_PANEL = "form";
const TEAM_INVITE_PANEL = "invite";
const TEAM_DELEGATE_PANEL = "delegate";
const DELEGATE_SUCCESS_RETURN_DELAY_MS = 500;
const DELEGATE_SUCCESS_NOTICE_DURATION_MS = 4000;

const EMPTY_DELEGATE_PROFILE_FORM = {
  fullName: "",
  email: "",
  password: "",
  reason: "",
};

const normalizeDelegateName = (value = "") =>
  value.normalize("NFC").trim().replace(/\s+/g, " ");

const normalizeDelegateEmail = (value = "") => value.trim().toLowerCase();

export function TeamForm({
  form,
  onFormChange,
  onSave,
  isUploading,
  preview,
  originalFile,
  onFileChange,
  onClearImage,
  showToast,
  teamToEdit,
  allowStatusEdit = true,
  canManageDelegateLink = true,
  teamId = null,
  linkedDelegateAssignment = null,
  onDelegateLinkStateChanged,
  onInvitePanelChange,
  saveLabel = "Guardar Equipo",
}) {
  const containerRef = useRef(null);
  const colorTextRef = useRef(null);
  const colorInputRef = useRef(null);
  const invitationQrRef = useRef(null);
  const hasLoadedInvitationRef = useRef(false);
  const delegateReturnTimerRef = useRef(null);
  const delegateNoticeTimerRef = useRef(null);
  const unlinkButtonRef = useRef(null);
  const unlinkDialogRef = useRef(null);
  const unlinkChoiceName = useId();
  const [activePanel, setActivePanel] = useState(TEAM_FORM_PANEL);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteDuration, setInviteDuration] = useState("week");
  const [activeInvitation, setActiveInvitation] = useState(null);
  const [loadingInvitation, setLoadingInvitation] = useState(false);
  const [inviteActionLoading, setInviteActionLoading] = useState(false);
  const [unlinkStage, setUnlinkStage] = useState("");
  const [unlinkError, setUnlinkError] = useState("");
  const [showUnlinkConfirm, setShowUnlinkConfirm] = useState(false);
  const [unlinkDeleteAccount, setUnlinkDeleteAccount] = useState(null);
  const [delegateProfileForm, setDelegateProfileForm] = useState(
    EMPTY_DELEGATE_PROFILE_FORM,
  );
  const [loadingDelegateProfile, setLoadingDelegateProfile] = useState(false);
  const [savingDelegateProfile, setSavingDelegateProfile] = useState(false);
  const [delegateSaveSucceeded, setDelegateSaveSucceeded] = useState(false);
  const [showDelegateSavedNotice, setShowDelegateSavedNotice] = useState(false);
  const [showDelegateChangeConfirm, setShowDelegateChangeConfirm] = useState(false);
  const [clientOrigin, setClientOrigin] = useState("");
  const [delegateOriginalProfile, setDelegateOriginalProfile] = useState({
    fullName: "",
    email: "",
  });

  const isLinkedDelegate = Boolean(linkedDelegateAssignment?.delegate_profile_id);
  const unlinkLoading = Boolean(unlinkStage);
  const delegateDisplayName = (form.delegate_name || "").trim();
  const delegateInputDisplay = isLinkedDelegate
    ? delegateDisplayName || "Delegado vinculado"
    : delegateDisplayName;
  const invitationUrl = activeInvitation?.token && clientOrigin
    ? `${clientOrigin}/delegate/invitation/${activeInvitation.token}`
    : "";

  useEffect(() => {
    setClientOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    const color = form.color || "#000000";
    if (containerRef.current) {
      containerRef.current.style.setProperty("--team-color", color);
    }
    if (colorTextRef.current) {
      colorTextRef.current.innerText = color;
    }
    if (colorInputRef.current) {
      colorInputRef.current.value = color;
    }
  }, [form.color]);

  useEffect(() => {
    window.clearTimeout(delegateReturnTimerRef.current);
    window.clearTimeout(delegateNoticeTimerRef.current);
    setActivePanel(TEAM_FORM_PANEL);
    setShowUnlinkConfirm(false);
    setActiveInvitation(null);
    setInviteName("");
    setInviteEmail("");
    setInviteDuration("week");
    setDelegateProfileForm(EMPTY_DELEGATE_PROFILE_FORM);
    setLoadingDelegateProfile(false);
    setDelegateSaveSucceeded(false);
    setShowDelegateSavedNotice(false);
    setShowDelegateChangeConfirm(false);
    setDelegateOriginalProfile({ fullName: "", email: "" });
    hasLoadedInvitationRef.current = false;
  }, [teamId]);

  useEffect(
    () => () => {
      window.clearTimeout(delegateReturnTimerRef.current);
      window.clearTimeout(delegateNoticeTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!showUnlinkConfirm || !isLinkedDelegate) return undefined;

    const dialog = unlinkDialogRef.current;
    if (!dialog) return undefined;
    const trigger = unlinkButtonRef.current;
    const formElement = containerRef.current;
    dialog.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (!dialog.querySelector('[aria-busy="true"]')) {
          setShowUnlinkConfirm(false);
        }
      }

      if (event.key !== "Tab") return;

      const firstChoice = dialog.querySelector("input:checked") || dialog.querySelector("input");
      const lastAction = [...dialog.querySelectorAll("button:not(:disabled)")].at(-1);
      if (!lastAction) {
        event.preventDefault();
        return;
      }

      if (event.shiftKey && (event.target === dialog || event.target.type === "radio")) {
        event.preventDefault();
        lastAction.focus();
      } else if (!event.shiftKey && event.target === lastAction) {
        event.preventDefault();
        firstChoice?.focus();
      }
    };

    dialog.addEventListener("keydown", handleKeyDown);
    return () => {
      dialog.removeEventListener("keydown", handleKeyDown);
      const focusTarget = trigger?.isConnected
        ? trigger
        : formElement?.querySelector('input[name="delegate_name"]');
      focusTarget?.focus();
    };
  }, [showUnlinkConfirm, isLinkedDelegate]);

  useEffect(() => {
    if (unlinkLoading) unlinkDialogRef.current?.focus();
  }, [unlinkLoading]);

  useEffect(() => {
    if (
      !canManageDelegateLink ||
      activePanel !== TEAM_INVITE_PANEL ||
      !teamId ||
      isLinkedDelegate ||
      hasLoadedInvitationRef.current
    ) {
      return undefined;
    }

    let ignore = false;
    hasLoadedInvitationRef.current = true;

    const loadInvitation = async () => {
      setLoadingInvitation(true);

      try {
        const invitation = await getActiveDelegateInvitation(teamId);
        if (ignore) return;

        setActiveInvitation(invitation);
        setInviteEmail(invitation?.invited_email || "");
      } catch (error) {
        if (!ignore) {
          showToast?.(
            error.message || "No se pudo cargar la invitacion activa.",
            "error"
          );
        }
      } finally {
        if (!ignore) {
          setLoadingInvitation(false);
        }
      }
    };

    loadInvitation();

    return () => {
      ignore = true;
    };
  }, [activePanel, canManageDelegateLink, isLinkedDelegate, showToast, teamId]);

  const handleColorInput = (event) => {
    const value = event.target.value;
    if (containerRef.current) {
      containerRef.current.style.setProperty("--team-color", value);
    }
    if (colorTextRef.current) {
      colorTextRef.current.innerText = value;
    }
  };

  const handleColorChange = (event) => {
    onFormChange(event);
  };

  const handleInviteEmailChange = (event) => {
    setInviteEmail(event.target.value);
  };

  const handleInviteNameChange = (event) => {
    setInviteName(event.target.value);
  };

  const handleDelegateProfileChange = (event) => {
    const { name, value } = event.target;
    setDelegateProfileForm((current) => ({ ...current, [name]: value }));
    setShowDelegateChangeConfirm(false);
  };

  const openInvitePanel = (event) => {
    event.preventDefault();
    setActivePanel(TEAM_INVITE_PANEL);
    setShowUnlinkConfirm(false);
    onInvitePanelChange?.(true);
  };

  const openDelegateProfilePanel = async (event) => {
    event.preventDefault();

    if (!canManageDelegateLink || !teamId || !isLinkedDelegate) return;

    setActivePanel(TEAM_DELEGATE_PANEL);
    setShowUnlinkConfirm(false);
    setDelegateSaveSucceeded(false);
    setShowDelegateSavedNotice(false);
    setShowDelegateChangeConfirm(false);
    setDelegateOriginalProfile({
      fullName: normalizeDelegateName(delegateDisplayName),
      email: "",
    });
    setDelegateProfileForm({
      fullName: delegateDisplayName,
      email: "",
      password: "",
      reason: "",
    });
    onInvitePanelChange?.(true);

    setLoadingDelegateProfile(true);
    try {
      const account = await getLinkedDelegateAccountService(teamId);
      setDelegateProfileForm((current) => ({
        ...current,
        email: account?.email || "",
        password: "",
      }));
      setDelegateOriginalProfile((current) => ({
        ...current,
        email: normalizeDelegateEmail(account?.email || ""),
      }));
    } catch (error) {
      showToast?.(
        error.message ||
          "No se pudo obtener el correo actual. Puedes escribir uno nuevo.",
        "error",
      );
    } finally {
      setLoadingDelegateProfile(false);
    }
  };

  const goBackToForm = (event) => {
    event.preventDefault();
    setShowDelegateChangeConfirm(false);
    setActivePanel(TEAM_FORM_PANEL);
    onInvitePanelChange?.(false);
  };

  const getDelegateChangedFields = () => {
    const fields = [];
    const nextName = normalizeDelegateName(delegateProfileForm.fullName);
    const nextEmail = normalizeDelegateEmail(delegateProfileForm.email);

    if (nextName !== normalizeDelegateName(delegateOriginalProfile.fullName)) {
      fields.push("name");
    }
    if (nextEmail && nextEmail !== normalizeDelegateEmail(delegateOriginalProfile.email)) {
      fields.push("email");
    }
    if (delegateProfileForm.password) fields.push("password");

    return fields;
  };

  const handleSaveDelegateProfile = async (event, confirmed = false) => {
    event.preventDefault();

    if (
      loadingDelegateProfile ||
      savingDelegateProfile ||
      delegateSaveSucceeded
    ) {
      return;
    }

    const fullName = normalizeDelegateName(delegateProfileForm.fullName);
    const emailValidation = validateOptionalEmail(delegateProfileForm.email);
    const password = delegateProfileForm.password;
    const reason = normalizeDelegateName(delegateProfileForm.reason);
    const changedFields = getDelegateChangedFields();
    const changesCredentials = changedFields.some((field) =>
      ["email", "password"].includes(field),
    );

    if (!fullName) {
      showToast?.("El nombre del delegado es obligatorio.", "error");
      return;
    }
    if (emailValidation.error) {
      showToast?.(emailValidation.error, "error");
      return;
    }
    if (password && password.length < 8) {
      showToast?.(
        "La nueva contrasena debe tener al menos 8 caracteres.",
        "error",
      );
      return;
    }
    if (!changedFields.length) {
      showToast?.("No hay cambios para guardar.", "error");
      return;
    }
    if (
      reason.length > 240 ||
      (reason.length > 0 && reason.length < 5) ||
      (changesCredentials && !reason)
    ) {
      showToast?.(
        changesCredentials
          ? "Escribe un motivo de entre 5 y 240 caracteres para cambiar los datos de acceso."
          : "El motivo es opcional, pero si lo agregas debe tener entre 5 y 240 caracteres.",
        "error",
      );
      return;
    }

    if (changesCredentials && !confirmed) {
      setShowDelegateChangeConfirm(true);
      return;
    }

    setSavingDelegateProfile(true);
    setDelegateSaveSucceeded(false);
    setShowDelegateChangeConfirm(false);

    try {
      const result = await updateLinkedDelegateAccountService({
        teamId,
        fullName,
        email: emailValidation.value,
        password,
        reason,
        confirmed: true,
      });
      const updatedTeam = result?.team;
      const nextFullName = updatedTeam?.delegate_name || fullName;

      setDelegateProfileForm({
        fullName: nextFullName,
        email: result?.email || emailValidation.value,
        password: "",
        reason: "",
      });
      setDelegateOriginalProfile({
        fullName: normalizeDelegateName(nextFullName),
        email: normalizeDelegateEmail(result?.email || emailValidation.value),
      });

      onFormChange?.({
        target: { name: "delegate_name", value: nextFullName },
      });
      onDelegateLinkStateChanged?.({
        teamId,
        delegateName: nextFullName,
        contactPhone: form.contact_phone || "",
        delegateAssignment: linkedDelegateAssignment,
      });

      setDelegateSaveSucceeded(true);
      showToast?.("Cambios del delegado aplicados correctamente.", "success");

      window.clearTimeout(delegateReturnTimerRef.current);
      window.clearTimeout(delegateNoticeTimerRef.current);
      delegateReturnTimerRef.current = window.setTimeout(() => {
        setActivePanel(TEAM_FORM_PANEL);
        onInvitePanelChange?.(false);
        setDelegateSaveSucceeded(false);
        setShowDelegateSavedNotice(true);

        delegateNoticeTimerRef.current = window.setTimeout(() => {
          setShowDelegateSavedNotice(false);
        }, DELEGATE_SUCCESS_NOTICE_DURATION_MS);
      }, DELEGATE_SUCCESS_RETURN_DELAY_MS);
    } catch (error) {
      showToast?.(
        error.message || "No se pudo actualizar la informacion del delegado.",
        "error",
      );
    } finally {
      setSavingDelegateProfile(false);
    }
  };

  const copyInvitationLink = async (event) => {
    event.preventDefault();

    if (!invitationUrl) return;

    try {
      await navigator.clipboard.writeText(invitationUrl);
      showToast?.("Enlace copiado.", "success");
    } catch {
      showToast?.("No se pudo copiar el enlace.", "error");
    }
  };

  const printInvitation = (event) => {
    event.preventDefault();

    const qrSvg = invitationQrRef.current?.querySelector("svg");
    if (!invitationUrl || !qrSvg) {
      showToast?.("No hay un QR de invitacion listo para imprimir.", "error");
      return;
    }

    const printWindow = window.open("", "_blank", "width=700,height=800");
    if (!printWindow) {
      showToast?.("Permite abrir ventanas emergentes para imprimir la invitacion.", "error");
      return;
    }

    const printDocument = printWindow.document;
    printDocument.open();
    printDocument.write(`<!doctype html>
      <html lang="es">
        <head>
          <meta charset="utf-8" />
          <title>Invitación para delegado</title>
          <style>
            @page { size: A4; margin: 18mm; }
            body { margin: 0; padding: 24px; font: 16px Arial, sans-serif; color: #0f172a; }
            main { max-width: 540px; margin: 32px auto; text-align: center; }
            h1 { margin: 0 0 8px; font-size: 26px; }
            .team { margin: 0 0 20px; font-size: 20px; font-weight: 700; }
            .instruction { margin: 0 0 24px; line-height: 1.5; }
            .qr { display: inline-flex; padding: 14px; background: #fff; }
            .qr svg { width: 72mm; height: 72mm; }
            .link { margin: 24px 0 0; overflow-wrap: anywhere; font-size: 13px; line-height: 1.5; }
            .expiry { margin-top: 18px; font-size: 14px; }
            .print-button { display: block; margin: 0 0 24px auto; padding: 10px 16px; border: 0; border-radius: 8px; background: #0f172a; color: #fff; font: inherit; cursor: pointer; }
            @media print { body { padding: 0; } main { margin: 24mm auto 0; } .print-button { display: none; } }
          </style>
        </head>
        <body>
          <button class="print-button" id="print-button" type="button">Imprimir</button>
          <main>
            <h1>Invitación para delegado</h1>
            <p class="team" id="team-name"></p>
            <p class="instruction">Escanea este código QR para registrarte como delegado del equipo.</p>
            <div class="qr" id="invitation-qr"></div>
            <p class="link" id="invitation-link"></p>
            <p class="expiry" id="invitation-expiry"></p>
          </main>
        </body>
      </html>`);
    printDocument.close();

    printDocument.getElementById("team-name").textContent = form.name || "Equipo";
    printDocument.getElementById("invitation-qr").appendChild(qrSvg.cloneNode(true));
    printDocument.getElementById("invitation-link").textContent = invitationUrl;
    printDocument.getElementById("invitation-expiry").textContent =
      `Válida hasta el ${new Date(activeInvitation.expires_at).toLocaleString("es-MX")}`;
    printDocument.getElementById("print-button").addEventListener("click", () => {
      printWindow.print();
    });

    printWindow.requestAnimationFrame(() => {
      printWindow.focus();
      printWindow.print();
    });
  };

  const handleGenerateInvitation = async (event) => {
    event.preventDefault();

    if (!teamId) {
      showToast?.(
        "Guarda el equipo primero para habilitar el enlace de delegado.",
        "error"
      );
      return;
    }

    const emailValidation = validateOptionalEmail(inviteEmail);
    if (emailValidation.error) {
      showToast?.(emailValidation.error, "error");
      return;
    }
    setInviteEmail(emailValidation.value);

    setInviteActionLoading(true);

    try {
      const response = await createDelegateInvitation({
        teamId,
        invitedName: inviteName.trim() || null,
        invitedEmail: emailValidation.value || null,
        invitedPhone: form.contact_phone || null,
        expiresAt: inviteDuration === "month" ? addCalendarMonth().toISOString() : null,
      });

      setActiveInvitation({
        id: response.invitation_id,
        team_id: teamId,
        token: response.token,
        invited_name: inviteName.trim() || null,
        invited_email: emailValidation.value || null,
        invited_phone: form.contact_phone || null,
        expires_at: response.expires_at,
      });

      showToast?.(
        "Enlace generado. Si habia otro activo, quedo revocado automaticamente.",
        "success"
      );
    } catch (error) {
      showToast?.(error.message || "No se pudo generar la invitacion.", "error");
    } finally {
      setInviteActionLoading(false);
    }
  };

  const handleRevokeInvitation = async (event) => {
    event.preventDefault();

    if (!activeInvitation?.id) return;

    setInviteActionLoading(true);

    try {
      await revokeDelegateInvitation(activeInvitation.id);
      setActiveInvitation(null);
      showToast?.("Invitacion revocada.", "success");
    } catch (error) {
      showToast?.(error.message || "No se pudo revocar la invitacion.", "error");
    } finally {
      setInviteActionLoading(false);
    }
  };

  const openUnlinkConfirm = () => {
    setUnlinkDeleteAccount(null);
    setUnlinkError("");
    setShowUnlinkConfirm(true);
  };

  const handleUnlinkDelegate = async () => {
    if (unlinkDeleteAccount === null || unlinkLoading) return;

    if (!teamId) {
      showToast?.("No se encontro el equipo para desvincular al delegado.", "error");
      return;
    }

    setUnlinkError("");
    setUnlinkStage(unlinkDeleteAccount ? "preparing" : "unlinking");
    let teamUnlinked = false;

    try {
      const unlinkOptions = {
        teamId,
        deleteAccount: unlinkDeleteAccount,
        delegateProfileId: linkedDelegateAssignment?.delegate_profile_id,
      };
      if (unlinkDeleteAccount) {
        const prepared = await unlinkTeamDelegateService({
          ...unlinkOptions,
          prepareOnly: true,
        });
        if (prepared?.success !== true) {
          throw new Error("No se pudieron proteger las imágenes del delegado.");
        }
        setUnlinkStage("deleting");
      }
      const response = await unlinkTeamDelegateService(unlinkOptions);
      teamUnlinked = response?.success === true;

      if (!teamUnlinked || (unlinkDeleteAccount && response.accountDeleted !== true)) {
        throw new Error(
          response?.warning ||
            response?.message ||
            (unlinkDeleteAccount
              ? "No se pudo confirmar la eliminación de la cuenta del delegado."
              : "No se pudo confirmar la desvinculación del delegado."),
        );
      }

      showToast?.(
        response.message || "Delegado desvinculado.",
        "success",
      );
    } catch (error) {
      teamUnlinked ||= error.teamUnlinked === true;
      const message = error.message || "No se pudo desvincular la cuenta del delegado.";
      if (teamUnlinked) showToast?.(message, "error");
      else setUnlinkError(message);
    } finally {
      if (teamUnlinked) {
        onDelegateLinkStateChanged?.({
          teamId,
          delegateName: form.delegate_name || "",
          contactPhone: form.contact_phone || "",
          delegateAssignment: null,
        });
        setShowUnlinkConfirm(false);
        setActiveInvitation(null);
      }
      setUnlinkStage("");
    }
  };

  const renderInvitePanel = () => (
    <PanelShell>
      <PanelHeader>
        <PanelBackButton type="button" onClick={goBackToForm}>
          <BiArrowBack />
          <span>Volver al equipo</span>
        </PanelBackButton>
        <strong>Vincular delegado por QR o enlace</strong>
      </PanelHeader>

      <InvitePanelContentRow>
        <PanelCard>
          <FieldGroup>
            <label htmlFor="team-delegate-name">Nombre sugerido del delegado</label>
            <InputText2>
              <input
                id="team-delegate-name"
                className="form__field"
                name="invite_name"
                value={inviteName}
                onChange={handleInviteNameChange}
                placeholder={delegateDisplayName || "Ej. Juan Pérez"}
                {...maxLengthFeedback(FIELD_LIMITS.delegateName)}
              />
              <BiUser className="field-icon" />
            </InputText2>
          </FieldGroup>

          <FieldGroup>
            <label htmlFor="team-delegate-email">Correo sugerido</label>
            <InputText2>
              <input
                id="team-delegate-email"
                className="form__field"
                name="invite_email"
                type="email"
                value={inviteEmail}
                onChange={handleInviteEmailChange}
                placeholder="Correo para el registro"
                {...maxLengthFeedback(FIELD_LIMITS.email)}
              />
              <BiEnvelope className="field-icon" />
            </InputText2>
          </FieldGroup>

          <FieldGroup>
            <label htmlFor="team-delegate-phone">Telefono sugerido (opcional)</label>
            <InputText2>
              <input
                id="team-delegate-phone"
                className="form__field"
                name="contact_phone"
                type="tel"
                value={form.contact_phone || ""}
                onChange={onFormChange}
                placeholder="Telefono del delegado"
                {...maxLengthFeedback(FIELD_LIMITS.phone)}
              />
              <BiPhone className="field-icon" />
            </InputText2>
          </FieldGroup>

          <FieldGroup>
            <label htmlFor="team-delegate-expiration">Vigencia del enlace</label>
            <SelectStyled
              id="team-delegate-expiration"
              value={inviteDuration}
              onChange={(event) => setInviteDuration(event.target.value)}
              disabled={!teamId || inviteActionLoading}
            >
              <option value="week">7 días</option>
              <option value="month">1 mes</option>
            </SelectStyled>
          </FieldGroup>

          {!teamId && (
            <PanelNotice $tone="warning">
              Guarda el equipo primero para generar el QR o el enlace de registro.
            </PanelNotice>
          )}

          <PrimaryActions>
            <ActionButton
              type="button"
              onClick={handleGenerateInvitation}
              disabled={!teamId || inviteActionLoading}
              $tone="primary"
            >
              {activeInvitation ? <BiRefresh /> : <BiLink />}
              <span>
                {inviteActionLoading
                  ? "Generando..."
                  : activeInvitation
                    ? "Regenerar enlace"
                    : "Generar enlace"}
              </span>
            </ActionButton>
          </PrimaryActions>
        </PanelCard>

        <div className="invitation-side">
          {loadingInvitation ? (
            <StatusBox>Cargando invitacion activa...</StatusBox>
          ) : activeInvitation ? (
            <InvitationBox>
              <IconButton
                className="revoke-btn"
                type="button"
                onClick={handleRevokeInvitation}
                disabled={inviteActionLoading}
                title="Revocar invitacion"
              >
                <BiTrash />
              </IconButton>

              <div className="top">
                <span className="eyebrow">Invitacion activa</span>
                <h4>Lista para compartir</h4>
                <p>
                  Expira el <b>{new Date(activeInvitation.expires_at).toLocaleString()}</b>
                </p>
              </div>

              <div className="share-grid">
                <div className="qr-preview">
                  <div className="qr-card" ref={invitationQrRef}>
                    <QRCode
                      size={180}
                      value={invitationUrl}
                      bgColor="transparent"
                      fgColor="#0f172a"
                    />
                  </div>
                  <ActionButton
                    type="button"
                    onClick={printInvitation}
                    disabled={!invitationUrl || inviteActionLoading}
                  >
                    <BiPrinter />
                    <span>Imprimir invitación</span>
                  </ActionButton>
                </div>

                <div className="link-panel">
                  <label htmlFor="team-delegate-registration-link">Link de registro</label>
                  <div className="copy-row">
                    <input id="team-delegate-registration-link" readOnly value={invitationUrl} />
                    <button type="button" onClick={copyInvitationLink} aria-label="Copiar link de registro">
                      <BiCopy />
                    </button>
                  </div>

                  <InfoList>
                    {activeInvitation.invited_name && (
                      <span>
                        <BiUser />
                        {activeInvitation.invited_name}
                      </span>
                    )}
                    {inviteEmail && (
                      <span>
                        <BiEnvelope />
                        {inviteEmail}
                      </span>
                    )}
                    {form.contact_phone && (
                      <span>
                        <BiPhone />
                        {form.contact_phone}
                      </span>
                    )}
                  </InfoList>
                </div>
              </div>
            </InvitationBox>
          ) : (
            <StatusBox>No hay una invitacion activa para este equipo.</StatusBox>
          )}
        </div>
      </InvitePanelContentRow>
    </PanelShell>
  );

  const renderDelegateProfilePanel = () => {
    const changesCredentials = getDelegateChangedFields().some((field) =>
      ["email", "password"].includes(field),
    );

    return (
      <PanelShell>
      <PanelHeader>
        <PanelBackButton
          type="button"
          onClick={goBackToForm}
          disabled={loadingDelegateProfile || savingDelegateProfile}
        >
          <BiArrowBack />
          <span>Volver al equipo</span>
        </PanelBackButton>
        <strong>Editar informacion del delegado</strong>
        <p>
          Actualiza el nombre visible o, si lo necesitas, sus datos de acceso.
        </p>
      </PanelHeader>

      <PanelCard>
        <FieldGroup>
          <label htmlFor="linked-delegate-name">Nombre del delegado</label>
          <InputText2>
            <input
              id="linked-delegate-name"
              className="form__field"
              name="fullName"
              value={delegateProfileForm.fullName}
              onChange={handleDelegateProfileChange}
              placeholder="Nombre completo"
              required
              disabled={loadingDelegateProfile || savingDelegateProfile}
              {...maxLengthFeedback(FIELD_LIMITS.delegateName)}
            />
            <BiUser className="field-icon" />
          </InputText2>
        </FieldGroup>

        <FieldGroup>
          <label htmlFor="linked-delegate-email">Correo del delegado</label>
          <InputText2>
            <input
              id="linked-delegate-email"
              className="form__field"
              name="email"
              type="email"
              value={delegateProfileForm.email}
              onChange={handleDelegateProfileChange}
              placeholder={
                loadingDelegateProfile
                  ? "Obteniendo correo actual..."
                  : "Escribe un correo nuevo"
              }
              disabled={loadingDelegateProfile || savingDelegateProfile}
              autoComplete="off"
              {...maxLengthFeedback(FIELD_LIMITS.email)}
            />
            <BiEnvelope className="field-icon" />
          </InputText2>
        </FieldGroup>

        <FieldGroup>
          <label htmlFor="linked-delegate-password">
            Nueva contrasena <span>(opcional)</span>
          </label>
          <InputText2>
            <input
              id="linked-delegate-password"
              className="form__field"
              name="password"
              type="password"
              value={delegateProfileForm.password}
              onChange={handleDelegateProfileChange}
              placeholder="Dejala vacia para conservar la actual"
              disabled={loadingDelegateProfile || savingDelegateProfile}
              autoComplete="new-password"
              minLength={8}
            />
            <BiLockAlt className="field-icon" />
          </InputText2>
        </FieldGroup>

        <FieldGroup>
          <label htmlFor="linked-delegate-reason">
            Motivo del cambio
            <span>{changesCredentials ? " (obligatorio)" : " (opcional)"}</span>
          </label>
          <ReasonTextarea
            id="linked-delegate-reason"
            name="reason"
            value={delegateProfileForm.reason}
            onChange={handleDelegateProfileChange}
            placeholder={
              changesCredentials
                ? "Ej. Correccion solicitada por el delegado"
                : "Opcional al cambiar solo el nombre"
            }
            disabled={loadingDelegateProfile || savingDelegateProfile}
            required={changesCredentials}
            minLength={5}
            maxLength={240}
            rows={3}
          />
          <FieldHint>
            {changesCredentials
              ? "Se guardara en el historial de seguridad y se mostrara al delegado."
              : "Si lo dejas vacio, se registrara automaticamente como un cambio de nombre."}
          </FieldHint>
        </FieldGroup>

        <PanelNotice>
          El correo actual se carga cuando esta disponible. La contrasena actual no puede
          mostrarse: deja ese campo vacio para conservarla o escribe una nueva para cambiarla.
        </PanelNotice>

        {showDelegateChangeConfirm ? (
          <DelegateChangeConfirmation role="alert" aria-live="assertive">
            <div className="confirmation-copy">
              <strong>Confirma los cambios de acceso</strong>
              <p>
                Se modificaran las credenciales seleccionadas y el delegado recibira
                un aviso inmediato. La accion quedara registrada en la auditoria.
              </p>
            </div>
            <ChangedFieldList aria-label="Campos que se modificaran">
              {getDelegateChangedFields().map((field) => (
                <span key={field}>
                  {field === "name"
                    ? "Nombre"
                    : field === "email"
                      ? "Correo"
                      : "Contrasena"}
                </span>
              ))}
            </ChangedFieldList>
            <ConfirmationActions>
              <ActionButton
                type="button"
                onClick={() => setShowDelegateChangeConfirm(false)}
                disabled={savingDelegateProfile}
              >
                Cancelar
              </ActionButton>
              <ActionButton
                type="button"
                onClick={(event) => handleSaveDelegateProfile(event, true)}
                disabled={savingDelegateProfile}
                $tone="primary"
              >
                <BiLockAlt />
                <span>{savingDelegateProfile ? "Aplicando..." : "Confirmar y aplicar"}</span>
              </ActionButton>
            </ConfirmationActions>
          </DelegateChangeConfirmation>
        ) : (
          <PrimaryActions>
            <ActionButton
              type="button"
              onClick={handleSaveDelegateProfile}
              disabled={
                loadingDelegateProfile ||
                savingDelegateProfile ||
                delegateSaveSucceeded
              }
              $tone={delegateSaveSucceeded ? "success" : "primary"}
              aria-live="polite"
            >
              {delegateSaveSucceeded ? <BiCheckCircle /> : <v.iconoguardar />}
              <span>
                {delegateSaveSucceeded
                  ? "Cambios aplicados"
                  : savingDelegateProfile
                    ? "Guardando..."
                    : getDelegateChangedFields().some((field) =>
                          ["email", "password"].includes(field),
                        )
                      ? "Revisar cambios"
                      : "Guardar cambios"}
              </span>
            </ActionButton>
          </PrimaryActions>
        )}
      </PanelCard>
      </PanelShell>
    );
  };

  const renderDelegateField = () => (
    <div className="full-width">
      <span className="label">Delegado</span>
      {showDelegateSavedNotice && (
        <DelegateSavedNotice role="status" aria-live="polite">
          <BiCheckCircle />
          <span>
            <strong>Cambios aplicados</strong>
            <small>La informacion del delegado quedo actualizada.</small>
          </span>
        </DelegateSavedNotice>
      )}
      {isLinkedDelegate ? (
        <LinkedDelegateContainer>
          <LinkedDelegateButton
            type="button"
            onClick={openDelegateProfilePanel}
            disabled={!canManageDelegateLink}
            aria-label={`Editar informacion de ${delegateInputDisplay}`}
            title={canManageDelegateLink ? "Editar informacion del delegado" : undefined}
          >
            <span className="delegate-info">
              <span className="delegate-name">{delegateInputDisplay}</span>
              <BiBadgeCheck className="verified-icon" />
            </span>
            {canManageDelegateLink && <BiChevronRight className="edit-chevron" />}
          </LinkedDelegateButton>
          {canManageDelegateLink && (
            <button
              ref={unlinkButtonRef}
              aria-label="Desvincular"
              aria-haspopup="dialog"
              className="unlink-btn"
              type="button"
              onClick={openUnlinkConfirm}
              title="Desvincular"
            >
              <BiUnlink />
            </button>
          )}
        </LinkedDelegateContainer>
      ) : (
        <DelegateFieldShell $linked={false} $withAction={canManageDelegateLink}>
          <InputText2>
            <input
              className="form__field"
              name="delegate_name"
              value={delegateInputDisplay}
              onChange={onFormChange}
              placeholder="Nombre del delegado"
              {...maxLengthFeedback(FIELD_LIMITS.delegateName)}
            />
          </InputText2>

          {canManageDelegateLink && (
            <DelegateActionButton
              type="button"
              onClick={openInvitePanel}
              $danger={false}
            >
              <BiQr />
              <span>QR / Link</span>
            </DelegateActionButton>
          )}
        </DelegateFieldShell>
      )}

      {isLinkedDelegate ? (
        <HelperText $tone="verified">
          {canManageDelegateLink
            ? "Delegado registrado. Haz clic en su nombre para editar sus datos."
            : "Delegado registrado y vinculado."}
        </HelperText>
      ) : delegateDisplayName ? null : (
        <HelperText>
          Escribe un nombre manual o usa QR / Link para que el delegado se vincule con cuenta propia.
        </HelperText>
      )}

    </div>
  );

  const handleSubmit = (event) => {
    if (activePanel === TEAM_DELEGATE_PANEL) {
      handleSaveDelegateProfile(event);
      return;
    }

    if (activePanel !== TEAM_FORM_PANEL) {
      event.preventDefault();
      return;
    }

    onSave(event);
  };

  return (
    <FormContainer
      ref={containerRef}
      onSubmit={handleSubmit}
      style={{ "--team-color": form.color || "#000000" }}
    >
      {activePanel === TEAM_INVITE_PANEL ? (
        renderInvitePanel()
      ) : activePanel === TEAM_DELEGATE_PANEL ? (
        renderDelegateProfilePanel()
      ) : (
        <>
          <div className="logo-section">
            <div className="preview-container">
              <PhotoUploader
                previewUrl={preview}
                originalUrl={teamToEdit?.original_logo_url || teamToEdit?.logo_url}
                originalFile={originalFile}
                onImageSelect={(croppedFile, sourceOriginalFile) => {
                  onFileChange({
                    target: { files: [croppedFile] },
                    original: sourceOriginalFile,
                  });
                }}
                onClear={onClearImage}
                showToast={showToast}
                isTeamLogo={true}
                themeColor={form.color}
                shape="square"
                width="120px"
                height="120px"
                enableClipboardPaste={true}
              />
            </div>

            <div className="actions-column">
              <p className="hint">
                Si no subes un logo, el sistema mostrara un escudo dinamico con las
                iniciales y el color del equipo para ahorrar espacio y mantener velocidad.
              </p>
            </div>
          </div>

          <div className="grid-inputs">
            <div className="full-width">
              <span className="label">Nombre del Equipo *</span>
              <InputText2>
                <input
                  className="form__field"
                  name="name"
                  value={form.name || ""}
                  onChange={onFormChange}
                  required
                  placeholder="Ej. Rayados"
                  {...maxLengthFeedback(FIELD_LIMITS.teamName)}
                />
              </InputText2>
            </div>

            {renderDelegateField()}

            <div className="full-width">
              <span className="label">Telefono</span>
              <InputText2>
                <input
                  className="form__field"
                  name="contact_phone"
                  value={form.contact_phone || ""}
                  onChange={onFormChange}
                  placeholder="Contacto"
                  type="tel"
                  {...maxLengthFeedback(FIELD_LIMITS.phone)}
                />
              </InputText2>
            </div>

            <div>
              <span className="label">Color Uniforme</span>
              <ColorInputContainer>
                <input
                  ref={colorInputRef}
                  aria-label="Color del equipo"
                  type="color"
                  name="color"
                  defaultValue={form.color || "#000000"}
                  onInput={handleColorInput}
                  onChange={handleColorChange}
                />
                <span ref={colorTextRef}>{form.color || "#000000"}</span>
              </ColorInputContainer>
            </div>

            <div>
              <span className="label">Estado</span>
              {allowStatusEdit ? (
                <SelectStyled name="status" value={form.status} onChange={onFormChange}>
                  <option value="Activo">Activo</option>
                  <option value="Inactivo">Inactivo</option>
                  <option value="Suspendido">Suspendido</option>
                </SelectStyled>
              ) : (
                <ReadonlyField>
                  <strong>{form.status || "Activo"}</strong>
                  <span>Solo el manager puede cambiar el estado del equipo.</span>
                </ReadonlyField>
              )}
            </div>
          </div>

          <div className="actions">
            <Btnsave
              titulo={saveLabel}
              bgcolor={v.colorPrincipal}
              icono={<v.iconoguardar />}
              loading={isUploading}
              width="100%"
            />
          </div>
        </>
      )}
      <Modal
        isOpen={isLinkedDelegate && showUnlinkConfirm}
        dialogRef={unlinkDialogRef}
        title="Desvincular delegado"
        width="500px"
        showCloseButton={false}
        closeOnOverlayClick={false}
      >
        <UnlinkDialogContent>
          <p>
            <strong>{delegateDisplayName || "El delegado"}</strong> perderá el
            acceso a <strong>{teamToEdit?.name || "este equipo"}</strong>.
          </p>
          <fieldset aria-busy={unlinkLoading} disabled={unlinkLoading}>
            <legend>¿Qué quieres hacer con su cuenta?</legend>
            <label>
              <input
                type="radio"
                name={unlinkChoiceName}
                checked={unlinkDeleteAccount === false}
                onChange={() => setUnlinkDeleteAccount(false)}
              />
              <span>
                <strong>Conservar la cuenta</strong>
                <small>Podrá seguir iniciando sesión aunque se quede sin equipo.</small>
              </span>
            </label>
            <label>
              <input
                type="radio"
                name={unlinkChoiceName}
                checked={unlinkDeleteAccount === true}
                onChange={() => setUnlinkDeleteAccount(true)}
              />
              <span>
                <strong>Eliminar la cuenta definitivamente</strong>
                <small>
                  Se conservarán el escudo y las fotos vigentes del equipo. Se
                  borrarán sus solicitudes de cambio y las imágenes sin uso.
                </small>
              </span>
            </label>
          </fieldset>
          {unlinkError && <p className="unlink-error" role="alert">{unlinkError}</p>}
          {unlinkLoading && (
            <p role="status">
              {unlinkStage === "preparing"
                ? "Protegiendo las imágenes vigentes…"
                : unlinkStage === "deleting"
                  ? "Eliminando la cuenta…"
                  : "Desvinculando al delegado…"}
            </p>
          )}
          <ConfirmationActions>
            <ActionButton
              type="button"
              onClick={() => setShowUnlinkConfirm(false)}
              disabled={unlinkLoading}
            >
              Cancelar
            </ActionButton>
            <ActionButton
              type="button"
              $tone={unlinkDeleteAccount ? "danger" : "primary"}
              onClick={handleUnlinkDelegate}
              disabled={unlinkDeleteAccount === null || unlinkLoading}
            >
              {unlinkDeleteAccount ? "Desvincular y eliminar" : "Desvincular"}
            </ActionButton>
          </ConfirmationActions>
        </UnlinkDialogContent>
      </Modal>
    </FormContainer>
  );
}

const FormContainer = styled.form`
  display: flex;
  flex-direction: column;
  gap: 20px;
  overflow-x: clip;

  &::-webkit-scrollbar {
    width: 8px;
  }
  &::-webkit-scrollbar-track {
    background: transparent;
  }
  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) => theme.bg4};
    border-radius: 4px;
  }

  .label {
    display: block;
    margin-bottom: 5px;
    color: ${({ theme }) => theme.text};
    font-size: 13px;
    font-weight: 600;
    opacity: 0.8;
  }

  .logo-section {
    display: flex;
    gap: 20px;
    align-items: flex-start;
    padding: 15px;
    border: 1px dashed var(--team-color);
    border-radius: 12px;
    background: color-mix(in srgb, var(--team-color), transparent 85%);
    transition: background 0.1s, border-color 0.1s;

    .preview-container {
      position: relative;
      width: fit-content;
    }

    .actions-column {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 10px;
      justify-content: center;
      align-items: flex-start;

      .hint {
        margin: 0;
        color: ${({ theme }) => theme.text};
        font-size: 12px;
        line-height: 1.4;
        opacity: 0.8;
        text-align: left;
      }
    }
  }

  .grid-inputs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 15px;

    .full-width {
      grid-column: span 2;
    }
  }

  .actions {
    margin-top: 10px;
  }

  @media (max-width: 768px) {
    .logo-section {
      flex-direction: column;
      align-items: center;
    }

    .grid-inputs {
      grid-template-columns: 1fr;

      .full-width {
        grid-column: span 1;
      }
    }
  }
`;

const DelegateFieldShell = styled.div`
  position: relative;

  .form__field {
    padding-right: ${({ $linked, $withAction }) => {
      if (!$withAction && $linked) return "46px";
      return $linked ? "150px" : "122px";
    }} !important;
    color: ${({ $linked, theme }) => ($linked ? "#1cb0f6" : theme.text)};
    font-weight: ${({ $linked }) => ($linked ? 700 : 400)};
  }
`;

const DelegateActionButton = styled.button`
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  right: 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: none;
  border-radius: 999px;
  background: ${({ $danger }) => ($danger ? "rgba(231, 76, 60, 0.12)" : "#1cb0f6")};
  color: ${({ $danger }) => ($danger ? "#ff6b6b" : "#ffffff")};
  cursor: pointer;
  font-size: 0.75rem;
  font-weight: 800;
  transition: transform 0.2s ease, opacity 0.2s ease, background 0.2s ease;

  &:hover:not(:disabled) {
    transform: translateY(-50%) scale(1.02);
    opacity: 0.94;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  svg {
    font-size: 0.95rem;
  }
`;

const VerifiedInlineBadge = styled.div`
  position: absolute;
  top: 7px;
  right: ${({ $withAction }) => ($withAction ? "125px" : "12px")};
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #1cb0f6;
  font-size: 0.78rem;
  font-weight: 700;

  svg {
    font-size: 1rem;
  }
`;

const LinkedDelegateContainer = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  box-sizing: border-box;
  padding: 5px 6px;
  border-radius: 10px;
  background-color: ${({ theme }) => theme.bgtotal || "#ffffff"};
  border: 1px solid ${({ theme }) => theme.color2 || "#e2e8f0"};
  color: ${({ theme }) => theme.text};
  min-height: 48px;

  .unlink-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    flex: 0 0 32px;
    border: none;
    border-radius: 8px;
    background: rgba(231, 76, 60, 0.12);
    color: #ff6b6b;
    cursor: pointer;
    transition: 0.2s;

    &:hover {
      background: #ff6b6b;
      color: #fff;
    }

    svg {
      font-size: 1.2rem;
    }
  }
`;

const LinkedDelegateButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
  min-height: 38px;
  flex: 1;
  padding: 0 8px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font: inherit;
  text-align: left;
  transition: background 180ms cubic-bezier(0.25, 1, 0.5, 1);

  .delegate-info {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    font-size: 0.95rem;
    font-weight: 700;
  }

  .delegate-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .verified-icon {
    flex-shrink: 0;
    color: #1cb0f6;
    font-size: 1.2rem;
  }

  .edit-chevron {
    flex-shrink: 0;
    font-size: 1.15rem;
    opacity: 0.55;
    transition: transform 180ms cubic-bezier(0.25, 1, 0.5, 1), opacity 180ms ease;
  }

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.bg4};

    .edit-chevron {
      opacity: 1;
      transform: translateX(2px);
    }
  }

  &:focus-visible {
    outline: 2px solid ${v.colorPrincipal};
    outline-offset: 1px;
  }

  &:disabled {
    cursor: default;
  }

  @media (prefers-reduced-motion: reduce) {
    &, .edit-chevron {
      transition: none;
    }
  }
`;

const HelperText = styled.p`
  margin: 2px 0 0 0;
  color: ${({ $tone, theme }) => ($tone === "verified" ? "#8cd5ff" : theme.text)};
  font-size: 0.8rem;
  line-height: 1.45;
  opacity: ${({ $tone }) => ($tone === "verified" ? 1 : 0.72)};
`;

const DelegateSavedNotice = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 8px 0 10px;
  padding: 11px 12px;
  border: 1px solid rgba(83, 178, 87, 0.34);
  border-radius: 12px;
  background: rgba(83, 178, 87, 0.12);
  color: ${({ theme }) => theme.text};
  animation: delegate-success-in 220ms cubic-bezier(0.25, 1, 0.5, 1) both;

  > svg {
    flex: 0 0 auto;
    color: ${v.verde};
    font-size: 1.35rem;
  }

  > span {
    display: grid;
    gap: 2px;
    min-width: 0;
  }

  strong {
    font-size: 0.86rem;
    line-height: 1.25;
  }

  small {
    font-size: 0.78rem;
    line-height: 1.35;
    opacity: 0.82;
  }

  @keyframes delegate-success-in {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const UnlinkDialogContent = styled.div`
  display: grid;
  gap: 18px;
  color: ${({ theme }) => theme.text};

  p, fieldset {
    margin: 0;
  }

  p, small { line-height: 1.45; overflow-wrap: anywhere; }

  fieldset {
    display: grid;
    gap: 8px;
    min-width: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: 10px;
    padding: 0;
    font-weight: 700;
  }

  label {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 12px;
    border: 1px solid ${({ theme }) => theme.bg4};
    border-radius: 12px;
    cursor: pointer;

    &:has(input:checked) {
      border-color: ${v.colorPrincipal};
      background: ${({ theme }) => theme.bg4};
    }
  }

  input {
    flex-shrink: 0;
    width: 17px;
    height: 17px;
    margin: 2px 0 0;
    accent-color: ${v.colorPrincipal};
  }

  span {
    display: grid;
    gap: 4px;
    font-size: 0.9rem;
  }

  small { opacity: 0.82; }
  .unlink-error { color: ${v.rojo}; }

  @media (max-width: 480px) {
    button { flex: 1 1 100%; }
  }
`;

const BaseActionButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 42px;
  padding: 0 16px;
  border-radius: 12px;
  border: 1px solid transparent;
  cursor: pointer;
  font-size: 0.86rem;
  font-weight: 700;
  transition: transform 0.2s ease, opacity 0.2s ease, background 0.2s ease;

  &:hover:not(:disabled) {
    transform: translateY(-1px);
    opacity: 0.95;
  }

  &:focus-visible {
    outline: 2px solid ${v.colorPrincipal};
    outline-offset: 2px;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.65;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;

    &:hover:not(:disabled) {
      transform: none;
    }
  }
`;

const PanelShell = styled.div`
  display: grid;
  gap: 18px;
`;

const InvitePanelContentRow = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
  align-items: start;

  .invitation-side {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  @media (max-width: 600px) {
    grid-template-columns: 1fr;
  }
`;

const PanelHeader = styled.div`
  display: grid;
  gap: 10px;
  padding: 16px;
  border-radius: 16px;
  background: linear-gradient(135deg, rgba(28, 176, 246, 0.16), rgba(28, 176, 246, 0.05));
  border: 1px solid rgba(28, 176, 246, 0.22);

  strong {
    display: block;
    margin-bottom: 4px;
    color: ${({ theme }) => theme.text};
  }

  p {
    margin: 0;
    color: ${({ theme }) => theme.text};
    font-size: 0.9rem;
    line-height: 1.45;
    opacity: 0.8;
  }
`;

const PanelBackButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  width: fit-content;
  border: none;
  background: transparent;
  color: ${v.colorPrincipal};
  cursor: pointer;
  font-size: 0.86rem;
  font-weight: 800;
  padding: 0;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
`;

const PanelCard = styled.div`
  display: grid;
  gap: 14px;
  padding: 16px;
  border-radius: 16px;
  background: ${({ theme }) => theme.bgtotal};
  border: 1px solid ${({ theme }) => theme.bg4};
`;

const FieldGroup = styled.div`
  display: grid;
  gap: 6px;

  label {
    font-size: 0.86rem;
    font-weight: 700;
    opacity: 0.85;

    span {
      font-weight: 500;
      opacity: 0.72;
    }
  }

  .field-icon {
    position: absolute;
    top: 14px;
    right: 14px;
    opacity: 0.45;
    font-size: 1.1rem;
  }
`;

const ReasonTextarea = styled.textarea`
  width: 100%;
  min-height: 82px;
  box-sizing: border-box;
  resize: vertical;
  padding: 12px 14px;
  border: 1px solid ${({ theme }) => theme.color2 || theme.bg4};
  border-radius: 10px;
  background: ${({ theme }) => theme.bgtotal};
  color: ${({ theme }) => theme.text};
  font: inherit;
  font-size: 0.88rem;
  line-height: 1.45;

  &::placeholder {
    color: ${({ theme }) => theme.text};
    opacity: 0.48;
  }

  &:focus-visible {
    outline: 2px solid ${v.colorPrincipal};
    outline-offset: 1px;
    border-color: transparent;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.62;
  }
`;

const FieldHint = styled.small`
  color: ${({ theme }) => theme.text};
  font-size: 0.75rem;
  line-height: 1.4;
  opacity: 0.68;
`;

const PanelNotice = styled.div`
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid
    ${({ $tone }) =>
      $tone === "warning" ? "rgba(243, 156, 18, 0.28)" : "rgba(28, 176, 246, 0.22)"};
  background: ${({ $tone }) =>
    $tone === "warning" ? "rgba(243, 156, 18, 0.12)" : "rgba(28, 176, 246, 0.08)"};
  color: ${({ theme }) => theme.text};
  font-size: 0.84rem;
  line-height: 1.45;
`;

const PrimaryActions = styled.div`
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
`;

const DelegateChangeConfirmation = styled.div`
  display: grid;
  gap: 12px;
  padding: 14px;
  border: 1px solid rgba(243, 156, 18, 0.32);
  border-radius: 14px;
  background: rgba(243, 156, 18, 0.1);
  color: ${({ theme }) => theme.text};
  animation: delegate-confirm-in 200ms cubic-bezier(0.25, 1, 0.5, 1) both;

  .confirmation-copy {
    display: grid;
    gap: 4px;
  }

  strong {
    font-size: 0.92rem;
  }

  p {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.45;
    opacity: 0.82;
  }

  @keyframes delegate-confirm-in {
    from {
      opacity: 0;
      transform: translateY(5px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const ChangedFieldList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 7px;

  span {
    padding: 5px 9px;
    border: 1px solid rgba(243, 156, 18, 0.32);
    border-radius: 999px;
    background: ${({ theme }) => theme.bgtotal};
    font-size: 0.74rem;
    font-weight: 800;
  }
`;

const ConfirmationActions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 9px;
  flex-wrap: wrap;
`;

const actionButtonColors = {
  danger: v.rojo,
  primary: v.colorPrincipal,
  success: v.verde,
};

const ActionButton = styled(BaseActionButton)`
  background: ${({ $tone, theme }) => actionButtonColors[$tone] || theme.bg4};
  border-color: ${({ $tone, theme }) => actionButtonColors[$tone] || theme.bg4};
  color: ${({ $tone, theme }) =>
    actionButtonColors[$tone] ? "#ffffff" : theme.text};

  &:disabled {
    opacity: ${({ $tone }) => ($tone === "success" ? 1 : 0.65)};
  }
`;

const StatusBox = styled.div`
  padding: 16px;
  border: 1px dashed ${({ theme }) => theme.bg4};
  border-radius: 14px;
  background: ${({ theme }) => theme.bgtotal};
  text-align: center;
  opacity: 0.75;
`;

const InvitationBox = styled.div`
  position: relative;
  display: grid;
  gap: 18px;
  padding: 18px;
  border-radius: 18px;
  background: ${({ theme }) => theme.bgcards};
  border: 1px solid rgba(46, 213, 115, 0.25);

  .revoke-btn {
    position: absolute;
    top: 14px;
    right: 14px;
  }

  .top {
    display: grid;
    gap: 2px;
    padding-right: 52px;
  }

  .eyebrow {
    display: inline-flex;
    margin-bottom: 4px;
    color: ${v.verde};
    font-size: 0.78rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  h4,
  p {
    margin: 0;
  }

  p {
    margin-top: 4px;
    opacity: 0.75;
  }

  .share-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 18px;
  }

  .qr-preview {
    display: grid;
    justify-items: center;
    gap: 12px;
  }

  .qr-card {
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 14px;
    border-radius: 18px;
    background: #ffffff;
    width: fit-content;
    margin: 0 auto;
  }

  .link-panel {
    display: grid;
    gap: 12px;
  }

  .link-panel label {
    font-size: 0.82rem;
    font-weight: 700;
    opacity: 0.74;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .copy-row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 10px;
  }

  .copy-row input {
    width: 100%;
    padding: 12px 14px;
    border: 1px solid ${({ theme }) => theme.bg4};
    border-radius: 12px;
    background: ${({ theme }) => theme.bgtotal};
    color: ${({ theme }) => theme.text};
    outline: none;
  }

  .copy-row button {
    border: none;
    border-radius: 12px;
    padding: 0 14px;
    cursor: pointer;
    font-size: 1.1rem;
    background: ${v.colorPrincipal};
    color: #ffffff;
    transition: transform 0.2s ease, opacity 0.2s ease;
  }

  .copy-row button:hover {
    transform: translateY(-1px);
    opacity: 0.92;
  }
`;

const InfoList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;

  span {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.92rem;
    opacity: 0.82;
  }
`;

const IconButton = styled.button`
  width: 42px;
  height: 42px;
  border: none;
  border-radius: 12px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.2rem;
  background: rgba(231, 76, 60, 0.12);
  color: ${v.rojo};
  transition: transform 0.2s ease, background 0.2s ease, color 0.2s ease;

  &:hover:not(:disabled) {
    transform: translateY(-1px);
    background: ${v.rojo};
    color: #ffffff;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.65;
  }
`;

const ColorInputContainer = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px;
  border: 1px solid ${({ theme }) => theme.bg4};
  border-radius: 12px;
  background: ${({ theme }) => theme.bgtotal};

  span {
    color: ${({ theme }) => theme.text};
    font-size: 13px;
    font-weight: 600;
  }

  input[type="color"] {
    border: none;
    width: 30px;
    height: 30px;
    cursor: pointer;
    background: none;
  }
`;

const SelectStyled = styled.select`
  width: 100%;
  padding: 12px;
  border: 2px solid ${({ theme }) => theme.color2};
  border-radius: 15px;
  background: ${({ theme }) => theme.bgtotal};
  color: ${({ theme }) => theme.text};
  font-family: inherit;
  outline: none;

  &:focus-visible {
    border-color: ${({ theme }) => theme.primary};
  }
`;

const ReadonlyField = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  border: 2px solid ${({ theme }) => theme.color2};
  border-radius: 15px;
  background: ${({ theme }) => theme.bgtotal};

  strong {
    font-size: 0.95rem;
  }

  span {
    font-size: 0.78rem;
    line-height: 1.35;
    opacity: 0.72;
  }
`;
