import assert from "node:assert/strict";
import test from "node:test";

import { shouldAutoCompleteNavigation } from "../src/lib/navigation/navigationProgress.js";
import {
  buildTournamentPath,
  resolveVisibleTournamentId,
} from "../src/lib/navigation/tournamentRoutes.js";
import {
  EQUIPOS_CACHE_TTL_MS,
  normalizeDivisionKey,
  removeDivisionCacheEntry,
  resolveDivisionFetchPlan,
  setBoundedDivisionEntry,
  syncActiveCacheEntry,
} from "../src/store/equiposCache.js";

test("shouldAutoCompleteNavigation completa transiciones de vista al cambiar ruta", () => {
  const transition = {
    isVisible: true,
    isDone: false,
    kind: "view",
    startedPath: "/dashboard",
    targetPath: "/equipos",
  };

  assert.equal(shouldAutoCompleteNavigation(transition, "/dashboard"), false);
  assert.equal(shouldAutoCompleteNavigation(transition, "/dashboard/"), false);
  assert.equal(shouldAutoCompleteNavigation(transition, "/equipos"), true);
  assert.equal(shouldAutoCompleteNavigation(transition, "/division/94/equipos"), true);
  assert.equal(
    shouldAutoCompleteNavigation({ ...transition, isVisible: false }, "/equipos"),
    false,
  );
  assert.equal(
    shouldAutoCompleteNavigation({ ...transition, isDone: true }, "/equipos"),
    false,
  );
});

test("shouldAutoCompleteNavigation mantiene pendiente cambio de división válido y desbloquea al salir", () => {
  const divisionTransition = {
    isVisible: true,
    isDone: false,
    kind: "division",
    startedPath: "/division/94/torneos/123/standings",
    targetDivisionId: "95",
    targetPath: "/division/95/torneos/standings",
  };

  // Todavía en ruta inicial o llegando a la división destino -> esperar a datos listos
  assert.equal(
    shouldAutoCompleteNavigation(divisionTransition, "/division/94/torneos/123/standings"),
    false,
  );
  assert.equal(
    shouldAutoCompleteNavigation(divisionTransition, "/division/95/torneos/standings"),
    false,
  );
  assert.equal(
    shouldAutoCompleteNavigation(divisionTransition, "/division/95/equipos"),
    false,
  );

  // Usuario navega a una ruta no dependiente de división -> desbloquear de inmediato
  assert.equal(shouldAutoCompleteNavigation(divisionTransition, "/liga/general"), true);
  assert.equal(shouldAutoCompleteNavigation(divisionTransition, "/dashboard"), true);
  assert.equal(shouldAutoCompleteNavigation(divisionTransition, "/partidos"), true);
  assert.equal(shouldAutoCompleteNavigation(divisionTransition, "/configuracion"), true);

  // Redirección/navegación a una tercera división distinta -> desbloquear
  assert.equal(
    shouldAutoCompleteNavigation(divisionTransition, "/division/99/torneos/standings"),
    true,
  );
});

test("equiposCache normaliza divisiones numéricas/texto, cachea divisiones vacías y revalida en silencio", () => {
  assert.equal(normalizeDivisionKey(94), "94");
  assert.equal(normalizeDivisionKey("94"), "94");
  assert.equal(normalizeDivisionKey(null), "");
  assert.equal(normalizeDivisionKey(""), "");

  let cache = {};
  cache = setBoundedDivisionEntry(cache, "94", [{ id: 1, name: "Halcones" }], { now: 1000 });
  cache = setBoundedDivisionEntry(cache, "95", [], { now: 1500 });

  // División vacía (0 equipos) es un cache-hit dentro del TTL (no re-consulta infinitamente)
  const emptyPlan = resolveDivisionFetchPlan(
    { cachedDivisionId: 94, loading: false, equiposByDivision: cache },
    "95",
    { now: 1500 + 5_000 },
  );
  assert.equal(emptyPlan.action, "cache-hit");
  assert.equal(emptyPlan.needsSync, true);
  assert.deepEqual(emptyPlan.cachedEquipos, []);

  // Cambio rápido 94 -> 95 -> 94 con ID numérico vs string reutiliza caché sin loading
  const backTo94 = resolveDivisionFetchPlan(
    { cachedDivisionId: "95", loading: false, equiposByDivision: cache },
    94,
    { now: 1000 + 2_000 },
  );
  assert.equal(backTo94.action, "cache-hit");
  assert.equal(backTo94.needsSync, true);
  assert.deepEqual(backTo94.cachedEquipos, [{ id: 1, name: "Halcones" }]);

  // Después del TTL revalida en silencio preservando los datos previos
  const stalePlan = resolveDivisionFetchPlan(
    { cachedDivisionId: 94, loading: false, equiposByDivision: cache },
    94,
    { now: 1000 + EQUIPOS_CACHE_TTL_MS + 1 },
  );
  assert.equal(stalePlan.action, "revalidate-silent");
  assert.equal(stalePlan.needsSync, false);

  // Deduplica carga en progreso para la misma división (string vs number)
  const inFlightPlan = resolveDivisionFetchPlan(
    { cachedDivisionId: "94", loading: true, equiposByDivision: cache },
    94,
    { now: 1000 },
  );
  assert.equal(inFlightPlan.action, "skip");
});

test("equiposCache acota tamaño, sincroniza cambios locales e invalida tras transferencia", () => {
  let cache = {};
  for (let i = 1; i <= 14; i += 1) {
    cache = setBoundedDivisionEntry(cache, String(i), [{ id: i }], {
      now: i * 100,
      maxEntries: 12,
    });
  }
  assert.equal(Object.keys(cache).length, 12);
  assert.equal(cache["1"], undefined);
  assert.equal(cache["2"], undefined);
  assert.ok(cache["14"]);

  const synced = syncActiveCacheEntry(
    { cachedDivisionId: 14, equiposByDivision: cache },
    [{ id: 14 }, { id: 99 }],
  );
  assert.deepEqual(synced["14"].equipos, [{ id: 14 }, { id: 99 }]);

  const afterTransfer = removeDivisionCacheEntry(
    { cachedDivisionId: 14, equiposByDivision: synced },
    "14",
  );
  assert.equal(afterTransfer.equiposByDivision["14"], undefined);
  assert.equal(afterTransfer.cachedDivisionId, null);
});

test("resolveVisibleTournamentId evita filtrar IDs de torneo de otra división", () => {
  // División 95 recién cargada sin torneo activo, aunque la URL aún traiga 123
  assert.equal(
    resolveVisibleTournamentId({
      activeTournamentId: null,
      routeTournamentId: "123",
      isLoadingData: false,
    }),
    "",
  );
  assert.equal(
    buildTournamentPath({
      divisionId: "95",
      tournamentId: resolveVisibleTournamentId({
        activeTournamentId: null,
        routeTournamentId: "123",
        isLoadingData: false,
      }),
      tab: "standings",
    }),
    "/division/95/torneos/standings",
  );

  // Mientras carga una ruta directa con torneo, conserva temporalmente el ID
  assert.equal(
    resolveVisibleTournamentId({
      activeTournamentId: null,
      routeTournamentId: "123",
      isLoadingData: true,
    }),
    "123",
  );

  // Cuando la división tiene torneo activo propio, siempre prevalece el propio
  assert.equal(
    resolveVisibleTournamentId({
      activeTournamentId: 456,
      routeTournamentId: "123",
      isLoadingData: false,
    }),
    "456",
  );
});
