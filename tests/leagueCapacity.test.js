import assert from "node:assert/strict";
import test from "node:test";

process.env.NEXT_PUBLIC_SUPABASE_URL ||= "https://example.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||= "sb_publishable_test";

const {
  computeAvailablePlayerSlots,
  createLeagueCapacityService,
} = await import("../src/services/leagueCapacity.js");

const createMemoryStorage = () => {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    dump: () => new Map(data),
  };
};

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const createMockSupabase = (handlers) => {
  const calls = [];
  const client = {
    from(table) {
      const state = {
        table,
        selectArgs: null,
        filters: [],
        limitValue: null,
        mode: "default",
        signal: null,
      };
      const builder = {
        select(...args) {
          state.selectArgs = args;
          return builder;
        },
        eq(column, value) {
          state.filters.push([column, value]);
          return builder;
        },
        limit(count) {
          state.limitValue = count;
          return builder;
        },
        single() {
          state.mode = "single";
          return builder;
        },
        maybeSingle() {
          state.mode = "maybeSingle";
          return builder;
        },
        abortSignal(signal) {
          state.signal = signal;
          return builder;
        },
        then(onFulfilled, onRejected) {
          calls.push(state);
          return Promise.resolve()
            .then(() => handlers(state))
            .then(onFulfilled, onRejected);
        },
      };
      return builder;
    },
  };
  return { client, calls };
};

test("computeAvailablePlayerSlots calcula cupo restante, acota en 0 y respeta nulos", () => {
  assert.equal(computeAvailablePlayerSlots({ limit: 120, totalPlayers: 45 }), 75);
  assert.equal(computeAvailablePlayerSlots({ limit: 30, totalPlayers: 42 }), 0);
  assert.equal(computeAvailablePlayerSlots({ limit: 30, totalPlayers: -5 }), 30);
  assert.equal(computeAvailablePlayerSlots({ limit: null, totalPlayers: 10 }), null);
  assert.equal(computeAvailablePlayerSlots({ limit: 100, totalPlayers: null }), null);
  assert.equal(computeAvailablePlayerSlots(null), null);
});

test("consulta liga y jugadores en paralelo, persiste en sessionStorage e hidrata peek", async () => {
  const storage = createMemoryStorage();
  let currentTime = 1_000;
  const mock = createMockSupabase((query) => {
    if (query.table === "leagues") {
      return { data: { id: 10, max_players_total: 100 }, error: null };
    }
    if (query.table === "players") {
      return { count: 35, error: null };
    }
    throw new Error(`Unexpected table: ${query.table}`);
  });

  const service = createLeagueCapacityService({
    getClient: () => mock.client,
    getStorage: () => storage,
    now: () => currentTime,
    freshTtlMs: 5_000,
    maxStaleMs: 60_000,
  });

  assert.equal(service.peek({ userId: "user-1", leagueId: 10 }), null);

  const snapshot = await service.read({ userId: "user-1", leagueId: 10 });
  assert.equal(snapshot.leagueId, 10);
  assert.equal(snapshot.limit, 100);
  assert.equal(snapshot.totalPlayers, 35);
  assert.equal(snapshot.availableSlots, 65);
  assert.equal(mock.calls.length, 2);
  assert.equal(service.peek({ userId: "user-1", leagueId: 10 })?.availableSlots, 65);

  // Fresh hit skips network
  currentTime = 3_000;
  const freshHit = await service.read({ userId: "user-1", leagueId: 10 });
  assert.equal(freshHit.availableSlots, 65);
  assert.equal(mock.calls.length, 2);

  // New service instance hydrates from sessionStorage synchronously
  const rehydrated = createLeagueCapacityService({
    getClient: () => mock.client,
    getStorage: () => storage,
    now: () => currentTime,
  });
  assert.equal(rehydrated.peek({ userId: "user-1", leagueId: 10 })?.availableSlots, 65);
});

test("cold-start por owner_id puebla cache para la liga resuelta", async () => {
  const storage = createMemoryStorage();
  const mock = createMockSupabase((query) => {
    if (query.table === "leagues") {
      assert.deepEqual(query.filters, [["owner_id", "owner-1"]]);
      return { data: [{ id: 22, max_players_total: 80 }], error: null };
    }
    if (query.table === "players") {
      assert.deepEqual(query.filters, [["teams.divisions.leagues.owner_id", "owner-1"]]);
      return { count: 20, error: null };
    }
    throw new Error(`Unexpected table: ${query.table}`);
  });

  const service = createLeagueCapacityService({
    getClient: () => mock.client,
    getStorage: () => storage,
  });

  const snapshot = await service.read({ userId: "owner-1" });
  assert.equal(snapshot.leagueId, 22);
  assert.equal(snapshot.availableSlots, 60);
  assert.equal(service.peek({ userId: "owner-1", leagueId: 22 })?.availableSlots, 60);
  assert.equal(service.peek({ userId: "owner-1" })?.leagueId, 22);
});

test("hace fallback a divisions -> league_id cuando owner_id no coincide con una sola liga", async () => {
  const mock = createMockSupabase((query) => {
    if (query.table === "leagues" && query.filters[0]?.[0] === "owner_id") {
      return {
        data: [
          { id: 1, max_players_total: 50 },
          { id: 2, max_players_total: 70 },
        ],
        error: null,
      };
    }
    if (query.table === "players" && query.filters[0]?.[0] === "teams.divisions.leagues.owner_id") {
      return { count: 40, error: null };
    }
    if (query.table === "divisions") {
      assert.deepEqual(query.filters, [["id", "94"]]);
      return { data: { league_id: 2 }, error: null };
    }
    if (query.table === "leagues" && query.filters[0]?.[0] === "id") {
      assert.deepEqual(query.filters, [["id", 2]]);
      return { data: { id: 2, max_players_total: 70 }, error: null };
    }
    if (query.table === "players" && query.filters[0]?.[0] === "teams.divisions.league_id") {
      assert.deepEqual(query.filters, [["teams.divisions.league_id", 2]]);
      return { count: 25, error: null };
    }
    throw new Error(`Unexpected query: ${JSON.stringify(query)}`);
  });

  const service = createLeagueCapacityService({
    getClient: () => mock.client,
  });

  const snapshot = await service.read({ userId: "multi-owner", divisionId: 94 });
  assert.equal(snapshot.leagueId, 2);
  assert.equal(snapshot.limit, 70);
  assert.equal(snapshot.totalPlayers, 25);
  assert.equal(snapshot.availableSlots, 45);
});

test("aisla el cache entre distintos usuarios", async () => {
  const storage = createMemoryStorage();
  const mock = createMockSupabase((query) => {
    if (query.table === "leagues") {
      return { data: { id: 7, max_players_total: 50 }, error: null };
    }
    return { count: 12, error: null };
  });

  const service = createLeagueCapacityService({
    getClient: () => mock.client,
    getStorage: () => storage,
  });

  await service.read({ userId: "user-a", leagueId: 7 });
  assert.equal(service.peek({ userId: "user-a", leagueId: 7 })?.availableSlots, 38);
  assert.equal(service.peek({ userId: "user-b", leagueId: 7 }), null);
  assert.equal(service.peek({ userId: "user-b" }), null);
});

test("deduplica prefetch + read y abortar un suscriptor no cancela la consulta compartida", async () => {
  const leagueGate = deferred();
  const rosterGate = deferred();
  let leagueSignal = null;
  const mock = createMockSupabase((query) => {
    if (query.table === "leagues") {
      leagueSignal = query.signal;
      return leagueGate.promise;
    }
    return rosterGate.promise;
  });

  const service = createLeagueCapacityService({
    getClient: () => mock.client,
  });

  const controller = new AbortController();
  const firstRead = service.read({
    userId: "user-1",
    leagueId: 5,
    signal: controller.signal,
  });
  const secondRead = service.prefetch({ userId: "user-1", leagueId: 5 });

  await Promise.resolve();
  const aborted = assert.rejects(firstRead, { name: "AbortError" });
  controller.abort();
  await aborted;

  assert.equal(mock.calls.length, 2);
  assert.equal(leagueSignal.aborted, false);

  leagueGate.resolve({ data: { id: 5, max_players_total: 60 }, error: null });
  rosterGate.resolve({ count: 15, error: null });

  const result = await secondRead;
  assert.equal(result?.availableSlots, 45);
});

test("adjustPlayers protege contra lecturas previas obsoletas y acepta force posterior", async () => {
  let currentTime = 1_000;
  let dbCount = 10;
  let pendingReadGate = null;

  const mock = createMockSupabase((query) => {
    if (query.table === "leagues") {
      return { data: { id: 9, max_players_total: 50 }, error: null };
    }
    if (pendingReadGate) {
      const gate = pendingReadGate;
      pendingReadGate = null;
      return gate.promise;
    }
    return { count: dbCount, error: null };
  });

  const service = createLeagueCapacityService({
    getClient: () => mock.client,
    now: () => currentTime,
    freshTtlMs: 5_000,
  });

  await service.read({ userId: "user-1", leagueId: 9 });
  assert.equal(service.peek({ userId: "user-1", leagueId: 9 })?.totalPlayers, 10);

  // Start a stale in-flight read that will return old dbCount = 10
  currentTime = 10_000;
  const staleGate = deferred();
  pendingReadGate = staleGate;
  const staleInFlight = service.read({ userId: "user-1", leagueId: 9 });
  await Promise.resolve();

  // Optimistic mutation happens while old read is in flight
  const adjusted = service.adjustPlayers({ userId: "user-1", leagueId: 9, delta: 2 });
  assert.equal(adjusted?.totalPlayers, 12);
  assert.equal(adjusted?.availableSlots, 38);

  // Resolve stale read; version guard must keep optimistic totalPlayers = 12
  staleGate.resolve({ count: 10, error: null });
  const staleResolved = await staleInFlight;
  assert.equal(staleResolved.totalPlayers, 12);
  assert.equal(service.peek({ userId: "user-1", leagueId: 9 })?.totalPlayers, 12);

  // Authoritative force read after mutation updates to DB count (13)
  dbCount = 13;
  const authoritative = await service.read({
    userId: "user-1",
    leagueId: 9,
    force: true,
  });
  assert.equal(authoritative.totalPlayers, 13);
  assert.equal(authoritative.availableSlots, 37);
});
