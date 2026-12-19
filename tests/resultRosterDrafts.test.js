import assert from "node:assert/strict";
import test from "node:test";
import { reviewScannedPlayers } from "../src/utils/cedulaScanMatching.js";
import { getCedulaScoreDiscrepancies, reconcileRostersToScores, resolveCedulaScores } from "../src/utils/cedulaScoreResolution.js";
import {
  addUnassignedGoalsToRoster,
  getUnlinkedRosterDrafts,
  getUnlinkedScanPlayers,
  placeScannedPlayerDrafts,
} from "../src/utils/resultRosterDrafts.js";

test("copia la lectura original con sus goles solo al equipo detectado", () => {
  assert.deepEqual(getUnlinkedScanPlayers([
    { side: "local", name: "Mejor lectura", observedName: " Raúl   Contre ", goals: "2" },
    { side: "local", name: "Luis Pérez", goals: 3, matched: { id: 5 } },
    { side: "local", name: "Luis Peres", goals: 3, matchReason: "candidate-conflict" },
    { side: "visit", name: "N. Gómez", goals: 1, reviewStatus: "rejected" },
    { side: "visit", name: "15" },
    { side: null, name: "Mario López" },
  ]), {
    local: [{ side: "local", name: "Raúl Contre", goals: 2 }],
    visit: [{ side: "visit", name: "N. Gómez", goals: 1 }],
  });
});

test("conserva los nombres pendientes de ambos equipos sin goles en un partido por default", () => {
  const players = [
    { side: "local", name: "Raúl Contreras", goals: 2 },
    { side: "local", name: "Luis Pérez", matched: { id: 5 }, goals: 1 },
    { side: "visit", name: "Hugo Ramón", reviewStatus: "rejected", goals: 1 },
  ];
  const toCopy = getUnlinkedScanPlayers(players, { includeGoals: false });
  assert.deepEqual(toCopy, {
    local: [{ side: "local", name: "Raúl Contreras", goals: 0 }],
    visit: [{ side: "visit", name: "Hugo Ramón", goals: 0 }],
  });
  const local = placeScannedPlayerDrafts([], toCopy.local, "l");
  const visit = placeScannedPlayerDrafts([], toCopy.visit, "v");
  assert.equal(local.drafts[local.roster[0].idTemp], "Raúl Contreras");
  assert.equal(visit.drafts[visit.roster[0].idTemp], "Hugo Ramón");
  assert.equal(local.roster[0].goals, 0);
  assert.equal(visit.roster[0].goals, 0);
  assert.equal(getUnlinkedScanPlayers(players).local[0].goals, 2);
});

test("una confirmación manual quita del conteo el nombre y la sugerencia ocupada, sin tocar al otro equipo", () => {
  const candidate = { id: 5 };
  const rows = [
    { side: "local", name: "Luis", reviewCandidates: [candidate] },
    { side: "local", name: "Luís Pé", reviewCandidates: [candidate] },
    { side: "visit", name: "N. Gómez" },
  ];
  const expected = {
    local: [{ side: "local", name: "Luis", goals: 0 }, { side: "local", name: "Luís Pé", goals: 0 }],
    visit: [{ side: "visit", name: "N. Gómez", goals: 0 }],
  };
  assert.deepEqual(getUnlinkedScanPlayers(reviewScannedPlayers(rows)), expected);
  assert.deepEqual(getUnlinkedScanPlayers(reviewScannedPlayers(rows, { 0: 5 })), {
    local: [],
    visit: expected.visit,
  });
  assert.deepEqual(getUnlinkedScanPlayers(reviewScannedPlayers(rows, { 0: null })), expected);
});

test("coloca cada nombre y sus goles juntos en una fila disponible o nueva", () => {
  const roster = [
    { idTemp: "matched", playerId: 4 },
    { idTemp: "goals", playerId: "", goals: 2 },
    { idTemp: "open", playerId: "", goals: 0 },
  ];
  const result = placeScannedPlayerDrafts(roster, [{ name: "Raúl Contre", goals: 1 }, { name: "Hugo Ramón", goals: 3 }], "l");
  assert.deepEqual(result.drafts, { open: "Raúl Contre", "l-scan-name-1": "Hugo Ramón" });
  assert.deepEqual(result.roster.slice(0, 2), roster.slice(0, 2));
  assert.equal(roster[2].goals, 0);
  assert.equal(result.roster[2].goals, 1);
  assert.equal(result.roster[3].playerId, "");
  assert.equal(result.roster[3].goals, 3);
});

test("coloca solo los goles restantes en la última fila vacía después de copiar los jugadores", () => {
  const roster = [
    { idTemp: "l-linked", playerId: 7, goals: 1 },
    { idTemp: "l-first", playerId: "", goals: 0 },
    { idTemp: "l-second", playerId: "", goals: 0 },
    { idTemp: "l-last", playerId: "", goals: 0, isStarter: false },
  ];
  const { roster: withNames, drafts } = placeScannedPlayerDrafts(roster, [{ name: "Raúl Contre", goals: 2 }], "l");
  const { localRoster, unassignedGoals } = reconcileRostersToScores(withNames, [], { local: 4, visit: 0 });
  const result = addUnassignedGoalsToRoster(localRoster, unassignedGoals.local, "l-scan", drafts);

  assert.deepEqual(drafts, { "l-first": "Raúl Contre" });
  assert.deepEqual(result.map(slot => slot.goals), [1, 2, 0, 1]);
  assert.equal(result.at(-1).playerId, "");
  assert.equal(withNames.at(-1).goals, 0);
});

test("el desglose cuenta los goles de los jugadores pendientes elegidos para copiar", () => {
  const matched = { side: "local", goals: 1, matched: { id: 7 } };
  const toCopy = getUnlinkedScanPlayers([
    { side: "local", name: "Raúl Contre", goals: 2 },
    { side: "visit", name: "Hugo Ramón", goals: 1 },
  ]);
  const players = [matched, ...toCopy.local];
  const scannedScore = { local: 4, visit: 1 };
  assert.deepEqual(getCedulaScoreDiscrepancies(scannedScore, players), [
    { side: "local", teamScore: 4, playerScore: 3, difference: 1 },
  ]);
  assert.deepEqual(resolveCedulaScores(scannedScore, players, { local: "players" }), { local: 3, visit: 1 });
});

test("agrega una fila al final si las existentes tienen jugador, borradores o estadísticas", () => {
  const roster = [
    { idTemp: "v-linked", playerId: 9, goals: 1 },
    { idTemp: "v-own-goal", playerId: "", goals: 0, ownGoals: 1 },
    { idTemp: "v-draft", playerId: "", goals: 0, isStarter: false },
  ];
  const result = addUnassignedGoalsToRoster(roster, 2, "v-scan", { "v-draft": "N. Gómez" });
  assert.deepEqual(result.slice(0, -1), roster);
  assert.equal(result.at(-1).idTemp, "v-scan-unassigned-goals");
  assert.equal(result.at(-1).playerId, "");
  assert.equal(result.at(-1).goals, 2);
  assert.equal(addUnassignedGoalsToRoster(roster, 0, "v-scan"), roster);
});

test("una búsqueda que reemplaza el nombre seleccionado queda pendiente al guardar", () => {
  const roster = [
    { idTemp: "a", playerId: 4, goals: 2 },
    { idTemp: "b", playerId: "", goals: 1 },
    { idTemp: "c", playerId: 7 },
    { idTemp: "d", playerId: 7 },
  ];
  const players = [
    { id: 4, first_name: "José", last_name: "Sandoval" },
    { id: 7, first_name: "Ángel", last_name: "López", dorsal: 18 },
  ];
  const drafts = { a: "Hugo Ramón", b: "Otro nombre", c: "Angel  Lopez", d: "Ángel López (18)" };
  assert.deepEqual(getUnlinkedRosterDrafts(roster, drafts, players), roster.slice(0, 2));
  assert.equal(roster[0].playerId, 4);
});
