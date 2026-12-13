import { GeminiScanResponseError } from "./scanErrors.ts";

type GeminiTeamBlock = {
  block: "first" | "second";
  name: string;
  score: number | null;
  penaltyScore: number;
  players: Record<string, unknown>[];
};

type GeminiWalkover = {
  detected: boolean;
  absentTeamBlock: "first" | "second" | "both" | "unknown" | "none";
  absentTeamName: string;
  evidence: string;
};

export type GeminiScan = {
  teamBlocks: GeminiTeamBlock[];
  referee: string;
  date: string;
  time: string;
  observations: string;
  walkover: GeminiWalkover;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isScore = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 99;

const isTeamBlock = (value: unknown): value is GeminiTeamBlock =>
  isRecord(value) && (value.block === "first" || value.block === "second") &&
  typeof value.name === "string" && (value.score === null || isScore(value.score)) &&
  isScore(value.penaltyScore) && Array.isArray(value.players) && value.players.every(isRecord);

const isWalkover = (value: unknown): value is GeminiWalkover =>
  isRecord(value) && typeof value.detected === "boolean" &&
  ["first", "second", "both", "unknown", "none"].some(block => block === value.absentTeamBlock) &&
  typeof value.absentTeamName === "string" && typeof value.evidence === "string";

export const parseGeminiScan = (outputText: string | undefined): GeminiScan => {
  let raw: unknown;
  try {
    raw = JSON.parse(outputText || "");
  } catch {
    throw new GeminiScanResponseError("invalid");
  }

  if (!isRecord(raw) || !Array.isArray(raw.teamBlocks) ||
    !raw.teamBlocks.every(isTeamBlock) || !isWalkover(raw.walkover) ||
    typeof raw.referee !== "string" || typeof raw.date !== "string" ||
    typeof raw.time !== "string" || typeof raw.observations !== "string") {
    throw new GeminiScanResponseError("invalid");
  }

  const { teamBlocks, walkover, referee, date, time, observations } = raw;
  const [first, second] = teamBlocks;
  if (teamBlocks.length !== 2 || first.block === second.block) {
    throw new GeminiScanResponseError(teamBlocks.length === 0 ? "unreadable" : "invalid");
  }

  const hasWalkoverEvidence = walkover.detected && walkover.absentTeamBlock !== "none" &&
    Boolean(walkover.evidence.trim());
  if ((walkover.detected && !hasWalkoverEvidence) ||
    (!hasWalkoverEvidence && (first.score === null || second.score === null ||
      (!first.name.trim() && !second.name.trim())))) {
    throw new GeminiScanResponseError("unreadable");
  }

  return { teamBlocks, walkover, referee, date, time, observations };
};
