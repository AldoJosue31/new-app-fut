import type { RawScheduleScan } from "./matching.ts";

export class GeminiRoleResponseError extends Error {
  constructor() {
    super("Gemini no devolvió un rol con el formato esperado.");
    this.name = "GeminiRoleResponseError";
  }
}

export const parseGeminiRoleScan = (output: string | undefined): RawScheduleScan => {
  let scan: RawScheduleScan | null = null;
  try {
    scan = JSON.parse(output || "");
  } catch {
    throw new GeminiRoleResponseError();
  }
  if (Array.isArray(scan?.entries) || Array.isArray(scan?.sections) || Array.isArray(scan?.matches)) {
    return scan;
  }
  throw new GeminiRoleResponseError();
};
