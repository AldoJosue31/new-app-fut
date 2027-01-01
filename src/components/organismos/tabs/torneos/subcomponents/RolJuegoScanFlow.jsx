import { ScanShell, ScanBody, PanelHeading } from "../TournamentScanLayout";
import { ModalFooter } from "../TournamentModal";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styled from "styled-components";
import {
    RiArrowLeftLine,
    RiCalendarEventLine,
    RiErrorWarningLine,
    RiFileImageLine,
    RiRefreshLine,
    RiScan2Line,
    RiTimeLine,
} from "react-icons/ri";
import { v } from "../../../../../styles/variables";
import { supabase } from "../../../../../lib/supabase/browserClient.js";
import { findBestScanMatch } from "../../../../../utils/cedulaScanMatching";
import {
    normalizeScannedDate,
    normalizeScannedTime,
    normalizeRoleScanSchedule,
} from "../../../../../utils/scannedScheduleUtils";
import { sameSharedRoleWindow } from "../../../../../utils/sharedRoleScan.js";
import { prepareImageForScan } from "../../../../../utils/scanImageUtils";
import { useCedulaImageInput } from "../../../../../hooks/useCedulaImageInput.js";
import { useCedulaPreviewZoom } from "../../../../../hooks/useCedulaPreviewZoom.js";
import { useScanEnterShortcut } from "../../../../../hooks/useScanEnterShortcut.js";
import { notify } from "../../../../../lib/notifications/notify.js";
import { CedulaImagePicker } from "../planificacion/result_modal_components/CedulaImagePicker";
import {
    PrimaryAction, SecondaryAction, PreviewFrame, PreviewFallback, ScanningOverlay,
    ScanMatchContext, ScanErrorNotice, ScanShortcut, ScanProgressButton,
    ReviewWorkspace, ReviewScrollArea, ReviewMediaPanel, ReviewMediaHeader,
    ReviewPreviewFrame, ReviewSidebar,
} from "../planificacion/result_modal_components/CedulaFlowPrimitives";

const BYE_TEAM = { id: "BYE", name: "DESCANSA", img: null, isBye: true };
const SCAN_COOLDOWN_STORAGE_KEY = "rol-juego-scan-cooldown-until";
const REJECTED_ROLE_CODES = new Set(["SCAN_NOT_ROLE_DOCUMENT", "SCAN_UNREADABLE_DOCUMENT", "SCAN_ROLE_MISMATCH"]);

const readScanCooldownUntil = () => {
    if (typeof window === "undefined") return 0;
    try {
        const value = Number(window.sessionStorage.getItem(SCAN_COOLDOWN_STORAGE_KEY));
        return Number.isFinite(value) && value > Date.now() ? value : 0;
    } catch {
        return 0;
    }
};

const storeScanCooldownUntil = (value) => {
    try {
        if (value > Date.now()) window.sessionStorage.setItem(SCAN_COOLDOWN_STORAGE_KEY, String(value));
        else window.sessionStorage.removeItem(SCAN_COOLDOWN_STORAGE_KEY);
    } catch { /* El bloqueo sigue activo en memoria si sessionStorage no esta disponible. */ }
};

const secondsUntil = (timestamp) => Math.max(0, Math.ceil((timestamp - Date.now()) / 1000));
const formatCooldown = (seconds) => {
    const minutes = Math.ceil(seconds / 60);
    if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
    if (seconds >= 60) return `${minutes}m`;
    return `${seconds}s`;
};

const fileToScanPayload = (file) => prepareImageForScan(file, {
    fallbackName: "rol-de-juego",
    optimizedName: "rol-optimizado",
});

const invokeScanFunctionOnce = async (image, scanContext, clientOcr = null) => {
    const formData = new FormData();
    formData.append("image", image.blob, image.fileName);
    formData.append("mimeType", image.mimeType);
    formData.append("scanContext", JSON.stringify(scanContext));
    if (clientOcr) formData.append("clientOcr", JSON.stringify(clientOcr));

    const clientRequestId = globalThis.crypto?.randomUUID?.() || `scan-${Date.now()}`;
    const { data, error } = await supabase.functions.invoke("procesar-rol-juego", {
        body: formData,
        headers: { "x-request-id": clientRequestId },
    });
    if (!error) return data;

    const status = Number(error?.context?.status);
    let responseBody = null;
    try {
        const response = typeof error.context?.clone === "function" ? error.context.clone() : error.context;
        responseBody = await response?.json();
    } catch { /* La respuesta no era JSON. */ }

    const responseHeaders = error?.context?.headers;
    const gatewayCode = responseHeaders?.get?.("sb-error-code") || "";
    const retryAfterHeader = Number(responseHeaders?.get?.("retry-after"));
    const retryAfterSeconds = Number(responseBody?.retryAfterSeconds) || retryAfterHeader || 0;
    const fallbackMessage = status === 429
        ? "El servicio alcanzo temporalmente su limite de lecturas. Espera antes de volver a intentar."
        : error.message;
    const invocationError = new Error(responseBody?.error || fallbackMessage || "No se pudo escanear el rol de juego.");
    invocationError.code = responseBody?.code || gatewayCode || "FUNCTION_ERROR";
    invocationError.retryable = typeof responseBody?.retryable === "boolean"
        ? responseBody.retryable
        : [429, 502, 503, 504].includes(status);
    invocationError.retryAfterSeconds = Math.max(0, Math.ceil(retryAfterSeconds));
    invocationError.requestId = responseBody?.requestId || responseHeaders?.get?.("x-request-id") || clientRequestId;
    throw invocationError;
};

const invokeScanFunction = invokeScanFunctionOnce;

const matchTeam = (name, teams, usedIds = new Set(), preferredId = "") => {
    const preferred = preferredId
        ? teams.find((team) => String(team.id) === String(preferredId) && !usedIds.has(String(team.id)))
        : null;
    if (preferred) return preferred;

    const available = teams.filter((team) => !usedIds.has(String(team.id)));
    return findBestScanMatch(name, available, (team) => team.name, {
        threshold: 0.46,
        minMargin: 0.07,
        strongThreshold: 0.86,
        team: true,
    })?.option || null;
};

const emptyReviewRow = (index) => ({
    id: `scan-row-${index}-${Date.now()}`,
    rawLocal: "",
    rawVisitor: "",
    localId: "",
    visitorId: "",
    date: "",
    time: "",
    schedulePending: true,
    rawSchedule: null,
});

const buildRolJuegoReview = (scan, teams) => {
    const expectedMatches = Math.floor(teams.length / 2);
    const usedIds = new Set();
    const rows = (Array.isArray(scan?.matches) ? scan.matches : [])
        .slice(0, expectedMatches)
        .map((match, index) => {
            const local = matchTeam(match?.localTeam, teams, usedIds, match?.localTeamId);
            if (local) usedIds.add(String(local.id));
            const visitor = matchTeam(match?.visitorTeam, teams, usedIds, match?.visitorTeamId);
            if (visitor) usedIds.add(String(visitor.id));
            return {
                id: `scan-row-${index}-${Date.now()}`,
                rawLocal: String(match?.localTeam || ""),
                rawVisitor: String(match?.visitorTeam || ""),
                localId: local ? String(local.id) : "",
                visitorId: visitor ? String(visitor.id) : "",
                ...normalizeRoleScanSchedule(match),
                rawSchedule: match?.rawSchedule || null,
            };
        });

    while (rows.length < expectedMatches) rows.push(emptyReviewRow(rows.length));

    const bye = teams.length % 2 === 1
        ? matchTeam(scan?.byeTeam, teams, usedIds, scan?.byeTeamId)
        : null;

    return {
        rows,
        byeId: bye ? String(bye.id) : "",
        rawBye: String(scan?.byeTeam || ""),
    };
};

export function RolJuegoScanFlow({
    scanResource,
    roundTitle,
    divisionName = "",
    tournamentName = "",
    roundStartDate = "",
    roundEndDate = "",
    teams,
    savedDraft = null,
    getReuseTargets = null,
    onCancel,
    onScanningChange,
    onApply,
}) {
    const [file, setFile] = useState(null);
    const [previewUrl, setPreviewUrl] = useState("");
    const [previewAvailable, setPreviewAvailable] = useState(null);
    const [initialReview] = useState(() => savedDraft && buildRolJuegoReview(savedDraft.payload.scan, teams));
    const currentWindow = { start: roundStartDate, end: roundEndDate };
    const savedWindowDiffers = savedDraft && (
        !sameSharedRoleWindow(savedDraft.payload.sourceWindow, currentWindow) ||
        !sameSharedRoleWindow(savedDraft.payload.destinationWindow, currentWindow)
    );
    const [hasReview, setHasReview] = useState(Boolean(initialReview));
    const [reviewRows, setReviewRows] = useState(initialReview?.rows || []);
    const [byeId, setByeId] = useState(initialReview?.byeId || "");
    const [rawBye, setRawBye] = useState("");
    const [preserveDetectedSchedule, setPreserveDetectedSchedule] = useState(() =>
        Boolean(initialReview && !savedWindowDiffers && initialReview.rows.some((row) => !row.schedulePending && row.date && row.time)));
    const [reusableScans, setReusableScans] = useState([]);
    const [selectedJornadaIds, setSelectedJornadaIds] = useState([]);
    const [reuseUnavailable, setReuseUnavailable] = useState(false);
    const [scanning, setScanning] = useState(false);
    const [scanProgress, setScanProgress] = useState(0);
    const [scanElapsedSeconds, setScanElapsedSeconds] = useState(0);
    const [errorMessage, setErrorMessage] = useState("");
    const [invalidRoleImage, setInvalidRoleImage] = useState(false);
    const [cooldownUntil, setCooldownUntil] = useState(0);
    const [cooldownSeconds, setCooldownSeconds] = useState(0);
    const [cooldownHydrated, setCooldownHydrated] = useState(false);
    const progressTimerRef = useRef(null);
    const preparedImageRef = useRef(null);
    const scanInFlightRef = useRef(false);
    const scanGenerationRef = useRef(0);
    const cooldownUntilRef = useRef(0);

    const expectedMatches = Math.floor(teams.length / 2);
    const needsBye = teams.length % 2 === 1;

    useEffect(() => {
        const storedCooldownUntil = readScanCooldownUntil();
        cooldownUntilRef.current = storedCooldownUntil;
        setCooldownUntil(storedCooldownUntil);
        setCooldownSeconds(secondsUntil(storedCooldownUntil));
        setCooldownHydrated(true);
    }, []);

    useEffect(() => () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
    }, [previewUrl]);

    useEffect(() => () => {
        scanGenerationRef.current += 1;
        scanInFlightRef.current = false;
        if (progressTimerRef.current) window.clearInterval(progressTimerRef.current);
        progressTimerRef.current = null;
        onScanningChange?.(false);
    }, [onScanningChange]);

    useEffect(() => {
        if (!cooldownHydrated) return undefined;

        cooldownUntilRef.current = cooldownUntil;
        let timerId = null;
        const updateCooldown = () => {
            const remaining = secondsUntil(cooldownUntilRef.current);
            setCooldownSeconds(remaining);
            if (remaining === 0) {
                storeScanCooldownUntil(0);
                if (timerId) window.clearInterval(timerId);
            }
        };
        updateCooldown();
        if (cooldownUntil > Date.now()) timerId = window.setInterval(updateCooldown, 1000);
        return () => {
            if (timerId) window.clearInterval(timerId);
        };
    }, [cooldownHydrated, cooldownUntil]);

    const startScanCooldown = useCallback((seconds) => {
        const duration = Math.min(30 * 60 * 60, Math.max(1, Math.ceil(Number(seconds) || 0)));
        const nextCooldownUntil = Math.max(cooldownUntilRef.current, Date.now() + duration * 1000);
        cooldownUntilRef.current = nextCooldownUntil;
        storeScanCooldownUntil(nextCooldownUntil);
        setCooldownUntil(nextCooldownUntil);
        setCooldownSeconds(secondsUntil(nextCooldownUntil));
    }, []);

    const selectFile = useCallback((nextFile) => {
        if (!nextFile) return;
        setPreviewUrl(URL.createObjectURL(nextFile));
        setFile(nextFile);
        preparedImageRef.current = fileToScanPayload(nextFile);
        setPreviewAvailable(null);
        setHasReview(false);
        setReviewRows([]);
        setByeId("");
        setPreserveDetectedSchedule(false);
        setReusableScans([]);
        setSelectedJornadaIds([]);
        setReuseUnavailable(false);
        setErrorMessage("");
        setInvalidRoleImage(false);
        setScanProgress(0);
    }, []);

    const showImageNotice = useCallback((message, type) => {
        if (type === "success") notify.success(message);
        else setErrorMessage(message);
    }, []);
    const imageInput = useCedulaImageInput({ onSelect: selectFile, showToast: showImageNotice, disabled: scanning || Boolean(savedDraft) });
    const { coarseDevice } = imageInput;
    const { zoomClicks, handlers: reviewPreviewZoomHandlers } = useCedulaPreviewZoom({ coarseDevice });

    const scanContext = useMemo(() => ({
        divisionName,
        tournamentName,
        roundTitle,
        roundStartDate,
        roundEndDate,
        teams: teams.map((team) => ({ id: String(team.id), name: team.name })),
    }), [divisionName, roundEndDate, roundStartDate, roundTitle, teams, tournamentName]);

    const reviewValidation = useMemo(() => {
        const selectedIds = reviewRows.flatMap((row) => [row.localId, row.visitorId]).filter(Boolean);
        if (needsBye && byeId) selectedIds.push(byeId);
        const duplicates = selectedIds.filter((id, index) => selectedIds.indexOf(id) !== index);
        const missingSlots = reviewRows.reduce(
            (total, row) => total + (row.localId ? 0 : 1) + (row.visitorId ? 0 : 1),
            0,
        ) + (needsBye && !byeId ? 1 : 0);
        const allTeamsUsed = new Set(selectedIds).size === teams.length;
        const completeScheduleRows = reviewRows.filter(
            (row) => !row.schedulePending && normalizeScannedDate(row.date) && normalizeScannedTime(row.time)
        ).length;
        const pendingScheduleRows = reviewRows.filter((row) => row.schedulePending).length;
        return {
            duplicates: new Set(duplicates),
            missingSlots,
            completeScheduleRows,
            pendingScheduleRows,
            scheduleIsValid: !preserveDetectedSchedule || completeScheduleRows + pendingScheduleRows === expectedMatches,
            isValid: reviewRows.length === expectedMatches
                && missingSlots === 0
                && duplicates.length === 0
                && allTeamsUsed,
        };
    }, [byeId, expectedMatches, needsBye, preserveDetectedSchedule, reviewRows, teams.length]);

    const scanImage = async () => {
        if (!file || invalidRoleImage || !cooldownHydrated || scanInFlightRef.current || Date.now() < cooldownUntilRef.current) return;
        scanInFlightRef.current = true;
        const generation = ++scanGenerationRef.current;
        const isCurrent = () => generation === scanGenerationRef.current;
        const startedAt = Date.now();
        setScanning(true);
        onScanningChange?.(true);
        setErrorMessage("");
        setReuseUnavailable(false);
        setScanProgress(6);
        setScanElapsedSeconds(0);
        progressTimerRef.current = window.setInterval(() => {
            setScanElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
            setScanProgress((current) => current < 90 ? Math.min(90, current + (current < 50 ? 4 : 2)) : current);
        }, 420);

        try {
            const targetsRequest = getReuseTargets?.().catch(() => {
                if (isCurrent()) setReuseUnavailable(true);
                return [];
            });
            const image = await (preparedImageRef.current || fileToScanPayload(file));
            if (!isCurrent()) return;
            setScanProgress((current) => Math.max(current, 18));
            let localScan = null;
            try {
                const { runLocalRoleOcr } = await import(
                    "../../../../../utils/rolJuegoLocalOcr"
                );
                if (!isCurrent()) return;
                localScan = await runLocalRoleOcr(image.blob, scanContext);
            } catch (localError) {
                // La lectura local es una optimizacion: cualquier incompatibilidad
                // de WASM, Worker o modelos conserva el flujo remoto actual.
                console.info("OCR local de rol no disponible; usando respaldo remoto.", localError);
            }
            if (!isCurrent()) return;
            setScanProgress((current) => Math.max(current, 58));
            // Edge vuelve a validar participantes, cobertura y confianza incluso
            // cuando el navegador pudo resolver toda la jornada. Si la lectura
            // local es fiable, la funcion responde sin consumir Gemini.
            const reuseTargets = await targetsRequest || [];
            if (!isCurrent()) return;
            const data = await invokeScanFunction(
                image,
                { ...scanContext, ...scanResource, reuseTargets },
                localScan?.clientOcr || null,
            );
            if (!isCurrent()) return;
            if (!data?.scan) throw new Error(data?.error || "La función no devolvió datos del escaneo.");
            const review = buildRolJuegoReview(data.scan, teams);
            if (!review.rows.some((row) => row.localId && row.visitorId)) {
                throw Object.assign(new Error("No se identificaron partidos del rol de juegos para esta división. Selecciona otra imagen."), {
                    code: "SCAN_ROLE_MISMATCH",
                });
            }
            if (progressTimerRef.current) window.clearInterval(progressTimerRef.current);
            progressTimerRef.current = null;
            setScanProgress(100);
            const scansByJornadaId = new Map((data.reusableScans || []).map(({ jornadaId, scan }) => [jornadaId, scan]));
            setReusableScans(reuseTargets.flatMap((target) => {
                const scan = scansByJornadaId.get(target.jornadaId);
                return scan ? [{ target, scan }] : [];
            }));
            setSelectedJornadaIds([]);
            if (data.reuseUnavailable) setReuseUnavailable(true);
            setHasReview(true);
            setReviewRows(review.rows);
            setByeId(review.byeId);
            setRawBye(review.rawBye);
            setPreserveDetectedSchedule(
                review.rows.some((row) => !row.schedulePending && row.date && row.time)
            );
        } catch (error) {
            if (!isCurrent()) return;
            if (error?.retryAfterSeconds > 0) startScanCooldown(error.retryAfterSeconds);
            setInvalidRoleImage(REJECTED_ROLE_CODES.has(error?.code));
            setErrorMessage(error?.message || "No se pudo escanear el rol de juego.");
            setScanProgress(0);
        } finally {
            if (isCurrent()) {
                scanInFlightRef.current = false;
                if (progressTimerRef.current) window.clearInterval(progressTimerRef.current);
                progressTimerRef.current = null;
                setScanning(false);
                onScanningChange?.(false);
            }
        }
    };

    useScanEnterShortcut({
        enabled: Boolean(file && !hasReview),
        canScan: () => !invalidRoleImage && cooldownHydrated && !scanInFlightRef.current && Date.now() >= cooldownUntilRef.current,
        onScan: scanImage,
    });

    const updateRow = (rowId, field, value) => {
        setReviewRows((current) => current.map((row) => row.id === rowId ? { ...row, [field]: value } : row));
    };

    const applyReview = () => {
        if (!reviewValidation.isValid || !reviewValidation.scheduleIsValid) return;
        const teamMap = new Map(teams.map((team) => [String(team.id), team]));
        const pairs = reviewRows.map((row) => ({
            local: teamMap.get(row.localId),
            visitante: teamMap.get(row.visitorId),
            scannedDate: preserveDetectedSchedule && !row.schedulePending ? normalizeScannedDate(row.date) : "",
            scannedTime: preserveDetectedSchedule && !row.schedulePending ? normalizeScannedTime(row.time) : "",
            schedulePending: row.schedulePending,
        }));
        if (needsBye) {
            pairs.push({
                local: teamMap.get(byeId),
                visitante: BYE_TEAM,
                scannedDate: "",
                scannedTime: "",
            });
        }
        onApply(pairs, {
            preserveDetectedSchedule,
            reusableScans: reusableScans.filter(({ target }) => selectedJornadaIds.includes(target.jornadaId)),
        });
    };

    const roleContext = (
        <RoleScanContext aria-label={`Rol a escanear: ${roundTitle}`}>
            <span className="context-label">Rol a escanear</span>
            <div className="context-teams">
                <strong title={roundTitle}>{roundTitle}</strong>
                <span className="context-versus">{teams.length} equipos</span>
            </div>
            <span className="context-schedule">{[divisionName, tournamentName].filter(Boolean).join(" · ")}</span>
        </RoleScanContext>
    );
    const scanErrorNotice = errorMessage && (
        <ScanErrorNotice role="alert">
            <RiErrorWarningLine aria-hidden="true" />
            <div>
                <strong>{errorMessage}</strong>
                {file && <p>{invalidRoleImage
                    ? "Selecciona otra imagen del rol de juegos."
                    : cooldownSeconds > 0
                    ? `Puedes volver a intentar en ${formatCooldown(cooldownSeconds)}. La imagen sigue lista.`
                    : "La imagen sigue lista para volver a intentar."}</p>}
            </div>
        </ScanErrorNotice>
    );

    if (!file && !savedDraft) {
        return (
            <ScanShell>
                <PanelHeading>
                    <button type="button" onClick={onCancel} aria-label="Volver al fixture"><RiArrowLeftLine /></button>
                    <div>
                        <h4>Escanear rol de juegos</h4>
                        <p>{getReuseTargets
                            ? "Sube una imagen de esta jornada. Si incluye otras divisiones, podrás guardar sus cruces para revisarlos después."
                            : "Sube una imagen clara con los cruces de esta jornada."}</p>
                    </div>
                </PanelHeading>
                <CedulaImagePicker input={imageInput} documentName="rol de juegos" notice={scanErrorNotice}>
                    {roleContext}
                </CedulaImagePicker>
            </ScanShell>
        );
    }

    if (!hasReview) {
        const cooldownLabel = formatCooldown(cooldownSeconds);
        const scanStatus = scanProgress < 18 ? "Preparando imagen" : scanElapsedSeconds >= 45 ? "La lectura sigue en curso" : "Leyendo rol de juegos";
        return (
            <ScanShell>
                <PanelHeading>
                    <button type="button" onClick={onCancel} aria-label="Volver al fixture"><RiArrowLeftLine /></button>
                    <div><h4>Vista previa</h4><p>Comprueba que nombres, cruces y horarios sean legibles.</p></div>
                </PanelHeading>
                <ScanBody>
                    {roleContext}
                    <PreviewFrame aria-busy={scanning}>
                        {previewAvailable !== false ? (
                            <img src={previewUrl} alt="Rol de juego seleccionado" onLoad={() => setPreviewAvailable(true)} onError={() => setPreviewAvailable(false)} />
                        ) : (
                            <PreviewFallback><RiFileImageLine /><strong>Imagen lista para escanear</strong><span>{file.name}</span><small>{(file.size / (1024 * 1024)).toFixed(1)} MB · La vista previa no es compatible con este formato</small></PreviewFallback>
                        )}
                        {scanning && (
                            <ScanningOverlay aria-live="polite">
                                <div className="scan-line" />
                                <div className="scan-status"><RiScan2Line /><span>{scanStatus}</span><strong>{scanElapsedSeconds}s</strong></div>
                            </ScanningOverlay>
                        )}
                    </PreviewFrame>
                    {scanErrorNotice}
                </ScanBody>
                <ModalFooter>
                    {!coarseDevice && !scanning && !invalidRoleImage && cooldownSeconds === 0 && <ScanShortcut aria-hidden="true">Presiona <kbd>Enter</kbd> para escanear</ScanShortcut>}
                    <SecondaryAction type="button" disabled={scanning} onClick={() => { preparedImageRef.current = null; setFile(null); setPreviewUrl(""); setErrorMessage(""); setInvalidRoleImage(false); }}>
                        <RiRefreshLine /> Cambiar imagen
                    </SecondaryAction>
                    <ScanProgressButton
                        type="button" disabled={scanning || invalidRoleImage || !cooldownHydrated || cooldownSeconds > 0}
                        onClick={scanImage} aria-keyshortcuts="Enter" $scanning={scanning} $progress={scanning ? scanProgress : 100}
                        aria-label={scanning ? `${scanStatus}, ${scanElapsedSeconds} segundos` : invalidRoleImage ? "Imagen no válida" : cooldownSeconds > 0 ? `Reintentar escaneo en ${cooldownLabel}` : "Escanear rol"}
                    >
                        <span className="button-content"><RiScan2Line /> {scanning
                            ? `Leyendo · ${scanElapsedSeconds}s`
                            : invalidRoleImage ? "Imagen no válida" : cooldownSeconds > 0 ? `Reintentar en ${cooldownLabel}` : errorMessage ? "Reintentar" : "Escanear rol"}
                        </span>
                    </ScanProgressButton>
                </ModalFooter>
            </ScanShell>
        );
    }

    return (
        <ScanShell>
            <PanelHeading>
                <button type="button" onClick={savedDraft ? onCancel : () => setHasReview(false)} aria-label={savedDraft ? "Volver al fixture" : "Volver a la imagen"}><RiArrowLeftLine /></button>
                <div><h4>Revisar cruces · {roundTitle}</h4><p>Confirma que cada equipo aparezca una sola vez antes de bloquear la jornada.</p></div>
            </PanelHeading>
            <ReviewScrollArea tabIndex={0} aria-label="Revisión del rol de juegos">
                <RoleReviewWorkspace $hasImage={Boolean(file)}>
                    {file && (
                        <ReviewMediaPanel aria-labelledby="role-review-image-title">
                            <ReviewMediaHeader>
                                <div><span>Documento escaneado</span><strong id="role-review-image-title">Rol capturado</strong></div>
                                <small>Pasa el cursor para ampliar. Clic o rueda ajustan el zoom. En móvil mantiene la vista completa.</small>
                            </ReviewMediaHeader>
                            <ReviewPreviewFrame
                                $zoomClicks={zoomClicks}
                                role="button" tabIndex={0}
                                aria-label="Vista ampliable del rol de juegos. Haz clic o usa la rueda para ajustar el zoom."
                                {...reviewPreviewZoomHandlers}
                            >
                                {previewAvailable !== false ? (
                                    <img src={previewUrl} alt="Rol de juego seleccionado" onLoad={() => setPreviewAvailable(true)} onError={() => setPreviewAvailable(false)} />
                                ) : (
                                    <PreviewFallback><RiFileImageLine /><strong>Imagen lista para revisar</strong><span>{file.name}</span></PreviewFallback>
                                )}
                            </ReviewPreviewFrame>
                        </ReviewMediaPanel>
                    )}
                    <ReviewSidebar>
                        {savedDraft && <ReuseNotice>Rol guardado desde {savedDraft.payload.sourceDivision}.</ReuseNotice>}
                        {savedWindowDiffers && (
                            <ReuseNotice>Las fechas de esta jornada difieren de las del rol guardado. Revísalas antes de guardar los horarios.</ReuseNotice>
                        )}

                        <ReviewSummary $valid={reviewValidation.isValid}>
                            <strong>{reviewValidation.isValid ? "Jornada completa" : "Revisión necesaria"}</strong>
                            <span>{reviewValidation.isValid ? `${teams.length} equipos interpretados` : "Completa los campos marcados y elimina equipos repetidos."}</span>
                        </ReviewSummary>

                        <ScheduleOption $active={preserveDetectedSchedule}>
                            <label>
                                <input
                                    type="checkbox"
                                    checked={preserveDetectedSchedule}
                                    onChange={(event) => setPreserveDetectedSchedule(event.target.checked)}
                                />
                                <span>
                                    <strong>Guardar fechas y horas detectadas</strong>
                                    <small>Puedes corregirlas antes de aplicar. Los partidos marcados quedarán con la decisión de dejar pendiente.</small>
                                </span>
                            </label>
                            <ScheduleCount $complete={reviewValidation.completeScheduleRows + reviewValidation.pendingScheduleRows === expectedMatches}>
                                {reviewValidation.completeScheduleRows}/{expectedMatches} horarios completos
                                {reviewValidation.pendingScheduleRows > 0 && ` · ${reviewValidation.pendingScheduleRows} pendientes`}
                            </ScheduleCount>
                        </ScheduleOption>

                        <MatchReviewList>
                            {reviewRows.map((row, index) => (
                                <MatchReviewRow key={row.id}>
                                    <span className="match-number">{index + 1}</span>
                                    <TeamSelect $invalid={!row.localId || reviewValidation.duplicates.has(row.localId)}>
                                        <label htmlFor={`${row.id}-local`}>Local</label>
                                        <select id={`${row.id}-local`} value={row.localId} onChange={(event) => updateRow(row.id, "localId", event.target.value)}>
                                            <option value="">Selecciona equipo</option>
                                            {teams.map((team) => <option key={team.id} value={String(team.id)}>{team.name}</option>)}
                                        </select>
                                        {row.rawLocal && <small>Leído como: {row.rawLocal}</small>}
                                    </TeamSelect>
                                    <Versus>VS</Versus>
                                    <TeamSelect $invalid={!row.visitorId || reviewValidation.duplicates.has(row.visitorId)}>
                                        <label htmlFor={`${row.id}-visitor`}>Visitante</label>
                                        <select id={`${row.id}-visitor`} value={row.visitorId} onChange={(event) => updateRow(row.id, "visitorId", event.target.value)}>
                                            <option value="">Selecciona equipo</option>
                                            {teams.map((team) => <option key={team.id} value={String(team.id)}>{team.name}</option>)}
                                        </select>
                                        {row.rawVisitor && <small>Leído como: {row.rawVisitor}</small>}
                                    </TeamSelect>
                                    <ScheduleFields
                                        $invalid={preserveDetectedSchedule && !row.schedulePending && !(normalizeScannedDate(row.date) && normalizeScannedTime(row.time))}
                                    >
                                        <div>
                                            <label htmlFor={`${row.id}-date`}><RiCalendarEventLine /> Fecha</label>
                                            <input
                                                id={`${row.id}-date`}
                                                type="date"
                                                value={row.date}
                                                disabled={row.schedulePending}
                                                onChange={(event) => updateRow(row.id, "date", event.target.value)}
                                            />
                                        </div>
                                        <div>
                                            <label htmlFor={`${row.id}-time`}><RiTimeLine /> Hora</label>
                                            <input
                                                id={`${row.id}-time`}
                                                type="time"
                                                value={row.time}
                                                disabled={row.schedulePending}
                                                onChange={(event) => updateRow(row.id, "time", event.target.value)}
                                            />
                                        </div>
                                        <label className="pending-toggle">
                                            <input type="checkbox" checked={row.schedulePending}
                                                onChange={(event) => updateRow(row.id, "schedulePending", event.target.checked)} />
                                            Dejar pendiente
                                        </label>
                                        <small>
                                            {row.rawSchedule?.pendingLabel
                                                ? `Detectado: ${row.rawSchedule.pendingLabel}`
                                                : row.rawSchedule?.weekdayLabel || row.rawSchedule?.dateLabel || row.rawSchedule?.timeLabel
                                                ? `Detectado: ${[
                                                    row.rawSchedule?.weekdayLabel || row.rawSchedule?.dateLabel,
                                                    row.rawSchedule?.timeLabel,
                                                ].filter(Boolean).join(" · ")}`
                                                : "Sin horario legible; puedes capturarlo manualmente."}
                                        </small>
                                    </ScheduleFields>
                                </MatchReviewRow>
                            ))}

                            {needsBye && (
                                <ByeReview $invalid={!byeId || reviewValidation.duplicates.has(byeId)}>
                                    <div><strong>Equipo que descansa</strong><span>La división tiene un número impar de participantes.</span></div>
                                    <div className="bye-control">
                                        <select value={byeId} onChange={(event) => setByeId(event.target.value)} aria-label="Equipo que descansa">
                                            <option value="">Selecciona equipo</option>
                                            {teams.map((team) => <option key={team.id} value={String(team.id)}>{team.name}</option>)}
                                        </select>
                                        {rawBye && <small>Leído como: {rawBye}</small>}
                                    </div>
                                </ByeReview>
                            )}
                        </MatchReviewList>

                        {reusableScans.length > 0 && (
                            <ReuseOptions>
                                <legend>Guardar el rol para otras divisiones</legend>
                                {reusableScans.map(({ target }) => {
                                    const targetWindow = { start: target.roundStartDate, end: target.roundEndDate };
                                    const differentDates = !sameSharedRoleWindow(currentWindow, targetWindow);
                                    return (
                                        <label key={target.jornadaId}>
                                            <input
                                                type="checkbox"
                                                checked={selectedJornadaIds.includes(target.jornadaId)}
                                                onChange={(event) => {
                                                    const checked = event.target.checked;
                                                    setSelectedJornadaIds((ids) => checked
                                                        ? [...ids, target.jornadaId]
                                                        : ids.filter((id) => id !== target.jornadaId));
                                                }}
                                            />
                                            <span>
                                                <strong>{target.divisionName} · {target.roundTitle}</strong>
                                                {differentDates && <small>Fechas distintas en esta división · {[targetWindow.start, targetWindow.end].filter(Boolean).join(" al ") || "sin fechas"}</small>}
                                            </span>
                                        </label>
                                    );
                                })}
                                <p>Los borradores se crearán cuando guardes el fixture.</p>
                            </ReuseOptions>
                        )}
                        {reuseUnavailable && <ReuseNotice>No se pudieron revisar las otras divisiones. Puedes aplicar los cruces de esta jornada.</ReuseNotice>}
                        {errorMessage && <ErrorNotice role="alert">{errorMessage}</ErrorNotice>}
                        {preserveDetectedSchedule && !reviewValidation.scheduleIsValid && (
                            <ErrorNotice role="alert">
                                Completa la fecha y hora de los partidos sin horario o márcalos como pendientes.
                            </ErrorNotice>
                        )}
                        {!savedDraft && <PrivacyNote>La imagen se usa solo para este análisis y no se guarda en el fixture.</PrivacyNote>}
                    </ReviewSidebar>
                </RoleReviewWorkspace>
            </ReviewScrollArea>
            <ModalFooter>
                <SecondaryAction type="button" onClick={onCancel}>Cancelar</SecondaryAction>
                <PrimaryAction
                    type="button"
                    disabled={!reviewValidation.isValid || !reviewValidation.scheduleIsValid}
                    onClick={applyReview}
                >
                    Aplicar y bloquear jornada
                </PrimaryAction>
            </ModalFooter>
        </ScanShell>
    );
}

const RoleScanContext = styled(ScanMatchContext)`
    .context-teams strong{max-width:100%;}
    .context-schedule{max-width:36ch;white-space:normal;overflow-wrap:anywhere;}
`;
const RoleReviewWorkspace = styled(ReviewWorkspace)`
    grid-template-columns: ${({ $hasImage }) => $hasImage ? undefined : "minmax(0,1fr)"};
`;
const ErrorNotice = styled.div`padding:10px 12px;border-radius:10px;background:${v.colorError}14;color:${v.colorError};font-size:.86rem;font-weight:600;`;

const ReuseNotice = styled.p`
    margin: 0;
    color: ${({ theme }) => theme.textFade};
    font-size: .85rem;
`;

const ReuseOptions = styled.fieldset`
    display: grid;
    gap: 8px;
    min-inline-size: 0;
    margin: 0;
    padding: 10px 14px;
    border: 1px solid ${({ theme }) => theme.bg4};
    border-radius: 10px;
    font-size: .85rem;

    legend { padding: 0 6px; font-weight: 700; }
    label { display: flex; align-items: flex-start; gap: 8px; padding: 4px 0; cursor: pointer; }
    input { accent-color: ${v.colorPrincipal}; }
    span { display: grid; gap: 3px; }
    small, p { color: ${({ theme }) => theme.textFade}; }
    p { margin: 0; }
`;
const ReviewSummary = styled.div`
    display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 14px;border-radius:10px;background:${({$valid})=>$valid ? `${v.colorPrincipal}14` : `${v.colorWarning}16`};color:${({$valid})=>$valid ? v.colorPrincipal : v.colorWarning};
    strong{font-size:.9rem;}span{font-size:.8rem;text-align:right;}@media(max-width:600px){align-items:flex-start;flex-direction:column;span{text-align:left;}}
`;
const ScheduleOption = styled.div`
    display:flex;justify-content:space-between;align-items:center;gap:14px;padding:13px 14px;border-radius:12px;border:1px solid ${({theme,$active})=>$active ? `${v.colorPrincipal}80` : theme.bg4};background:${({theme,$active})=>$active ? `${v.colorPrincipal}0D` : theme.bgcards};
    >label{display:flex;align-items:flex-start;gap:10px;cursor:pointer;}input{width:18px;height:18px;margin-top:2px;accent-color:${v.colorPrincipal};}label span{display:flex;flex-direction:column;gap:3px;}strong{color:${({theme})=>theme.text};font-size:.9rem;}small{color:${({theme})=>theme.textFade};font-size:.76rem;line-height:1.35;}
    @media(max-width:600px){align-items:flex-start;flex-direction:column;}
`;
const ScheduleCount = styled.span`
    flex-shrink:0;padding:5px 8px;border-radius:999px;background:${({$complete})=>$complete ? `${v.colorPrincipal}18` : `${v.colorWarning}18`};color:${({$complete})=>$complete ? v.colorPrincipal : v.colorWarning};font-size:.75rem;font-weight:800;
`;
const MatchReviewList = styled.div`display:flex;flex-direction:column;gap:10px;`;
const MatchReviewRow = styled.div`
    display:grid;grid-template-columns:30px minmax(0,1fr) 34px minmax(0,1fr);align-items:center;gap:10px;padding:12px;border-radius:12px;background:${({theme})=>theme.bgcards};border:1px solid ${({theme})=>theme.bg4};
    .match-number{width:28px;height:28px;display:grid;place-items:center;border-radius:8px;background:${({theme})=>theme.bg3};color:${({theme})=>theme.textFade};font-size:.78rem;font-weight:800;}
    @media(max-width:650px){grid-template-columns:30px 1fr;align-items:start;.match-number{grid-row:1 / span 3;}.versus{display:none;}}
`;
const ScheduleFields = styled.div`
    grid-column:2 / -1;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:end;gap:10px;padding-top:10px;border-top:1px solid ${({theme})=>theme.bg3};
    >div{display:flex;flex-direction:column;gap:4px;min-width:0;}label{display:flex;align-items:center;gap:5px;color:${({theme})=>theme.textFade};font-size:.72rem;font-weight:700;}label svg{color:${v.colorPrincipal};}input{box-sizing:border-box;width:100%;min-width:0;min-height:38px;border:1px solid ${({theme,$invalid})=>$invalid ? v.colorError : theme.bg4};border-radius:8px;background:${({theme})=>theme.bg2};color:${({theme})=>theme.text};padding:7px 9px;font:inherit;font-size:.84rem;}input:focus-visible{outline:3px solid ${v.colorPrincipal}35;outline-offset:1px;}small{grid-column:1/-1;align-self:center;color:${({theme})=>theme.textFade};font-size:.74rem;line-height:1.35;}
    input:disabled{opacity:.55;}
    .pending-toggle{grid-column:1/-1;gap:8px;min-height:32px;cursor:pointer;color:${({theme})=>theme.text};font-size:.82rem;}
    .pending-toggle input{width:16px;height:16px;min-height:0;margin:0;padding:0;accent-color:${v.colorPrincipal};flex:0 0 auto;}
    @media(max-width:650px){grid-column:2;grid-template-columns:repeat(2,minmax(0,1fr)); >div,input{min-width:0;}small{grid-column:1 / -1;align-self:start;}}
`;
const TeamSelect = styled.div`
    min-width:0;display:flex;flex-direction:column;gap:4px;
    label{font-size:.72rem;font-weight:700;color:${({theme})=>theme.textFade};}
    select{width:100%;min-height:40px;border:1px solid ${({theme,$invalid})=>$invalid ? v.colorError : theme.bg4};border-radius:8px;background:${({theme})=>theme.bg2};color:${({theme})=>theme.text};padding:7px 9px;font:inherit;font-size:.86rem;}
    select:focus-visible{outline:3px solid ${v.colorPrincipal}35;outline-offset:1px;}small{color:${({theme})=>theme.textFade};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
`;
const Versus = styled.span.attrs({ className: "versus" })`text-align:center;color:${({theme})=>theme.textFade};font-size:.7rem;font-weight:800;`;
const ByeReview = styled.div`
    display:flex;justify-content:space-between;align-items:center;gap:16px;padding:14px;border-radius:12px;background:${({theme})=>theme.bgcards};border:1px solid ${({theme,$invalid})=>$invalid ? v.colorError : theme.bg4};
    >div:first-child{display:flex;flex-direction:column;gap:3px;}span,small{font-size:.78rem;color:${({theme})=>theme.textFade};}.bye-control{width:min(300px,100%);display:flex;flex-direction:column;gap:4px;}select{min-height:40px;border:1px solid ${({theme})=>theme.bg4};border-radius:8px;background:${({theme})=>theme.bg2};color:${({theme})=>theme.text};padding:7px 9px;font:inherit;}
    @media(max-width:600px){align-items:stretch;flex-direction:column;.bye-control{width:100%;}}
`;
const PrivacyNote = styled.p`margin:0;color:${({theme})=>theme.textFade};font-size:.78rem;text-align:right;`;
