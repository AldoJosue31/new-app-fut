import test from "node:test";
import assert from "node:assert/strict";

import {
  buildPanelSearchCatalog,
  detectPanelContext,
  normalizeSearchText,
  searchPanelCatalog,
} from "../src/lib/search/panelSearch.js";
import { ROLES } from "../src/utils/constants.js";

const sampleData = {
  selectedDivisionId: "1",
  categories: [{ id: "10", name: "Libre Varonil" }],
  divisions: [
    { id: "1", name: "Primera División", categories: { name: "Libre Varonil" } },
    { id: "2", name: "Segunda División", categories: { name: "Libre Varonil" } },
  ],
  tournaments: [
    { id: "100", season: "Apertura 2026", division_id: "1", status: "En Curso" },
    { id: "200", season: "Apertura 2026 B", division_id: "2", status: "En Curso" },
  ],
  jornadas: [
    {
      id: "50",
      name: "Jornada 5",
      status: "En Curso",
      tournament_id: "100",
      start_date: "2026-12-20",
      end_date: "2026-12-22",
    },
    {
      id: "60",
      name: "Jornada 6",
      status: "Pendiente",
      tournament_id: "100",
      start_date: "2026-12-27",
      end_date: "2026-12-29",
    },
  ],
  teams: [
    { id: "11", name: "Juve", division_id: "1" },
    { id: "12", name: "Osos", division_id: "1" },
    { id: "21", name: "Juve Jr", division_id: "2" },
  ],
  matches: [
    {
      id: "501",
      jornada_id: "50",
      team1_id: "11",
      team2_id: "12",
      date: "2026-12-20T10:00:00",
      status: "Programado",
      goals1: null,
      goals2: null,
    },
    {
      id: "502",
      jornada_id: "60",
      team1_id: "12",
      team2_id: "11",
      date: "2026-12-27T12:00:00",
      status: "Finalizado",
      goals1: 2,
      goals2: 1,
    },
  ],
  referees: [{ id: "70", full_name: "Carlos Pérez", phone: "555-1234" }],
  sponsors: [{ id: "80", name: "Agua Pura" }],
  managers: [
    {
      id: "m1",
      full_name: "Ana López",
      email: "ana@liga.mx",
      leagues: [{ id: "L1", name: "Liga Norte" }],
    },
  ],
};

test("normalizeSearchText quita acentos y normaliza espacios", () => {
  assert.equal(normalizeSearchText("  Árbitros   de   División "), "arbitros de division");
});

test("detectPanelContext devuelve placeholder acorde a la vista y pestaña", () => {
  const equiposCtx = detectPanelContext({
    pathname: "/division/1/equipos",
    role: ROLES.MANAGER,
  });
  assert.equal(equiposCtx.view, "equipos");
  assert.equal(equiposCtx.placeholder, "Buscar equipos, filtros o secciones…");

  const jornadasCtx = detectPanelContext({
    pathname: "/division/1/torneos/100/jornadas/50/list",
    role: ROLES.MANAGER,
  });
  assert.equal(jornadasCtx.view, "torneos-jornadas");
  assert.equal(jornadasCtx.jornadaId, "50");
  assert.equal(jornadasCtx.placeholder, "Buscar jornadas, partidos o equipos…");

  const ligaRulesCtx = detectPanelContext({
    pathname: "/liga/rules",
    role: ROLES.MANAGER,
  });
  assert.equal(ligaRulesCtx.view, "liga-rules");
  assert.equal(ligaRulesCtx.placeholder, "Buscar reglas, puntuación o horarios…");

  const configCtx = detectPanelContext({
    pathname: "/configuracion",
    searchParams: { tab: "cuenta" },
    role: ROLES.MANAGER,
  });
  assert.equal(configCtx.view, "configuracion");
  assert.equal(configCtx.placeholder, "Buscar preferencias, cuenta o secciones…");

  const adminCtx = detectPanelContext({
    pathname: "/admin/managers",
    role: ROLES.ADMIN,
  });
  assert.equal(adminCtx.view, "admin-managers");
  assert.equal(adminCtx.placeholder, "Buscar managers, ligas o secciones…");
});

test("búsqueda tolera acentos, alias y abreviaturas como Arbitros, tabla y J5", () => {
  const context = detectPanelContext({
    pathname: "/dashboard",
    role: ROLES.MANAGER,
  });
  const catalog = buildPanelSearchCatalog({ context, role: ROLES.MANAGER, data: sampleData });

  const arbitros = searchPanelCatalog(catalog, "Arbitros", context);
  assert.equal(arbitros[0]?.id, "sec-liga-referees");

  const tabla = searchPanelCatalog(catalog, "tabla", context);
  assert.equal(tabla[0]?.id, "sec-torneos-standings");

  const j5 = searchPanelCatalog(catalog, "J5", context);
  assert.equal(j5[0]?.id, "jor-50");
  assert.equal(j5[0]?.title, "Jornada 5");
});

test("prioriza equipos en Equipos y partidos con contexto en Jornadas al buscar Juve", () => {
  const equiposCtx = detectPanelContext({
    pathname: "/division/1/equipos",
    role: ROLES.MANAGER,
  });
  const equiposCatalog = buildPanelSearchCatalog({
    context: equiposCtx,
    role: ROLES.MANAGER,
    data: sampleData,
  });
  const equiposResults = searchPanelCatalog(equiposCatalog, "Juve", equiposCtx);
  assert.equal(equiposResults[0]?.kind, "team");
  assert.equal(equiposResults[0]?.title, "Juve");

  const jornadasCtx = detectPanelContext({
    pathname: "/division/1/torneos/100/jornadas/50/list",
    role: ROLES.MANAGER,
  });
  const jornadasCatalog = buildPanelSearchCatalog({
    context: jornadasCtx,
    role: ROLES.MANAGER,
    data: sampleData,
  });
  const jornadasResults = searchPanelCatalog(jornadasCatalog, "Juve", jornadasCtx);
  assert.equal(jornadasResults[0]?.kind, "match");
  assert.equal(jornadasResults[0]?.matchId, "501");
  assert.equal(jornadasResults[0]?.jornadaId, "50");
  assert.equal(jornadasResults[0]?.title, "Juve vs. Osos");
  assert.match(jornadasResults[0]?.subtitle || "", /Jornada 5/);
  assert.match(jornadasResults[0]?.subtitle || "", /Primera División/);
});

test("secciones y ajustes directos salen arriba", () => {
  const equiposCtx = detectPanelContext({
    pathname: "/division/1/equipos",
    role: ROLES.MANAGER,
  });
  const catalog = buildPanelSearchCatalog({
    context: equiposCtx,
    role: ROLES.MANAGER,
    data: sampleData,
  });

  assert.equal(searchPanelCatalog(catalog, "Torneos", equiposCtx)[0]?.id, "sec-torneos-definir");
  assert.equal(searchPanelCatalog(catalog, "Configuración", equiposCtx)[0]?.id, "sec-configuracion");

  const logoResult = searchPanelCatalog(catalog, "Logo de la liga", equiposCtx)[0];
  assert.equal(logoResult?.id, "set-liga-logo");
  assert.equal(logoResult?.subtitle, "Mi Liga › Configuración");

  const torneosCtx = detectPanelContext({
    pathname: "/division/1/torneos/100/definir",
    role: ROLES.MANAGER,
  });
  const torneosCatalog = buildPanelSearchCatalog({
    context: torneosCtx,
    role: ROLES.MANAGER,
    data: sampleData,
  });
  assert.equal(searchPanelCatalog(torneosCatalog, "Equipos", torneosCtx)[0]?.id, "sec-equipos");
});

test("consultas de partidos pendientes devuelven cruces sin resultado", () => {
  const ctx = detectPanelContext({
    pathname: "/division/1/torneos/100/jornadas/50/list",
    role: ROLES.MANAGER,
  });
  const catalog = buildPanelSearchCatalog({ context: ctx, role: ROLES.MANAGER, data: sampleData });

  const results = searchPanelCatalog(catalog, "sin resultado", ctx);
  assert.equal(results[0]?.id, "match-501");

  const pendingSchedule = searchPanelCatalog(catalog, "pendientes de programar", ctx);
  assert.equal(pendingSchedule[0]?.id, "match-501");
});

test("aisla resultados por rol (delegate, manager y admin)", () => {
  const delegateCtx = detectPanelContext({
    pathname: "/equipos",
    role: ROLES.DELEGATE,
  });
  const delegateCatalog = buildPanelSearchCatalog({
    context: delegateCtx,
    role: ROLES.DELEGATE,
    data: {
      divisions: [{ id: "1", name: "Primera División" }],
      teams: [{ id: "11", name: "Juve", division: { id: "1", name: "Primera División" } }],
      managers: sampleData.managers,
    },
  });
  const delegateIds = new Set(delegateCatalog.map((item) => item.id));
  assert.ok(delegateIds.has("sec-my-teams"));
  assert.ok(delegateIds.has("sec-cuenta"));
  assert.ok(!delegateIds.has("sec-managers"));
  assert.ok(!delegateIds.has("sec-liga-general"));
  assert.ok(!delegateIds.has("mgr-m1"));

  const managerCtx = detectPanelContext({
    pathname: "/dashboard",
    role: ROLES.MANAGER,
  });
  const managerCatalog = buildPanelSearchCatalog({
    context: managerCtx,
    role: ROLES.MANAGER,
    data: sampleData,
  });
  assert.ok(!managerCatalog.some((item) => item.id === "sec-managers" || item.kind === "manager"));

  const adminCtx = detectPanelContext({
    pathname: "/admin/managers",
    role: ROLES.ADMIN,
  });
  const adminCatalog = buildPanelSearchCatalog({
    context: adminCtx,
    role: ROLES.ADMIN,
    data: sampleData,
  });
  assert.ok(adminCatalog.some((item) => item.id === "sec-managers"));
  const ana = searchPanelCatalog(adminCatalog, "Liga Norte", adminCtx);
  assert.equal(ana[0]?.id, "mgr-m1");
});
