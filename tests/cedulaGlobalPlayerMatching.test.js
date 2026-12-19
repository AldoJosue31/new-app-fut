import assert from "node:assert/strict";
import test from "node:test";
import {
  extractLeadingScanDorsal,
  normalizeScanDorsal,
  normalizeScanName,
  resolveScannedPlayerMatches,
  reviewScannedPlayers,
} from "../src/utils/cedulaScanMatching.js";
import { getCedulaScoreDiscrepancies, resolveCedulaScores } from "../src/utils/cedulaScoreResolution.js";

const registered = (id, name, dorsal) => ({ id, name, dorsal });

test("combina orden invertido, recortes y la variante de apellido en -es", () => {
  const [match] = resolveScannedPlayerMatches(["Hernandes Rodri"], [
    registered(1, "Rodrigo Hernández", 8),
    registered(2, "Rodrigo López", 9),
    registered(3, "José Hernández", 10),
  ]);
  assert.equal(match.matched?.id, 1);
  assert.equal(match.method, "fuzzy-name");
});

test("acepta cualquiera de los nombres con un apellido abreviado aunque falten otras palabras", () => {
  const candidates = [
    { id: 1, first_name: "José Rodrigo", last_name: "Martínez de la Cruz" },
    { id: 2, first_name: "José Manuel", last_name: "Gonzáles López" },
    { id: 3, first_name: "Luis Ángel", last_name: "González" },
  ];
  for (const [name, id] of [
    ["José Mtz.", 1], ["Mtz. Rodri", 1], ["Gzles Manuel", 2], ["Ángel Gzles.", 3],
  ]) {
    const [match] = resolveScannedPlayerMatches([{ name }], candidates);
    assert.equal(match.matched?.id, id, name);
  }
});

test("ofrece alternativas sin asignar nombres compartidos o iniciales", () => {
  const candidates = [registered(1, "Luis Rodrigo Hernández", 8), registered(2, "Rodrigo Hernández Díaz", 9)];
  for (const name of ["Hernandes Rodri", "Rodrigo", "R. Hdz."]) {
    const [match] = resolveScannedPlayerMatches([name], candidates);
    assert.equal(match.matched, null);
    assert.deepEqual(match.reviewCandidates, candidates);
  }
});

test("una lectura distante requiere confirmación y una ilegible no propone jugadores", () => {
  const candidates = [registered(1, "Rodrigo Hernández", 9)];
  const [uncertain, unreadable, repeated] = resolveScannedPlayerMatches(
    ["Rdrgo Hernandz", "texto ilegible", "Hernandez Hernandez"], candidates,
  );
  assert.equal(uncertain.matched, null);
  assert.deepEqual(uncertain.reviewCandidates, candidates);
  assert.deepEqual(unreadable.reviewCandidates, []);
  assert.equal(repeated.matched, null);
});

test("un apellido compartido con un nombre de pila distinto requiere confirmación incluso con dorsal", () => {
  const player = { id: 1, first_name: "Ismael", last_name: "Martínez Vargas", dorsal: 0 };
  for (const name of ["Jorge Mtz", "Mtz Jorge", "Jorge Martínez Vargas", "Samuel Mtz"]) {
    const [match] = resolveScannedPlayerMatches([{ name, dorsal: 0 }], [player]);
    assert.equal(match.matched, null, name);
    assert.deepEqual(match.reviewCandidates, [player], name);
    assert.equal(match.reason, "dorsal-name-conflict", name);
  }
  const flatPlayer = registered(1, "Ismael Martínez Vargas", 0);
  const [flatName] = resolveScannedPlayerMatches(["Jorge Mtz"], [flatPlayer]);
  assert.equal(flatName.matched, null);
  assert.deepEqual(flatName.reviewCandidates, [flatPlayer]);
});

test("ordena las coincidencias parciales según el respaldo del nombre completo", () => {
  const jorge = { id: 1, first_name: "Juan Jorge", last_name: "Martínez de la Cruz", dorsal: 12 };
  const ismael = { id: 2, first_name: "Ismael", last_name: "Martínez Vargas", dorsal: 0 };
  for (const name of ["J. Mtz", "Mtz Jorje"]) {
    const [match] = resolveScannedPlayerMatches([name], [ismael, jorge]);
    assert.equal(match.matched, null, name);
    assert.deepEqual(match.reviewCandidates, [jorge, ismael], name);
  }
  const [exact] = resolveScannedPlayerMatches(["Jorge Mtz"], [ismael, jorge]);
  assert.equal(exact.matched?.id, jorge.id);
});

test("un nombre que coincide con los apellidos registrados requiere confirmación", () => {
  const candidate = { id: 1, first_name: "José", last_name: "Martínez Juan" };
  const [match] = resolveScannedPlayerMatches(["Juan Martínez"], [candidate]);
  assert.equal(match.matched, null);
  assert.deepEqual(match.reviewCandidates, [candidate]);
});

test("ofrece una coincidencia parcial por cualquiera de los nombres o apellidos", () => {
  const player = { id: 1, first_name: "Andrés", last_name: "Ramírez", dorsal: 8 };
  for (const name of ["Andrés García", "Ramírez Pablo", "Pablo Andrés García Soto", "Andrés Pablo Ramírez Soto"]) {
    const [match] = resolveScannedPlayerMatches([{ name }], [player]);
    assert.equal(match.matched, null, name);
    assert.equal(match.reason, "partial-name", name);
    assert.deepEqual(match.reviewCandidates, [player], name);
  }
});

test("permite elegir entre todos los nombres o apellidos compartidos de un plantel", () => {
  const candidates = [
    { id: 1, first_name: "Andrés", last_name: "López" },
    { id: 2, first_name: "Andrés", last_name: "Hernández" },
    { id: 3, first_name: "Mario", last_name: "Ramírez" },
    { id: 4, first_name: "Juan", last_name: "Soto" },
  ];
  const [match] = resolveScannedPlayerMatches(["Andrés Ramírez"], candidates);
  const rows = [{ ...match, side: "local", goals: 2, yellowCards: 1 }];
  const [pending] = reviewScannedPlayers(rows);
  assert.equal(pending.reviewStatus, "pending");
  assert.equal(pending.matched, null);
  assert.deepEqual(new Set(pending.reviewCandidates), new Set(candidates.slice(0, 3)));

  for (const candidate of pending.reviewCandidates) {
    const [accepted] = reviewScannedPlayers(rows, { 0: candidate.id });
    assert.equal(accepted.matched, candidate);
    assert.equal(accepted.reviewStatus, "accepted");
    assert.equal(accepted.goals, 2);
    assert.equal(accepted.yellowCards, 1);
  }
  const [rejected] = reviewScannedPlayers(rows, { 0: null });
  assert.equal(rejected.reviewStatus, "rejected");
  assert.equal(rejected.matched, null);
});

test("no sugiere jugadores por compartir únicamente partículas del apellido", () => {
  const [match] = resolveScannedPlayerMatches(["Raúl de la Fuente"], [
    { id: 1, first_name: "Mario", last_name: "de la Cruz" },
  ]);
  assert.equal(match.matched, null);
  assert.deepEqual(match.reviewCandidates, []);
});

test("solo aplica goles y tarjetas a una sugerencia confirmada y permite deshacer", () => {
  const candidates = [registered(1, "Rodrigo Hernández", 9), registered(2, "José Hernández", 3)];
  const [match] = resolveScannedPlayerMatches(["Hernández"], candidates);
  const rows = [{ ...match, side: "local", goals: 2, yellowCards: 1, ownGoals: 1 }];
  const scores = { local: 2, visit: 1 };
  for (const [decision, status] of [[undefined, "pending"], [2, "accepted"], [null, "rejected"], [33, "pending"]]) {
    const reviewed = reviewScannedPlayers(rows, { 0: decision });
    assert.equal(reviewed[0].reviewStatus, status);
    assert.equal(reviewed[0].matched?.id, decision === 2 ? 2 : undefined);
    const resolved = resolveCedulaScores(scores, reviewed, { local: "players", visit: "players" });
    assert.deepEqual(resolved, decision === 2 ? scores : { local: 0, visit: 0 });
    if (decision === 2) {
      assert.equal(reviewed[0].yellowCards, 1);
      assert.deepEqual(getCedulaScoreDiscrepancies(scores, reviewed), []);
    }
  }
  assert.equal(rows[0].matched, null);
});

test("una sugerencia no puede duplicar a un jugador ya asignado en el mismo equipo", () => {
  const candidates = [registered(1, "Luis Hernández", 7), registered(2, "Juan Hernández", 10)];
  const rows = resolveScannedPlayerMatches(["Hernández", "Juan", "Luis Hernández"], candidates)
    .map(match => ({ ...match, side: "local" }));
  const pending = reviewScannedPlayers(rows, {});
  assert.deepEqual(pending[0].reviewCandidates, [candidates[1]]);
  const reviewed = reviewScannedPlayers(rows, { 0: 2, 1: 2 });
  assert.deepEqual(reviewed.map(row => row.matched?.id), [2, undefined, 1]);
  assert.equal(reviewed[1].reviewStatus, "taken");
});

test("normaliza letras confundidas por OCR sin tratarlas como un dorsal pegado", () => {
  assert.equal(normalizeScanName("5antos Perez"), "santos perez");
  assert.equal(normalizeScanName("1van Lopez"), "ivan lopez");
  assert.equal(normalizeScanName("0scar Ruiz"), "oscar ruiz");
  assert.equal(extractLeadingScanDorsal("5antos Perez"), "");
});

test("elimina dorsales separados, con numeral y con prefijos explicitos", () => {
  assert.equal(normalizeScanName("10. Jose Perez"), "jose perez");
  assert.equal(normalizeScanName("10 Jose Perez"), "jose perez");
  assert.equal(normalizeScanName("#10Jose Perez"), "jose perez");
  assert.equal(normalizeScanName("Dorsal 010 - Jose Perez"), "jose perez");
  assert.equal(normalizeScanName("10"), "");
  assert.equal(extractLeadingScanDorsal("#010 Jose Perez"), "10");
  assert.equal(extractLeadingScanDorsal("10"), "10");
  assert.equal(normalizeScanDorsal("#010"), "10");
});

test("una fila exacta desplaza a una aproximada sin reasignarla al siguiente jugador", () => {
  const rows = [
    { key: "fuzzy", name: "Luis Hernandes", goals: 2 },
    { key: "exact", name: "Luis Hernandez", goals: 1 },
  ];
  const candidates = [
    registered(1, "Luis Hernandez", 10),
    registered(2, "Lucas Hernandez", 11),
  ];

  const result = resolveScannedPlayerMatches(rows, candidates);
  assert.equal(result[0].matched, null);
  assert.equal(result[0].reason, "candidate-conflict");
  assert.equal(result[0].suggested.id, 1);
  assert.equal(result[1].matched.id, 1);
  assert.equal(result[1].method, "exact-name");
  assert.equal(result.some(match => match.matched?.id === 2), false);
});

test("el resultado seguro no depende del orden de filas OCR", () => {
  const rows = [
    { key: "fuzzy", name: "Luis Hernandes" },
    { key: "exact", name: "Luis Hernandez" },
  ];
  const candidates = [
    registered(1, "Luis Hernandez", 10),
    registered(2, "Lucas Hernandez", 11),
  ];

  for (const input of [rows, [...rows].reverse()]) {
    const byKey = new Map(resolveScannedPlayerMatches(input, candidates).map(match => [match.row.key, match]));
    assert.equal(byKey.get("exact").matched.id, 1);
    assert.equal(byKey.get("fuzzy").matched, null);
    assert.equal(byKey.get("fuzzy").reason, "candidate-conflict");
  }
});

test("dos filas duplicadas nunca ocupan dos jugadores parecidos", () => {
  const result = resolveScannedPlayerMatches(
    [{ name: "Juan Perez" }, { name: "Juan Perez" }],
    [registered(1, "Juan Perez", 7), registered(2, "Juan Peres", 8)],
  );

  assert.equal(result.filter(match => match.matched?.id === 1).length, 1);
  assert.equal(result.filter(match => match.matched?.id === 2).length, 0);
  assert.equal(result.filter(match => match.reason === "candidate-conflict").length, 1);
});

test("rechaza una coincidencia debil aunque solo exista un candidato", () => {
  const [result] = resolveScannedPlayerMatches(
    [{ name: "Pedro" }],
    [registered(1, "Mario", 9)],
  );

  assert.equal(result.matched, null);
  assert.equal(result.reason, "weak-name");
  assert.ok(result.score > 0.3, "la regresion debe cubrir el margen artificial de un solo candidato");
});

test("no asigna un apellido aislado a un nombre completo aunque sea el unico candidato", () => {
  const [result] = resolveScannedPlayerMatches(
    [{ name: "Hernandez" }],
    [registered(1, "Luis Hernandez", 9)],
  );

  assert.equal(result.matched, null);
  assert.equal(result.reason, "partial-name");
});

test("acepta un error OCR fuerte cuando nombre y apellido siguen siendo inequivocos", () => {
  const [result] = resolveScannedPlayerMatches(
    [{ name: "Jose Manuel Hernandes" }],
    [registered(1, "Jose Manuel Hernandez", 10), registered(2, "Mario Lopez", 11)],
  );

  assert.equal(result.matched.id, 1);
  assert.equal(result.method, "fuzzy-name");
  assert.ok(result.score >= 0.72);
});

test("rechaza nombres casi identicos cuando el margen global es insuficiente", () => {
  const [result] = resolveScannedPlayerMatches(
    [{ name: "Juan Pere" }],
    [registered(1, "Juan Perez", 7), registered(2, "Juan Peres", 8)],
  );

  assert.equal(result.matched, null);
  assert.equal(result.reason, "ambiguous-name");
});

test("no usa un dorsal unico cuando el nombre legible no lo respalda", () => {
  const [result] = resolveScannedPlayerMatches(
    [{ name: "texto ilegible", dorsal: 10 }],
    [registered(1, "Jose Perez", 10), registered(2, "Mario Lopez", 11)],
  );

  assert.equal(result.matched, null);
  assert.equal(result.reason, "dorsal-name-conflict");
  assert.equal(result.dorsal, "10");
});

test("acepta un dorsal cuando acompana una variante ortografica del mismo nombre", () => {
  const [result] = resolveScannedPlayerMatches(
    [{ name: "Jose Peres", dorsal: 10 }],
    [registered(1, "Jose Perez", 10), registered(2, "Mario Lopez", 11)],
  );

  assert.equal(result.matched.id, 1);
  assert.equal(result.method, "dorsal");
});

test("expande abreviaciones comunes de apellidos antes de comparar", () => {
  assert.equal(normalizeScanName("Juan Mtz"), "juan martinez");
  assert.equal(normalizeScanName("Carlos Glez"), "carlos gonzalez");
  assert.equal(normalizeScanName("Ana Hdez"), "ana hernandez");
});

test("resuelve abreviaciones aun cuando apellido y nombre vienen invertidos", () => {
  const [result] = resolveScannedPlayerMatches(
    [{ name: "Mtz Juan" }],
    [registered(1, "Juan Martinez", 10), registered(2, "Juan Gonzalez", 11)],
  );

  assert.equal(result.matched.id, 1);
  assert.equal(result.method, "exact-name");
});

test("rechaza un dorsal coincidente cuando el nombre pertenece a otra persona", () => {
  const [result] = resolveScannedPlayerMatches(
    [{ name: "Eslaba Pablo", dorsal: 10 }],
    [registered(1, "Emiliano Ramirez Betancourt", 10)],
  );

  assert.equal(result.matched, null);
  assert.equal(result.reason, "dorsal-name-conflict");
});

test("extrae el dorsal del nombre y resuelve homonimos", () => {
  const [result] = resolveScannedPlayerMatches(
    [{ name: "#11 Jose Perez" }],
    [registered(1, "Jose Perez", 10), registered(2, "Jose Perez", 11)],
  );

  assert.equal(result.matched.id, 2);
  assert.equal(result.method, "dorsal");
});

test("un dorsal repetido en el plantel no anula una coincidencia exacta unica", () => {
  const [result] = resolveScannedPlayerMatches(
    [{ name: "Mario Lopez", dorsal: 10 }],
    [registered(1, "Jose Perez", 10), registered(2, "Mario Lopez", 10)],
  );

  assert.equal(result.matched.id, 2);
  assert.equal(result.method, "exact-name");
});

test("no aplica un dorsal cuando contradice un nombre exacto diferente", () => {
  const [result] = resolveScannedPlayerMatches(
    [{ name: "Mario Lopez", dorsal: 10 }],
    [registered(1, "Jose Perez", 10), registered(2, "Mario Lopez", 11)],
  );

  assert.equal(result.matched, null);
  assert.equal(result.reason, "dorsal-name-conflict");
});

test("asigna cada candidato una sola vez y conserva la correspondencia de filas", () => {
  const result = resolveScannedPlayerMatches(
    [{ name: "Ana Perez" }, { name: "Maria Lopez" }, { name: "Nombre ilegible" }],
    [registered(1, "Ana Perez", 4), registered(2, "Maria Lopez", 5)],
  );

  assert.deepEqual(result.map(match => match.matched?.id || null), [1, 2, null]);
  assert.equal(new Set(result.filter(match => match.matched).map(match => match.matched.id)).size, 2);
});
