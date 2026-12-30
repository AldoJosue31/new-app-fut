import { supabase } from "../lib/supabase/browserClient.js";

const STORAGE_KEY = "fut:league-capacity:v1";
const MAX_STORED_ENTRIES = 8;
const DEFAULT_FRESH_TTL_MS = 4_000;
const DEFAULT_MAX_STALE_MS = 300_000;

const abortError = () => new DOMException("Request aborted", "AbortError");

const normalizeId = (value) =>
  value === null || value === undefined || value === "" ? null : String(value);

const normalizeIntegerOrNull = (value) =>
  Number.isInteger(value) ? value : null;

const buildCacheKey = (userId, leagueId) =>
  `${userId || "anon"}:${String(leagueId)}`;

const attachAbort = (query, signal) =>
  signal && typeof query?.abortSignal === "function"
    ? query.abortSignal(signal)
    : query;

export const computeAvailablePlayerSlots = (snapshot) => {
  if (
    !snapshot ||
    !Number.isInteger(snapshot.limit) ||
    !Number.isInteger(snapshot.totalPlayers)
  ) {
    return null;
  }

  return Math.max(0, snapshot.limit - Math.max(0, snapshot.totalPlayers));
};

const isValidSnapshot = (entry) =>
  Boolean(
    entry &&
      typeof entry === "object" &&
      entry.leagueId !== null &&
      entry.leagueId !== undefined &&
      entry.leagueId !== "" &&
      Number.isFinite(entry.updatedAt),
  );

export function createLeagueCapacityService({
  getClient,
  getStorage = () => null,
  now = Date.now,
  freshTtlMs = DEFAULT_FRESH_TTL_MS,
  maxStaleMs = DEFAULT_MAX_STALE_MS,
} = {}) {
  const snapshotsByKey = new Map();
  const versionsByKey = new Map();
  const inFlightByRequestKey = new Map();
  let storageHydrated = false;

  const isExpired = (entry, currentTime = now()) =>
    !entry || currentTime - entry.updatedAt > maxStaleMs;

  const persistToStorage = () => {
    const storage = getStorage();
    if (!storage) return;

    try {
      const currentTime = now();
      const entries = [];
      for (const [key, entry] of snapshotsByKey.entries()) {
        if (isExpired(entry, currentTime)) {
          snapshotsByKey.delete(key);
        } else {
          entries.push(entry);
        }
      }

      entries.sort((left, right) => right.updatedAt - left.updatedAt);
      const bounded = entries.slice(0, MAX_STORED_ENTRIES);
      storage.setItem(STORAGE_KEY, JSON.stringify(bounded));
    } catch {
      // Ignore storage quota or access errors.
    }
  };

  const hydrateFromStorage = () => {
    if (storageHydrated) return;
    storageHydrated = true;

    const storage = getStorage();
    if (!storage) return;

    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) return;

      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;

      const currentTime = now();
      for (const item of parsed) {
        if (!isValidSnapshot(item) || isExpired(item, currentTime)) continue;

        const normalizedEntry = {
          userId: item.userId || null,
          leagueId: item.leagueId,
          limit: normalizeIntegerOrNull(item.limit),
          totalPlayers: normalizeIntegerOrNull(item.totalPlayers),
          availableSlots: computeAvailablePlayerSlots({
            limit: normalizeIntegerOrNull(item.limit),
            totalPlayers: normalizeIntegerOrNull(item.totalPlayers),
          }),
          updatedAt: item.updatedAt,
        };
        const key = buildCacheKey(normalizedEntry.userId, normalizedEntry.leagueId);
        const existing = snapshotsByKey.get(key);
        if (!existing || normalizedEntry.updatedAt >= existing.updatedAt) {
          snapshotsByKey.set(key, normalizedEntry);
        }
      }
    } catch {
      // Ignore corrupted storage entries.
    }
  };

  const saveSnapshot = (snapshot) => {
    const key = buildCacheKey(snapshot.userId, snapshot.leagueId);
    snapshotsByKey.set(key, snapshot);
    if (snapshotsByKey.size > MAX_STORED_ENTRIES) {
      let oldestKey = null;
      let oldestTime = Number.POSITIVE_INFINITY;
      for (const [entryKey, entry] of snapshotsByKey.entries()) {
        if (entry.updatedAt < oldestTime) {
          oldestTime = entry.updatedAt;
          oldestKey = entryKey;
        }
      }
      if (oldestKey !== null) {
        snapshotsByKey.delete(oldestKey);
      }
    }
    persistToStorage();
    return snapshot;
  };

  const peek = ({ userId = null, leagueId = null } = {}) => {
    hydrateFromStorage();
    const currentTime = now();
    const normalizedLeagueId = normalizeId(leagueId);
    const normalizedUserId = userId || null;

    if (normalizedLeagueId !== null) {
      const key = buildCacheKey(normalizedUserId, normalizedLeagueId);
      const entry = snapshotsByKey.get(key);
      if (!entry || isExpired(entry, currentTime)) {
        if (entry) snapshotsByKey.delete(key);
        return null;
      }
      return entry;
    }

    if (normalizedUserId) {
      const matches = [];
      for (const [key, entry] of snapshotsByKey.entries()) {
        if (isExpired(entry, currentTime)) {
          snapshotsByKey.delete(key);
          continue;
        }
        if (entry.userId === normalizedUserId) {
          matches.push(entry);
        }
      }
      return matches.length === 1 ? matches[0] : null;
    }

    return null;
  };

  const adjustPlayers = ({ userId = null, leagueId, delta = 0 } = {}) => {
    const existing = peek({ userId, leagueId });
    if (
      !existing ||
      !Number.isInteger(existing.totalPlayers) ||
      !Number.isFinite(delta) ||
      delta === 0
    ) {
      return existing;
    }

    const totalPlayers = Math.max(0, existing.totalPlayers + Math.trunc(delta));
    const limit = normalizeIntegerOrNull(existing.limit);
    const updatedSnapshot = {
      userId: userId || null,
      leagueId: existing.leagueId,
      limit,
      totalPlayers,
      availableSlots: computeAvailablePlayerSlots({ limit, totalPlayers }),
      updatedAt: now(),
    };
    const key = buildCacheKey(updatedSnapshot.userId, updatedSnapshot.leagueId);
    versionsByKey.set(key, (versionsByKey.get(key) ?? 0) + 1);
    return saveSnapshot(updatedSnapshot);
  };

  const queryByLeagueId = async (client, targetLeagueId, reqSignal) => {
    const [leagueRes, rosterRes] = await Promise.all([
      attachAbort(
        client
          .from("leagues")
          .select("id, max_players_total")
          .eq("id", targetLeagueId)
          .single(),
        reqSignal,
      ),
      attachAbort(
        client
          .from("players")
          .select("id, teams!inner(divisions!inner(league_id))", {
            count: "exact",
            head: true,
          })
          .eq("teams.divisions.league_id", targetLeagueId),
        reqSignal,
      ),
    ]);

    if (leagueRes.error || rosterRes.error) {
      throw leagueRes.error || rosterRes.error;
    }

    return {
      resolvedLeagueId: leagueRes.data?.id ?? targetLeagueId,
      limit: normalizeIntegerOrNull(leagueRes.data?.max_players_total),
      totalPlayers: normalizeIntegerOrNull(rosterRes.count),
    };
  };

  const performLoad = async ({ userId, leagueId, divisionId, reqSignal }) => {
    const client = getClient();
    if (!client) return null;

    let resolved = null;
    let startVersion = 0;

    if (leagueId !== null) {
      const cacheKey = buildCacheKey(userId, leagueId);
      startVersion = versionsByKey.get(cacheKey) ?? 0;
      resolved = await queryByLeagueId(client, leagueId, reqSignal);
    } else {
      let ownerError = null;

      if (userId) {
        const versionsSnapshot = new Map(versionsByKey);
        const [leaguesRes, rosterRes] = await Promise.all([
          attachAbort(
            client
              .from("leagues")
              .select("id, max_players_total")
              .eq("owner_id", userId)
              .limit(2),
            reqSignal,
          ),
          attachAbort(
            client
              .from("players")
              .select(
                "id, teams!inner(divisions!inner(leagues!inner(owner_id)))",
                { count: "exact", head: true },
              )
              .eq("teams.divisions.leagues.owner_id", userId),
            reqSignal,
          ),
        ]);

        if (
          !leaguesRes.error &&
          !rosterRes.error &&
          Array.isArray(leaguesRes.data) &&
          leaguesRes.data.length === 1
        ) {
          const singleLeague = leaguesRes.data[0];
          const targetKey = buildCacheKey(userId, singleLeague.id);
          startVersion = versionsSnapshot.get(targetKey) ?? 0;
          resolved = {
            resolvedLeagueId: singleLeague.id,
            limit: normalizeIntegerOrNull(singleLeague.max_players_total),
            totalPlayers: normalizeIntegerOrNull(rosterRes.count),
          };
        } else if (leaguesRes.error || rosterRes.error) {
          ownerError = leaguesRes.error || rosterRes.error;
        }
      }

      if (!resolved) {
        if (divisionId !== null) {
          const divRes = await attachAbort(
            client
              .from("divisions")
              .select("league_id")
              .eq("id", divisionId)
              .maybeSingle(),
            reqSignal,
          );

          if (divRes.error) throw divRes.error;
          const resolvedDivLeagueId = divRes.data?.league_id;
          if (resolvedDivLeagueId === null || resolvedDivLeagueId === undefined) {
            return null;
          }

          const targetKey = buildCacheKey(userId, resolvedDivLeagueId);
          startVersion = versionsByKey.get(targetKey) ?? 0;
          resolved = await queryByLeagueId(client, resolvedDivLeagueId, reqSignal);
        } else if (ownerError) {
          throw ownerError;
        } else {
          return null;
        }
      }
    }

    if (!resolved) return null;

    const targetCacheKey = buildCacheKey(userId, resolved.resolvedLeagueId);
    const currentVersion = versionsByKey.get(targetCacheKey) ?? 0;
    const snapshot = {
      userId: userId || null,
      leagueId: resolved.resolvedLeagueId,
      limit: resolved.limit,
      totalPlayers: resolved.totalPlayers,
      availableSlots: computeAvailablePlayerSlots({
        limit: resolved.limit,
        totalPlayers: resolved.totalPlayers,
      }),
      updatedAt: now(),
    };

    if (currentVersion !== startVersion) {
      return snapshotsByKey.get(targetCacheKey) || snapshot;
    }

    return saveSnapshot(snapshot);
  };

  const read = ({
    userId = null,
    leagueId = null,
    divisionId = null,
    signal = null,
    force = false,
    onCachedData,
  } = {}) => {
    if (signal?.aborted) return Promise.reject(abortError());

    const normalizedUserId = userId || null;
    const normalizedLeagueId = normalizeId(leagueId);
    const normalizedDivisionId = normalizeId(divisionId);

    if (
      normalizedLeagueId === null &&
      !normalizedUserId &&
      normalizedDivisionId === null
    ) {
      return Promise.resolve(null);
    }

    const cached = peek({
      userId: normalizedUserId,
      leagueId: normalizedLeagueId,
    });
    if (cached) {
      onCachedData?.(cached);
    }

    if (cached && !force && now() - cached.updatedAt < freshTtlMs) {
      return Promise.resolve(cached);
    }

    const requestKey =
      normalizedLeagueId !== null
        ? `${normalizedUserId || "anon"}:league:${normalizedLeagueId}`
        : `${normalizedUserId || "anon"}:cold:${normalizedDivisionId || "owner"}`;

    let entry = inFlightByRequestKey.get(requestKey);
    if (!entry || (force && !entry.force)) {
      const controller = new AbortController();
      const newEntry = {
        controller,
        force: Boolean(force),
        users: 0,
        pending: null,
      };
      newEntry.pending = Promise.resolve()
        .then(() =>
          performLoad({
            userId: normalizedUserId,
            leagueId: normalizedLeagueId,
            divisionId: normalizedDivisionId,
            reqSignal: controller.signal,
          }),
        )
        .finally(() => {
          if (inFlightByRequestKey.get(requestKey) === newEntry) {
            inFlightByRequestKey.delete(requestKey);
          }
        });
      entry = newEntry;
      inFlightByRequestKey.set(requestKey, newEntry);
    }

    const activeEntry = entry;
    const pending = activeEntry.pending;
    activeEntry.users += 1;

    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (callback, value) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", onAbort);
        activeEntry.users -= 1;
        callback(value);

        queueMicrotask(() => {
          if (activeEntry.users === 0 && activeEntry.pending === pending) {
            if (inFlightByRequestKey.get(requestKey) === activeEntry) {
              inFlightByRequestKey.delete(requestKey);
            }
            activeEntry.controller.abort();
          }
        });
      };

      const onAbort = () => finish(reject, abortError());
      signal?.addEventListener("abort", onAbort, { once: true });
      pending.then(
        (data) => finish(resolve, data),
        (error) => finish(reject, error),
      );
    });
  };

  const prefetch = ({ userId = null, leagueId = null, divisionId = null } = {}) =>
    read({ userId, leagueId, divisionId }).catch(() => null);

  return {
    peek,
    read,
    prefetch,
    adjustPlayers,
  };
}

const defaultService = createLeagueCapacityService({
  getClient: () => supabase,
  getStorage: () => (typeof window !== "undefined" ? window.sessionStorage : null),
});

export const peekLeagueCapacity = (options) => defaultService.peek(options);
export const readLeagueCapacity = (options) => defaultService.read(options);
export const prefetchLeagueCapacity = (options) =>
  defaultService.prefetch(options);
export const adjustCachedLeaguePlayers = (options) =>
  defaultService.adjustPlayers(options);
