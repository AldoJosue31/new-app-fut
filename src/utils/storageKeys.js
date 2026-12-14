export const TOURNAMENT_RULES_DRAFT_STORAGE_KEY = "torneo_reglas_draft:v1";
export const LEGACY_TOURNAMENT_RULES_DRAFT_STORAGE_KEY = "torneo_reglas_draft";
export const getTournamentParticipantsDraftKey = (divisionId) =>
  `torneo_participantes_draft:v1:${divisionId}`;
