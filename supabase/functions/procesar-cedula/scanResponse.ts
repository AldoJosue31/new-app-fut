import { GeminiScanResponseError } from "./scanErrors.ts";

type GeminiTeamBlock = {
  block: "first" | "second";
  name: string;
  score: number | null;
  penaltyScore: number | null;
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
  needsWalkoverReview?: boolean;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isScore = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 99;

const asText = (value: unknown) => typeof value === "string" ? value.trim() : "";

const emptyBlock = (block: GeminiTeamBlock["block"]): GeminiTeamBlock => ({
  block, name: "", score: null, penaltyScore: null, players: [],
});

const parseBlock = (value: unknown): GeminiTeamBlock => {
  if (!isRecord(value) || (value.block !== "first" && value.block !== "second") ||
    (value.score != null && !isScore(value.score)) ||
    (value.penaltyScore != null && !isScore(value.penaltyScore)) ||
    (value.players != null && (!Array.isArray(value.players) || !value.players.every(isRecord)))) {
    throw new GeminiScanResponseError("invalid");
  }
  return {
    block: value.block,
    name: asText(value.name),
    score: isScore(value.score) ? value.score : null,
    penaltyScore: isScore(value.penaltyScore) ? value.penaltyScore : null,
    players: Array.isArray(value.players) ? value.players : [],
  };
};

export const parseGeminiScan = (outputText: string | undefined): GeminiScan => {
  let raw: unknown;
  try {
    raw = JSON.parse(outputText || "");
  } catch {
    throw new GeminiScanResponseError("invalid");
  }

  if (!isRecord(raw) || !Array.isArray(raw.teamBlocks) || raw.teamBlocks.length > 2) {
    throw new GeminiScanResponseError("invalid");
  }

  const teamBlocks = raw.teamBlocks.map(parseBlock);
  if (teamBlocks.length === 2 && teamBlocks[0].block === teamBlocks[1].block) {
    throw new GeminiScanResponseError("invalid");
  }

  const rawWalkover = isRecord(raw.walkover) ? raw.walkover : {};
  const evidence = asText(rawWalkover.evidence);
  const absent = rawWalkover.absentTeamBlock;
  const detected = rawWalkover.detected === true && Boolean(evidence) &&
    (absent === "first" || absent === "second" || absent === "both" || absent === "unknown");
  const hasUsefulData = detected || teamBlocks.some(team =>
    team.name || team.players.some(player => asText(player.name) || asText(player.observedName))
  );
  if (!hasUsefulData) {
    throw new GeminiScanResponseError("unreadable");
  }

  for (const block of ["first", "second"] as const) {
    if (!teamBlocks.some(team => team.block === block)) teamBlocks.push(emptyBlock(block));
  }
  return {
    teamBlocks,
    walkover: {
      detected,
      absentTeamBlock: detected ? absent as GeminiWalkover["absentTeamBlock"] : "none",
      absentTeamName: detected ? asText(rawWalkover.absentTeamName) : "",
      evidence: detected ? evidence : "",
    },
    needsWalkoverReview: rawWalkover.detected === true && (!detected || absent === "unknown"),
    referee: asText(raw.referee),
    date: asText(raw.date),
    time: asText(raw.time),
    observations: asText(raw.observations),
  };
};
