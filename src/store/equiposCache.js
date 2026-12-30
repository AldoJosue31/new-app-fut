export const EQUIPOS_CACHE_TTL_MS = 30_000;
export const EQUIPOS_MAX_CACHED_DIVISIONS = 12;

export const normalizeDivisionKey = (divisionId) =>
  divisionId === null || divisionId === undefined || divisionId === ""
    ? ""
    : String(divisionId);

export const setBoundedDivisionEntry = (
  cacheMap,
  key,
  equipos,
  { now = Date.now(), maxEntries = EQUIPOS_MAX_CACHED_DIVISIONS } = {},
) => {
  const next = { ...cacheMap };
  delete next[key];
  next[key] = { equipos, fetchedAt: now };
  const keys = Object.keys(next);
  while (keys.length > maxEntries) {
    const oldestKey = keys.shift();
    delete next[oldestKey];
  }
  return next;
};

export const syncActiveCacheEntry = (state, nextEquipos) => {
  const key = normalizeDivisionKey(state.cachedDivisionId);
  if (!key || !state.equiposByDivision[key]) return state.equiposByDivision;
  return {
    ...state.equiposByDivision,
    [key]: {
      ...state.equiposByDivision[key],
      equipos: nextEquipos,
    },
  };
};

export const resolveDivisionFetchPlan = (
  state,
  divisionId,
  { force = false, now = Date.now(), ttlMs = EQUIPOS_CACHE_TTL_MS } = {},
) => {
  const key = normalizeDivisionKey(divisionId);
  if (!key) return { action: "skip", key: "" };

  const isSameCurrent = normalizeDivisionKey(state.cachedDivisionId) === key;
  if (!force && isSameCurrent && state.loading) {
    return { action: "skip", key };
  }

  const cachedEntry = state.equiposByDivision?.[key];
  if (!force && cachedEntry) {
    const isFresh = now - cachedEntry.fetchedAt < ttlMs;
    return {
      action: isFresh ? "cache-hit" : "revalidate-silent",
      key,
      cachedEquipos: cachedEntry.equipos,
      needsSync: !isSameCurrent,
    };
  }

  return { action: "cold-fetch", key };
};

export const removeDivisionCacheEntry = (state, divisionId) => {
  const key = normalizeDivisionKey(divisionId);
  if (!key) return state;
  const nextCache = { ...state.equiposByDivision };
  delete nextCache[key];
  const resetCurrent = normalizeDivisionKey(state.cachedDivisionId) === key;
  return {
    equiposByDivision: nextCache,
    ...(resetCurrent ? { cachedDivisionId: null } : {}),
  };
};
