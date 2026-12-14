import assert from "node:assert/strict";
import test from "node:test";
import { reviewScannedPlayers } from "../src/utils/cedulaScanMatching.js";
import { reconcileRostersToScores } from "../src/utils/cedulaScoreResolution.js";
import {
  addUnassignedGoalsToRoster,
  getUnlinkedRosterDrafts,
  getUnlinkedScanNames,
  placeScannedNameDrafts,
} from "../src/utils/resultRosterDrafts.js";

test("copia la lectura original de las filas sin jugador solo al equipo detectado", () => {
  assert.deepEqual(getUnlinkedScanNames([
    { side: "local", name: "Mejor lectura", observedName: " Raúl   Contre " },
    { side: "local", name: "Luis Pérez", matched: { id: 5 } },
    { side: "local", name: "Luis Peres", matchReason: "candidate-conflict" },
    { side: "visit", name: "N. Gómez", reviewStatus: "rejected" },
    { side: "visit", name: "15" },
    { side: null, name: "Mario López" },
  ]), { local: ["Raúl Contre"], visit: ["N. Gómez"] });
});

test("una confirmación manual quita del conteo el nombre y la sugerencia ocupada, sin tocar al otro equipo", () => {
  const candidate = { id: 5 };
  const rows = [
    { side: "local", name: "Luis", reviewCandidates: [candidate] },
    { side: "local", name: "Luís Pé", reviewCandidates: [candidate] },
    { side: "visit", name: "N. Gómez" },
  ];
  const expected = { local: ["Luis", "Luís Pé"], visit: ["N. Gómez"] };
  assert.deepEqual(getUnlinkedScanNames(reviewScannedPlayers(rows)), expected);
  assert.deepEqual(getUnlinkedScanNames(reviewScannedPlayers(rows, { 0: 5 })), {
    local: [],
    visit: ["N. Gómez"],
  });
  assert.deepEqual(getUnlinkedScanNames(reviewScannedPlayers(rows, { 0: null })), expected);
});

test("coloca los nombres en filas sin estadísticas y agrega filas cuando faltan espacios", () => {
  const roster = [
    { idTemp: "matched", playerId: 4 },
    { idTemp: "goals", playerId: "", goals: 2 },
    { idTemp: "open", playerId: "", goals: 0 },
  ];
  const result = placeScannedNameDrafts(roster, ["Raúl Contre", "Hugo Ramón"], "l");
  assert.deepEqual(result.drafts, { open: "Raúl Contre", "l-scan-name-1": "Hugo Ramón" });
  assert.deepEqual(result.roster.slice(0, 3), roster);
  assert.equal(result.roster[3].playerId, "");
  assert.equal(result.roster[3].goals, 0);
});

test("coloca los goles sin jugador en la última fila vacía después de copiar los nombres", () => {
  const roster = [
    { idTemp: "l-linked", playerId: 7, goals: 1 },
    { idTemp: "l-first", playerId: "", goals: 0 },
    { idTemp: "l-second", playerId: "", goals: 0 },
    { idTemp: "l-last", playerId: "", goals: 0, isStarter: false },
  ];
  const { localRoster, unassignedGoals } = reconcileRostersToScores(roster, [], { local: 4, visit: 0 });
  const { roster: withNames, drafts } = placeScannedNameDrafts(localRoster, ["Raúl Contre"], "l");
  const result = addUnassignedGoalsToRoster(withNames, unassignedGoals.local, "l-scan", drafts);

  assert.deepEqual(drafts, { "l-first": "Raúl Contre" });
  assert.deepEqual(result.map(slot => slot.goals), [1, 0, 0, 3]);
  assert.equal(result.at(-1).playerId, "");
  assert.equal(withNames.at(-1).goals, 0);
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
