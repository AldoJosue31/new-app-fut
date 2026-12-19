import { expect, test } from "@playwright/test";
import {
  createRecoveryTestSession,
  recoveryTestProfile,
  recoveryTestUser,
} from "./fixtures/password-recovery-session.mjs";

test.skip(process.env.E2E_PASSWORD_RECOVERY !== "1", "Use playwright.tournament-views.config.js");

const division = { id: 94, name: "Primera", league_id: 7 };
const league = { id: 7, name: "Liga de prueba", owner_id: recoveryTestUser.id };
const teams = [{ id: 17, name: "Halcones" }, { id: 18, name: "Leones" }];
const jornadas = [456, 457].map((id, index) => ({
  id,
  tournament_id: 123,
  name: `Jornada ${index + 1}`,
  status: index === 0 ? "Confirmada" : "Pendiente",
  start_date: index === 0 ? "2026-10-26" : "2026-11-02",
  end_date: index === 0 ? "2026-11-01" : "2026-11-08",
}));
const matches = jornadas.map((jornada, index) => ({
  id: 91 + index,
  jornada_id: jornada.id,
  team1_id: 17,
  team2_id: 18,
  date: `${jornada.start_date}T10:00:00`,
  status: "Programado",
  jornadas: jornada,
}));
const tournament = {
  id: 123,
  division_id: 94,
  division,
  season: "Apertura de prueba",
  status: "Activo",
  start_date: jornadas[0].start_date,
  config: { participatingIds: [17, 18], jornadaDurationDays: 7, vueltas: "1" },
  jornadas,
};
const roundPath = (jornadaId, view) =>
  `/division/94/torneos/123/jornadas/${jornadaId}/${view}`;

test.beforeEach(async ({ page, context, baseURL }) => {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.VITE_APP_SUPABASE_URL) {
    process.loadEnvFile(".env");
  }
  const session = createRecoveryTestSession();
  const projectRef = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_APP_SUPABASE_URL)
    .hostname.split(".")[0];
  await context.addCookies([{
    name: `sb-${projectRef}-auth-token`,
    value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`,
    url: baseURL,
    sameSite: "Lax",
    expires: session.expires_at,
  }]);
  await page.addInitScript((selectedDivision) => {
    window.localStorage.setItem("division-storage", JSON.stringify({
      state: { selectedDivision }, version: 0,
    }));
  }, division);
  await page.routeWebSocket("**/realtime/v1/**", (socket) => socket.close());
  await page.route("**/auth/v1/**", (route) => route.fulfill({
    status: new URL(route.request().url()).pathname === "/auth/v1/user" ? 200 : 400,
    json: recoveryTestUser,
  }));
  await page.route("**/rest/v1/**", (route) => {
    const request = route.request();
    if (request.method() !== "GET") {
      return route.fulfill({ status: 400, json: { message: "Unexpected test mutation" } });
    }
    const url = new URL(request.url());
    const table = url.pathname.split("/").at(-1);
    const object = request.headers().accept?.includes("application/vnd.pgrst.object+json");
    const data = {
      profiles: recoveryTestProfile,
      leagues: object ? league : [league],
      divisions: [division],
      teams,
      jornadas,
      matches,
      tournaments: url.searchParams.has("id") && url.searchParams.get("id").startsWith("neq.")
        ? [] : object ? tournament : [tournament],
    };
    return route.fulfill({ json: data[table] || [] });
  });
  await page.route("**/api/divisions/94/workspace", (route) => route.fulfill({
    json: { division, league, activeTournament: tournament, teams, matches, standings: [] },
  }));
});

const expectMode = async (page, view) => {
  await expect(page.getByTitle("Vista de Lista", { exact: true }))
    .toHaveAttribute("aria-pressed", String(view === "list"));
  await expect(page.getByTitle("Vista de Grilla Semanal", { exact: true }))
    .toHaveAttribute("aria-pressed", String(view === "grid"));
};

const definitionPath = "/division/94/torneos/123/definir";

test("resalta y selecciona divisiones del sidebar compacto al mantener pulsado el ratón", async ({ page }, testInfo) => {
  test.skip(testInfo.project.use.hasTouch, "El sidebar compacto se muestra en pantallas de escritorio");
  await page.setViewportSize({ width: 1280, height: 650 });
  await page.addInitScript(() => window.localStorage.setItem("theme", "light"));
  await page.route("**/rest/v1/divisions?**", (route) => route.fulfill({
    json: [division, { ...division, id: 95, name: "Segunda" }, { ...division, id: 96, name: "Tercera" }],
  }));

  await page.goto("/dashboard");
  const sidebar = page.locator("#app-sidebar");
  const trigger = sidebar.getByRole("button", { name: /^Cambiar división/ });
  const menu = page.getByRole("menu", { name: "Divisiones" });
  const option = (name) => menu.getByRole("menuitemradio", { name, exact: true });

  await trigger.click();
  await expect(menu).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(option("Primera")).toHaveAttribute("aria-checked", "true");
  await expect(option("Primera")).toBeFocused();
  await page.keyboard.press("End");
  await expect(option("Tercera")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await option("Tercera").click();
  await expect(trigger).toHaveAccessibleName("Cambiar división (Tercera)");
  await expect(trigger).toBeEnabled();
  await expect(menu).toBeHidden();

  await page.locator('label[for="theme-switch"]').click();
  await trigger.hover();
  await page.mouse.down({ button: "left" });
  await expect(menu).toHaveCSS("background-color", "rgb(16, 25, 29)");
  await expect(option("Tercera")).toHaveAttribute("aria-checked", "true");
  await option("Segunda").hover();
  await expect(option("Segunda")).toHaveCSS("background-color", "rgb(19, 31, 36)");
  await page.mouse.up({ button: "left" });
  await expect(trigger).toHaveAccessibleName("Cambiar división (Segunda)");
  await expect(trigger).toBeEnabled();
  await expect(menu).toBeHidden();

  await trigger.hover();
  await page.mouse.down({ button: "right" });
  await expect(menu).toBeVisible();
  await option("Primera").hover();
  await expect(option("Primera")).toHaveCSS("background-color", "rgb(19, 31, 36)");
  await option("Tercera").hover();
  await expect(option("Tercera")).toHaveCSS("background-color", "rgb(19, 31, 36)");
  await expect(option("Primera")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(option("Segunda")).toHaveAttribute("aria-checked", "true");
  await page.mouse.move(900, 320);
  await expect(option("Tercera")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await option("Tercera").hover();
  await page.mouse.up({ button: "right" });
  await expect(trigger).toHaveAccessibleName("Cambiar división (Tercera)");
  await expect(trigger).toBeEnabled();
  await expect(menu).toBeHidden();

  await trigger.hover();
  await page.mouse.down({ button: "left" });
  await expect(menu).toBeVisible();
  await page.mouse.move(900, 320);
  await page.mouse.up({ button: "left" });
  await expect(menu).toBeHidden();
  await expect(trigger).toHaveAccessibleName("Cambiar división (Tercera)");

  await trigger.click();
  await expect(menu).toBeVisible();
  await trigger.click();
  await expect(menu).toBeHidden();

  await trigger.click();
  await page.getByRole("button", { name: "Abrir menú", exact: true }).click();
  await expect(menu).toBeHidden();
  await expect(sidebar.getByRole("combobox", { name: "División actual" })).toHaveValue("96");
});

test("gestiona los equipos del torneo por arrastre y conserva las reglas de inscripción", async ({ page }, testInfo) => {
  const players = Array.from({ length: 7 }, (_, index) => ({ id: 100 + index }));
  const setupTeams = [
    { id: 17, name: "Halcones", logo_url: "/logo_gen.png", color: "#306ca4", status: "Activo", players },
    { id: 18, name: "Leones", color: "#9c6524", status: "Activo", players },
    { id: 19, name: "Atlético del Valle", logo_url: "/missing-team-crest.png", color: "#257944", status: "Inactivo", players },
    { id: 20, name: "Deportivo Norte", color: "#aa3737", status: "Suspendido", players },
    { id: 21, name: "Real San Miguel", color: "#5953a2", status: "Activo", players: [] },
    ...Array.from({ length: 5 }, (_, index) => ({
      id: 22 + index,
      name: `Club del Parque ${index + 1}`,
      status: "Inactivo",
      players: players.slice(0, index + 1),
    })),
  ];
  const setupLeague = { ...league, default_config: { maxTeams: 2, minPlayersToRegister: 7 } };
  await page.emulateMedia({ colorScheme: testInfo.project.use.hasTouch ? "dark" : "light" });
  await page.route("**/missing-team-crest.png", (route) => route.fulfill({ status: 404 }));
  await page.route("**/api/divisions/94/workspace", (route) => route.fulfill({
    json: { division, league: setupLeague, activeTournament: null, teams: setupTeams, matches: [], standings: [] },
  }));

  await page.goto("/division/94/torneos/definir");
  const roster = page.getByRole("list", { name: "Equipos participantes" });
  await expect(roster.getByRole("listitem")).toHaveCount(2);
  await expect(roster.getByText("Atlético del Valle")).toHaveCount(0);
  await expect(roster.locator("img")).toHaveAttribute("src", "/logo_gen.png");
  await expect.poll(() => roster.locator("img").evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(roster.getByRole("listitem").filter({ hasText: "Leones" }).locator("svg")).toBeVisible();

  const manage = page.getByRole("button", { name: "Gestionar equipos" });
  await manage.click();
  const dialog = page.getByRole("dialog", { name: "Gestionar equipos" });
  const participating = dialog.getByRole("region", { name: "Participantes", exact: true });
  const excluded = dialog.getByRole("region", { name: "No participantes", exact: true });
  const apply = dialog.getByRole("button", { name: "Aplicar cambios" });
  await expect(dialog.getByRole("button", { name: "Cerrar ventana" })).toBeFocused();
  const dialogBounds = await dialog.boundingBox();
  expect(dialogBounds.height).toBeGreaterThanOrEqual(page.viewportSize().height - 32);
  await expect(apply).toBeDisabled();
  await participating.getByRole("button", { name: "Quitar a Leones" }).click();
  await expect(dialog.getByText("1 cambio pendiente")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toBeHidden();
  await expect(roster.getByRole("listitem")).toHaveCount(2);
  await expect(roster.getByText("Leones", { exact: true })).toBeVisible();
  await manage.click();
  await expect(apply).toBeDisabled();
  await expect(excluded.getByRole("button", { name: "Agregar a Atlético del Valle" })).toBeDisabled();
  await expect(excluded.getByText("Cupo lleno")).toBeVisible();
  await expect(excluded.getByText("Equipo suspendido")).toBeVisible();
  await expect(excluded.getByText("0 de 7 jugadores requeridos")).toBeVisible();
  await expect(excluded.getByRole("listitem").filter({ hasText: "Atlético del Valle" }).locator("svg text")).toHaveText("ADV");

  const search = excluded.getByRole("searchbox", { name: "Buscar equipos no participantes" });
  const clearSearch = excluded.getByRole("button", { name: "Limpiar búsqueda" });
  await search.fill("ATLETICO");
  await expect(excluded.getByRole("listitem")).toHaveCount(1);
  await expect(excluded.getByText("Atlético del Valle", { exact: true })).toBeVisible();
  await expect(participating.getByRole("listitem")).toHaveCount(2);
  await search.fill("sin coincidencias");
  await expect(excluded.getByText("No se encontraron equipos con ese nombre.")).toBeVisible();
  await clearSearch.click();
  await expect(search).toBeFocused();
  await expect(excluded.getByText("Deportivo Norte", { exact: true })).toBeVisible();

  const touch = testInfo.project.use.hasTouch ? await page.context().newCDPSession(page) : null;
  const dragTeam = async (source, target, destination) => {
    await source.scrollIntoViewIfNeeded();
    const from = await source.boundingBox();
    const to = await target.boundingBox();
    const x = from.x + from.width / 2;
    const y = from.y + from.height / 2;
    const targetX = to.x + to.width / 2;
    const targetY = to.y + to.height / 2;

    if (touch) {
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await expect(destination.getByText("Suelta aquí")).toBeVisible();
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove", touchPoints: [{ x: targetX, y: targetY }],
      });
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(targetX, targetY, { steps: 8 });
      await expect(destination.getByText("Suelta aquí")).toBeVisible();
      await page.mouse.up();
    }
  };

  const participantsHeading = participating.getByRole("heading", { name: "Participantes" });
  const excludedHeading = excluded.getByRole("heading", { name: "No participantes" });
  const leonName = participating.getByText("Leones", { exact: true });
  await dragTeam(leonName, participantsHeading, excluded);
  await expect(participating.getByRole("button", { name: "Quitar a Leones" })).toBeEnabled();
  await expect(excluded.getByText("Suelta aquí")).toBeHidden();
  await dragTeam(leonName, excludedHeading, excluded);
  await expect(excluded.getByRole("button", { name: "Agregar a Leones" })).toBeEnabled();

  if (touch) {
    const scrollArea = excluded.locator(".column-body");
    const name = await excluded.getByText("Leones", { exact: true }).boundingBox();
    const x = name.x + name.width / 2;
    const y = name.y + name.height / 2;
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - 45 }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - 85 }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(() => scrollArea.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await expect(excluded.getByRole("button", { name: "Agregar a Leones" })).toBeEnabled();
  }

  const atleticoCrest = excluded.getByRole("listitem")
    .filter({ hasText: "Atlético del Valle" }).locator("svg:has(text)");
  await dragTeam(atleticoCrest, participantsHeading, participating);
  await expect(participating.getByRole("button", { name: "Quitar a Atlético del Valle" })).toBeEnabled();
  await expect(excluded.getByRole("button", { name: "Agregar a Leones" })).toBeDisabled();

  await participating.getByRole("button", { name: "Quitar a Halcones" }).press("Enter");
  await expect(excluded.getByRole("button", { name: "Agregar a Halcones" })).toBeFocused();
  await expect(excluded.getByRole("button", { name: "Agregar a Deportivo Norte" })).toBeDisabled();
  await expect(excluded.getByRole("button", { name: "Agregar a Real San Miguel" })).toBeDisabled();

  await excluded.getByRole("button", { name: "Agregar a Halcones" }).click();
  await expect(participating.getByRole("listitem")).toHaveCount(2);
  await search.fill("Leones");
  const removeAll = participating.getByRole("button", { name: "Quitar todos" });
  await removeAll.press("Enter");
  await expect(removeAll).toBeDisabled();
  await expect(participantsHeading).toBeFocused();
  await expect(participating.getByText("Agrega equipos para inscribirlos.")).toBeVisible();
  await expect(excluded.getByRole("listitem")).toHaveCount(1);
  await clearSearch.click();
  await expect(excluded.getByRole("button", { name: "Agregar a Halcones" })).toBeEnabled();
  await expect(excluded.getByRole("button", { name: "Agregar a Atlético del Valle" })).toBeEnabled();

  await expect(dialog.getByText("2 cambios pendientes")).toBeVisible();
  await apply.click();
  await expect(dialog).toBeHidden();
  await expect(manage).toBeFocused();
  await expect(roster).toBeHidden();
  await expect(page.getByText("0 equipos participantes · 2 cupos")).toBeVisible();

  await page.reload();
  await expect(page.getByText("0 equipos participantes · 2 cupos")).toBeVisible();
  await manage.click();
  await expect(participating.getByRole("listitem")).toHaveCount(0);
  await expect(excluded.getByRole("button", { name: "Agregar a Halcones" })).toBeEnabled();
  await excluded.getByRole("button", { name: "Agregar a Leones" }).click();
  await expect(apply).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(roster).toBeHidden();

  await manage.click();
  await excluded.getByRole("button", { name: "Agregar a Leones" }).click();
  await apply.click();
  await expect(dialog).toBeHidden();
  await expect(roster.getByRole("listitem")).toHaveCount(1);
  await expect(roster.getByText("Leones", { exact: true })).toBeVisible();

  const views = page.getByRole("tablist", { name: "Vistas del torneo" });
  await views.getByRole("tab", { name: "Jornadas" }).click();
  await expect(manage).toBeHidden();
  await views.getByRole("tab", { name: "Torneo", exact: true }).click();
  await page.reload();
  await manage.click();
  await expect(participating.getByRole("listitem")).toHaveCount(1);
  await expect(participating.getByRole("button", { name: "Quitar a Leones" })).toBeEnabled();
  await expect(excluded.getByRole("button", { name: "Agregar a Halcones" })).toBeEnabled();
  await expect(apply).toBeDisabled();
});

const playoffTournament = {
  ...tournament,
  config: {
    ...tournament.config,
    zonaLiguilla: true,
    clasificados: 2,
    playoffReseed: false,
    playoffTieBreaker: "penalties",
  },
};
const playedMatch = {
  id: 91,
  jornada_id: jornadas[0].id,
  team1_id: 17,
  team2_id: 18,
  status: "Finalizado",
  goals1: 2,
  goals2: 0,
};
const playoffSnapshot = (activeTournament, tournamentMatches) => ({
  status: activeTournament.status,
  start_date: activeTournament.start_date,
  config: activeTournament.config,
  jornadas: activeTournament.jornadas.map((jornada) => ({
    ...jornada,
    matches: tournamentMatches.filter((match) => match.jornada_id === jornada.id),
  })),
});
const isPlayoffVerification = (request) => request.method() === "GET" &&
  new URL(request.url()).searchParams.get("select")?.includes("matches(");

test("abre los cruces sin consultas y recupera una verificación fallida sin perder ajustes", async ({ page }) => {
  let activeTournament = playoffTournament;
  let tournamentMatches = [playedMatch];
  let verifications = 0;
  const createdRounds = [];
  const createdMatches = [];
  const updates = [];
  let finishFirstVerification;
  const firstVerification = new Promise((resolve) => { finishFirstVerification = resolve; });

  await page.route("**/api/divisions/94/workspace", (route) => route.fulfill({
    json: { division, league, activeTournament, teams, matches: tournamentMatches, standings: [] },
  }));
  await page.route("**/rest/v1/**", async (route) => {
    const request = route.request();
    const table = new URL(request.url()).pathname.split("/").at(-1);
    if (table === "tournaments" && isPlayoffVerification(request)) {
      verifications += 1;
      if (verifications === 1) {
        await firstVerification;
        return route.fulfill({ status: 500, json: { code: "57014", message: "Statement timeout" } });
      }
      return route.fulfill({ json: playoffSnapshot(activeTournament, tournamentMatches) });
    }
    if (table === "jornadas" && request.method() === "POST") {
      createdRounds.push(...request.postDataJSON().map((round, index) => ({ ...round, id: 500 + index })));
      return route.fulfill({ status: 201, json: createdRounds });
    }
    if (table === "matches" && request.method() === "POST") {
      createdMatches.push(...request.postDataJSON());
      return route.fulfill({ status: 201, json: createdMatches });
    }
    if (table === "tournaments" && request.method() === "PATCH") {
      const update = request.postDataJSON();
      updates.push(update);
      activeTournament = { ...activeTournament, ...update, jornadas: [...activeTournament.jornadas, ...createdRounds] };
      tournamentMatches = [...tournamentMatches, ...createdMatches.map((match, index) => ({ ...match, id: 600 + index }))];
      return route.fulfill({ status: 204 });
    }
    return route.fallback();
  });

  await page.goto(definitionPath);
  const repeatedReads = [];
  const documentRequests = [];
  page.on("request", (request) => {
    const { pathname, searchParams } = new URL(request.url());
    // The scorers tab loads its own ID-only lookups in the background.
    const isScorerLookup = ["id,division_id", "id,tournament_id", "id,jornada_id"].includes(searchParams.get("select"));
    if (request.method() === "GET" && !isScorerLookup && /\/rest\/v1\/(tournaments|jornadas|matches)$/.test(pathname)) {
      repeatedReads.push(pathname);
    }
    if (request.resourceType() === "document") documentRequests.push(pathname);
  });
  await page.getByRole("button", { name: "Avanzar de fase" }).click();
  await expect(page.getByRole("heading", { name: "Faltan resultados antes de avanzar" })).toBeVisible();
  await page.getByRole("button", { name: "Avanzar de todos modos" }).click();
  const previewTitle = page.getByRole("heading", { name: "Avanzar a Final", exact: true });
  await expect(previewTitle).toBeVisible();
  expect(repeatedReads).toEqual([]);

  const legs = page.locator("label")
    .filter({ has: page.getByText("Final", { exact: true }) })
    .getByRole("combobox");
  await expect(page.getByLabel("Resiembra")).toHaveValue("no");
  await expect(page.getByLabel("Empate global")).toHaveValue("penalties");
  await expect(legs).toBeVisible();
  await legs.selectOption("double");

  try {
    await page.getByRole("button", { name: "Confirmar cruces" }).click();
    await expect(page.getByRole("button", { name: "Verificando resultados..." })).toBeDisabled();
    await expect.poll(() => verifications).toBe(1);
    expect(createdRounds).toEqual([]);
  } finally {
    finishFirstVerification();
  }

  await expect(page.getByRole("alert").filter({ hasText: "No se pudieron verificar los resultados" })).toBeVisible();
  await expect(previewTitle).toBeVisible();
  await expect(legs).toHaveValue("double");
  expect(createdRounds).toEqual([]);
  await page.getByRole("button", { name: "Reintentar verificación" }).click();
  await expect(previewTitle).toBeHidden();
  expect(verifications).toBe(2);
  expect(documentRequests).toEqual([]);
  expect(createdRounds.map(({ name }) => name)).toEqual(["Final (ida)", "Final (vuelta)"]);
  expect(createdMatches.map(({ jornada_id, team1_id, team2_id }) =>
    [jornada_id, team1_id, team2_id])).toEqual([[500, 17, 18], [501, 18, 17]]);
  expect(updates).toHaveLength(1);
  expect(updates[0].config).toMatchObject({
    playoffReseed: false,
    playoffTieBreaker: "penalties",
    playoffLegsFinal: "double",
    playoffState: { currentPhaseKey: "final" },
  });
  await expect(page.getByRole("button", { name: "Avanzar de fase" })).toBeDisabled();
});

test("pide revisar los cruces si cambiaron los resultados antes de confirmar", async ({ page }) => {
  const activeTournament = { ...playoffTournament, jornadas: [jornadas[0]] };
  const changedMatch = { ...playedMatch, goals1: 0, goals2: 2 };
  const mutations = [];
  await page.route("**/api/divisions/94/workspace", (route) => route.fulfill({
    json: { division, league, activeTournament, teams, matches: [playedMatch], standings: [] },
  }));
  await page.route("**/rest/v1/**", (route) => {
    const request = route.request();
    if (isPlayoffVerification(request)) {
      return route.fulfill({ json: playoffSnapshot(activeTournament, [changedMatch]) });
    }
    if (request.method() !== "GET") mutations.push(request.method());
    return route.fallback();
  });

  await page.goto(definitionPath);
  const topSeed = page.locator('[draggable="true"]').filter({ hasText: "#1" });
  await page.getByRole("button", { name: "Avanzar de fase" }).click();
  await expect(topSeed).toContainText("Halcones");
  await page.getByRole("button", { name: "Confirmar cruces" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Revisa los cruces actualizados" })).toBeVisible();
  await expect(topSeed).toContainText("Leones");
  await expect(page.getByRole("button", { name: "Confirmar cruces" })).toBeEnabled();
  expect(mutations).toEqual([]);
});

test("Editar reutiliza los partidos cargados y conserva el borrador de la jornada", async ({ page, isMobile }) => {
  await page.goto(roundPath(457, "list"));
  if (isMobile) await page.getByRole("button", { name: "Mostrar controles" }).click();

  const weekStart = page.getByLabel("Inicio de semana");
  await weekStart.fill("2026-11-04");
  const originalInput = await weekStart.elementHandle();
  let repeatedReads = 0;
  await page.route("**/rest/v1/matches?**", (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("jornadas.tournament_id") !== "eq.123") return route.fallback();

    repeatedReads += 1;
    return route.fulfill({ status: 503, json: { message: "Consulta duplicada" } });
  });

  await page.getByRole("button", { name: "Reorganizar partidos futuros" }).click();
  await expect(page.getByRole("heading", { name: "Reorganizar Calendario" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar Cambios" })).toBeVisible();
  expect(repeatedReads).toBe(0);
  expect(await weekStart.evaluate((input, previous) => input === previous, originalInput)).toBe(true);

  await page.getByRole("button", { name: "Cerrar ventana" }).click();
  await expect(weekStart).toHaveValue("2026-11-04");
});

test("un solo escaneo deja roles revisables en tres divisiones tras recargar", async ({ page, isMobile }) => {
  const groups = ["Primera", "Segunda", "Tercera", "Cuarta"].map((name, index) => {
    const groupDivision = { ...division, id: division.id + index, name };
    const groupTournament = { ...tournament, id: tournament.id + index, division: groupDivision, division_id: groupDivision.id };
    const jornada = { ...jornadas[1], id: 500 + index, tournament_id: groupTournament.id, name: "Jornada 5" };
    const groupTeams = [...teams, { id: 19, name: "Águilas" }, { id: 20, name: "Pumas" }]
      .map((team) => ({ ...team, id: team.id + 10 * index, division_id: groupDivision.id }));
    groupTournament.jornadas = [jornada];
    groupTournament.config = { ...tournament.config, participatingIds: groupTeams.map((team) => team.id) };
    const groupMatches = [0, 1].map((pairIndex) => ({
      ...matches[1], id: 600 + index * 2 + pairIndex, jornada_id: jornada.id, jornadas: jornada,
      team1_id: groupTeams[pairIndex * 2].id, team2_id: groupTeams[pairIndex * 2 + 1].id, result_revision: 1,
    }));
    return { division: groupDivision, tournament: groupTournament, jornada, teams: groupTeams, matches: groupMatches };
  });
  const [source, ...destinations] = groups;
  const drafts = new Map();
  let scanRequests = 0;
  let rejectedRequests = 0;
  const scanFor = ({ teams: [local, visitor, pendingLocal, pendingVisitor] }) => ({
    matches: [
      { localTeamId: String(local.id), visitorTeamId: String(visitor.id), date: "2026-11-06", time: "17:00" },
      { localTeamId: String(pendingLocal.id), visitorTeamId: String(pendingVisitor.id), schedulePending: true,
        date: "", time: "", rawSchedule: { pendingLabel: "pendiente" } },
    ],
  });
  await page.addInitScript(() => { window.Worker = undefined; });
  await page.route("**/api/divisions/*/workspace", (route) => {
    const id = Number(new URL(route.request().url()).pathname.split("/").at(-2));
    const group = groups.find(({ division }) => division.id === id);
    return route.fulfill({ json: { division: group.division, activeTournament: group.tournament, league,
      teams: group.teams, matches: group.matches, standings: [] } });
  });
  await page.route("**/functions/v1/procesar-rol-juego", async (route) => {
    const request = route.request();
    const form = await new Response(request.postDataBuffer(), { headers: { "content-type": request.headers()["content-type"] } }).formData();
    const context = JSON.parse(form.get("scanContext"));
    expect(context.reuseTargets.map((target) => target.jornadaId)).toEqual(destinations.map(({ jornada }) => String(jornada.id)));
    if (!rejectedRequests) {
      rejectedRequests += 1;
      return route.fulfill({ status: 422, json: {
        code: "SCAN_NOT_ROLE_DOCUMENT", error: "La imagen seleccionada no parece un rol de juegos.", retryable: false,
      } });
    }
    scanRequests += 1;
    return route.fulfill({ json: { scan: scanFor(source), reusableScans: destinations.map((group) => ({
      jornadaId: String(group.jornada.id), scan: scanFor(group),
    })) } });
  });
  await page.route("**/rest/v1/**", (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    const table = pathname.split("/").at(-1);
    const eq = (key) => Number(searchParams.get(key)?.replace(/^eq\./, ""));
    const group = groups.find(({ tournament, jornada }) =>
      tournament.id === eq("id") || tournament.id === eq("tournament_id") ||
      tournament.id === eq("jornadas.tournament_id") || jornada.id === eq("jornada_id"));
    if (table === "shared_role_scan_drafts") {
      if (request.method() === "POST") {
        const draft = request.postDataJSON();
        drafts.set(Number(draft.destination_jornada_id), draft);
        return route.fulfill({ status: 201 });
      }
      if (request.method() === "DELETE") {
        const id = eq("destination_jornada_id");
        expect(searchParams.get("revision")).toBe(`eq.${drafts.get(id).revision}`);
        drafts.delete(id);
        return route.fulfill({ status: 204 });
      }
      const ids = searchParams.get("destination_jornada_id").slice(4, -1).split(",").map(Number);
      return route.fulfill({ json: ids.flatMap((id) => drafts.has(id) ? [drafts.get(id)] : []) });
    }
    if (table === "divisions" && searchParams.get("select")?.includes("tournaments(")) {
      return route.fulfill({ json: destinations.map(({ division, tournament }) => ({ ...division, tournaments: [tournament] })) });
    }
    if (table === "divisions") return route.fulfill({ json: groups.map(({ division }) => division) });
    if (table === "teams") return route.fulfill({ json: groups.flatMap(({ teams }) => teams) });
    if (table === "save_match_result_atomic") {
      const body = request.postDataJSON();
      const match = groups.flatMap((item) => item.matches).find((item) => item.id === body.p_match_id);
      Object.assign(match, body.p_updates, { result_revision: match.result_revision + 1 });
      return route.fulfill({ json: { match } });
    }
    if (table === "tournaments" && group && request.method() === "PATCH") {
      Object.assign(group.tournament, request.postDataJSON());
      return route.fulfill({ status: 204 });
    }
    if (table === "tournaments" && group) return route.fulfill({ json: group.tournament });
    if (table === "jornadas" && group) return route.fulfill({ json: [group.jornada] });
    if (table === "matches") return route.fulfill({ json: group?.matches || [] });
    return route.fallback();
  });

  const openEditor = async ({ division, tournament, jornada }) => {
    await page.goto(`/division/${division.id}/torneos/${tournament.id}/jornadas/${jornada.id}/list`);
    if (isMobile) await page.getByRole("button", { name: "Mostrar controles" }).click();
    await page.getByRole("button", { name: "Reorganizar partidos futuros" }).click();
  };
  const applyAndSave = async () => {
    await page.getByRole("button", { name: "Aplicar y bloquear jornada" }).click();
    await page.getByRole("button", { name: "Guardar Cambios" }).click();
    await expect(page.getByRole("heading", { name: "Reorganizar Calendario" })).toBeHidden();
  };
  await openEditor(source);
  await page.getByRole("button", { name: "Escanear rol de juego de Jornada 5" }).click();
  const image = await page.evaluate(() => document.createElement("canvas").toDataURL("image/png").split(",")[1]);
  await page.locator('input[type="file"]:not([capture])').setInputFiles({
    name: "imagen-ajena.png", mimeType: "image/png", buffer: Buffer.from(image, "base64"),
  });
  await page.getByRole("button", { name: "Escanear rol", exact: true }).click();
  await expect(page.getByText("La imagen seleccionada no parece un rol de juegos.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Imagen no válida" })).toBeDisabled();
  await expect(page.getByRole("heading", { name: /Revisar cruces/ })).toBeHidden();
  await page.getByRole("heading", { name: "Vista previa", exact: true }).click();
  await page.keyboard.press("Enter");
  expect(rejectedRequests).toBe(1);
  expect(scanRequests).toBe(0);
  await page.getByRole("button", { name: "Cambiar imagen" }).click();
  await page.locator('input[type="file"]:not([capture])').setInputFiles({
    name: "rol.png", mimeType: "image/png", buffer: Buffer.from(image, "base64"),
  });
  const scanButton = page.getByRole("button", { name: "Escanear rol", exact: true });
  await expect(scanButton).toBeEnabled();
  await expect(scanButton).toHaveAttribute("aria-keyshortcuts", "Enter");
  if (isMobile) {
    await scanButton.click();
  } else {
    await page.getByRole("heading", { name: "Vista previa", exact: true }).click();
    await page.keyboard.press("Enter");
  }
  const rolePreview = page.getByRole("button", { name: /Vista ampliable del rol de juegos/ });
  await expect(rolePreview).toBeVisible();
  await expect(page.getByLabel("Guardar fechas y horas detectadas")).toBeChecked();
  await expect(page.getByLabel("Dejar pendiente", { exact: true }).first()).not.toBeChecked();
  await expect(page.getByLabel("Dejar pendiente", { exact: true }).last()).toBeChecked();
  if (!isMobile) {
    const previewBounds = await rolePreview.boundingBox();
    const localBounds = await page.getByLabel("Local", { exact: true }).first().boundingBox();
    expect(previewBounds.x + previewBounds.width).toBeLessThan(localBounds.x);
  }
  for (const { division } of destinations) await page.getByRole("checkbox", { name: `${division.name} · Jornada 5` }).check();
  expect(drafts.size).toBe(0);
  await applyAndSave();
  expect(drafts.size).toBe(3);
  expect(source.matches[0].date).toMatch(/^2026-11-06[T ]17:00/);
  expect(source.matches[1]).toMatchObject({ date: null, status: "Pendiente" });
  await page.reload();
  await expect(page.getByText("Por Asignar (1)", { exact: true })).toBeVisible();
  await expect(page.getByText("Se dejará pendiente", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Revertir decisión del partido" }).click();
  await expect(page.getByText("Se dejará pendiente", { exact: true })).toBeHidden();
  await page.reload();
  await expect(page.getByRole("button", { name: "Definir resolución del partido", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Definir resolución del partido", exact: true }).click();
  await page.getByRole("button", { name: "Aplicar Decisión" }).click();
  await expect(page.getByText("Se dejará pendiente", { exact: true })).toBeVisible();

  for (const group of destinations) {
    await openEditor(group);
    await page.getByRole("button", { name: "Revisar rol guardado de Jornada 5" }).click();
    await expect(page.getByLabel("Local", { exact: true }).first()).toHaveValue(String(group.teams[0].id));
    await expect(page.getByLabel("Guardar fechas y horas detectadas")).toBeChecked();
    await expect(page.getByLabel("Dejar pendiente", { exact: true }).last()).toBeChecked();
    await applyAndSave();
    expect(group.matches[0].date).toMatch(/^2026-11-06[T ]17:00/);
    expect(group.matches[1]).toMatchObject({ date: null, status: "Pendiente" });
  }
  expect(drafts.size).toBe(0);
  expect(scanRequests).toBe(1);
  expect(rejectedRequests).toBe(1);
});

test("protege la salida del escaneo de roles y cédulas durante una lectura activa", async ({ page, isMobile }) => {
  let roleRequests = 0;
  let cedulaRequests = 0;
  let roleResponded = false;
  let cedulaResponded = false;
  let releaseRole;
  let releaseCedula;
  const roleGate = new Promise((resolve) => { releaseRole = resolve; });
  const cedulaGate = new Promise((resolve) => { releaseCedula = resolve; });
  await page.addInitScript(() => { window.Worker = undefined; });
  await page.route("**/functions/v1/procesar-rol-juego", async (route) => {
    roleRequests += 1;
    await roleGate;
    await route.fulfill({ json: { scan: { matches: [{ localTeamId: "17", visitorTeamId: "18", date: "2026-11-06", time: "17:00" }] } } });
    roleResponded = true;
  });
  await page.route("**/functions/v1/procesar-cedula", async (route) => {
    cedulaRequests += 1;
    await cedulaGate;
    await route.fulfill({ json: { scan: { localTeam: { name: "Halcones", score: 1 }, visitorTeam: { name: "Leones", score: 0 }, players: [] } } });
    cedulaResponded = true;
  });

  const uploadImage = async () => {
    const image = await page.evaluate(() => document.createElement("canvas").toDataURL("image/png").split(",")[1]);
    await page.locator('input[type="file"]:not([capture])').setInputFiles({
      name: "escaneo.png", mimeType: "image/png", buffer: Buffer.from(image, "base64"),
    });
  };
  const confirmation = page.getByRole("dialog", { name: "¿Salir del escaneo?", exact: true });
  const continueButton = confirmation.getByRole("button", { name: "Continuar escaneando" });
  const exitButton = confirmation.getByRole("button", { name: "Salir del escaneo" });

  try {
    await page.goto(roundPath(457, "list"));
    if (isMobile) await page.getByRole("button", { name: "Mostrar controles" }).click();
    await page.getByRole("button", { name: "Reorganizar partidos futuros" }).click();
    await page.getByRole("button", { name: "Escanear rol de juego de Jornada 2" }).click();
    await uploadImage();
    await page.getByRole("button", { name: "Escanear rol", exact: true }).click();
    await expect.poll(() => roleRequests, { timeout: 20000 }).toBe(1);
    await page.getByRole("button", { name: "Volver al fixture", exact: true }).click();
    await expect(confirmation).toBeVisible();
    await expect(continueButton).toBeFocused();
    await continueButton.click();
    await expect(confirmation).toBeHidden();
    await expect(page.getByRole("heading", { name: "Vista previa", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Cerrar ventana", exact: true }).click();
    await expect(confirmation).toBeVisible();
    await exitButton.click();
    await expect(page.getByRole("heading", { name: "Escanear rol de juegos", exact: true })).toBeHidden();
    releaseRole();
    await expect.poll(() => roleResponded).toBe(true);

    await page.goto(roundPath(456, "list"));
    await page.getByRole("button", { name: "Resultado", exact: true }).click();
    await page.getByRole("button", { name: "Escanear cédula", exact: true }).click();
    await uploadImage();
    await page.getByRole("button", { name: "Escanear cedula", exact: true }).click();
    await expect.poll(() => cedulaRequests, { timeout: 20000 }).toBe(1);
    await page.getByRole("button", { name: "Cerrar ventana", exact: true }).click();
    await expect(confirmation).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(confirmation).toBeHidden();
    await page.getByRole("button", { name: "Volver", exact: true }).click();
    await expect(confirmation).toBeVisible();
    await exitButton.click();
    await expect(page.getByRole("button", { name: "Escanear cédula", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Definir Resultado", exact: true })).toBeVisible();
    releaseCedula();
    await expect.poll(() => cedulaResponded).toBe(true);
    expect(roleRequests).toBe(1);
    expect(cedulaRequests).toBe(1);
  } finally {
    releaseRole();
    releaseCedula();
  }
});

test("Plantilla Reglas guarda el mínimo para inscribir junto con las reglas existentes", async ({ page }) => {
  const rules = { minPlayers: 8, maxPlayers: 22, winPoints: 3 };
  let savedLeague = { ...league, default_config: JSON.stringify(rules) };
  const updates = [];

  await page.route("**/rest/v1/leagues?*", (route) => {
    const request = route.request();
    if (request.method() === "PATCH") {
      const update = request.postDataJSON();
      updates.push(update);
      savedLeague = { ...savedLeague, ...update };
    }
    const single = request.headers().accept?.includes("application/vnd.pgrst.object+json");
    return route.fulfill({ json: single ? savedLeague : [savedLeague] });
  });

  await page.goto("/liga/rules");
  const minimum = page.getByRole("spinbutton", { name: "Min. para Inscribir" });
  const save = page.getByRole("button", { name: "Guardar Cambios" });
  await expect(minimum).toHaveValue("8");
  await expect(save).toBeDisabled();

  await minimum.fill("23");
  await save.click();
  await expect(page.getByText("Ingresa un mínimo de inscripción entero entre 0 y 22.")).toBeVisible();
  expect(updates).toHaveLength(0);

  await minimum.fill("0");
  await save.click();
  await expect(save).toBeDisabled();
  expect(updates).toHaveLength(1);
  expect(updates[0].default_config).toMatchObject({ ...rules, minPlayersToRegister: 0 });

  await page.reload();
  await expect(minimum).toHaveValue("0");

  await page.getByRole("tab", { name: "Configuración" }).click();
  await expect(page).toHaveURL("/liga/general");
  await expect(minimum).toHaveCount(0);
});

test("Liga cambia las cuatro pestañas sin recargar ni volver a pedir sus datos", async ({ page }) => {
  const tabs = page.getByRole("tablist", { name: "Vistas de la liga" });
  const tab = (label) => tabs.getByTitle(label, { exact: true });
  const leagueName = page.getByLabel("Nombre Oficial");
  await page.goto("/liga");
  await expect(leagueName).toHaveValue(league.name);

  const requests = [];
  const recordRequest = (request) => {
    const { pathname } = new URL(request.url());
    if (
      request.resourceType() === "document" ||
      pathname === "/rest/v1/leagues" ||
      (pathname.startsWith("/liga/") && request.headers().rsc === "1")
    ) {
      requests.push(pathname);
    }
  };
  page.on("request", recordRequest);

  for (const [label, path, content] of [
    ["Plantilla Reglas", "/liga/rules", page.getByLabel("Mínimo de Jugadores")],
    ["Divisiones", "/liga/divisions", page.getByText("Estructura de la Liga", { exact: true })],
    ["Árbitros", "/liga/referees", page.getByText("Nuevo Árbitro", { exact: true })],
    ["Configuración", "/liga/general", leagueName],
  ]) {
    await tab(label).click();
    await expect(page).toHaveURL(path);
    await expect(tab(label)).toHaveAttribute("aria-selected", "true");
    await expect(content).toBeVisible();
  }

  await page.goBack();
  await expect(page).toHaveURL("/liga/referees");
  await expect(tab("Árbitros")).toHaveAttribute("aria-selected", "true");
  await page.goForward();
  await expect(page).toHaveURL("/liga/general");
  await expect(leagueName).toHaveValue(league.name);

  await leagueName.fill("Nombre de borrador");
  await tab("Plantilla Reglas").click();
  await expect(page.getByLabel("Mínimo de Jugadores")).toBeVisible();
  await page.goBack();
  await expect(leagueName).toHaveValue("Nombre de borrador");
  await leagueName.fill(league.name);

  expect(requests).toEqual([]);
  page.off("request", recordRequest);

  await page.goBack();
  await page.reload();
  await expect(page).toHaveURL("/liga/referees");
  await expect(tab("Árbitros")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Nuevo Árbitro", { exact: true })).toBeVisible();
});

test("navegar desde el sidebar conserva la vista hasta que llega la siguiente", async ({ page, isMobile }) => {
  test.skip(isMobile, "Usa los enlaces visibles del sidebar de escritorio");

  const expectView = expect.configure({ timeout: 15_000 });
  const content = page.locator(".contentRouters");
  const settingsTitle = content.getByText("Configuración", { exact: true });
  const matchesTitle = content.getByText("Partidos", { exact: true });
  const teamsPath = "/division/94/equipos";
  const sidebarLink = (path) => page.locator(`#app-sidebar a[href="${path}"]`);
  let releaseRoute;
  let requestedRoute = false;
  const pendingRoute = new Promise((resolve) => { releaseRoute = resolve; });

  await page.route((url) => url.pathname === "/partidos", async (route) => {
    if (route.request().headers().rsc === "1") {
      requestedRoute = true;
      await pendingRoute;
    }
    await route.continue();
  });
  await page.goto("/configuracion", { waitUntil: "domcontentloaded" });
  await expectView(settingsTitle).toBeVisible();

  const documentRequests = [];
  page.on("request", (request) => {
    if (request.resourceType() === "document") documentRequests.push(request.url());
  });
  await page.evaluate(() => {
    const navigation = { loadingScreens: 0, framesWithoutView: 0 };
    window.sidebarNavigation = navigation;
    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node instanceof Element && (
            node.matches("[data-loading-screen]") ||
            node.querySelector("[data-loading-screen]")
          )) {
            navigation.loadingScreens += 1;
          }
        }
      }
    }).observe(document.body, { childList: true, subtree: true });

    const checkView = () => {
      if (!document.querySelector(".contentRouters")) navigation.framesWithoutView += 1;
      window.requestAnimationFrame(checkView);
    };
    window.requestAnimationFrame(checkView);
  });

  try {
    await sidebarLink("/partidos").click();
    await expectView.poll(() => requestedRoute).toBe(true);
    await expect(settingsTitle).toBeVisible();
  } finally {
    releaseRoute();
  }
  await expectView(page).toHaveURL("/partidos");
  await expectView(matchesTitle).toBeVisible();

  await sidebarLink(teamsPath).click();
  await expectView(page).toHaveURL(teamsPath);
  await expectView(sidebarLink(teamsPath)).toHaveAttribute("aria-current", "page");
  await expectView(content.getByText("Equipos", { exact: true }).first()).toBeVisible();

  await page.goBack();
  await expectView(page).toHaveURL("/partidos");
  await expectView(matchesTitle).toBeVisible();
  expect(documentRequests).toEqual([]);
  expect(await page.evaluate(() => window.sidebarNavigation))
    .toEqual({ loadingScreens: 0, framesWithoutView: 0 });
});

test("el sidebar móvil llena la pantalla y mantiene el scroll de la página", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Usa el menú móvil y una pantalla más baja que el panel");
  await page.setViewportSize({ width: 390, height: 430 });
  await page.goto("/configuracion");

  const sidebar = page.locator("#app-sidebar");
  const trigger = page.getByRole("button", { name: "Abrir menú" });
  const scrollPage = () => page.evaluate(() => window.scrollY);

  await expect(trigger).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 80));
  await expect.poll(scrollPage).toBe(80);
  await trigger.evaluate((button) => button.click());

  await expect(sidebar).toHaveAttribute("data-open", "true");
  await expect(page.locator("html")).toHaveCSS("overflow-y", "hidden");
  await expect.poll(() => sidebar.evaluate((panel) => {
    const bounds = panel.getBoundingClientRect();
    return Math.max(Math.abs(bounds.top), Math.abs(bounds.bottom - window.visualViewport.height));
  })).toBeLessThanOrEqual(1);

  await page.mouse.move(100, 200);
  await page.mouse.wheel(0, 1000);
  await expect.poll(() => sidebar.evaluate((panel) => panel.scrollTop)).toBeGreaterThan(0);
  await page.mouse.wheel(0, 1000);
  await page.mouse.move(350, 200);
  await page.mouse.wheel(0, 1000);
  expect(await scrollPage()).toBe(80);

  await page.touchscreen.tap(350, 200);
  await expect(sidebar).toBeHidden();
  expect(await scrollPage()).toBe(80);
  await page.mouse.wheel(0, 1000);
  await expect.poll(scrollPage).toBeGreaterThan(80);
});

test("grid sobrevive a recarga, cambio de jornada e historial", async ({ page }) => {
  await page.goto(roundPath(456, "grid"));
  await expectMode(page, "grid");
  await expect(page.getByRole("button", { name: "Exportar rol", exact: true })).toBeVisible();
  await page.reload();
  await expectMode(page, "grid");

  await page.getByRole("button", { name: "Seleccionar jornada", exact: true }).click();
  await page.getByRole("option", { name: /Jornada 2/ }).click();
  await expect(page).toHaveURL(roundPath(457, "grid"));
  await expectMode(page, "grid");
  await page.reload();
  await expectMode(page, "grid");
  await page.goBack();
  await expect(page).toHaveURL(roundPath(456, "grid"));
  await expectMode(page, "grid");
  await page.goForward();
  await expect(page).toHaveURL(roundPath(457, "grid"));
  await expectMode(page, "grid");
});

test("el selector cambia la URL y restaura la vista sin recargar el documento", async ({ page, isMobile }) => {
  await page.goto(roundPath(456, "list"));
  await expectMode(page, "list");
  if (isMobile) {
    await page.getByRole("button", { name: "Mostrar controles", exact: true }).click();
  }
  const documentRequests = [];
  page.on("request", (request) => {
    if (request.resourceType() === "document") documentRequests.push(request.url());
  });
  await page.getByTitle("Vista de Grilla Semanal", { exact: true }).click();
  await expect(page).toHaveURL(roundPath(456, "grid"));
  await expectMode(page, "grid");
  await page.getByTitle("Vista de Lista", { exact: true }).click();
  await expect(page).toHaveURL(roundPath(456, "list"));
  await expectMode(page, "list");
  await page.goBack();
  await expectMode(page, "grid");
  await page.goForward();
  await expectMode(page, "list");
  expect(documentRequests).toEqual([]);
});

test("los enlaces existentes y las vistas invalidas abren list", async ({ page }) => {
  for (const pathname of [
    "/division/94/torneos/123/jornadas/456",
    roundPath(456, "invalid"),
    "/torneos/123/jornadas/456/list",
  ]) {
    await page.goto(pathname);
    await expect(page).toHaveURL(roundPath(456, "list"));
    await expectMode(page, "list");
  }
});

test("list conserva el borrador al alternar vistas, cambiar jornada y recargar", async ({ page, isMobile }) => {
  await page.goto(roundPath(457, "list"));
  const timeInput = page.getByLabel("Hora del partido", { exact: true });
  await timeInput.fill("11:30");
  await expect(timeInput).toHaveValue("11:30");
  if (isMobile) {
    await page.getByRole("button", { name: "Mostrar controles", exact: true }).click();
  }
  await page.getByTitle("Vista de Grilla Semanal", { exact: true }).click();
  await expectMode(page, "grid");
  await page.getByTitle("Vista de Lista", { exact: true }).click();
  await expect(timeInput).toHaveValue("11:30");

  await page.getByRole("button", { name: "Seleccionar jornada", exact: true }).click();
  await page.getByRole("option", { name: /Jornada 1/ }).click();
  await expect(page).toHaveURL(roundPath(456, "list"));
  await expectMode(page, "list");
  await page.getByRole("button", { name: "Seleccionar jornada", exact: true }).click();
  await page.getByRole("option", { name: /Jornada 2/ }).click();
  await expect(page).toHaveURL(roundPath(457, "list"));
  await expect(timeInput).toHaveValue("11:30");
  await page.reload();
  await expectMode(page, "list");
  await expect(timeInput).toHaveValue("11:30");
});

const mockExternalSchedule = async (page, { holdMatches = false } = {}) => {
  const queries = [];
  let release;
  const gate = holdMatches ? new Promise((resolve) => { release = resolve; }) : Promise.resolve();
  const externalDivision = { id: 95, name: "Segunda", league_id: 7 };
  const externalTournament = { id: 124, division_id: 95 };
  const externalJornada = { id: 458, name: "Jornada 1", tournament_id: 124 };
  const externalTeams = [{ id: 51, name: "Tigres" }, { id: 52, name: "Lobos" }];
  await page.route("**/rest/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split("/").at(-1);
    const columns = url.searchParams.get("select");
    let data;
    if (table === "divisions" && columns === "id,name") data = [division, externalDivision];
    if (table === "tournaments" && columns === "id,division_id,status") data = [externalTournament];
    if (table === "jornadas" && columns === "id,name,tournament_id") data = [externalJornada];
    if (table === "teams" && columns === "id,name,logo_url") data = externalTeams;
    if (table === "matches" && url.searchParams.has("gte")) {
      throw new Error("Date filter must be scoped to date");
    }
    if (table === "matches" && columns === "id,date,status,jornada_id,team1_id,team2_id,goals1,goals2") {
      queries.push({ table, filters: url.searchParams.toString() });
      await gate;
      const start = url.searchParams.getAll("date").find((filter) => filter.startsWith("gte."))
        .slice(4, 14);
      data = [{
        id: 93, jornada_id: 458, team1_id: 51, team2_id: 52,
        date: `${start} 12:00:00`, status: "Finalizado", goals1: 2, goals2: 1,
      }];
    } else if (data !== undefined) {
      queries.push({ table, filters: url.searchParams.toString() });
    }
    if (data === undefined) return route.fallback();
    return route.fulfill({ json: data });
  });
  return { queries, release: () => release?.() };
};

test("los externos se reutilizan al reactivar y volver a una jornada reciente", async ({ page }) => {
  const { queries } = await mockExternalSchedule(page);
  await page.goto(roundPath(456, "grid"));
  await expect(page.getByText("Tigres", { exact: true })).toBeVisible();
  expect(queries.map(({ table }) => table)).toEqual(["divisions", "tournaments", "jornadas", "matches", "teams"]);
  const matchQuery = new URLSearchParams(queries[3].filters);
  expect(matchQuery.getAll("date")).toEqual(["gte.2026-10-26 00:00:00", "lte.2026-11-01 23:59:59"]);

  await page.getByRole("button", { name: "Ocultar partidos de otras divisiones", exact: true }).click();
  await expect(page.getByText("Tigres", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Ver partidos de otras divisiones", exact: true }).click();
  await expect(page.getByText("Tigres", { exact: true })).toBeVisible();
  expect(queries).toHaveLength(5);

  await page.getByRole("button", { name: "Seleccionar jornada", exact: true }).click();
  await page.getByRole("option", { name: /Jornada 2/ }).click();
  await expect(page).toHaveURL(roundPath(457, "grid"));
  await expect(page.getByText("Tigres", { exact: true })).toBeVisible();
  expect(queries.map(({ table }) => table)).toEqual(["divisions", "tournaments", "jornadas", "matches", "teams", "matches"]);
  await page.goBack();
  await expect(page).toHaveURL(roundPath(456, "grid"));
  await expect(page.getByText("Tigres", { exact: true })).toBeVisible();
  expect(queries).toHaveLength(6);
});

test("ocultar durante la carga cancela la espera y reactivar muestra los externos", async ({ page }) => {
  const { queries, release } = await mockExternalSchedule(page, { holdMatches: true });
  await page.goto(roundPath(456, "grid"));
  await expect.poll(() => queries.some(({ table }) => table === "matches")).toBe(true);
  await page.getByRole("button", { name: /Ocultar partidos de otras divisiones/ }).click();
  await expect(page.getByText("Tigres", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Ver partidos de otras divisiones", exact: true }).click();
  release();
  await expect(page.getByText("Tigres", { exact: true })).toBeVisible();
  expect(queries.filter(({ table }) => table === "divisions")).toHaveLength(1);
});

test("el marcador conserva ceros, muestra resultados externos y distingue partidos sin resultado", async ({ page }) => {
  await mockExternalSchedule(page);
  await page.route("**/rest/v1/matches**", (route) => {
    const columns = new URL(route.request().url()).searchParams.get("select") || "";
    if (!columns.startsWith("*")) return route.fallback();
    return route.fulfill({ json: matches.map((match, index) => index === 0
      ? { ...match, status: "Finalizado", goals1: 0, goals2: 0 }
      : match) });
  });
  await page.goto(roundPath(456, "grid"));
  await expect(page.getByRole("group", { name: "Goles de Halcones", exact: true })).toHaveText("0");
  await expect(page.getByRole("group", { name: "Goles de Leones", exact: true })).toHaveText("0");
  await expect(page.getByRole("group", { name: "Goles de Tigres", exact: true })).toHaveText("2");
  await expect(page.getByRole("group", { name: "Goles de Lobos", exact: true })).toHaveText("1");
  await page.getByRole("button", { name: "Seleccionar jornada", exact: true }).click();
  await page.getByRole("option", { name: /Jornada 2/ }).click();
  const homeScore = page.getByRole("group", { name: "Goles de Halcones", exact: true });
  const awayScore = page.getByRole("group", { name: "Goles de Leones", exact: true });
  await expect(homeScore).toContainText("Sin resultado");
  await expect(awayScore).toContainText("Sin resultado");
  await expect(homeScore.locator('[aria-hidden="true"]')).toHaveText("—");
  await expect(awayScore.locator('[aria-hidden="true"]')).toHaveText("—");
  await expect(page.getByText("Borrador", { exact: true })).toBeVisible();
});
