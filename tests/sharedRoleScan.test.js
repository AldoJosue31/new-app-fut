import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSharedRoleDraft,
  findSharedRoleJornada,
  hasCompleteSharedRoleRoster,
  isSharedRoleDraftCurrent,
} from "../src/utils/sharedRoleScan.js";

const source = { id: 75, name: "Jornada 5", status: "Pendiente", start_date: "2026-11-02", end_date: "2026-11-08" };
const destination = { ...source, id: 98, name: "Jornada 05" };

test("busca la jornada por su número oficial y evita destinos cerrados o duplicados", () => {
  const rounds = [{ ...source, id: 91, name: "Reposición 5" }, { ...source, id: 99, name: "Jornada 15" }];
  assert.equal(findSharedRoleJornada([...rounds, destination], source), destination);
  assert.equal(findSharedRoleJornada([...rounds, { ...destination, status: "Confirmada" }], source), null);
  assert.equal(findSharedRoleJornada([...rounds, { ...destination, status: "Finalizada" }], source), null);
  assert.equal(findSharedRoleJornada([destination, { ...destination, id: 100 }], source), null);
});

test("guarda un borrador con el plantel destino, descanso y horarios normalizados", () => {
  const teams = [{ id: 21 }, { id: 22 }, { id: 23 }];
  const scan = {
    matches: [{ localTeamId: "21", visitorTeamId: "22", date: "2026-11-07", time: "17:00", rawSchedule: "texto OCR" }],
    byeTeamId: "23",
  };
  const target = { jornadaId: "98", teams, roundStartDate: "2026-11-02", roundEndDate: "2026-11-08" };
  const draft = buildSharedRoleDraft(target, scan, source, "Primera");
  assert.equal(draft.source_jornada_id, 75);
  assert.equal(draft.destination_jornada_id, "98");
  assert.deepEqual(draft.payload.scan, {
    matches: [{ localTeamId: "21", visitorTeamId: "22", date: "2026-11-07", time: "17:00" }],
    byeTeamId: "23",
  });
  assert.equal(hasCompleteSharedRoleRoster(draft.payload.scan, teams), true);
  assert.equal(hasCompleteSharedRoleRoster(draft.payload.scan, [{ id: 21 }, { id: 22 }, { id: 24 }]), false);
  assert.equal(isSharedRoleDraftCurrent(draft, destination, teams), true);
  assert.equal(isSharedRoleDraftCurrent(draft, { ...destination, name: "Jornada 6" }, teams), false);
  assert.equal(buildSharedRoleDraft(target, { ...scan, byeTeamId: "22" }, source, "Primera"), null);
});

test("conserva la indicacion de pendiente al compartir el rol entre divisiones", () => {
  const teams = [{ id: 21 }, { id: 22 }];
  const target = { jornadaId: "98", teams, roundStartDate: "2026-11-02", roundEndDate: "2026-11-08" };
  const scan = { matches: [{ localTeamId: "21", visitorTeamId: "22", schedulePending: true, date: "2026-11-07", time: "17:00" }] };
  const draft = buildSharedRoleDraft(target, scan, source, "Primera");
  assert.deepEqual(draft.payload.scan.matches, [{ localTeamId: "21", visitorTeamId: "22", date: "", time: "", schedulePending: true }]);
});
