import type { RawScheduleEntry, RawScheduleScan } from "./matching.ts";

export type RoleScanFailure = "invalid" | "not-role" | "unreadable" | "no-matching-fixtures";

export class GeminiRoleResponseError extends Error {
  constructor(readonly reason: RoleScanFailure = "invalid") {
    super("Gemini no devolvió un rol con el formato esperado.");
    this.name = "GeminiRoleResponseError";
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isScheduleEntry = (value: unknown): value is RawScheduleEntry =>
  isRecord(value) && ["divisionLabel", "roundLabel", "scheduleLabel", "localTeam", "visitorTeam", "byeTeam"]
    .every((field) => typeof value[field] === "string");

const hasVisiblePair = (entry: RawScheduleEntry) =>
  /\p{L}/u.test(String(entry.localTeam || "")) &&
  /\p{L}/u.test(String(entry.visitorTeam || "")) &&
  String(entry.localTeam).trim().toLowerCase() !== String(entry.visitorTeam).trim().toLowerCase();

export const parseGeminiRoleScan = (output: string | undefined): RawScheduleScan => {
  let scan: unknown;
  try {
    scan = JSON.parse(output || "");
  } catch {
    throw new GeminiRoleResponseError();
  }
  if (!isRecord(scan)) throw new GeminiRoleResponseError();
  if (scan.documentType === "other") throw new GeminiRoleResponseError("not-role");
  if (scan.documentType === "unreadable") throw new GeminiRoleResponseError("unreadable");
  if (scan.documentType !== "game_schedule" || !Array.isArray(scan.entries) || !scan.entries.every(isScheduleEntry)) {
    throw new GeminiRoleResponseError();
  }
  if (!scan.entries.some(hasVisiblePair)) throw new GeminiRoleResponseError("unreadable");
  return { entries: scan.entries };
};
