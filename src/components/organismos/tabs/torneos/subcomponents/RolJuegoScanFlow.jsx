import { ScanShell, ScanBody, PanelHeading } from "../TournamentScanLayout";
import { ModalFooter } from "../TournamentModal";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styled, { keyframes } from "styled-components";
import {
    RiArrowLeftLine,
    RiCalendarEventLine,
    RiCameraLine,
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
} from "../../../../../utils/scannedScheduleUtils";
import { sameSharedRoleWindow } from "../../../../../utils/sharedRoleScan.js";
import {
    MAX_SCAN_IMAGE_BYTES,
    isPotentialImageFile,
    prepareImageForScan,
} from "../../../../../utils/scanImageUtils";

const BYE_TEAM = { id: "BYE", name: "DESCANSA", img: null, isBye: true };
const SCAN_COOLDOWN_STORAGE_KEY = "rol-juego-scan-cooldown-until";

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
                date: normalizeScannedDate(match?.date),
                time: normalizeScannedTime(match?.time),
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
    roundTitle,
    divisionName = "",
    tournamentName = "",
    roundStartDate = "",
    roundEndDate = "",
    teams,
    savedDraft = null,
    getReuseTargets = null,
    onCancel,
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
        Boolean(initialReview && !savedWindowDiffers && initialReview.rows.every((row) => row.date && row.time)));
    const [reusableScans, setReusableScans] = useState([]);
    const [selectedJornadaIds, setSelectedJornadaIds] = useState([]);
    const [reuseUnavailable, setReuseUnavailable] = useState(false);
    const [scanning, setScanning] = useState(false);
    const [scanProgress, setScanProgress] = useState(0);
    const [errorMessage, setErrorMessage] = useState("");
    const [cooldownUntil, setCooldownUntil] = useState(0);
    const [cooldownSeconds, setCooldownSeconds] = useState(0);
    const [cooldownHydrated, setCooldownHydrated] = useState(false);
    const [coarseDevice, setCoarseDevice] = useState(false);
    const uploadInputRef = useRef(null);
    const cameraInputRef = useRef(null);
    const progressTimerRef = useRef(null);
    const preparedImageRef = useRef(null);
    const scanInFlightRef = useRef(false);
    const cooldownUntilRef = useRef(0);

    const expectedMatches = Math.floor(teams.length / 2);
    const needsBye = teams.length % 2 === 1;

    useEffect(() => {
        const query = window.matchMedia("(pointer: coarse), (max-width: 1024px)");
        const update = () => setCoarseDevice(query.matches);
        update();
        query.addEventListener?.("change", update);
        return () => query.removeEventListener?.("change", update);
    }, []);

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
        if (progressTimerRef.current) window.clearInterval(progressTimerRef.current);
    }, []);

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
        if (!isPotentialImageFile(nextFile)) {
            setErrorMessage("Selecciona un archivo de imagen.");
            return;
        }
        if (nextFile.size > MAX_SCAN_IMAGE_BYTES) {
            setErrorMessage("La imagen debe pesar menos de 12 MB.");
            return;
        }

        setPreviewUrl((current) => {
            if (current) URL.revokeObjectURL(current);
            return URL.createObjectURL(nextFile);
        });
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
        setScanProgress(0);
    }, []);

    useEffect(() => {
        if (savedDraft) return undefined;
        const handlePaste = (event) => {
            const pastedFile = [...(event.clipboardData?.files || [])]
                .find((item) => item.type?.startsWith("image/"));
            if (!pastedFile) return;
            event.preventDefault();
            selectFile(pastedFile);
        };
        window.addEventListener("paste", handlePaste);
        return () => window.removeEventListener("paste", handlePaste);
    }, [savedDraft, selectFile]);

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
            (row) => normalizeScannedDate(row.date) && normalizeScannedTime(row.time)
        ).length;
        return {
            duplicates: new Set(duplicates),
            missingSlots,
            completeScheduleRows,
            scheduleIsValid: !preserveDetectedSchedule || completeScheduleRows === expectedMatches,
            isValid: reviewRows.length === expectedMatches
                && missingSlots === 0
                && duplicates.length === 0
                && allTeamsUsed,
        };
    }, [byeId, expectedMatches, needsBye, preserveDetectedSchedule, reviewRows, teams.length]);

    const scanImage = async () => {
        if (!file || scanInFlightRef.current || Date.now() < cooldownUntilRef.current) return;
        scanInFlightRef.current = true;
        setScanning(true);
        setErrorMessage("");
        setReuseUnavailable(false);
        setScanProgress(6);
        progressTimerRef.current = window.setInterval(() => {
            setScanProgress((current) => current < 90 ? Math.min(90, current + (current < 50 ? 4 : 2)) : current);
        }, 420);

        try {
            const targetsRequest = getReuseTargets?.().catch(() => {
                setReuseUnavailable(true);
                return [];
            });
            const image = await (preparedImageRef.current || fileToScanPayload(file));
            setScanProgress((current) => Math.max(current, 18));
            let localScan = null;
            try {
                const { runLocalRoleOcr } = await import(
                    "../../../../../utils/rolJuegoLocalOcr"
                );
                localScan = await runLocalRoleOcr(image.blob, scanContext);
            } catch (localError) {
                // La lectura local es una optimizacion: cualquier incompatibilidad
                // de WASM, Worker o modelos conserva el flujo remoto actual.
                console.info("OCR local de rol no disponible; usando respaldo remoto.", localError);
            }
            setScanProgress((current) => Math.max(current, 58));
            // Edge vuelve a validar participantes, cobertura y confianza incluso
            // cuando el navegador pudo resolver toda la jornada. Si la lectura
            // local es fiable, la funcion responde sin consumir Gemini.
            const reuseTargets = await targetsRequest || [];
            const data = await invokeScanFunction(
                image,
                { ...scanContext, reuseTargets },
                localScan?.clientOcr || null,
            );
            if (!data?.scan) throw new Error(data?.error || "La función no devolvió datos del escaneo.");
            if (progressTimerRef.current) window.clearInterval(progressTimerRef.current);
            progressTimerRef.current = null;
            setScanProgress(100);
            const review = buildRolJuegoReview(data.scan, teams);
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
                review.rows.length === expectedMatches &&
                review.rows.every((row) => row.date && row.time)
            );
        } catch (error) {
            if (error?.retryAfterSeconds > 0) startScanCooldown(error.retryAfterSeconds);
            setErrorMessage(error?.message || "No se pudo escanear el rol de juego.");
            setScanProgress(0);
        } finally {
            scanInFlightRef.current = false;
            if (progressTimerRef.current) window.clearInterval(progressTimerRef.current);
            progressTimerRef.current = null;
            setScanning(false);
        }
    };

    const updateRow = (rowId, field, value) => {
        setReviewRows((current) => current.map((row) => row.id === rowId ? { ...row, [field]: value } : row));
    };

    const applyReview = () => {
        if (!reviewValidation.isValid || !reviewValidation.scheduleIsValid) return;
        const teamMap = new Map(teams.map((team) => [String(team.id), team]));
        const pairs = reviewRows.map((row) => ({
            local: teamMap.get(row.localId),
            visitante: teamMap.get(row.visitorId),
            scannedDate: preserveDetectedSchedule ? normalizeScannedDate(row.date) : "",
            scannedTime: preserveDetectedSchedule ? normalizeScannedTime(row.time) : "",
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

    if (!file && !savedDraft) {
        return (
            <ScanShell>
                <PanelHeading>
                    <button type="button" onClick={onCancel} aria-label="Volver al fixture"><RiArrowLeftLine /></button>
                    <div>
                        <h4>Escanear rol de juego · {roundTitle}</h4>
                        <p>{getReuseTargets
                            ? "Sube una imagen de esta jornada. Si incluye otras divisiones, podrás guardar sus cruces para revisarlos después."
                            : "Sube una imagen clara con los cruces de esta jornada."}</p>
                    </div>
                </PanelHeading>
                <ScanBody>
                    <UploadZone type="button" onClick={() => uploadInputRef.current?.click()}>
                        <RiFileImageLine />
                        <strong>Cargar imagen del rol</strong>
                        <span>{coarseDevice ? "Puedes elegir una foto o tomarla ahora" : "También puedes pegarla con Ctrl/Cmd + V"}</span>
                    </UploadZone>
                    {errorMessage && <ErrorNotice role="alert">{errorMessage}</ErrorNotice>}
                </ScanBody>
                <ModalFooter>
                    <SecondaryAction type="button" onClick={onCancel}>Cancelar</SecondaryAction>
                    {coarseDevice && (
                        <SecondaryAction type="button" onClick={() => cameraInputRef.current?.click()}>
                            <RiCameraLine /> Tomar foto
                        </SecondaryAction>
                    )}
                    <PrimaryAction type="button" onClick={() => uploadInputRef.current?.click()}>
                        <RiFileImageLine /> Elegir imagen
                    </PrimaryAction>
                </ModalFooter>
                <input
                    ref={uploadInputRef}
                    hidden
                    type="file"
                    accept="image/*"
                    onChange={(event) => {
                        const nextFile = event.target.files?.[0];
                        event.target.value = "";
                        selectFile(nextFile);
                    }}
                />
                <input
                    ref={cameraInputRef}
                    hidden
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(event) => {
                        const nextFile = event.target.files?.[0];
                        event.target.value = "";
                        selectFile(nextFile);
                    }}
                />
            </ScanShell>
        );
    }

    if (!hasReview) {
        return (
            <ScanShell>
                <PanelHeading>
                    <button type="button" onClick={onCancel} aria-label="Volver al fixture"><RiArrowLeftLine /></button>
                    <div><h4>Vista previa · {roundTitle}</h4><p>Comprueba que todos los nombres y cruces sean legibles.</p></div>
                </PanelHeading>
                <ScanBody>
                    <PreviewFrame aria-busy={scanning}>
                        {previewAvailable !== false ? (
                            <img src={previewUrl} alt="Rol de juego seleccionado" onLoad={() => setPreviewAvailable(true)} onError={() => setPreviewAvailable(false)} />
                        ) : (
                            <PreviewFallback><RiFileImageLine /><strong>Imagen lista para escanear</strong><span>{file.name}</span></PreviewFallback>
                        )}
                        {scanning && (
                            <ScanningOverlay aria-live="polite">
                                <div className="scan-line" />
                                <div className="scan-status"><RiScan2Line /><span>Interpretando cruces</span><strong>{scanProgress}%</strong></div>
                            </ScanningOverlay>
                        )}
                    </PreviewFrame>
                    {errorMessage && <ErrorNotice role="alert">{errorMessage}</ErrorNotice>}
                </ScanBody>
                <ModalFooter>
                    <SecondaryAction type="button" disabled={scanning} onClick={() => { preparedImageRef.current = null; setFile(null); }}>
                        <RiRefreshLine /> Cambiar imagen
                    </SecondaryAction>
                    <PrimaryAction type="button" disabled={scanning || cooldownSeconds > 0} onClick={scanImage}>
                        <RiScan2Line /> {scanning
                            ? `Escaneando ${scanProgress}%`
                            : cooldownSeconds > 0 ? `Reintentar en ${formatCooldown(cooldownSeconds)}` : "Escanear rol"}
                    </PrimaryAction>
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
            <ScanBody>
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
                            <small>Es opcional. Puedes corregirlas antes de aplicar la jornada.</small>
                        </span>
                    </label>
                    <ScheduleCount $complete={reviewValidation.completeScheduleRows === expectedMatches}>
                        {reviewValidation.completeScheduleRows}/{expectedMatches} horarios completos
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
                                $invalid={preserveDetectedSchedule && !(normalizeScannedDate(row.date) && normalizeScannedTime(row.time))}
                            >
                                <div>
                                    <label htmlFor={`${row.id}-date`}><RiCalendarEventLine /> Fecha</label>
                                    <input
                                        id={`${row.id}-date`}
                                        type="date"
                                        value={row.date}
                                        onChange={(event) => updateRow(row.id, "date", event.target.value)}
                                    />
                                </div>
                                <div>
                                    <label htmlFor={`${row.id}-time`}><RiTimeLine /> Hora</label>
                                    <input
                                        id={`${row.id}-time`}
                                        type="time"
                                        value={row.time}
                                        onChange={(event) => updateRow(row.id, "time", event.target.value)}
                                    />
                                </div>
                                <small>
                                    {row.rawSchedule?.weekdayLabel || row.rawSchedule?.dateLabel || row.rawSchedule?.timeLabel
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
                        Completa una fecha y una hora válidas para cada partido o desactiva el guardado de horarios.
                    </ErrorNotice>
                )}
                {!savedDraft && <PrivacyNote>La imagen se usa solo para este análisis y no se guarda en el fixture.</PrivacyNote>}
            </ScanBody>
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

const scanSweep = keyframes`from{transform:translateY(-70px);opacity:0}12%{opacity:1}88%{opacity:1}to{transform:translateY(calc(100% + 10px));opacity:0}`;

const UploadZone = styled.button`
    width:100%;min-height:250px;border:2px dashed ${({theme})=>theme.bg4};border-radius:14px;background:${({theme})=>theme.bgcards};color:${({theme})=>theme.text};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;cursor:pointer;
    svg{font-size:2rem;color:${v.colorPrincipal};} strong{font-size:1rem;} span{font-size:.82rem;color:${({theme})=>theme.textFade};}
    &:hover{border-color:${v.colorPrincipal};} &:focus-visible{outline:3px solid ${v.colorPrincipal}44;outline-offset:2px;}
`;
const PreviewFrame = styled.div`
    position:relative;min-height:330px;max-height:52vh;border-radius:14px;overflow:hidden;background:#111820;display:grid;place-items:center;
    img{width:100%;height:100%;max-height:52vh;object-fit:contain;display:block;}
`;
const PreviewFallback = styled.div`display:flex;flex-direction:column;align-items:center;gap:8px;color:#fff;padding:32px;text-align:center;svg{font-size:2rem;color:${v.colorPrincipal};}span{opacity:.7;font-size:.82rem;}`;
const ScanningOverlay = styled.div`
    position:absolute;inset:0;display:grid;place-items:center;background:rgba(7,14,20,.56);overflow:hidden;
    .scan-line{position:absolute;left:4%;right:4%;top:0;height:70px;background:linear-gradient(to bottom,${v.colorPrincipal} 0 2px,${v.colorPrincipal}30 2px,transparent 70px);animation:${scanSweep} 2s cubic-bezier(.45,0,.55,1) infinite;}
    .scan-status{position:relative;display:flex;align-items:center;gap:8px;padding:10px 13px;border-radius:10px;background:rgba(7,14,20,.92);color:#fff;font-size:.85rem;}.scan-status svg{color:${v.colorPrincipal};}.scan-status strong{font-variant-numeric:tabular-nums;}
    @media(prefers-reduced-motion:reduce){.scan-line{animation:none;top:45%;}}
`;
const Action = styled.button`
    min-height:42px;padding:9px 16px;border-radius:10px;font:inherit;font-weight:700;display:inline-flex;align-items:center;justify-content:center;gap:7px;cursor:pointer;
    &:disabled{cursor:not-allowed;opacity:.55;} &:focus-visible{outline:3px solid ${v.colorPrincipal}44;outline-offset:2px;}
`;
const PrimaryAction = styled(Action)`border:1px solid ${v.colorPrincipal};background:${v.colorPrincipal};color:#fff;`;
const SecondaryAction = styled(Action)`border:1px solid ${({theme})=>theme.bg4};background:${({theme})=>theme.bgcards};color:${({theme})=>theme.text};&:hover:not(:disabled){background:${({theme})=>theme.bg3};}`;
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
    grid-column:2 / -1;display:grid;grid-template-columns:minmax(145px,1fr) minmax(125px,.8fr) minmax(190px,1.4fr);align-items:end;gap:10px;padding-top:10px;border-top:1px solid ${({theme})=>theme.bg3};
    >div{display:flex;flex-direction:column;gap:4px;}label{display:flex;align-items:center;gap:5px;color:${({theme})=>theme.textFade};font-size:.72rem;font-weight:700;}label svg{color:${v.colorPrincipal};}input{width:100%;min-height:38px;border:1px solid ${({theme,$invalid})=>$invalid ? v.colorError : theme.bg4};border-radius:8px;background:${({theme})=>theme.bg2};color:${({theme})=>theme.text};padding:7px 9px;font:inherit;font-size:.84rem;}input:focus-visible{outline:3px solid ${v.colorPrincipal}35;outline-offset:1px;}small{align-self:center;color:${({theme})=>theme.textFade};font-size:.74rem;line-height:1.35;}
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
