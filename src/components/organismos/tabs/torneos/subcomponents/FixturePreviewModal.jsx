"use client";

import dynamic from "next/dynamic";
import React, {
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import styled, { keyframes, css } from "styled-components";
import { v } from "../../../../../styles/variables";
import {
    RiRefreshLine, RiCheckDoubleLine, RiCloseLine,
    RiTeamLine, RiMagicLine, RiErrorWarningLine, RiLock2Line, RiAddLine,
    RiHistoryLine, RiEyeLine, RiEyeOffLine, RiEdit2Line, RiLayoutGridLine,
    RiScan2Line, RiLockUnlockLine, RiSettings3Line
} from "react-icons/ri";
import { Btnsave } from "../../../../moleculas/Btnsave";
import { FixtureMatchCard } from "./FixtureMatchCard";
import { useFixturePreview } from "../../../../../hooks/useFixturePreview";
import {
    buildFixtureRoundMatchesFromPairs,
    isFixtureMatchLocked,
} from "../../../../../utils/fixtureRoundEditing.js";
import { TournamentModal, ModalFooter } from "../TournamentModal";
import { FixturePreviewSkeleton } from "../planificacion/Skeletons";
import { ConfirmModal } from "../../../ConfirmModal";
import { ScanExitConfirmation } from "../ScanExitConfirmation";
import { useScanExitConfirmation } from "../../../../../hooks/useScanExitConfirmation.js";
import {
    DEFAULT_FIXTURE_CRITERIA,
    resolveFixtureCriteria,
    validarFixture,
} from "../../../../../utils/fixtureAlgorithms";
import {
    isOfficialJornadaName,
    isRepositionJornadaName,
} from "../../../../../utils/jornadaUtils";
import { isPendingRepositionMatch } from "../../../../../utils/repositionUtils";
import { resolveScannedSchedule } from "../../../../../utils/scannedScheduleUtils";
import { getChangedFixtureRoundIndexes, isScannedFixtureMatch } from "../../../../../utils/fixturePlanning.js";
import { getSharedRoleDrafts, getSharedRoleScanTargets } from "../../../../../services/torneos/sharedRoleScans.js";
import {
    buildSharedRoleDraft,
    getSharedRoleWindow,
    isEditableOfficialJornada,
    isSharedRoleDraftCurrent,
} from "../../../../../utils/sharedRoleScan.js";
import {
    getTextRoundMatchStats,
    isTextRoundComplete,
    shouldBlockTextCompleteness,
} from "../../../../../utils/fixtureTextValidation";

const RolJuegoScanFlow = dynamic(
    () =>
        import("./RolJuegoScanFlow").then(
            (module) => module.RolJuegoScanFlow,
        ),
    {
        loading: () => null,
        ssr: false,
    },
);

const ROUND_ANIMATION_MS = 220;
const sortRoundIndexes = (indexes) => [...indexes].sort((a, b) => Number(a) - Number(b));

const isRepositionRound = (roundMatches = [], roundTitle = "") =>
    roundMatches.length > 0 &&
    (
        isRepositionJornadaName(roundTitle) ||
        roundMatches.every(
            (match) =>
                match.roundType === "reposition" ||
                isRepositionJornadaName(match.roundName)
        )
    );

const clearRoundTimer = (timersRef, rIndex) => {
    if (timersRef.current[rIndex]) {
        clearTimeout(timersRef.current[rIndex]);
        delete timersRef.current[rIndex];
    }
};

const clearAllRoundTimers = (timersRef) => {
    Object.keys(timersRef.current).forEach((rIndex) => {
        clearRoundTimer(timersRef, rIndex);
    });
};

const BYE_TEAM = { id: "BYE", name: "DESCANSA", img: null, isBye: true };

const FIXTURE_CRITERIA_PRESETS = {
    official: {
        ...DEFAULT_FIXTURE_CRITERIA,
    },
    custom: {
        ...DEFAULT_FIXTURE_CRITERIA,
        enforceRoundRobin: false,
        enforceReturnLegHomeAway: false,
        requireCompleteRounds: false,
    },
    free: {
        preventDuplicateTeams: false,
        enforceRoundRobin: false,
        enforceReturnLegHomeAway: false,
        requireCompleteRounds: false,
    },
};

const getCriteriaPreset = (criteria) => {
    const matches = (preset) =>
        Object.entries(FIXTURE_CRITERIA_PRESETS[preset]).every(
            ([key, value]) => criteria[key] === value,
        );

    if (matches("official")) return "official";
    if (matches("free")) return "free";
    return "custom";
};

const normalizeLookupValue = (value = "") =>
    String(value)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();

const normalizeTeamToken = (value = "") =>
    normalizeLookupValue(
        String(value)
            .replace(/^\d+[\s).-]*/, "")
            .replace(/^[\s:.-]+|[\s:.;-]+$/g, "")
    );

const getTeamLookupAliases = (value = "") => {
    const normalized = normalizeLookupValue(value);
    const token = normalizeTeamToken(value);
    const aliases = [normalized, token];

    [normalized, token].forEach((alias) => {
        if (!alias) return;
        aliases.push(alias.replace(/\./g, ""));
        aliases.push(alias.replace(/\bfc\b/g, "f c"));
        aliases.push(alias.replace(/\bf c\b/g, "fc"));
    });

    return [...new Set(aliases.filter(Boolean))];
};

const getTeamKey = (team) => String(team?.id ?? "");
const getRoundPairSignature = (matches) => matches
    .map(({ local, visitante }) => JSON.stringify([getTeamKey(local), getTeamKey(visitante)]))
    .sort().join("|");

const buildFixtureSignature = (fixtureMatches = []) =>
    fixtureMatches
        .map((match) => {
            const schedule = resolveScannedSchedule(match);
            const acceptedSchedule = Boolean(
                match.scanScheduleAccepted && schedule.complete,
            );

            return JSON.stringify([
                Number(match.jornadaIndex),
                getTeamKey(match.local),
                getTeamKey(match.visitante),
                Boolean(match.isGeneratedRound),
                match.roundType || "",
                match.roundName || "",
                acceptedSchedule ? schedule.date : "",
                acceptedSchedule ? schedule.time : "",
                match.scanScheduleAction || "",
                Boolean(match.scanPendingResolution),
                isScannedFixtureMatch(match),
            ]);
        })
        .sort()
        .join("|");

const buildTeamOptions = (teams = []) => {
    const options = [...teams.filter((team) => team?.id !== undefined && team?.id !== null), BYE_TEAM];
    const seen = new Set();

    return options.reduce((acc, team) => {
        const id = getTeamKey(team);
        if (!id || seen.has(id)) return acc;
        seen.add(id);
        acc.push({
            ...team,
            normalizedName: normalizeTeamToken(team.name),
            normalizedAliases: getTeamLookupAliases(team.name),
        });
        return acc;
    }, []);
};

const buildTeamLookup = (teamOptions = []) =>
    teamOptions.reduce((acc, team) => {
        (team.normalizedAliases || [team.normalizedName]).forEach((alias) => {
            if (alias && !acc.has(alias)) {
                acc.set(alias, team);
            }
        });
        return acc;
    }, new Map());

const formatMatchText = (match) =>
    `${match.local?.name || ""} vs ${match.visitante?.name || ""}`.trim();

const formatRoundText = (roundMatches = []) =>
    roundMatches.map(formatMatchText).filter(Boolean).join(",\n");

const MATCH_SEPARATOR_PATTERN = /(?:,|\n|;)+/;
const VS_SEPARATOR_PATTERN = /\s+(?:v\.?s\.?|vs\.?|versus)\s+/i;

const resolveTeamToken = (token = "", teamLookup = new Map()) => {
    const aliases = getTeamLookupAliases(token);
    for (const alias of aliases) {
        const match = teamLookup.get(alias);
        if (match) return match;
    }

    return null;
};

const parseRoundText = (text = "", teamLookup = new Map()) =>
    String(text)
        .split(MATCH_SEPARATOR_PATTERN)
        .map((chunk) => chunk.trim())
        .filter(Boolean)
        .reduce((acc, chunk) => {
            const parts = chunk.split(VS_SEPARATOR_PATTERN);
            if (parts.length < 2) return acc;

            const local = resolveTeamToken(parts[0], teamLookup);
            const visitante = resolveTeamToken(parts.slice(1).join(" vs "), teamLookup);

            if (!local || !visitante || getTeamKey(local) === getTeamKey(visitante)) {
                return acc;
            }

            acc.push({ local, visitante });
            return acc;
        }, []);

const isPlayableMatch = (match) =>
    match &&
    !match.isByeMatch &&
    match.local?.id !== "BYE" &&
    match.visitante?.id !== "BYE";

const countPlayableMatches = (roundMatches = []) => roundMatches.filter(isPlayableMatch).length;

const getActiveTeamQuery = (text = "", caretPosition = 0, teamOptions = []) => {
    const safeCaret = Math.max(0, Math.min(caretPosition, text.length));
    const beforeCaret = text.slice(0, safeCaret);
    const lastCommaIndex = beforeCaret.lastIndexOf(",");
    const lastLineBreakIndex = beforeCaret.lastIndexOf("\n");
    const segmentStart = Math.max(lastCommaIndex, lastLineBreakIndex) + 1;
    const segmentBeforeCaret = beforeCaret.slice(segmentStart);
    const vsRegex = /\s+(?:v\.?s\.?|vs\.?|versus)\s*/gi;
    let lastVsMatch = null;
    let currentMatch = vsRegex.exec(segmentBeforeCaret);

    while (currentMatch) {
        lastVsMatch = currentMatch;
        currentMatch = vsRegex.exec(segmentBeforeCaret);
    }

    const rawStart = lastVsMatch
        ? segmentStart + lastVsMatch.index + lastVsMatch[0].length
        : segmentStart;
    const rawFragment = text.slice(rawStart, safeCaret);
    const leadingSpaces = rawFragment.match(/^\s*/)?.[0]?.length || 0;
    const queryStart = rawStart + leadingSpaces;
    const query = text.slice(queryStart, safeCaret).trim();
    const nextCommaIndex = text.indexOf(",", queryStart);
    const nextLineBreakIndex = text.indexOf("\n", queryStart);
    const segmentEnd = [nextCommaIndex, nextLineBreakIndex]
        .filter((index) => index !== -1)
        .reduce((min, index) => Math.min(min, index), text.length);
    const segmentFromQuery = text.slice(queryStart, segmentEnd);
    const nextVsMatch = segmentFromQuery.match(VS_SEPARATOR_PATTERN);
    const tokenEnd =
        lastVsMatch || !nextVsMatch
            ? segmentEnd
            : queryStart + nextVsMatch.index;
    const fullToken = text.slice(queryStart, tokenEnd).trim();
    const isCompleteTeam = teamOptions.some(
        (team) => (team.normalizedAliases || []).some((alias) =>
            getTeamLookupAliases(fullToken).includes(alias)
        )
    );

    if (isCompleteTeam) return null;

    if (normalizeLookupValue(query).length < 2) return null;

    return {
        query,
        queryStart,
        queryEnd: safeCaret,
    };
};

const getTeamSuggestions = (query, teamOptions = []) => {
    const normalizedQuery = normalizeLookupValue(query);
    if (normalizedQuery.length < 2) return [];

    return teamOptions
        .filter((team) => team.normalizedName.includes(normalizedQuery))
        .slice(0, 6);
};

const buildMatchesFromTextState = ({
    matches = [],
    roundIndexes = [],
    roundTextByIndex = {},
    teamLookup,
}) => {
    let nextMatches = [...matches];

    roundIndexes.forEach((rIndex) => {
        if (!Object.prototype.hasOwnProperty.call(roundTextByIndex, rIndex)) return;

        const normalizedRoundIndex = Number(rIndex);
        const roundMatches = nextMatches.filter(
            (match) => Number(match.jornadaIndex) === normalizedRoundIndex
        );

        if (roundMatches.some((match) => match.roundLocked)) return;

        const pairs = parseRoundText(roundTextByIndex[rIndex], teamLookup);
        const replacement = buildFixtureRoundMatchesFromPairs(
            normalizedRoundIndex,
            roundMatches,
            pairs
        );
        if (replacement.error) return;

        nextMatches = [
            ...nextMatches.filter((match) => Number(match.jornadaIndex) !== normalizedRoundIndex),
            ...replacement.matches,
        ];
    });

    return nextMatches;
};

const buildTextPieces = (text = "", teamOptions = []) => {
    const sortedTeams = [...teamOptions]
        .filter((team) => team.name)
        .sort((a, b) => String(b.name).length - String(a.name).length);
    const pieces = [];
    let index = 0;

    while (index < text.length) {
        const teamMatch = sortedTeams.find((team) => {
            const candidate = text.slice(index, index + String(team.name).length);
            return (team.normalizedAliases || []).some((alias) =>
                getTeamLookupAliases(candidate).includes(alias)
            );
        });

        if (teamMatch) {
            pieces.push({
                type: "team",
                text: text.slice(index, index + String(teamMatch.name).length),
            });
            index += String(teamMatch.name).length;
            continue;
        }

        const vsMatch = text.slice(index).match(/^vs\b/i);
        if (vsMatch) {
            pieces.push({ type: "vs", text: vsMatch[0] });
            index += vsMatch[0].length;
            continue;
        }

        pieces.push({ type: "text", text: text[index] });
        index += 1;
    }

    return pieces;
};

const buildHighlightedPieces = (text = "", teamOptions = []) => buildTextPieces(text, teamOptions);

const getRecognizedMatchMarkers = (text = "", teamOptions = []) => {
    const teamLookup = buildTeamLookup(teamOptions);
    const markers = [];
    let matchNumber = 0;
    let segmentStart = 0;

    const collectSegment = (segment, startIndex) => {
        if (!segment) return;

        const recognized = parseRoundText(segment, teamLookup);
        if (recognized.length === 1) {
            const leadingSpaces = segment.match(/^\s*/)?.[0] || "";
            matchNumber += 1;
            markers.push({
                number: matchNumber,
                index: startIndex + leadingSpaces.length,
            });
        }
    };

    for (let index = 0; index < text.length; index += 1) {
        if (![",", "\n", ";"].includes(text[index])) continue;

        collectSegment(text.slice(segmentStart, index), segmentStart);
        segmentStart = index + 1;
    }

    collectSegment(text.slice(segmentStart), segmentStart);

    return markers;
};

export function FixturePreviewModal({ 
    isOpen, onClose, onConfirm, teams = [], config, isLoading,
    existingData = null,
    divisionName = "",
    tournamentName = "",
    onSaveFixtureCriteria = null,
    sharedRoleTournament = null,
    scanTournamentId = null,
    scanDivisionId = null,
}) {
    const { isConfirmationOpen, setScanActive, requestExit, continueScan, confirmExit, resetScanExit } =
        useScanExitConfirmation({ modalOpen: isOpen, onClose });
    const mounted = useSyncExternalStore(
        () => () => {},
        () => true,
        () => false,
    );
    const roundAnimationTimersRef = useRef({});
    const prevVisibleRoundsRef = useRef(null);
    const manualTextRoundsRef = useRef(new Set());
    const savedFixtureCriteria = useMemo(
        () => resolveFixtureCriteria(config?.fixtureCriteria),
        [config?.fixtureCriteria],
    );
    const [fixtureCriteria, setFixtureCriteria] = useState(savedFixtureCriteria);
    const [draftFixtureCriteria, setDraftFixtureCriteria] = useState(savedFixtureCriteria);
    const [isCriteriaModalOpen, setIsCriteriaModalOpen] = useState(false);
    const [isSavingFixtureCriteria, setIsSavingFixtureCriteria] = useState(false);
    const {
        matches, matchesByRound, deletedMatchIds, initialMatches, selectedTeamId, isAnimating, isEditMode,
        isInitializing, isOptimizing, autoFixResult,
        handleTeamClick, toggleLock, unlockScannedMatch, handleShuffle, handleAutoFix,
        handleDragStart, handleTeamDragStart, handleDropOnMatch,
        handleDropOnJornada, handleDropOnTeamSlot,
        handleGenerateExtraRound, handleGenerateRepositionRound,
        handleReplaceRoundMatches
    } = useFixturePreview(teams, config, isOpen, existingData, fixtureCriteria);
    const [showConfirmedRounds, setShowConfirmedRounds] = useState(false);
    const [renderedRoundIndexes, setRenderedRoundIndexes] = useState([]);
    const [roundAnimationState, setRoundAnimationState] = useState({});
    const [viewMode, setViewMode] = useState("cards");
    const [roundTextByIndex, setRoundTextByIndex] = useState({});
    const [focusedRoundIndex, setFocusedRoundIndex] = useState(null);
    const [activeSuggestion, setActiveSuggestion] = useState(null);
    const [scanRoundIndex, setScanRoundIndex] = useState(null);
    const [savedDraftForScan, setSavedDraftForScan] = useState(null);
    const [savedRoleDrafts, setSavedRoleDrafts] = useState([]);
    const [sharedRoleChangesByRound, setSharedRoleChangesByRound] = useState({});
    const [pendingUnlockMatch, setPendingUnlockMatch] = useState(null);
    const textInputRefs = useRef({});

    const teamOptions = useMemo(() => buildTeamOptions(teams), [teams]);
    const teamLookup = useMemo(() => buildTeamLookup(teamOptions), [teamOptions]);

    useEffect(() => {
        resetScanExit();
        if (isOpen) {
            setShowConfirmedRounds(false);
            setViewMode("cards");
            setScanRoundIndex(null);
            setPendingUnlockMatch(null);
            setFixtureCriteria(savedFixtureCriteria);
            setDraftFixtureCriteria(savedFixtureCriteria);
            setIsCriteriaModalOpen(false);
            setIsSavingFixtureCriteria(false);
            manualTextRoundsRef.current = new Set();
        }
    }, [isOpen, isEditMode, savedFixtureCriteria, resetScanExit]);

    const existingJornadas = existingData?.jornadas;
    useEffect(() => {
        if (!isOpen || !sharedRoleTournament?.id || !existingJornadas) return undefined;
        let cancelled = false;
        getSharedRoleDrafts(existingJornadas).then((drafts) => {
            if (!cancelled) setSavedRoleDrafts(drafts);
        }).catch((error) => console.warn("No se pudieron cargar los roles guardados.", error));
        return () => { cancelled = true; };
    }, [isOpen, existingJornadas, sharedRoleTournament?.id]);

    useEffect(() => {
        if (!isCriteriaModalOpen) return undefined;

        const handleEscape = (event) => {
            if (event.key === "Escape") setIsCriteriaModalOpen(false);
        };

        window.addEventListener("keydown", handleEscape);
        return () => window.removeEventListener("keydown", handleEscape);
    }, [isCriteriaModalOpen]);

    const openCriteriaModal = () => {
        setDraftFixtureCriteria({ ...fixtureCriteria });
        setIsCriteriaModalOpen(true);
    };

    const applyFixtureCriteria = () => {
        setFixtureCriteria({ ...draftFixtureCriteria });
        setIsCriteriaModalOpen(false);
    };

    const saveFixtureCriteriaForTournament = async () => {
        if (!onSaveFixtureCriteria || isSavingFixtureCriteria) return;

        setIsSavingFixtureCriteria(true);
        try {
            const savedCriteria = await onSaveFixtureCriteria(draftFixtureCriteria);
            const nextCriteria = resolveFixtureCriteria(savedCriteria || draftFixtureCriteria);
            setFixtureCriteria(nextCriteria);
            setDraftFixtureCriteria(nextCriteria);
            setIsCriteriaModalOpen(false);
        } finally {
            setIsSavingFixtureCriteria(false);
        }
    };

    const updateDraftFixtureCriteria = (criterion, enabled) => {
        setDraftFixtureCriteria((previous) => ({
            ...previous,
            [criterion]: enabled,
            ...(criterion === "enforceRoundRobin" && !enabled
                ? { enforceReturnLegHomeAway: false }
                : {}),
        }));
    };

    const handleConfirmar = () => {
        if (isAnimating || isOptimizing || (isEditMode && !hasFixtureChanges && !sharedRoleChanges.length)) return;
        if (textParsingBlocks || protectedTextRoundIndexes.length > 0) {
            alert("Hay texto sin reconocer o cambios en partidos bloqueados. Revisa las jornadas indicadas antes de guardar.");
            return;
        }

        if (textCompletenessBlocks) {
            alert("Hay jornadas incompletas en el editor de texto. Completa los partidos esperados antes de guardar.");
            return;
        }

        const finalMatches = finalMatchesForSave;

        const { conflicts: latestConflicts } = validarFixture(
            finalMatches,
            config,
            fixtureCriteria,
            { teams, roundDefinitions },
        );
        const latestBlockingConflicts = Object.entries(latestConflicts).reduce(
            (acc, [rIndex, roundConflicts]) => {
                const roundMatches = finalMatches.filter(
                    (match) => Number(match.jornadaIndex) === Number(rIndex)
                );
                const roundTitle =
                    roundDefinitionMap[rIndex]?.title ||
                    roundMatches[0]?.roundName ||
                    "";

                if (!isRepositionRound(roundMatches, roundTitle)) {
                    acc[rIndex] = roundConflicts;
                }

                return acc;
            },
            {}
        );

        if (Object.keys(latestBlockingConflicts).length > 0) {
            alert(
                "El fixture incumple los criterios activos. Ajusta los cruces o cambia los criterios antes de guardar."
            );
            return;
        }

        if (isEditMode) {
            onConfirm(finalMatches, {
                deletedMatchIds: finalDeletedMatchIds,
                replacedRoundIndexes: getChangedFixtureRoundIndexes(initialMatches, finalMatches),
                sharedRoleChanges,
            });
        } else {
            // Lógica legacy para creación nueva
            const maxJornada = Math.max(...finalMatches.map(m => m.jornadaIndex), 0);
            const finalFixture = [];
            for (let i = 0; i <= maxJornada; i++) {
                const matchesInRound = finalMatches
                    .filter(m => m.jornadaIndex === i)
                    .map(m => {
                        const schedule = resolveScannedSchedule(m);
                        const scanScheduleAccepted = Boolean(
                            m.scanScheduleAccepted && schedule.complete
                        );
                        return {
                            local: m.local,
                            visitante: m.visitante,
                            date: scanScheduleAccepted ? schedule.date : "",
                            time: scanScheduleAccepted ? schedule.time : "",
                            scannedDate: scanScheduleAccepted ? schedule.date : "",
                            scannedTime: scanScheduleAccepted ? schedule.time : "",
                            scanScheduleAccepted,
                            scanPendingResolution: Boolean(m.scanPendingResolution),
                            scanSource: isScannedFixtureMatch(m) ? "rol-juego" : null,
                        };
                    });
                if (matchesInRound.length > 0) finalFixture.push({ name: `Jornada ${i + 1}`, matches: matchesInRound });
            }
            onConfirm(finalFixture);
        }
    };

    const persistedOfficialRounds = useMemo(() => {
        if (!isEditMode || !Array.isArray(existingData?.jornadas)) return [];

        return existingData.jornadas
            .map((jornada, index) => ({
                roundIndex: String(index),
                title: jornada?.name || `Jornada ${index + 1}`,
                isLocked:
                    jornada?.status === "Confirmada" ||
                    jornada?.status === "Finalizada" ||
                    (matchesByRound[index] || []).some((match) => match.roundLocked),
                isGenerated: false,
                roundType: "official",
            }))
            .filter((round) =>
                isOfficialJornadaName(existingData.jornadas?.[Number(round.roundIndex)]?.name)
            );
    }, [existingData?.jornadas, isEditMode, matchesByRound]);

    const roundDefinitions = useMemo(() => {
        if (persistedOfficialRounds.length > 0) {
            const persistedIndexes = new Set(
                persistedOfficialRounds.map((round) => String(round.roundIndex))
            );

            const generatedRounds = Object.keys(matchesByRound)
                .filter((rIndex) => !persistedIndexes.has(String(rIndex)))
                .sort((a, b) => Number(a) - Number(b))
                .map((rIndex) => {
                    const firstMatch = matchesByRound[rIndex]?.[0];
                    return {
                        roundIndex: String(rIndex),
                        title:
                            firstMatch?.roundName ||
                            `Jornada ${Number(rIndex) + 1}`,
                        isLocked: (matchesByRound[rIndex] || []).some((match) => match.roundLocked),
                        isGenerated: true,
                        roundType: firstMatch?.roundType || (isRepositionJornadaName(firstMatch?.roundName) ? "reposition" : "official"),
                    };
                });

            return [...persistedOfficialRounds, ...generatedRounds];
        }

        return Object.keys(matchesByRound)
            .sort((a, b) => Number(a) - Number(b))
            .map((rIndex) => ({
                roundIndex: rIndex,
                title: matchesByRound[rIndex]?.[0]?.roundName || `Jornada ${Number(rIndex) + 1}`,
                isLocked: (matchesByRound[rIndex] || []).some((match) => match.roundLocked),
                isGenerated: !!matchesByRound[rIndex]?.some((match) => match.isGeneratedRound),
                roundType: matchesByRound[rIndex]?.[0]?.roundType || "official",
            }));
    }, [matchesByRound, persistedOfficialRounds]);

    const roundDefinitionMap = useMemo(
        () =>
            roundDefinitions.reduce((acc, round) => {
                acc[round.roundIndex] = round;
                return acc;
            }, {}),
        [roundDefinitions]
    );

    const roundIndexes = useMemo(
        () => roundDefinitions.map((round) => round.roundIndex),
        [roundDefinitions]
    );
    const finalMatchesForSave = useMemo(
        () =>
            viewMode === "text"
                ? buildMatchesFromTextState({
                    matches,
                    roundIndexes,
                    roundTextByIndex,
                    teamLookup,
                })
                : matches,
        [matches, roundIndexes, roundTextByIndex, teamLookup, viewMode]
    );
    const validationMatchesByRound = useMemo(
        () =>
            finalMatchesForSave.reduce((acc, match) => {
                const roundKey = String(match.jornadaIndex);
                if (!acc[roundKey]) acc[roundKey] = [];
                acc[roundKey].push(match);
                return acc;
            }, {}),
        [finalMatchesForSave]
    );
    const previewValidation = useMemo(
        () => validarFixture(finalMatchesForSave, config, fixtureCriteria, { teams, roundDefinitions }),
        [config, finalMatchesForSave, fixtureCriteria, teams, roundDefinitions]
    );
    const isRoundLocked = (rIndex) =>
        roundDefinitionMap[rIndex]?.isLocked ??
        (matchesByRound[rIndex] || []).some((match) => match.roundLocked);
    const getRoundTitle = (rIndex) =>
        roundDefinitionMap[rIndex]?.title || `Jornada ${Number(rIndex) + 1}`;
    const confirmedRoundsCount = roundDefinitions.filter((round) => round.isLocked).length;
    const hasGeneratedRound = roundDefinitions.some((round) => round.isGenerated);
    const blockingConflicts = useMemo(
        () =>
            Object.entries(previewValidation.conflicts).reduce((acc, [rIndex, roundConflicts]) => {
                const roundMatches = validationMatchesByRound[rIndex] || [];
                const roundTitle =
                    roundDefinitionMap[rIndex]?.title ||
                    roundMatches[0]?.roundName ||
                    "";

                if (isRepositionRound(roundMatches, roundTitle)) {
                    return acc;
                }

                acc[rIndex] = roundConflicts;
                return acc;
            }, {}),
        [previewValidation.conflicts, roundDefinitionMap, validationMatchesByRound]
    );
    const pendingMatchesAvailable = useMemo(
        () =>
            Array.isArray(existingData?.pendingMatches) &&
            existingData.pendingMatches.some((match) => {
                const jornadaName = match?.jornadas?.name || "";
                return isPendingRepositionMatch(match) && isOfficialJornadaName(jornadaName);
            }),
        [existingData?.pendingMatches]
    );
    const allOfficialRoundsConfirmed =
        persistedOfficialRounds.length > 0 &&
        persistedOfficialRounds.every((round) => round.isLocked);
    const canShowRoundGenerators =
        isEditMode &&
        teams.length > 1 &&
        allOfficialRoundsConfirmed &&
        !showConfirmedRounds &&
        !hasGeneratedRound;
    const canGenerateExtraRound = canShowRoundGenerators;
    const canGenerateRepositionRound = canShowRoundGenerators && pendingMatchesAvailable;
    const handleCreateRepositionRound = () => {
        if (!canGenerateRepositionRound || isLoading || isAnimating || isOptimizing) return;

        const nextMatches = handleGenerateRepositionRound({ preview: false });
        if (!nextMatches) return;

        onConfirm(nextMatches, {
            deletedMatchIds,
            replacedRoundIndexes: getChangedFixtureRoundIndexes(initialMatches, nextMatches),
            openGeneratedReposition: true,
        });
    };
    const defaultRoundMatchCount = useMemo(
        () => Math.floor(teams.filter((team) => team?.id !== undefined && team?.id !== null).length / 2),
        [teams]
    );
    const visibleRoundIndexes = useMemo(
        () =>
            roundDefinitions
                .filter((round) => {
                    if (!isEditMode || showConfirmedRounds) return true;
                    return !round.isLocked;
                })
                .map((round) => round.roundIndex),
        [roundDefinitions, isEditMode, showConfirmedRounds]
    );

    const expectedRoundCounts = useMemo(
        () =>
            roundDefinitions.reduce((acc, round) => {
                const rIndex = round.roundIndex;
                const roundMatches = matchesByRound[rIndex] || [];
                const roundTitle = round.title || roundMatches[0]?.roundName || "";
                const currentCount = countPlayableMatches(roundMatches);
                const fallbackCount = isRepositionRound(roundMatches, roundTitle)
                    ? currentCount
                    : defaultRoundMatchCount;
                const expectedCount = fallbackCount;

                if (expectedCount > 0) {
                    acc[rIndex] = expectedCount;
                }

                return acc;
            }, {}),
        [defaultRoundMatchCount, matchesByRound, roundDefinitions]
    );

    const textRoundStats = useMemo(() => {
        if (viewMode !== "text") return {};

        return roundIndexes.reduce((acc, rIndex) => {
            const roundMatches = matchesByRound[rIndex] || [];
            const text = roundTextByIndex[rIndex] ?? formatRoundText(roundMatches);
            const pairs = parseRoundText(text, teamLookup);
            const { detected, attempted } = getTextRoundMatchStats(text, pairs);
            const expected = expectedRoundCounts[rIndex] || countPlayableMatches(roundMatches) || defaultRoundMatchCount;
            const isLocked = roundDefinitionMap[rIndex]?.isLocked ?? roundMatches.some((match) => match.roundLocked);

            acc[rIndex] = {
                detected,
                expected,
                attempted,
                hasUnrecognizedText: String(text).split(MATCH_SEPARATOR_PATTERN).filter((chunk) => chunk.trim()).length !== pairs.length,
                protectedError: !isLocked && buildFixtureRoundMatchesFromPairs(rIndex, roundMatches, pairs).error,
                isComplete: isTextRoundComplete({
                    detected,
                    expected,
                    attempted,
                    isLocked,
                }),
                isLocked,
            };
            return acc;
        }, {});
    }, [
        defaultRoundMatchCount,
        expectedRoundCounts,
        matchesByRound,
        roundDefinitionMap,
        roundIndexes,
        roundTextByIndex,
        teamLookup,
        viewMode,
    ]);

    const invalidTextRoundIndexes = useMemo(
        () =>
            roundIndexes.filter((rIndex) => {
                const stats = textRoundStats[rIndex];
                return stats && !stats.isLocked && !stats.isComplete;
            }),
        [roundIndexes, textRoundStats]
    );
    const textCompletenessBlocks = shouldBlockTextCompleteness({
        viewMode,
        requireCompleteRounds: fixtureCriteria.requireCompleteRounds,
        invalidRoundIndexes: invalidTextRoundIndexes,
    });
    const unrecognizedTextRoundIndexes = viewMode === "text"
        ? roundIndexes.filter((rIndex) => !textRoundStats[rIndex]?.isLocked && textRoundStats[rIndex]?.hasUnrecognizedText)
        : [];
    const protectedTextRoundIndexes = viewMode === "text"
        ? roundIndexes.filter((rIndex) => textRoundStats[rIndex]?.protectedError)
        : [];
    const textParsingBlocks = unrecognizedTextRoundIndexes.length > 0;
    const blockingConflictCount = useMemo(
        () =>
            Object.values(blockingConflicts).filter((roundConflicts) => roundConflicts?.length).length,
        [blockingConflicts]
    );
    const conflictCount = (() => {
        const conflictRoundSet = new Set(
            Object.keys(blockingConflicts).filter((rIndex) => Boolean(blockingConflicts[rIndex]?.length))
        );

        if (textCompletenessBlocks) {
            invalidTextRoundIndexes.forEach((rIndex) => conflictRoundSet.add(rIndex));
        }
        unrecognizedTextRoundIndexes.forEach((rIndex) => conflictRoundSet.add(rIndex));
        protectedTextRoundIndexes.forEach((rIndex) => conflictRoundSet.add(rIndex));
        return conflictRoundSet.size;
    })();
    const finalDeletedMatchIds = useMemo(() => {
        const retained = new Set(finalMatchesForSave.filter((match) => match.dbId).map((match) => String(match.dbId)));
        const removed = [...initialMatches, ...matches]
            .filter((match) => match.dbId && !retained.has(String(match.dbId)))
            .map((match) => match.dbId);
        return [...new Map([...deletedMatchIds, ...removed]
            .filter((id) => !retained.has(String(id)))
            .map((id) => [String(id), id])).values()];
    }, [deletedMatchIds, finalMatchesForSave, initialMatches, matches]);
    const hasFixtureChanges = useMemo(() => {
        if (!isEditMode) return true;
        if (finalDeletedMatchIds.length > 0) return true;

        return buildFixtureSignature(finalMatchesForSave) !== buildFixtureSignature(initialMatches);
    }, [finalDeletedMatchIds, finalMatchesForSave, initialMatches, isEditMode]);
    const sharedRoleChanges = Object.entries(sharedRoleChangesByRound).flatMap(([index, change]) => {
        const roundMatches = validationMatchesByRound[index] || [];
        return roundMatches.every(isFixtureMatchLocked) && getRoundPairSignature(roundMatches) === change.pairSignature
            ? [change] : [];
    });
    const autoFixDescription = useMemo(() => {
        if (!fixtureCriteria.enforceRoundRobin) {
            return "Reacomoda equipos repetidos por jornada sin imponer cruces de Round Robin.";
        }

        if (String(config?.vueltas ?? "1") === "2") {
            return fixtureCriteria.enforceReturnLegHomeAway
                ? "Reconstruye la ida y la vuelta, invierte localías y conserva partidos bloqueados."
                : "Respeta hasta dos cruces por rival y conserva partidos bloqueados.";
        }

        return "Reconstruye el Round Robin de una vuelta y conserva partidos bloqueados.";
    }, [config?.vueltas, fixtureCriteria]);

    const handleSmartAutoFix = () => {
        if (textParsingBlocks) {
            alert(`No se reconocen todos los cruces de ${unrecognizedTextRoundIndexes.map(getRoundTitle).join(", ")}. Revisa los nombres y el formato «Local vs Visitante» antes de autocorregir.`);
            return;
        }
        if (protectedTextRoundIndexes.length > 0) {
            alert(textRoundStats[protectedTextRoundIndexes[0]].protectedError);
            return;
        }
        manualTextRoundsRef.current = new Set();
        setRoundTextByIndex({});
        setFocusedRoundIndex(null);
        setActiveSuggestion(null);
        handleAutoFix(finalMatchesForSave, { roundDefinitions });
    };
    const visibleAutoFixResult = autoFixResult &&
        buildFixtureSignature(autoFixResult.matches) === buildFixtureSignature(finalMatchesForSave)
        ? autoFixResult
        : null;

    useEffect(() => {
        if (!isOpen) {
            setRoundTextByIndex((prev) =>
                Object.keys(prev).length === 0 ? prev : {}
            );
            setFocusedRoundIndex((prev) => (prev === null ? prev : null));
            setActiveSuggestion((prev) => (prev === null ? prev : null));
            manualTextRoundsRef.current = new Set();
        }
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen || viewMode !== "text") return;

        setRoundTextByIndex((prev) => {
            let changed = false;
            const next = { ...prev };
            const roundIndexSet = new Set(roundIndexes.map(String));

            Object.keys(next).forEach((rIndex) => {
                if (!roundIndexSet.has(String(rIndex))) {
                    delete next[rIndex];
                    changed = true;
                }
            });

            roundIndexes.forEach((rIndex) => {
                if (String(focusedRoundIndex) === String(rIndex)) return;
                if (manualTextRoundsRef.current.has(String(rIndex))) return;

                const nextText = formatRoundText(matchesByRound[rIndex] || []);
                if (next[rIndex] !== nextText) {
                    next[rIndex] = nextText;
                    changed = true;
                }
            });

            return changed ? next : prev;
        });
    }, [focusedRoundIndex, isOpen, matchesByRound, roundIndexes, viewMode]);

    const updateActiveSuggestion = (rIndex, text, caretPosition) => {
        const activeQuery = getActiveTeamQuery(text, caretPosition, teamOptions);
        if (!activeQuery) {
            setActiveSuggestion(null);
            return;
        }

        const suggestions = getTeamSuggestions(activeQuery.query, teamOptions);
        setActiveSuggestion(
            suggestions.length > 0
                ? { rIndex: String(rIndex), ...activeQuery, suggestions }
                : null
        );
    };

    const handleRoundTextChange = (rIndex, value, caretPosition) => {
        if (isAnimating || isRoundLocked(rIndex)) return;
        manualTextRoundsRef.current.add(String(rIndex));
        setRoundTextByIndex((prev) => ({
            ...prev,
            [rIndex]: value,
        }));
        updateActiveSuggestion(rIndex, value, caretPosition);
    };

    const handleRoundTextCaret = (rIndex, value, caretPosition) => {
        updateActiveSuggestion(rIndex, value, caretPosition);
    };

    const handleRoundTextBlur = (rIndex) => {
        if (isAnimating || isRoundLocked(rIndex)) return;
        const currentText = roundTextByIndex[rIndex] ?? formatRoundText(matchesByRound[rIndex] || []);
        if (currentText.trim().length === 0) {
            if (!handleReplaceRoundMatches(Number(rIndex), [])) return;
            manualTextRoundsRef.current.delete(String(rIndex));
            setRoundTextByIndex((prev) => ({
                ...prev,
                [rIndex]: "",
            }));
            setFocusedRoundIndex(null);
            setActiveSuggestion(null);
            return;
        }

        const pairs = parseRoundText(currentText, teamLookup);
        const { detected: detectedPlayable, attempted: attemptedPlayable } =
            getTextRoundMatchStats(currentText, pairs);

        if (String(currentText).split(MATCH_SEPARATOR_PATTERN).filter((chunk) => chunk.trim()).length !== pairs.length ||
            (detectedPlayable !== attemptedPlayable && attemptedPlayable > 0)) {
            setFocusedRoundIndex(null);
            setActiveSuggestion(null);
            return;
        }

        if (detectedPlayable === 0) {
            setFocusedRoundIndex(null);
            setActiveSuggestion(null);
            return;
        }
        if (!handleReplaceRoundMatches(Number(rIndex), pairs)) {
            setFocusedRoundIndex(null);
            setActiveSuggestion(null);
            return;
        }

        const cleanText = pairs
            .map((pair) => `${pair.local.name} vs ${pair.visitante.name}`)
            .join(",\n");

        setRoundTextByIndex((prev) => ({
            ...prev,
            [rIndex]: cleanText,
        }));
        setFocusedRoundIndex(null);
        setActiveSuggestion(null);
        manualTextRoundsRef.current.delete(String(rIndex));

    };

    const handleSuggestionSelect = (team) => {
        if (!activeSuggestion) return;

        const { rIndex, queryStart, queryEnd } = activeSuggestion;
        const currentText = roundTextByIndex[rIndex] || "";
        const nextText = `${currentText.slice(0, queryStart)}${team.name}${currentText.slice(queryEnd)}`;
        const nextCaret = queryStart + String(team.name).length;

        setRoundTextByIndex((prev) => ({
            ...prev,
            [rIndex]: nextText,
        }));
        setActiveSuggestion(null);

        window.setTimeout(() => {
            const input = textInputRefs.current[rIndex];
            if (!input) return;
            input.focus();
            input.setSelectionRange(nextCaret, nextCaret);
        }, 0);
    };

    const openRoleScan = (roundIndex, savedDraft = null) => {
        setSavedDraftForScan(savedDraft);
        setScanRoundIndex(String(roundIndex));
    };

    const closeRoleScan = () => {
        setSavedDraftForScan(null);
        setScanRoundIndex(null);
    };

    const activeScanJornada = scanRoundIndex !== null ? existingJornadas?.[Number(scanRoundIndex)] : null;
    const handleApplyRolJuego = (pairs, { preserveDetectedSchedule = false, reusableScans = [] } = {}) => {
        if (scanRoundIndex === null) return;
        if (savedDraftForScan && !isSharedRoleDraftCurrent(savedDraftForScan, activeScanJornada, teams)) return;
        const normalizedRoundIndex = Number(scanRoundIndex);
        const applied = handleReplaceRoundMatches(normalizedRoundIndex, pairs, {
            lockMatches: true,
            preserveDetectedSchedule,
        });
        if (!applied) return;
        const draftsToSave = isEditableOfficialJornada(activeScanJornada)
            ? reusableScans.map(({ target, scan }) => buildSharedRoleDraft(target, scan, activeScanJornada, divisionName)).filter(Boolean)
            : [];
        setSharedRoleChangesByRound((previous) => {
            const next = { ...previous };
            delete next[scanRoundIndex];
            if (savedDraftForScan || draftsToSave.length) {
                next[scanRoundIndex] = {
                    pairSignature: getRoundPairSignature(pairs),
                    draftsToSave,
                    consumedDraft: savedDraftForScan,
                    reviewWindow: getSharedRoleWindow(activeScanJornada),
                    preserveDetectedSchedule,
                };
            }
            return next;
        });
        manualTextRoundsRef.current.delete(String(scanRoundIndex));
        setRoundTextByIndex((prev) => ({
            ...prev,
            [scanRoundIndex]: pairs.map((pair) => `${pair.local.name} vs ${pair.visitante.name}`).join(",\n"),
        }));
        setViewMode("cards");
        closeRoleScan();
    };

    const handleLockRequest = (match) => {
        if (!match || match.roundLocked) return;

        if (match.scanLocked) {
            if (match.scanScheduleAccepted && match.scannedDate && match.scannedTime) {
                setPendingUnlockMatch(match);
                return;
            }

            unlockScannedMatch(match.id);
            return;
        }

        toggleLock(match.id);
    };

    const confirmScannedUnlock = () => {
        if (!pendingUnlockMatch) return;
        unlockScannedMatch(pendingUnlockMatch.id);
        setPendingUnlockMatch(null);
    };

    useEffect(() => {
        if (!isOpen) {
            clearAllRoundTimers(roundAnimationTimersRef);
            prevVisibleRoundsRef.current = null;
            setRenderedRoundIndexes((prev) => (prev.length === 0 ? prev : []));
            setRoundAnimationState((prev) =>
                Object.keys(prev).length === 0 ? prev : {}
            );
            return;
        }

        if (isInitializing) return;

        const prevVisibleRounds = prevVisibleRoundsRef.current;
        prevVisibleRoundsRef.current = visibleRoundIndexes;
        if (prevVisibleRounds === null) {
            setRenderedRoundIndexes(visibleRoundIndexes);
            return;
        }

        const enteringRounds = visibleRoundIndexes.filter((rIndex) => !prevVisibleRounds.includes(rIndex));
        const exitingRounds = prevVisibleRounds.filter((rIndex) => !visibleRoundIndexes.includes(rIndex));

        if (enteringRounds.length > 0) {
            setRenderedRoundIndexes((prev) => sortRoundIndexes([...new Set([...prev, ...enteringRounds])]));
            setRoundAnimationState((prev) => {
                const next = { ...prev };
                enteringRounds.forEach((rIndex) => {
                    next[rIndex] = "enter";
                });
                return next;
            });

            enteringRounds.forEach((rIndex) => {
                clearRoundTimer(roundAnimationTimersRef, rIndex);
                roundAnimationTimersRef.current[rIndex] = setTimeout(() => {
                    setRoundAnimationState((prev) => {
                        const next = { ...prev };
                        if (next[rIndex] === "enter") delete next[rIndex];
                        return next;
                    });
                    delete roundAnimationTimersRef.current[rIndex];
                }, ROUND_ANIMATION_MS);
            });
        }

        if (exitingRounds.length > 0) {
            setRoundAnimationState((prev) => {
                const next = { ...prev };
                exitingRounds.forEach((rIndex) => {
                    next[rIndex] = "exit";
                });
                return next;
            });

            exitingRounds.forEach((rIndex) => {
                clearRoundTimer(roundAnimationTimersRef, rIndex);
                roundAnimationTimersRef.current[rIndex] = setTimeout(() => {
                    setRenderedRoundIndexes((prev) => prev.filter((value) => value !== rIndex));
                    setRoundAnimationState((prev) => {
                        const next = { ...prev };
                        delete next[rIndex];
                        return next;
                    });
                    delete roundAnimationTimersRef.current[rIndex];
                }, ROUND_ANIMATION_MS);
            });
        }
    }, [isInitializing, isOpen, visibleRoundIndexes]);

    useEffect(() => () => {
        clearAllRoundTimers(roundAnimationTimersRef);
    }, []);

    if (!mounted || !isOpen) return null;

    const displayedRoundIndexes =
        renderedRoundIndexes.length === 0 && visibleRoundIndexes.length > 0
            ? visibleRoundIndexes
            : renderedRoundIndexes;

    return createPortal(
        <>
        <TournamentModal
            isOpen={isOpen}
            onClose={() => requestExit(onClose)}
            width="1340px"
            suspended={isCriteriaModalOpen || Boolean(pendingUnlockMatch)}
            interactionDisabled={isConfirmationOpen}
            closeOnOverlayClick={false}
            title={scanRoundIndex !== null ? (savedDraftForScan ? "Revisar rol guardado" : "Escanear rol de juegos") : isEditMode ? "Reorganizar Calendario" : "Editor de Fixture"}
        >

            {isInitializing ? <FixturePreviewSkeleton /> : <>
                <Content hidden={scanRoundIndex !== null}>
                    <Toolbar>
                        <div className="info-teams">
                            <RiTeamLine /> {teams.length} Equipos 
                            {conflictCount > 0 ? (
                                <BadgeError>
                                    <RiErrorWarningLine />
                                    {blockingConflictCount > 0
                                        ? `${conflictCount} Conflictos (Bloquea guardado)`
                                        : `${conflictCount} Jornadas incompletas`}
                                </BadgeError>
                            ) : (
                                <BadgeSuccess><RiCheckDoubleLine /> Fixture Válido</BadgeSuccess>
                            )}
                        </div>
                        <ToolbarActions>
                            <ToggleFilterButton
                                type="button"
                                onClick={() => setViewMode((prev) => (prev === "text" ? "cards" : "text"))}
                                $active={viewMode === "text"}
                                disabled={isAnimating}
                            >
                                {viewMode === "text" ? <RiLayoutGridLine /> : <RiEdit2Line />}
                                <span>{viewMode === "text" ? "Vista tarjetas" : "Editar texto"}</span>
                            </ToggleFilterButton>
                            {isEditMode && confirmedRoundsCount > 0 && (
                                <ToggleFilterButton
                                    type="button"
                                    onClick={() => setShowConfirmedRounds((prev) => !prev)}
                                    $active={showConfirmedRounds}
                                >
                                    {showConfirmedRounds ? <RiEyeOffLine /> : <RiEyeLine />}
                                    <span>
                                        {showConfirmedRounds
                                            ? "Ocultar confirmadas"
                                            : `Ver confirmadas (${confirmedRoundsCount})`}
                                    </span>
                                </ToggleFilterButton>
                            )}
                            <ActionButton type="button" onClick={openCriteriaModal} disabled={isAnimating}>
                                <RiSettings3Line />
                                <span>Criterios</span>
                            </ActionButton>
                            {conflictCount > 0 && (
                                <ActionButton
                                    type="button"
                                    onClick={handleSmartAutoFix}
                                    disabled={isAnimating}
                                    $color={v.colorWarning}
                                    title={autoFixDescription}
                                >
                                    <RiMagicLine className={isOptimizing ? "icon-spin" : ""} />
                                    <span>{isOptimizing ? "Resolviendo..." : "Auto-Corregir"}</span>
                                </ActionButton>
                            )}
                            <ActionButton
                                onClick={handleShuffle}
                                disabled={isAnimating}
                                title={isEditMode
                                    ? "Regenerar las jornadas no confirmadas con Round Robin"
                                    : "Generar un nuevo fixture"
                                }
                            >
                                <RiRefreshLine className={isAnimating ? "icon-spin" : ""} />
                                <span>{isEditMode ? "Restaurar" : "Reiniciar"}</span>
                            </ActionButton>
                        </ToolbarActions>
                    </Toolbar>

                    <ScrollArea>
                        {visibleAutoFixResult && visibleAutoFixResult.status !== "resolved" && (
                            <CorrectionNotice role="status" aria-live="polite">
                                <strong>
                                    <RiErrorWarningLine />
                                    {visibleAutoFixResult.status === "blocked"
                                        ? "Los partidos bloqueados impiden completar la corrección"
                                        : "Quedan conflictos por resolver"}
                                </strong>
                                <p>{visibleAutoFixResult.message}</p>
                                {visibleAutoFixResult.blockingMatches?.length > 0 && (
                                    <ul>
                                        {visibleAutoFixResult.blockingMatches.map((match, index) => (
                                            <li key={`${match.id}-${index}`}>
                                                {getRoundTitle(String(match.jornadaIndex))}: {match.local?.name || String(match.local?.id || match.local || "Local")} vs {match.visitante?.name || String(match.visitante?.id || match.visitante || "Visitante")}
                                                {" — "}{match.roundLocked ? "jornada confirmada" : match.scanLocked ? "escaneado y bloqueado" : "bloqueado"}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </CorrectionNotice>
                        )}
                        {(textParsingBlocks || protectedTextRoundIndexes.length > 0) && (
                            <CorrectionNotice role="status">
                                {textParsingBlocks && <p>Hay cruces sin reconocer en {unrecognizedTextRoundIndexes.map(getRoundTitle).join(", ")}. Revisa los nombres y el formato «Local vs Visitante».</p>}
                                {protectedTextRoundIndexes.map((rIndex) => <p key={rIndex}>{getRoundTitle(rIndex)}: {textRoundStats[rIndex].protectedError}</p>)}
                            </CorrectionNotice>
                        )}
                        {canShowRoundGenerators && (
                            <RoundCreationPanel>
                                {canGenerateExtraRound && (
                                    <button type="button" onClick={handleGenerateExtraRound} disabled={isLoading || isAnimating || isOptimizing}>
                                        <RiAddLine />
                                        <div>
                                            <strong>Jornada extra</strong>
                                            <span>Genera otra fecha regular con todos los participantes.</span>
                                        </div>
                                    </button>
                                )}
                                {canGenerateRepositionRound && (
                                    <button
                                        type="button"
                                        onClick={handleCreateRepositionRound}
                                        disabled={isLoading || isAnimating || isOptimizing}
                                        className="reposition"
                                    >
                                        <RiHistoryLine />
                                        <div>
                                            <strong>Abrir reposición temporal</strong>
                                            <span>Selecciona y programa pendientes en Jornadas. Se guardará al confirmar.</span>
                                        </div>
                                    </button>
                                )}
                            </RoundCreationPanel>
                        )}
                        <Grid $isAnimating={isAnimating} $textMode={viewMode === "text"}>
                            {displayedRoundIndexes.length === 0 ? (
                                <EmptyRoundsState>
                                    {isEditMode && confirmedRoundsCount > 0 && !showConfirmedRounds
                                        ? "Las jornadas confirmadas estan ocultas. Activa el filtro para verlas."
                                        : "No hay jornadas para mostrar."}
                                </EmptyRoundsState>
                            ) : displayedRoundIndexes.map((rIndex) => {
                                // Detectar si la jornada está totalmente bloqueada (confirmada en BD)
                                const roundMatches = matchesByRound[rIndex] || [];
                                const roundIsLocked = isRoundLocked(rIndex);
                                const roundIsScanned = roundMatches.length > 0
                                    && roundMatches.every((match) => match.scanLocked);
                                const jornada = existingJornadas?.[Number(rIndex)];
                                const savedDraft = !roundIsLocked && !roundIsScanned && isEditableOfficialJornada(jornada)
                                    ? savedRoleDrafts.find((draft) => String(draft.destination_jornada_id) === String(jornada.id))
                                    : null;
                                const roundTextStat = textRoundStats[rIndex] || {
                                    detected: 0,
                                    expected: countPlayableMatches(roundMatches) || defaultRoundMatchCount,
                                    isComplete: false,
                                };
                                const hasTextCountError =
                                    (textCompletenessBlocks && invalidTextRoundIndexes.includes(rIndex)) ||
                                    unrecognizedTextRoundIndexes.includes(rIndex) ||
                                    protectedTextRoundIndexes.includes(rIndex);
                                const hasConflict = !!blockingConflicts[rIndex] || hasTextCountError;
                                const animationState = roundAnimationState[rIndex] || "idle";
                                const roundOnlySwapsTeams = roundMatches.some(
                                    (match) => match.roundType === "extra"
                                );

                                return (
                                    <JornadaColumn 
                                        key={rIndex}
                                        $locked={roundIsLocked}
                                        $hasConflict={hasConflict}
                                        $animationState={animationState}
                                        onDragOver={(e) => { 
                                            if(!roundIsLocked && !roundIsScanned && !roundOnlySwapsTeams && animationState !== "exit") {
                                                e.preventDefault(); 
                                                e.dataTransfer.dropEffect = "move"; 
                                            }
                                        }}
                                        onDrop={(e) => { 
                                            if(!roundIsLocked && !roundIsScanned && !roundOnlySwapsTeams && animationState !== "exit") {
                                                handleDropOnJornada(e, Number(rIndex));
                                            }
                                        }}
                                    >
                                        <JornadaTitle $hasConflict={hasConflict} $locked={roundIsLocked}>
                                            <span className="title-text">{getRoundTitle(rIndex)}</span>
                                            <JornadaTitleActions>
                                                {!roundIsLocked && (
                                                    <RoundScanButton
                                                        type="button"
                                                        disabled={isAnimating}
                                                        onClick={() => openRoleScan(rIndex)}
                                                        title={`Escanear rol de juego de ${getRoundTitle(rIndex)}`}
                                                        aria-label={`Escanear rol de juego de ${getRoundTitle(rIndex)}`}
                                                    >
                                                        <RiScan2Line />
                                                        <span>Escanear</span>
                                                    </RoundScanButton>
                                                )}
                                                {roundIsScanned && (
                                                    <ScannedBadge><RiCheckDoubleLine /> Escaneada</ScannedBadge>
                                                )}
                                                {viewMode === "text" && (
                                                    <RoundCountBadge $complete={roundTextStat.isComplete}>
                                                        <span>{roundTextStat.detected}/{roundTextStat.expected}</span>
                                                        {roundTextStat.isComplete ? <RiCheckDoubleLine /> : <RiCloseLine />}
                                                    </RoundCountBadge>
                                                )}
                                                {roundIsLocked && <LockBadge><RiLock2Line /> Confirmada</LockBadge>}
                                            </JornadaTitleActions>
                                        </JornadaTitle>
                                        {savedDraft && isSharedRoleDraftCurrent(savedDraft, jornada, teams) && (
                                            <SavedRoleAction>
                                                <RoundScanButton
                                                    type="button"
                                                    disabled={isAnimating || isLoading}
                                                    onClick={() => openRoleScan(rIndex, savedDraft)}
                                                    aria-label={`Revisar rol guardado de ${getRoundTitle(rIndex)}`}
                                                >
                                                    <RiHistoryLine aria-hidden="true" /> Revisar rol guardado
                                                </RoundScanButton>
                                            </SavedRoleAction>
                                        )}
                                        
                                        {viewMode === "text" ? (
                                            <TextRoundEditor
                                                rIndex={rIndex}
                                                value={roundTextByIndex[rIndex] ?? formatRoundText(roundMatches)}
                                                disabled={isAnimating || roundIsLocked || roundIsScanned}
                                                hasConflict={hasConflict}
                                                inputRef={(node) => {
                                                    if (node) textInputRefs.current[rIndex] = node;
                                                }}
                                                teamOptions={teamOptions}
                                                suggestions={
                                                    activeSuggestion?.rIndex === String(rIndex)
                                                        ? activeSuggestion.suggestions
                                                        : []
                                                }
                                                isFocused={focusedRoundIndex === String(rIndex)}
                                                onFocus={() => setFocusedRoundIndex(String(rIndex))}
                                                onChange={handleRoundTextChange}
                                                onCaret={handleRoundTextCaret}
                                                onBlur={handleRoundTextBlur}
                                                onSelectSuggestion={handleSuggestionSelect}
                                            />
                                        ) : (
                                        <MatchesList>
                                            {roundMatches.map((match) => {
                                                const isConflict = blockingConflicts[rIndex] && (
                                                    blockingConflicts[rIndex].includes(String(match.local.id)) ||
                                                    blockingConflicts[rIndex].includes(String(match.visitante.id))
                                                );
                                                return (
                                                    <FixtureMatchCard 
                                                        key={match.id}
                                                        match={match}
                                                        canDragMatch={!isAnimating && !isFixtureMatchLocked(match) && match.roundType !== "extra"}
                                                        onDragStart={handleDragStart}
                                                        onTeamDragStart={handleTeamDragStart}
                                                        onDragOver={(e) => { 
                                                            if(!isAnimating && !isFixtureMatchLocked(match) && match.roundType !== "extra") {
                                                                e.preventDefault(); 
                                                                e.dataTransfer.dropEffect = "move"; 
                                                            }
                                                        }}
                                                        onDrop={handleDropOnMatch}
                                                        onTeamDrop={handleDropOnTeamSlot}
                                                        toggleLock={handleLockRequest}
                                                        isConflict={isConflict}
                                                        selectedTeamId={selectedTeamId}
                                                        onTeamClick={handleTeamClick}
                                                    />
                                                );
                                            })}
                                            {roundMatches.length === 0 && <EmptySlot>Vacío</EmptySlot>}
                                        </MatchesList>
                                        )}
                                    </JornadaColumn>
                                );
                            })}
                        </Grid>
                        <WarningText>
                            Haz clic en un equipo para ver su ruta.<br/>
                            {isEditMode ? (
                                <>
                                    Puedes arrastrar equipos para cambiar rivales o invertir local y visitante.<br/>
                                    Las jornadas confirmadas están bloqueadas y no generan conflictos.<br/>
                                    Solo se muestran jornadas naturales. Las reposiciones se editan por separado.
                                </>
                            ) : "Puedes mover partidos entre jornadas."}
                        </WarningText>
                    </ScrollArea>
                </Content>
                {scanRoundIndex !== null && (
                    <RoundScanViewport>
                        <RolJuegoScanFlow
                            scanResource={scanTournamentId ? {
                                tournamentId: String(scanTournamentId),
                                jornadaId: activeScanJornada?.id ? String(activeScanJornada.id) : null,
                            } : { divisionId: scanDivisionId ? String(scanDivisionId) : null }}
                            roundTitle={getRoundTitle(scanRoundIndex)}
                            divisionName={divisionName}
                            tournamentName={tournamentName}
                            roundStartDate={activeScanJornada?.start_date || ""}
                            roundEndDate={activeScanJornada?.end_date || ""}
                            teams={teams}
                            savedDraft={savedDraftForScan}
                            getReuseTargets={sharedRoleTournament && !savedDraftForScan && isEditableOfficialJornada(activeScanJornada)
                                ? () => getSharedRoleScanTargets(sharedRoleTournament, activeScanJornada)
                                : null}
                            onCancel={() => requestExit(closeRoleScan)}
                            onScanningChange={setScanActive}
                            onApply={handleApplyRolJuego}
                        />
                    </RoundScanViewport>
                )}
                {scanRoundIndex === null && <ModalFooter>
                    <button type="button" className="cancel-btn" onClick={onClose}>Cancelar</button>
                    <div className="export-action">
                        <Btnsave 
                            titulo={isLoading ? "Guardando..." : (isEditMode ? "Guardar Cambios" : "Confirmar Fixture")}
                            bgcolor={conflictCount > 0 ? v.colorWarning : v.colorPrincipal}
                            icono={<RiCheckDoubleLine />}
                            funcion={handleConfirmar}
                            disabled={isLoading || isAnimating || conflictCount > 0 || (isEditMode && !hasFixtureChanges && !sharedRoleChanges.length)}
                            loading={isLoading}
                        />
                    </div>
                </ModalFooter>}
            </>}
        </TournamentModal>
        <ScanExitConfirmation isOpen={isConfirmationOpen} onContinue={continueScan} onExit={confirmExit} />
        <ConfirmModal
            isOpen={Boolean(pendingUnlockMatch)}
            onClose={() => setPendingUnlockMatch(null)}
            onConfirm={confirmScannedUnlock}
            title="Desbloquear partido escaneado"
            message={pendingUnlockMatch
                ? `¿Quieres desbloquear ${pendingUnlockMatch.local?.name} vs ${pendingUnlockMatch.visitante?.name}?`
                : "¿Quieres desbloquear este partido?"}
            subMessage="Se eliminarán la fecha y la hora detectadas para este partido. Después podrás modificar el cruce."
            confirmText="Desbloquear y borrar horario"
            confirmColor={v.colorError}
            confirmIcon={<RiLockUnlockLine />}
            width="440px"
            thinButtons
        />
        <FixtureCriteriaModal
            isOpen={isCriteriaModalOpen}
            criteria={draftFixtureCriteria}
            isTwoLegTournament={String(config?.vueltas ?? "1") === "2"}
            canSaveForTournament={Boolean(onSaveFixtureCriteria)}
            isSavingForTournament={isSavingFixtureCriteria}
            onClose={() => setIsCriteriaModalOpen(false)}
            onApply={applyFixtureCriteria}
            onSaveForTournament={saveFixtureCriteriaForTournament}
            onReset={() => setDraftFixtureCriteria({ ...DEFAULT_FIXTURE_CRITERIA })}
            onSelectPreset={(preset) =>
                setDraftFixtureCriteria({ ...FIXTURE_CRITERIA_PRESETS[preset] })
            }
            onToggle={updateDraftFixtureCriteria}
        />
        </>,
        document.body
    );
}

const FixtureCriteriaModal = ({
    isOpen,
    criteria,
    isTwoLegTournament,
    canSaveForTournament,
    isSavingForTournament,
    onClose,
    onApply,
    onSaveForTournament,
    onReset,
    onSelectPreset,
    onToggle,
}) => {
    if (!isOpen) return null;

    const activePreset = getCriteriaPreset(criteria);
    const activeRuleCount = [
        criteria.preventDuplicateTeams,
        criteria.enforceRoundRobin,
        isTwoLegTournament && criteria.enforceRoundRobin && criteria.enforceReturnLegHomeAway,
        criteria.requireCompleteRounds,
    ].filter(Boolean).length;

    return (
        <CriteriaOverlay
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <CriteriaDialog
                role="dialog"
                aria-modal="true"
                aria-labelledby="fixture-criteria-title"
                onMouseDown={(event) => event.stopPropagation()}
            >
                <CriteriaDialogHeader>
                    <div>
                        <span className="criteria-icon"><RiSettings3Line /></span>
                        <div>
                            <h4 id="fixture-criteria-title">Criterios del fixture</h4>
                            <p>Define qué se marca como conflicto en esta edición.</p>
                        </div>
                    </div>
                    <CloseBtn type="button" onClick={onClose} aria-label="Cerrar criterios">
                        <RiCloseLine />
                    </CloseBtn>
                </CriteriaDialogHeader>

                <CriteriaDialogBody>
                    <CriteriaPresetList aria-label="Perfiles de criterios">
                        <CriteriaPresetButton
                            type="button"
                            aria-pressed={activePreset === "official"}
                            $active={activePreset === "official"}
                            onClick={() => onSelectPreset("official")}
                        >
                            Torneo oficial
                        </CriteriaPresetButton>
                        <CriteriaPresetButton
                            type="button"
                            aria-pressed={activePreset === "custom"}
                            $active={activePreset === "custom"}
                            onClick={() => onSelectPreset("custom")}
                        >
                            Personalizado
                        </CriteriaPresetButton>
                        <CriteriaPresetButton
                            type="button"
                            aria-pressed={activePreset === "free"}
                            $active={activePreset === "free"}
                            onClick={() => onSelectPreset("free")}
                        >
                            Libre
                        </CriteriaPresetButton>
                    </CriteriaPresetList>

                    <CriteriaRuleList>
                        <CriteriaRule>
                            <input
                                id="prevent-duplicate-teams"
                                type="checkbox"
                                checked={criteria.preventDuplicateTeams}
                                onChange={(event) => onToggle("preventDuplicateTeams", event.target.checked)}
                            />
                            <label htmlFor="prevent-duplicate-teams">
                                <strong>Un equipo juega una vez por jornada</strong>
                                <span>Marca como conflicto cualquier equipo repetido en la misma jornada.</span>
                            </label>
                        </CriteriaRule>
                        <CriteriaRule>
                            <input
                                id="enforce-round-robin"
                                type="checkbox"
                                checked={criteria.enforceRoundRobin}
                                onChange={(event) => onToggle("enforceRoundRobin", event.target.checked)}
                            />
                            <label htmlFor="enforce-round-robin">
                                <strong>Respetar los cruces del round robin</strong>
                                <span>En ida permite un cruce; en ida y vuelta permite dos.</span>
                            </label>
                        </CriteriaRule>
                        {isTwoLegTournament && (
                            <CriteriaRule $disabled={!criteria.enforceRoundRobin}>
                                <input
                                    id="enforce-return-home-away"
                                    type="checkbox"
                                    checked={criteria.enforceReturnLegHomeAway}
                                    disabled={!criteria.enforceRoundRobin}
                                    onChange={(event) =>
                                        onToggle("enforceReturnLegHomeAway", event.target.checked)
                                    }
                                />
                                <label htmlFor="enforce-return-home-away">
                                    <strong>Invertir la localía en la vuelta</strong>
                                    <span>Exige que cada rival tenga un partido como local y otro como visitante.</span>
                                </label>
                            </CriteriaRule>
                        )}
                        <CriteriaRule>
                            <input
                                id="require-complete-rounds"
                                type="checkbox"
                                checked={criteria.requireCompleteRounds}
                                onChange={(event) => onToggle("requireCompleteRounds", event.target.checked)}
                            />
                            <label htmlFor="require-complete-rounds">
                                <strong>Exigir jornadas completas al editar texto</strong>
                                <span>Bloquea el guardado si faltan partidos frente al formato estándar.</span>
                            </label>
                        </CriteriaRule>
                    </CriteriaRuleList>

                    <CriteriaImpact $free={activeRuleCount === 0}>
                        {activeRuleCount === 0
                            ? "Modo libre: el editor no bloqueará jornadas por estos criterios."
                            : `${activeRuleCount} ${activeRuleCount === 1 ? "criterio activo" : "criterios activos"}. El autocorrector solo intentará resolver los conflictos seleccionados.`}
                    </CriteriaImpact>
                    {canSaveForTournament && (
                        <CriteriaSavedHint>
                            Guardar los aplica como regla predeterminada para todos los administradores de este torneo.
                        </CriteriaSavedHint>
                    )}
                </CriteriaDialogBody>

                <CriteriaDialogFooter>
                    <button type="button" className="reset" onClick={onReset}>Restablecer</button>
                    <div>
                        <button type="button" className="cancel" onClick={onClose}>Cancelar</button>
                        <button type="button" className="apply" onClick={onApply}>Aplicar criterios</button>
                        {canSaveForTournament && (
                            <button
                                type="button"
                                className="save-tournament"
                                onClick={onSaveForTournament}
                                disabled={isSavingForTournament}
                            >
                                {isSavingForTournament ? "Guardando..." : "Guardar para el torneo"}
                            </button>
                        )}
                    </div>
                </CriteriaDialogFooter>
            </CriteriaDialog>
        </CriteriaOverlay>
    );
};

const TextRoundEditor = ({
    rIndex,
    value,
    disabled,
    hasConflict,
    inputRef,
    teamOptions,
    suggestions,
    isFocused,
    onFocus,
    onChange,
    onCaret,
    onBlur,
    onSelectSuggestion,
}) => {
    const [scrollTop, setScrollTop] = useState(0);
    const [caretIndex, setCaretIndex] = useState(0);
    const [suggestionPosition, setSuggestionPosition] = useState({ left: 12, top: 34 });
    const [matchNumberPositions, setMatchNumberPositions] = useState([]);
    const [hasSelection, setHasSelection] = useState(false);
    const textAreaRef = useRef(null);
    const caretMarkerRef = useRef(null);
    const matchMarkerRefs = useRef({});
    const highlightedPieces = useMemo(
        () => buildHighlightedPieces(value, teamOptions),
        [teamOptions, value]
    );
    const recognizedMatchMarkers = useMemo(
        () => getRecognizedMatchMarkers(value, teamOptions),
        [teamOptions, value]
    );
    const mirrorBeforeCaret = value.slice(0, caretIndex);
    const mirrorAfterCaret = value.slice(caretIndex) || " ";

    const setTextAreaNode = (node) => {
        textAreaRef.current = node;
        inputRef(node);
    };

    const syncCaret = (target) => {
        if (!target) return;
        setCaretIndex(target.selectionStart || 0);
        setScrollTop(target.scrollTop || 0);
        setHasSelection(target.selectionStart !== target.selectionEnd);
    };

    useLayoutEffect(() => {
        const marker = caretMarkerRef.current;
        const textarea = textAreaRef.current;
        if (!marker || !textarea) return;

        const lineHeight = Number.parseFloat(window.getComputedStyle(textarea).lineHeight) || 20;
        const maxLeft = Math.max(12, textarea.clientWidth - 180);
        const nextLeft = Math.min(Math.max(marker.offsetLeft, 8), maxLeft);
        const nextTop = Math.min(
            Math.max(marker.offsetTop + lineHeight - scrollTop + 4, 8),
            textarea.clientHeight - 8
        );

        setSuggestionPosition({ left: nextLeft, top: nextTop });
    }, [caretIndex, scrollTop, value]);

    useLayoutEffect(() => {
        const textarea = textAreaRef.current;
        if (!textarea) return;

        const nextPositions = recognizedMatchMarkers
            .map((marker) => {
                const node = matchMarkerRefs.current[marker.number];
                if (!node) return null;

                return {
                    number: marker.number,
                    left: Math.max(4, node.offsetLeft - 28),
                    top: node.offsetTop - scrollTop,
                };
            })
            .filter(Boolean);

        setMatchNumberPositions((prev) => {
            const isSame =
                prev.length === nextPositions.length &&
                prev.every((item, index) => {
                    const next = nextPositions[index];
                    return item.number === next.number && item.left === next.left && item.top === next.top;
                });

            return isSame ? prev : nextPositions;
        });
    }, [recognizedMatchMarkers, scrollTop, value]);

    const renderMarkerMirror = () => {
        if (recognizedMatchMarkers.length === 0) return value || " ";

        const pieces = [];
        let cursor = 0;

        recognizedMatchMarkers.forEach((marker) => {
            pieces.push(value.slice(cursor, marker.index));
            pieces.push(
                <span
                    key={`match-marker-${marker.number}`}
                    ref={(node) => {
                        if (node) {
                            matchMarkerRefs.current[marker.number] = node;
                        } else {
                            delete matchMarkerRefs.current[marker.number];
                        }
                    }}
                />
            );
            cursor = marker.index;
        });

        pieces.push(value.slice(cursor) || " ");
        return pieces;
    };

    return (
        <TextEditorBox $disabled={disabled} $hasConflict={hasConflict}>
            <TextInputLayer $numberGutter={!isFocused}>
                <MatchNumberMirror aria-hidden="true">
                    {renderMarkerMirror()}
                </MatchNumberMirror>
                <MatchNumberMarks aria-hidden="true" $hidden={hasSelection || isFocused}>
                    {matchNumberPositions.map((position) => (
                        <span
                            key={position.number}
                            style={{
                                left: position.left,
                                top: position.top,
                            }}
                        >
                            {position.number}
                        </span>
                    ))}
                </MatchNumberMarks>
                <TextHighlighter
                    aria-hidden="true"
                    $hidden={hasSelection}
                    style={{ transform: `translateY(-${scrollTop}px)` }}
                >
                    {value ? (
                        highlightedPieces.map((piece, index) => (
                            <span key={`${piece.type}-${index}`} className={piece.type}>
                                {piece.text}
                            </span>
                        ))
                    ) : (
                        <span className="placeholder">Equipo A vs Equipo B, Equipo C vs Equipo D</span>
                    )}
                </TextHighlighter>
                <CaretMirror aria-hidden="true">
                    {mirrorBeforeCaret}
                    <span ref={caretMarkerRef} />
                    {mirrorAfterCaret}
                </CaretMirror>
                <RoundTextArea
                    ref={setTextAreaNode}
                    value={value}
                    $showNativeText={hasSelection}
                    disabled={disabled}
                    spellCheck={false}
                    onFocus={(event) => {
                        onFocus();
                        syncCaret(event.currentTarget);
                    }}
                    onChange={(event) => {
                        syncCaret(event.currentTarget);
                        onChange(rIndex, event.target.value, event.target.selectionStart);
                    }}
                    onKeyUp={(event) => {
                        syncCaret(event.currentTarget);
                        onCaret(rIndex, event.target.value, event.target.selectionStart);
                    }}
                    onClick={(event) => {
                        syncCaret(event.currentTarget);
                        onCaret(rIndex, event.target.value, event.target.selectionStart);
                    }}
                    onSelect={(event) => syncCaret(event.currentTarget)}
                    onScroll={(event) => syncCaret(event.currentTarget)}
                    onBlur={() => {
                        setHasSelection(false);
                        onBlur(rIndex);
                    }}
                />

                {suggestions.length > 0 && !disabled && (
                    <SuggestionsList
                        style={{
                            left: suggestionPosition.left,
                            top: suggestionPosition.top,
                        }}
                    >
                        {suggestions.map((team) => (
                            <button
                                key={getTeamKey(team)}
                                type="button"
                                onMouseDown={(event) => {
                                    event.preventDefault();
                                    onSelectSuggestion(team);
                                }}
                            >
                                {team.name}
                            </button>
                        ))}
                    </SuggestionsList>
                )}
            </TextInputLayer>
        </TextEditorBox>
    );
};

// --- STYLES ---
const spinAnimation = keyframes`from { transform: rotate(0deg); } to { transform: rotate(360deg); }`;
const fadeIn = keyframes`from { opacity: 0; transform: scale(0.96); } to { opacity: 1; transform: scale(1); }`;
const roundEnter = keyframes`
    from { opacity: 0; transform: translateY(14px) scale(0.97); }
    to { opacity: 1; transform: translateY(0) scale(1); }
`;
const roundExit = keyframes`
    from { opacity: 1; transform: translateY(0) scale(1); }
    to { opacity: 0; transform: translateY(14px) scale(0.97); }
`;

const CriteriaOverlay = styled.div`
    position: fixed;
    inset: 0;
    z-index: 2100;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(11, 17, 28, 0.62);
    backdrop-filter: blur(3px);

    @media (max-width: 600px) {
        align-items: flex-end;
        padding: 0;
    }
`;

const CriteriaDialog = styled.section`
    width: min(100%, 620px);
    max-height: min(720px, calc(100vh - 40px));
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: ${({ theme }) => theme.bg};
    border: 1px solid ${({ theme }) => theme.bg4};
    border-radius: 16px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.34);
    animation: ${fadeIn} 0.18s cubic-bezier(0.22, 1, 0.36, 1);

    @media (max-width: 600px) {
        max-height: 88vh;
        border-radius: 18px 18px 0 0;
        border-bottom: none;
    }
`;

const CriteriaDialogHeader = styled.header`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 20px 22px 16px;
    border-bottom: 1px solid ${({ theme }) => theme.bg4};

    > div {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
    }

    .criteria-icon {
        width: 40px;
        height: 40px;
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: 12px;
        color: ${v.colorPrincipal};
        background: ${v.colorPrincipal}18;
        font-size: 1.25rem;
    }

    h4,
    p {
        margin: 0;
    }

    h4 {
        color: ${({ theme }) => theme.text};
        font-size: 1rem;
        font-weight: 800;
    }

    p {
        margin-top: 3px;
        color: ${({ theme }) => theme.textFade};
        font-size: 0.8rem;
        line-height: 1.35;
    }
`;

const CriteriaDialogBody = styled.div`
    flex: 1;
    overflow-y: auto;
    padding: 18px 22px 22px;
`;

const CriteriaPresetList = styled.div`
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    padding-bottom: 18px;
    border-bottom: 1px solid ${({ theme }) => theme.bg4};
`;

const CriteriaPresetButton = styled.button`
    min-height: 38px;
    padding: 8px 10px;
    border: 1px solid ${({ $active, theme }) => ($active ? v.colorPrincipal : theme.bg4)};
    border-radius: 9px;
    color: ${({ $active, theme }) => ($active ? v.colorPrincipal : theme.textFade)};
    background: ${({ $active, theme }) => ($active ? `${v.colorPrincipal}13` : theme.bg2)};
    cursor: pointer;
    font: inherit;
    font-size: 0.76rem;
    font-weight: 750;
    transition: background 0.16s ease, border-color 0.16s ease, color 0.16s ease;

    &:hover {
        border-color: ${v.colorPrincipal};
        color: ${v.colorPrincipal};
    }

    &:focus-visible {
        outline: 3px solid ${v.colorPrincipal}3d;
        outline-offset: 2px;
    }
`;

const CriteriaRuleList = styled.div`
    display: flex;
    flex-direction: column;
    margin-top: 4px;
`;

const CriteriaRule = styled.div`
    display: grid;
    grid-template-columns: 18px minmax(0, 1fr);
    align-items: start;
    gap: 12px;
    padding: 15px 2px;
    border-bottom: 1px solid ${({ theme }) => theme.bg4};
    opacity: ${({ $disabled }) => ($disabled ? 0.5 : 1)};

    input {
        width: 16px;
        height: 16px;
        margin: 2px 0 0;
        accent-color: ${v.colorPrincipal};
        cursor: ${({ $disabled }) => ($disabled ? "not-allowed" : "pointer")};
    }

    label {
        display: flex;
        flex-direction: column;
        gap: 3px;
        cursor: ${({ $disabled }) => ($disabled ? "not-allowed" : "pointer")};
    }

    strong {
        color: ${({ theme }) => theme.text};
        font-size: 0.87rem;
        line-height: 1.35;
    }

    span {
        color: ${({ theme }) => theme.textFade};
        font-size: 0.77rem;
        line-height: 1.45;
    }
`;

const CriteriaImpact = styled.p`
    margin: 16px 0 0;
    padding: 10px 12px;
    border-radius: 9px;
    color: ${({ $free }) => ($free ? v.colorWarning : v.colorPrincipal)};
    background: ${({ $free }) => ($free ? `${v.colorWarning}12` : `${v.colorPrincipal}12`)};
    font-size: 0.78rem;
    font-weight: 650;
    line-height: 1.45;
`;

const CriteriaSavedHint = styled.p`
    margin: 10px 2px 0;
    color: ${({ theme }) => theme.textFade};
    font-size: 0.73rem;
    line-height: 1.45;
`;

const CriteriaDialogFooter = styled.footer`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 22px;
    border-top: 1px solid ${({ theme }) => theme.bg4};
    background: ${({ theme }) => theme.bgcards};

    > div {
        display: flex;
        gap: 8px;
    }

    button {
        min-height: 36px;
        padding: 8px 12px;
        border: 1px solid ${({ theme }) => theme.bg4};
        border-radius: 8px;
        background: ${({ theme }) => theme.bg};
        color: ${({ theme }) => theme.text};
        cursor: pointer;
        font: inherit;
        font-size: 0.8rem;
        font-weight: 700;
    }

    button:hover {
        border-color: ${v.colorPrincipal};
        color: ${v.colorPrincipal};
    }

    .apply {
        border-color: ${v.colorPrincipal};
        background: ${v.colorPrincipal};
        color: #fff;
    }

    .apply:hover {
        border-color: ${v.colorPrincipal};
        background: ${v.colorPrincipal};
        color: #fff;
        filter: brightness(0.94);
    }

    .save-tournament {
        border-color: ${v.colorPrincipal};
        color: ${v.colorPrincipal};
    }

    .save-tournament:hover {
        background: ${v.colorPrincipal}12;
    }

    button:disabled {
        cursor: wait;
        opacity: 0.65;
    }

    button:focus-visible {
        outline: 3px solid ${v.colorPrincipal}3d;
        outline-offset: 2px;
    }

    @media (max-width: 480px) {
        align-items: stretch;
        flex-direction: column-reverse;

        > div {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
        }

        button {
            width: 100%;
        }
    }
`;

const CloseBtn = styled.button`
    background: transparent; border: none; width: 40px; height: 40px; border-radius: 50%; 
    display: flex; align-items: center; justify-content: center; font-size: 24px; cursor: pointer; 
    color: ${({ theme }) => theme.text}; 
    &:hover { background: ${({ theme }) => theme.bg3}; color: ${v.colorError}; }
`;

const Content = styled.div`
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
    background: ${({ theme }) => theme.bgtotal || theme.bg};
    &[hidden] { display: none; }
`;

const RoundScanViewport = styled.div`
    --result-modal-action-height: 38px;
    --result-modal-action-padding: 6px 14px;
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    width: 100%;
    min-height: 0;
    min-width: 0;

    @media (max-width: 560px) {
        --result-modal-action-height: 44px;
        --result-modal-action-padding: 6px 10px;
    }
`;

const Toolbar = styled.div`
    padding: 12px 24px; background: ${({ theme }) => theme.bgcards}; 
    border-bottom: 1px solid ${({ theme }) => theme.bg4}; 
    display: flex; justify-content: space-between; align-items: center; flex-shrink: 0; 
    max-height: 40%; overflow-y: auto;
    .info-teams { display: flex; align-items: center; gap: 15px; font-size: 0.9rem; font-weight: 600; color: ${({ theme }) => theme.text}; } 
    @media (max-width: 600px) { flex-direction: column; gap: 10px; align-items: stretch; }
`;

const ToolbarActions = styled.div`
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
`;

const ActionButton = styled.button`
    display: flex; align-items: center; gap: 8px; padding: 8px 16px; 
    background: ${({ theme }) => theme.bg3}; color: ${props => props.$color || props.theme.text}; 
    border: 1px solid ${({ theme }) => theme.bg4}; border-radius: 8px; 
    cursor: pointer; font-weight: 600; font-size: 0.85rem; transition: all 0.2s; 
    &:hover { background: ${props => props.$color || v.colorPrincipal}; color: white; border-color: transparent; } 
    &:disabled { opacity: 0.6; cursor: not-allowed; } 
    .icon-spin { animation: ${spinAnimation} 0.6s linear infinite; }
`;

const ToggleFilterButton = styled(ActionButton)`
    background: ${({ $active, theme }) => ($active ? `${v.colorPrincipal}18` : theme.bg3)};
    color: ${({ $active, theme }) => ($active ? v.colorPrincipal : theme.text)};
    border-color: ${({ $active, theme }) => ($active ? v.colorPrincipal : theme.bg4)};
`;

const BadgeError = styled.span`
    display: flex; align-items: center; gap: 5px; color: ${v.colorError}; 
    font-size: 0.8rem; background: ${v.colorError}15; padding: 4px 8px; border-radius: 4px; border: 1px solid ${v.colorError}30;
`;

const BadgeSuccess = styled.span`
    display: flex; align-items: center; gap: 5px; color: ${v.colorPrincipal}; 
    font-size: 0.8rem; background: ${v.colorPrincipal}15; padding: 4px 8px; border-radius: 4px;
`;

const ScrollArea = styled.div`
    flex: 1; overflow-y: auto; padding: 24px; 
    &::-webkit-scrollbar { width: 8px; } 
    &::-webkit-scrollbar-thumb { background: ${({ theme }) => theme.bg4}; border-radius: 4px; } 
    @media (max-width: 768px) { padding: 12px; }
`;

const CorrectionNotice = styled.div`
    margin-bottom: 16px;
    padding: 12px 14px;
    border: 1px solid ${v.colorWarning}55;
    border-radius: 8px;
    background: ${v.colorWarning}12;
    color: ${({ theme }) => theme.text};
    font-size: 0.83rem;
    line-height: 1.5;
    strong { display: flex; align-items: center; gap: 8px; }
    p { margin: 6px 0 0; }
    ul { max-height: 180px; overflow-y: auto; margin: 8px 0 0; padding-left: 20px; }
`;

const Grid = styled.div`
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, ${({ $textMode }) => $textMode ? "320px" : "280px"}), 1fr));
    gap: 16px;
    align-items: start;
    opacity: ${props => props.$isAnimating ? 0.5 : 1};
    pointer-events: ${props => props.$isAnimating ? "none" : "auto"};
    transition: opacity 0.3s ease;

    @media (max-width: 600px) { grid-template-columns: minmax(0, 1fr); }
`;

const RoundCreationPanel = styled.div`
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 14px;
    margin-bottom: 18px;
    animation: ${roundEnter} 0.24s cubic-bezier(0.22, 1, 0.36, 1) both;

    button {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        padding: 16px;
        border-radius: 14px;
        border: 1px solid ${({ theme }) => theme.bg4};
        background: ${({ theme }) => theme.bgcards};
        color: ${({ theme }) => theme.text};
        cursor: pointer;
        text-align: left;
        transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.06);
    }

    button:hover {
        transform: translateY(-2px);
        border-color: ${v.colorPrincipal};
        box-shadow: 0 12px 26px rgba(0, 0, 0, 0.1);
    }

    button.reposition:hover {
        border-color: ${v.colorWarning};
    }

    svg {
        flex-shrink: 0;
        margin-top: 2px;
        font-size: 1.25rem;
        color: ${v.colorPrincipal};
    }

    button.reposition svg {
        color: ${v.colorWarning};
    }

    div {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
    }

    strong {
        font-size: 0.92rem;
    }

    span {
        font-size: 0.8rem;
        color: ${({ theme }) => theme.textFade};
        line-height: 1.4;
    }
`;

const EmptyRoundsState = styled.div`
    grid-column: 1 / -1;
    width: 100%;
    min-height: 180px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    border: 1px dashed ${({ theme }) => theme.bg4};
    border-radius: 12px;
    color: ${({ theme }) => theme.textFade};
    font-size: 0.9rem;
    text-align: center;
    background: ${({ theme }) => theme.bgcards};
`;

const JornadaColumn = styled.div`
    background: ${({ theme, $hasConflict, $locked }) =>
        $locked ? theme.bgNav : ($hasConflict ? `${v.colorError}05` : theme.tournamentDashboard.surface)};
    border: 1px solid ${({ theme, $hasConflict, $locked }) =>
        $hasConflict && !$locked ? v.colorError : theme.tournamentDashboard.border};
    border-radius: 12px; overflow: hidden;
    min-width: 0;
    display: flex; flex-direction: column; 
    box-shadow: ${({$locked}) => $locked ? 'none' : '0 2px 4px rgba(0,0,0,0.03)'}; 
    transform-origin: top center;
    pointer-events: ${({ $animationState }) => $animationState === "exit" ? "none" : "auto"};
    transition: box-shadow 0.2s ease, border-color 0.2s ease, background 0.2s ease;
    animation: ${({ $animationState }) => {
        if ($animationState === "enter") {
            return css`${roundEnter} 0.22s cubic-bezier(0.22, 1, 0.36, 1) both`;
        }
        if ($animationState === "exit") {
            return css`${roundExit} 0.22s ease both`;
        }
        return "none";
    }};
`;

const JornadaTitle = styled.div`
    padding: 10px 15px; 
    background: ${({ theme, $locked }) => $locked ? theme.tournamentDashboard.border : theme.bgNav};
    border-bottom: 1px solid ${({ theme }) => theme.tournamentDashboard.border};
    display: flex; justify-content: space-between; align-items: center; gap: 8px;
    
    .title-text {
        font-size: 0.85rem; 
        font-weight: 700;
        color: ${({ theme, $hasConflict, $locked }) =>
            $locked ? theme.text : ($hasConflict ? v.colorError : theme.tournamentDashboard.jornada.accentStrong)};
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
`;

const JornadaTitleActions = styled.div`
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
`;

const RoundScanButton = styled.button`
    min-height:28px;padding:4px 7px;border:1px solid ${v.colorPrincipal}55;border-radius:7px;background:${v.colorPrincipal}12;color:${v.colorPrincipal};display:inline-flex;align-items:center;gap:4px;font:inherit;font-size:.7rem;font-weight:750;cursor:pointer;
    &:hover{background:${v.colorPrincipal};color:#fff;} &:focus-visible{outline:3px solid ${v.colorPrincipal}3d;outline-offset:2px;}
    @media(max-width:600px){span{display:none;}svg{font-size:.95rem;}}
`;

const SavedRoleAction = styled.div`
    padding: 8px 8px 0;
`;

const ScannedBadge = styled.div`
    display:inline-flex;align-items:center;gap:4px;padding:3px 6px;border-radius:999px;background:${v.colorPrincipal}14;color:${v.colorPrincipal};font-size:.68rem;font-weight:750;
    @media(max-width:600px){font-size:0;svg{font-size:.9rem;}}
`;

const RoundCountBadge = styled.div`
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 6px;
    border-radius: 999px;
    border: 1px solid ${({ $complete }) => ($complete ? `${v.colorPrincipal}45` : `${v.colorError}55`)};
    background: ${({ $complete }) => ($complete ? `${v.colorPrincipal}14` : `${v.colorError}14`)};
    color: ${({ $complete }) => ($complete ? v.colorPrincipal : v.colorError)};
    font-size: 0.7rem;
    font-weight: 800;
    line-height: 1;

    svg {
        font-size: 0.85rem;
        flex-shrink: 0;
    }
`;

const LockBadge = styled.div`
    display: flex; align-items: center; gap: 4px;
    font-size: 0.7rem; color: ${({ theme }) => theme.text}; font-weight: 600;
    text-transform: uppercase;
`;

const MatchesList = styled.div`padding: 8px; display: flex; flex-direction: column; gap: 8px; min-height: 50px;`;
const EmptySlot = styled.div`padding: 10px; border: 2px dashed ${({ theme }) => theme.tournamentDashboard.border}; border-radius: 8px; color: ${({ theme }) => theme.tournamentDashboard.muted}; font-size: 0.8rem; text-align: center;`;

const TextEditorBox = styled.div`
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    opacity: ${({ $disabled }) => ($disabled ? 0.72 : 1)};
`;

const TextInputLayer = styled.div`
    position: relative;
    height: 172px;
    --fixture-text-left-pad: ${({ $numberGutter }) => ($numberGutter ? "38px" : "12px")};
    border: 1px solid ${({ theme }) => theme.tournamentDashboard.border};
    border-radius: 8px;
    background: ${({ theme }) => theme.tournamentDashboard.itemSurface};
    overflow: hidden;
    transition: border-color 0.2s ease, box-shadow 0.2s ease;

    &:focus-within {
        border-color: ${v.colorPrincipal};
        box-shadow: 0 0 0 3px ${v.colorPrincipal}18;
    }
`;

const TextHighlighter = styled.div`
    position: absolute;
    inset: 0;
    z-index: 1;
    padding: 11px 12px 11px var(--fixture-text-left-pad);
    box-sizing: border-box;
    white-space: pre-wrap;
    word-break: break-word;
    overflow: visible;
    color: ${({ theme }) => theme.text};
    font-size: 0.84rem;
    line-height: 1.45;
    pointer-events: none;
    opacity: ${({ $hidden }) => ($hidden ? 0 : 1)};
    transition: transform 0.02s linear;

    .team {
        color: ${v.colorPrincipal};
        background: ${v.colorPrincipal}18;
        border-radius: 4px;
    }

    .vs {
        color: ${({ theme }) => theme.textFade};
    }

    .placeholder {
        color: ${({ theme }) => theme.textFade};
    }
`;

const MirrorTextBase = styled.div`
    position: absolute;
    inset: 0;
    padding: 11px 12px 11px var(--fixture-text-left-pad);
    box-sizing: border-box;
    white-space: pre-wrap;
    word-break: break-word;
    overflow: hidden;
    visibility: hidden;
    font-size: 0.84rem;
    line-height: 1.45;
    font-family: inherit;
`;

const MatchNumberMirror = styled(MirrorTextBase)`
    z-index: 0;

    span {
        display: inline-block;
        width: 0;
        height: 1em;
    }
`;

const MatchNumberMarks = styled.div`
    position: absolute;
    inset: 0;
    z-index: 3;
    pointer-events: none;
    overflow: hidden;
    opacity: ${({ $hidden }) => ($hidden ? 0 : 1)};

    span {
        position: absolute;
        width: 16px;
        height: 16px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: 50%;
        background: ${v.colorPrincipal};
        color: white;
        font-size: 0.62rem;
        font-weight: 800;
        line-height: 1;
        transform: translateY(2px);
    }
`;

const CaretMirror = styled.div`
    position: absolute;
    inset: 0;
    z-index: 0;
    padding: 11px 12px 11px var(--fixture-text-left-pad);
    box-sizing: border-box;
    white-space: pre-wrap;
    word-break: break-word;
    overflow: hidden;
    visibility: hidden;
    font-size: 0.84rem;
    line-height: 1.45;
    font-family: inherit;

    span {
        display: inline-block;
        width: 1px;
        height: 1em;
    }
`;

const RoundTextArea = styled.textarea`
    position: absolute;
    inset: 0;
    z-index: 2;
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    resize: none;
    border: 0;
    outline: 0;
    padding: 11px 12px 11px var(--fixture-text-left-pad);
    background: transparent;
    color: ${({ $showNativeText, theme }) => ($showNativeText ? theme.text : "transparent")};
    caret-color: ${({ theme }) => theme.text};
    font-size: 0.84rem;
    line-height: 1.45;
    font-family: inherit;
    overflow-y: auto;
    overflow-x: hidden;
    white-space: pre-wrap;
    word-break: break-word;
    user-select: text;
    -webkit-user-select: text;

    &::-webkit-scrollbar {
        width: 8px;
    }

    &::-webkit-scrollbar-thumb {
        background: ${({ theme }) => theme.bg4};
        border-radius: 8px;
    }

    &::selection {
        background: ${v.colorPrincipal}35;
    }

    &:disabled {
        cursor: not-allowed;
    }
`;

const SuggestionsList = styled.div`
    position: absolute;
    z-index: 8;
    min-width: 180px;
    max-width: calc(100% - 16px);
    max-height: 150px;
    display: flex;
    flex-direction: column;
    border: 1px solid ${({ theme }) => theme.bg4};
    border-radius: 8px;
    background: ${({ theme }) => theme.bg};
    overflow-y: auto;
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.12);

    &::-webkit-scrollbar {
        width: 7px;
    }

    &::-webkit-scrollbar-thumb {
        background: ${({ theme }) => theme.bg4};
        border-radius: 8px;
    }

    button {
        border: 0;
        background: transparent;
        color: ${({ theme }) => theme.text};
        text-align: left;
        padding: 8px 10px;
        font-size: 0.82rem;
        font-weight: 650;
        cursor: pointer;
    }

    button:hover {
        background: ${v.colorPrincipal}18;
        color: ${v.colorPrincipal};
    }
`;

const WarningText = styled.div`
    margin: 16px 0 0;
    color: ${({ theme }) => theme.textFade}; font-size: 0.75rem; font-style: italic; line-height: 1.4; 
    @media (max-width: 600px) { text-align: center; }
`;
