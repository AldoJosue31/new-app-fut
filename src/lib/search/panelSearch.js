import { buildSettingsPath, ROUTES, SETTINGS_TABS } from "../navigation/routes.js";
import { buildTeamsPath, parseTeamsPathname, TEAM_DETAIL_VIEWS } from "../navigation/teamRoutes.js";
import {
  buildTournamentPath,
  parseTournamentPathname,
  parseTournamentRoute,
} from "../navigation/tournamentRoutes.js";
import { ROLES } from "../../utils/constants.js";

const VIEW_PLACEHOLDERS = Object.freeze({
  dashboard: "Buscar divisiones, torneos o secciones…",
  equipos: "Buscar equipos, filtros o secciones…",
  "team-detail": "Buscar jugadores, partidos o apartados…",
  "torneos-definir": "Buscar torneos, equipos o reglas…",
  "torneos-jornadas": "Buscar jornadas, partidos o equipos…",
  "torneos-standings": "Buscar equipos, tabla o secciones…",
  "torneos-goleadores": "Buscar goleadores, equipos o secciones…",
  "liga-general": "Buscar logo, colores o ajustes de liga…",
  "liga-rules": "Buscar reglas, puntuación o horarios…",
  "liga-divisions": "Buscar divisiones, categorías o secciones…",
  "liga-referees": "Buscar árbitros o secciones…",
  "liga-sponsors": "Buscar patrocinadores o secciones…",
  configuracion: "Buscar preferencias, cuenta o secciones…",
  partidos: "Buscar partidos, jornadas o secciones…",
  "admin-managers": "Buscar managers, ligas o secciones…",
});

const LIGA_TABS = new Set(["general", "rules", "divisions", "referees", "sponsors"]);
const PENDING_MATCH_STATUSES = new Set(["pendiente", "programado"]);

const VIEW_CONTEXT_WEIGHTS = Object.freeze({
  dashboard: { division: 55, tournament: 45, jornada: 35, team: 20, match: 10 },
  equipos: { team: 65, "view-action": 55, player: 52, division: 20, tournament: 15, match: 10 },
  "team-detail": { player: 70, match: 55, "view-action": 50, team: 30 },
  "torneos-definir": { tournament: 65, team: 45, "view-action": 45, jornada: 30, match: 20 },
  "torneos-jornadas": { jornada: 70, match: 65, team: 30, tournament: 20 },
  "torneos-standings": { team: 65, "view-action": 45, match: 35, tournament: 25 },
  "torneos-goleadores": { scorer: 70, team: 45, tournament: 20 },
  "liga-general": { setting: 40, section: 20 },
  "liga-rules": { setting: 40, section: 20 },
  "liga-divisions": { division: 65, category: 65, setting: 30 },
  "liga-referees": { referee: 70, setting: 30 },
  "liga-sponsors": { sponsor: 70, setting: 30 },
  configuracion: { setting: 70, section: 35 },
  partidos: { match: 70, jornada: 60, team: 30 },
  "admin-managers": { manager: 75, "view-action": 55 },
});

const DEFAULT_SECTION_IDS_BY_VIEW = Object.freeze({
  dashboard: ["sec-equipos", "sec-torneos-jornadas", "sec-torneos-standings", "sec-liga-general"],
  equipos: ["sec-torneos-definir", "sec-torneos-jornadas", "sec-liga-divisions"],
  "team-detail": ["sec-equipos", "sec-cuenta"],
  "torneos-definir": ["sec-torneos-jornadas", "sec-torneos-standings", "sec-equipos"],
  "torneos-jornadas": ["sec-torneos-standings", "sec-torneos-goleadores", "sec-equipos"],
  "torneos-standings": ["sec-torneos-jornadas", "sec-torneos-goleadores", "sec-equipos"],
  "torneos-goleadores": ["sec-torneos-standings", "sec-torneos-jornadas", "sec-equipos"],
  "liga-general": ["sec-liga-rules", "sec-liga-divisions", "sec-liga-referees", "sec-liga-sponsors"],
  "liga-rules": ["sec-liga-general", "sec-liga-divisions", "sec-torneos-definir"],
  "liga-divisions": ["sec-equipos", "sec-liga-general", "sec-liga-rules"],
  "liga-referees": ["sec-liga-general", "sec-liga-sponsors", "sec-torneos-jornadas"],
  "liga-sponsors": ["sec-liga-general", "sec-liga-referees", "sec-torneos-standings"],
  configuracion: ["set-app-auto-jornadas", "set-account-profile", "set-account-google", "set-account-passkeys"],
  partidos: ["sec-torneos-jornadas", "sec-torneos-standings", "sec-equipos"],
  "admin-managers": ["sec-managers", "sec-dashboard", "sec-configuracion"],
});

const normalizeId = (value) =>
  value === undefined || value === null || value === "" ? "" : String(value);

const uniqueStrings = (values = []) => {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    if (!value) continue;
    const text = String(value).trim();
    if (!text) continue;
    const key = normalizeSearchText(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(text);
  }
  return result;
};

const getSearchParam = (searchParams, key) => {
  if (!searchParams) return "";
  if (typeof searchParams.get === "function") return searchParams.get(key) || "";
  if (typeof searchParams === "string") {
    return new URLSearchParams(searchParams).get(key) || "";
  }
  return searchParams[key] || "";
};

const extractJornadaNumber = (name) => {
  const match = String(name || "").match(/\d+/);
  return match ? match[0] : "";
};

const formatMatchDate = (value) => {
  if (!value) return "";
  const raw = String(value);
  return raw.split(/[T ]/, 1)[0] || raw;
};

const getTournamentLabel = (tournament) =>
  tournament?.season || tournament?.name || "Torneo en curso";

const getPlayerFullName = (player) => {
  const full = [player?.first_name, player?.last_name].filter(Boolean).join(" ").trim();
  return full || player?.name || "Jugador";
};

const getScorerName = (scorer) => {
  if (scorer?.full_name) return scorer.full_name;
  if (scorer?.player_name) return scorer.player_name;
  if (scorer?.name) return scorer.name;
  const full = [scorer?.first_name, scorer?.last_name].filter(Boolean).join(" ").trim();
  return full || "Jugador";
};

const getMatchTeams = (match, teamsById) => {
  const team1 = teamsById.get(normalizeId(match?.team1_id));
  const team2 = teamsById.get(normalizeId(match?.team2_id));
  const name1 = match?.team1_name || match?.local_name || team1?.name || "Local";
  const name2 = match?.team2_name || match?.visitante_name || team2?.name || "Visitante";
  return { name1, name2 };
};

const isMatchPendingOrUnscored = (match) => {
  const status = normalizeSearchText(match?.status);
  if (PENDING_MATCH_STATUSES.has(status)) return true;
  if (status === "cancelado") return false;
  return (
    match?.goals1 === null ||
    match?.goals1 === undefined ||
    match?.goals2 === null ||
    match?.goals2 === undefined
  );
};

export function normalizeSearchText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function detectPanelContext({
  pathname = "/",
  searchParams = null,
  role = null,
  searchContext = {},
} = {}) {
  const normalizedPath = String(pathname || "/").split(/[?#]/, 1)[0] || "/";
  const parsedTournamentPath = parseTournamentPathname(normalizedPath);
  const parsedTournament = parsedTournamentPath
    ? parseTournamentRoute(parsedTournamentPath)
    : null;
  const parsedTeamsPath = parseTeamsPathname(normalizedPath);

  const pathLigaSegment = (() => {
    const match = normalizedPath.match(/^\/liga(?:\/([^/]+))?/);
    if (!match) return "";
    try {
      const decoded = match[1] ? decodeURIComponent(match[1]) : "general";
      return LIGA_TABS.has(decoded) ? decoded : "general";
    } catch {
      return "general";
    }
  })();

  const divisionId = normalizeId(
    searchContext.divisionId ||
      parsedTournamentPath?.routeDivisionId ||
      parsedTeamsPath?.routeDivisionId ||
      "",
  );
  const tournamentId = normalizeId(
    searchContext.tournament?.id ||
      searchContext.tournamentId ||
      parsedTournament?.tournamentId ||
      "",
  );
  const tournamentTab =
    searchContext.tournamentTab ||
    parsedTournament?.tab ||
    (parsedTournamentPath ? "definir" : "");
  const jornadaId = normalizeId(
    searchContext.jornadaId || parsedTournament?.jornadaId || "",
  );
  const teamId = normalizeId(
    searchContext.teamId ||
      (parsedTeamsPath?.teamId && parsedTeamsPath.teamId !== "crear"
        ? parsedTeamsPath.teamId
        : ""),
  );
  const ligaTab =
    searchContext.ligaTab ||
    (pathLigaSegment ? pathLigaSegment : "");
  const settingsTab =
    searchContext.settingsTab || getSearchParam(searchParams, "tab") || "";

  let view = searchContext.view || "";
  if (!view) {
    if (normalizedPath.startsWith(ROUTES.ADMIN_MANAGERS)) {
      view = "admin-managers";
    } else if (normalizedPath.startsWith(ROUTES.DASHBOARD)) {
      view = "dashboard";
    } else if (normalizedPath.startsWith(ROUTES.MATCHES)) {
      view = "partidos";
    } else if (normalizedPath.startsWith(ROUTES.CONFIGURATION)) {
      view = "configuracion";
    } else if (pathLigaSegment) {
      view = `liga-${pathLigaSegment}`;
    } else if (parsedTournamentPath) {
      view = `torneos-${tournamentTab || "definir"}`;
    } else if (parsedTeamsPath) {
      view = teamId || role === ROLES.DELEGATE ? "team-detail" : "equipos";
    } else {
      view = "dashboard";
    }
  }

  return {
    view,
    placeholder:
      VIEW_PLACEHOLDERS[view] ||
      (role === ROLES.DELEGATE
        ? VIEW_PLACEHOLDERS["team-detail"]
        : VIEW_PLACEHOLDERS.dashboard),
    divisionId,
    tournamentId,
    tournamentTab,
    jornadaId,
    teamId,
    ligaTab,
    settingsTab,
  };
}

export function buildPanelSearchCatalog({
  context = {},
  role = null,
  data = {},
  searchContext = {},
} = {}) {
  const isDelegate = role === ROLES.DELEGATE;
  const isAdmin = role === ROLES.ADMIN;
  const isManagerOrAdmin = role === ROLES.MANAGER || isAdmin || !isDelegate;

  const catalog = [];
  const seenIds = new Set();

  const pushItem = (item) => {
    if (!item?.id || seenIds.has(item.id)) return;
    seenIds.add(item.id);
    catalog.push({
      badge: "",
      subtitle: "",
      keywords: [],
      primaryAliases: [],
      ...item,
    });
  };

  // Merge context arrays with lazy-loaded data arrays
  const divisionsById = new Map();
  for (const div of [...(data.divisions || []), ...(searchContext.dashboardDivisions || [])]) {
    const id = normalizeId(div?.id);
    if (!id) continue;
    divisionsById.set(id, { ...(divisionsById.get(id) || {}), ...div });
  }
  const divisions = Array.from(divisionsById.values());
  const activeDivisionId = normalizeId(
    context.divisionId || data.selectedDivisionId || divisions[0]?.id || "",
  );
  const activeDivision = divisionsById.get(activeDivisionId) || null;

  const tournamentsById = new Map();
  for (const tournament of data.tournaments || []) {
    const id = normalizeId(tournament?.id);
    if (id) tournamentsById.set(id, tournament);
  }
  if (searchContext.tournament?.id) {
    tournamentsById.set(
      normalizeId(searchContext.tournament.id),
      searchContext.tournament,
    );
  }
  const tournaments = Array.from(tournamentsById.values());

  const activeTournament =
    tournamentsById.get(normalizeId(context.tournamentId)) ||
    tournaments.find((t) => normalizeId(t?.division_id) === activeDivisionId) ||
    null;
  const activeTournamentId = normalizeId(activeTournament?.id || context.tournamentId);

  const jornadasById = new Map();
  for (const jornada of data.jornadas || []) {
    const id = normalizeId(jornada?.id);
    if (id) jornadasById.set(id, jornada);
  }
  const jornadas = Array.from(jornadasById.values());

  const teamsById = new Map();
  for (const team of [...(data.teams || []), ...(searchContext.teams || [])]) {
    const id = normalizeId(team?.id);
    if (!id) continue;
    teamsById.set(id, { ...(teamsById.get(id) || {}), ...team });
  }
  const teams = Array.from(teamsById.values());

  // 1. View-local items (filters, actions, team players/subviews injected by active template)
  if (Array.isArray(searchContext.localItems)) {
    for (const item of searchContext.localItems) {
      pushItem(item);
    }
  }

  // 2. Delegate-only catalog (strictly restricted to their own teams & Mi cuenta)
  if (isDelegate) {
    pushItem({
      id: "sec-my-teams",
      kind: "section",
      title: "Mi equipo",
      subtitle: "Ir a mis equipos asignados",
      badge: "Sección",
      primaryAliases: ["mi equipo", "mis equipos", "equipos", "inicio", "panel"],
      keywords: ["plantilla", "jugadores", "equipo"],
      href: ROUTES.TEAMS,
    });

    pushItem({
      id: "sec-cuenta",
      kind: "setting",
      title: "Mi cuenta",
      subtitle: "Perfil, Google y llaves de acceso",
      badge: "Cuenta",
      primaryAliases: ["mi cuenta", "cuenta", "perfil"],
      keywords: ["google", "llaves de acceso", "passkeys", "correo", "nombre"],
      href: buildSettingsPath(SETTINGS_TABS.ACCOUNT),
    });

    pushItem({
      id: "set-account-profile",
      kind: "setting",
      title: "Perfil y nombre completo",
      subtitle: "Mi cuenta",
      badge: "Cuenta",
      primaryAliases: ["perfil", "nombre"],
      keywords: ["mi cuenta", "correo", "rol"],
      href: buildSettingsPath(SETTINGS_TABS.ACCOUNT),
    });

    pushItem({
      id: "set-account-google",
      kind: "setting",
      title: "Cuenta de Google",
      subtitle: "Mi cuenta › Cuentas vinculadas",
      badge: "Cuenta",
      primaryAliases: ["google", "cuentas vinculadas"],
      keywords: ["vincular", "desvincular", "mi cuenta"],
      href: buildSettingsPath(SETTINGS_TABS.ACCOUNT),
    });

    pushItem({
      id: "set-account-passkeys",
      kind: "setting",
      title: "Llaves de acceso",
      subtitle: "Mi cuenta › Seguridad",
      badge: "Cuenta",
      primaryAliases: ["llaves de acceso", "passkeys", "passkey"],
      keywords: ["huella", "seguridad", "mi cuenta"],
      href: buildSettingsPath(SETTINGS_TABS.ACCOUNT),
    });

    for (const team of teams) {
      const id = normalizeId(team.id);
      const divisionName = team.division?.name || "";
      const teamSubtitle = divisionName ? `Mi equipo · ${divisionName}` : "Mi equipo";
      const baseHref = buildTeamsPath({ teamId: id });
      pushItem({
        id: `team-${id}`,
        kind: "team",
        title: team.name || "Equipo",
        subtitle: teamSubtitle,
        badge: "Equipo",
        teamId: id,
        primaryAliases: [team.name],
        keywords: [divisionName, "plantilla", "mi equipo"],
        href: baseHref,
      });

      pushItem({
        id: `team-${id}-stats`,
        kind: "view-action",
        title: `Estadísticas · ${team.name || "Equipo"}`,
        subtitle: "Mi equipo › Estadísticas",
        badge: "Apartado",
        teamId: id,
        primaryAliases: ["estadisticas"],
        keywords: [team.name, "rendimiento", "resultados"],
        href: buildTeamsPath({ teamId: id, view: TEAM_DETAIL_VIEWS.STATS }),
      });
    }

    const delegatePlayers = [...(searchContext.players || []), ...(data.players || [])];
    for (const player of delegatePlayers) {
      const id = normalizeId(player?.id);
      const teamId = normalizeId(player?.team_id);
      const team = teamsById.get(teamId);
      if (!id || !team) continue;

      const fullName = getPlayerFullName(player);
      const dorsalText =
        player?.dorsal !== null && player?.dorsal !== undefined && player?.dorsal !== ""
          ? `#${player.dorsal}`
          : "";
      const divisionName = team.division?.name || "";
      const subtitleParts = [dorsalText, team.name, divisionName].filter(Boolean);

      pushItem({
        id: `player-${id}`,
        kind: "player",
        playerId: id,
        teamId,
        divisionId: normalizeId(team.division_id || team.division?.id),
        targetView: "",
        title: fullName,
        subtitle: subtitleParts.join(" · ") || "Mi equipo",
        badge: "Jugador",
        primaryAliases: uniqueStrings([
          fullName,
          player?.first_name,
          player?.last_name,
          dorsalText,
          dorsalText ? String(player.dorsal) : "",
        ]),
        keywords: [team.name, divisionName, player?.position || "", "jugador", "plantilla", "estadisticas"],
        href: buildTeamsPath({ teamId }),
        sameModule: context.view === "equipos" || context.view === "team-detail",
      });
    }

    return catalog;
  }

  // 3. Manager & Admin static sections and settings
  const defaultJornadasHref = activeDivisionId
    ? buildTournamentPath({
        divisionId: activeDivisionId,
        tournamentId: activeTournamentId || "",
        tab: "jornadas",
      })
    : ROUTES.MATCHES;

  const tournamentTabHref = (tab, tournamentId = activeTournamentId, divisionId = activeDivisionId) =>
    buildTournamentPath({
      divisionId: divisionId || undefined,
      tournamentId: tournamentId || undefined,
      tab,
    });

  if (isManagerOrAdmin) {
    pushItem({
      id: "sec-dashboard",
      kind: "section",
      title: "Panel",
      subtitle: "Resumen de divisiones y torneos",
      badge: "Sección",
      primaryAliases: ["panel", "inicio", "dashboard", "resumen"],
      keywords: ["principal", "home", "divisiones"],
      href: ROUTES.DASHBOARD,
    });

    pushItem({
      id: "sec-equipos",
      kind: "section",
      title: "Equipos",
      subtitle: activeDivision?.name ? `Gestión de equipos · ${activeDivision.name}` : "Gestión de equipos",
      badge: "Sección",
      primaryAliases: ["equipos", "clubes"],
      keywords: ["plantillas", "delegados", "invitaciones", "crear equipo"],
      href: activeDivisionId ? buildTeamsPath({ divisionId: activeDivisionId }) : ROUTES.TEAMS,
      divisionId: activeDivisionId,
      sameModule: context.view === "equipos" || context.view === "team-detail",
    });

    pushItem({
      id: "sec-torneos-definir",
      kind: "section",
      title: "Torneos",
      subtitle: activeDivision?.name ? `Torneos › Torneo · ${activeDivision.name}` : "Torneos › Torneo",
      badge: "Sección",
      primaryAliases: ["torneos", "torneo", "definir", "reglas del torneo", "participantes"],
      keywords: ["configurar torneo", "fases", "temporada", "campeon"],
      href: tournamentTabHref("definir"),
      divisionId: activeDivisionId,
      tournamentId: activeTournamentId,
      sameModule: context.view.startsWith("torneos-"),
      onSelect:
        context.view.startsWith("torneos-") && searchContext.onSelectTab
          ? () => searchContext.onSelectTab("definir")
          : undefined,
    });

    pushItem({
      id: "sec-torneos-jornadas",
      kind: "section",
      title: "Jornadas",
      subtitle: "Torneos › Jornadas",
      badge: "Sección",
      primaryAliases: ["jornadas", "calendario", "fixture", "rol", "cruces"],
      keywords: ["torneos", "partidos", "programar", "resultados", "sin resultado"],
      href: tournamentTabHref("jornadas"),
      divisionId: activeDivisionId,
      tournamentId: activeTournamentId,
      sameModule: context.view.startsWith("torneos-"),
      onSelect:
        context.view.startsWith("torneos-") && searchContext.onSelectTab
          ? () => searchContext.onSelectTab("jornadas")
          : undefined,
    });

    pushItem({
      id: "sec-torneos-standings",
      kind: "section",
      title: "Clasificación",
      subtitle: "Torneos › Clasificación",
      badge: "Sección",
      primaryAliases: ["clasificacion", "tabla", "tabla de posiciones", "posiciones", "standings", "liguilla"],
      keywords: ["torneos", "puntos", "general", "eliminatoria"],
      href: tournamentTabHref("standings"),
      divisionId: activeDivisionId,
      tournamentId: activeTournamentId,
      sameModule: context.view.startsWith("torneos-"),
      onSelect:
        context.view.startsWith("torneos-") && searchContext.onSelectTab
          ? () => searchContext.onSelectTab("standings")
          : undefined,
    });

    pushItem({
      id: "sec-torneos-goleadores",
      kind: "section",
      title: "Estadísticas",
      subtitle: "Torneos › Estadísticas",
      badge: "Sección",
      primaryAliases: ["estadisticas", "goleadores", "goleo", "tabla de goleo"],
      keywords: ["torneos", "goles", "pichichi", "jugadores"],
      href: tournamentTabHref("goleadores"),
      divisionId: activeDivisionId,
      tournamentId: activeTournamentId,
      sameModule: context.view.startsWith("torneos-"),
      onSelect:
        context.view.startsWith("torneos-") && searchContext.onSelectTab
          ? () => searchContext.onSelectTab("goleadores")
          : undefined,
    });

    pushItem({
      id: "sec-partidos",
      kind: "section",
      title: "Partidos",
      subtitle: activeDivisionId
        ? "Se gestionan en Torneos · Jornadas"
        : "Ir a Partidos",
      badge: "Sección",
      primaryAliases: ["partidos", "cruces", "juegos"],
      keywords: ["jornadas", "resultados", "pendientes", "horarios"],
      href: defaultJornadasHref,
      divisionId: activeDivisionId,
      tournamentId: activeTournamentId,
    });

    // Mi Liga tabs & settings
    pushItem({
      id: "sec-liga-general",
      kind: "section",
      title: "Configuración de liga",
      subtitle: "Mi Liga › Configuración",
      badge: "Mi Liga",
      primaryAliases: ["mi liga", "configuracion de liga", "liga"],
      keywords: ["logo", "colores", "identidad", "aprobacion de cambios de delegados"],
      href: "/liga/general",
      ligaTab: "general",
      sectionTab: "general",
    });

    pushItem({
      id: "set-liga-logo",
      kind: "setting",
      title: "Logo de la liga",
      subtitle: "Mi Liga › Configuración",
      badge: "Ajuste",
      primaryAliases: ["logo de la liga", "logo"],
      keywords: ["mi liga", "configuracion", "escudo", "imagen", "identidad"],
      href: "/liga/general",
      ligaTab: "general",
      sectionTab: "general",
    });

    pushItem({
      id: "set-liga-colors",
      kind: "setting",
      title: "Colores de la liga",
      subtitle: "Mi Liga › Configuración",
      badge: "Ajuste",
      primaryAliases: ["colores", "colores de la liga", "paleta"],
      keywords: ["mi liga", "configuracion", "tema", "marca", "exportaciones"],
      href: "/liga/general",
      ligaTab: "general",
      sectionTab: "general",
    });

    pushItem({
      id: "set-liga-delegate-approval",
      kind: "setting",
      title: "Aprobación de cambios de delegados",
      subtitle: "Mi Liga › Configuración",
      badge: "Ajuste",
      primaryAliases: ["aprobacion de cambios de delegados", "aprobacion de delegados"],
      keywords: ["mi liga", "configuracion", "delegados", "solicitudes", "permisos"],
      href: "/liga/general",
      ligaTab: "general",
      sectionTab: "general",
    });

    pushItem({
      id: "sec-liga-rules",
      kind: "section",
      title: "Plantilla de Reglas",
      subtitle: "Mi Liga › Plantilla de Reglas",
      badge: "Mi Liga",
      primaryAliases: ["plantilla de reglas", "reglas", "reglas de la liga"],
      keywords: ["minimo de jugadores", "puntuacion", "desempates", "horarios"],
      href: "/liga/rules",
      ligaTab: "rules",
      sectionTab: "rules",
    });

    pushItem({
      id: "set-liga-min-players",
      kind: "setting",
      title: "Mínimo de jugadores",
      subtitle: "Mi Liga › Plantilla de Reglas",
      badge: "Ajuste",
      primaryAliases: ["minimo de jugadores", "cupo minimo"],
      keywords: ["reglas", "plantilla", "jugadores", "inscripcion"],
      href: "/liga/rules",
      ligaTab: "rules",
      sectionTab: "rules",
    });

    pushItem({
      id: "set-liga-scoring",
      kind: "setting",
      title: "Puntuación y desempates",
      subtitle: "Mi Liga › Plantilla de Reglas",
      badge: "Ajuste",
      primaryAliases: ["puntuacion", "desempates", "criterios de desempate"],
      keywords: ["reglas", "puntos", "empate", "victoria", "penales"],
      href: "/liga/rules",
      ligaTab: "rules",
      sectionTab: "rules",
    });

    pushItem({
      id: "set-liga-schedules",
      kind: "setting",
      title: "Horarios de juego",
      subtitle: "Mi Liga › Plantilla de Reglas",
      badge: "Ajuste",
      primaryAliases: ["horarios", "horarios de juego"],
      keywords: ["reglas", "dias", "canchas", "franjas"],
      href: "/liga/rules",
      ligaTab: "rules",
      sectionTab: "rules",
    });

    pushItem({
      id: "sec-liga-divisions",
      kind: "section",
      title: "Divisiones",
      subtitle: "Mi Liga › Divisiones",
      badge: "Mi Liga",
      primaryAliases: ["divisiones", "categorias", "nueva division"],
      keywords: ["mi liga", "rama", "orden", "subdivisiones"],
      href: "/liga/divisions",
      ligaTab: "divisions",
      sectionTab: "divisions",
    });

    pushItem({
      id: "sec-liga-referees",
      kind: "section",
      title: "Árbitros",
      subtitle: "Mi Liga › Árbitros",
      badge: "Mi Liga",
      primaryAliases: ["arbitros", "cuerpo arbitral", "silbantes"],
      keywords: ["mi liga", "registro arbitral", "nuevo arbitro"],
      href: "/liga/referees",
      ligaTab: "referees",
      sectionTab: "referees",
    });

    pushItem({
      id: "sec-liga-sponsors",
      kind: "section",
      title: "Patrocinadores",
      subtitle: "Mi Liga › Patrocinadores",
      badge: "Mi Liga",
      primaryAliases: ["patrocinadores", "sponsors", "auspiciadores"],
      keywords: ["mi liga", "logos", "exportaciones", "banners"],
      href: "/liga/sponsors",
      ligaTab: "sponsors",
      sectionTab: "sponsors",
    });

    // App Configuration & Account
    pushItem({
      id: "sec-configuracion",
      kind: "section",
      title: "Configuración",
      subtitle: "Preferencias de la aplicación",
      badge: "Ajustes",
      primaryAliases: ["configuracion", "preferencias", "ajustes"],
      keywords: ["abrir jornadas automaticamente", "app"],
      href: buildSettingsPath(SETTINGS_TABS.PREFERENCES),
    });

    pushItem({
      id: "set-app-auto-jornadas",
      kind: "setting",
      title: "Abrir jornadas automáticamente",
      subtitle: "Configuración › Preferencias",
      badge: "Preferencia",
      primaryAliases: ["abrir jornadas automaticamente", "redireccion a jornadas"],
      keywords: ["preferencias", "configuracion", "torneos", "jornadas"],
      href: buildSettingsPath(SETTINGS_TABS.PREFERENCES),
    });

    pushItem({
      id: "sec-cuenta",
      kind: "section",
      title: "Mi cuenta",
      subtitle: "Perfil, Google y llaves de acceso",
      badge: "Cuenta",
      primaryAliases: ["mi cuenta", "cuenta"],
      keywords: ["perfil", "google", "llaves de acceso", "passkeys", "correo"],
      href: buildSettingsPath(SETTINGS_TABS.ACCOUNT),
    });

    pushItem({
      id: "set-account-profile",
      kind: "setting",
      title: "Perfil y nombre completo",
      subtitle: "Mi cuenta",
      badge: "Cuenta",
      primaryAliases: ["perfil", "nombre"],
      keywords: ["mi cuenta", "correo", "rol"],
      href: buildSettingsPath(SETTINGS_TABS.ACCOUNT),
    });

    pushItem({
      id: "set-account-google",
      kind: "setting",
      title: "Cuenta de Google",
      subtitle: "Mi cuenta › Cuentas vinculadas",
      badge: "Cuenta",
      primaryAliases: ["google", "cuentas vinculadas"],
      keywords: ["vincular", "desvincular", "mi cuenta"],
      href: buildSettingsPath(SETTINGS_TABS.ACCOUNT),
    });

    pushItem({
      id: "set-account-passkeys",
      kind: "setting",
      title: "Llaves de acceso",
      subtitle: "Mi cuenta › Seguridad",
      badge: "Cuenta",
      primaryAliases: ["llaves de acceso", "passkeys", "passkey"],
      keywords: ["seguridad", "huella", "mi cuenta"],
      href: buildSettingsPath(SETTINGS_TABS.ACCOUNT),
    });
  }

  if (isAdmin) {
    pushItem({
      id: "sec-managers",
      kind: "section",
      title: "Managers",
      subtitle: "Administración de gestores",
      badge: "Admin",
      primaryAliases: ["managers", "gestores", "gestion managers"],
      keywords: ["admin", "limites", "ligas", "cuentas"],
      href: ROUTES.ADMIN_MANAGERS,
    });
  }

  // 4. Dynamic entities: Categories, Divisions, Tournaments, Jornadas, Teams, Matches, Scorers, Referees, Sponsors, Managers
  for (const category of data.categories || []) {
    const id = normalizeId(category?.id);
    if (!id || !category?.name) continue;
    pushItem({
      id: `cat-${id}`,
      kind: "category",
      title: category.name,
      subtitle: "Mi Liga › Divisiones · Categoría",
      badge: "Categoría",
      primaryAliases: [category.name],
      keywords: ["categoria", "divisiones", "mi liga"],
      href: "/liga/divisions",
      ligaTab: "divisions",
    });
  }

  for (const div of divisions) {
    const id = normalizeId(div?.id);
    if (!id || !div?.name) continue;
    const divTournament =
      tournaments.find((t) => normalizeId(t?.division_id) === id) ||
      (div.activeTournament ? { season: div.activeTournament.name, status: div.activeTournament.status } : null);
    const categoryName = div?.categories?.name || "";
    const href = divTournament
      ? buildTournamentPath({
          divisionId: id,
          tournamentId: divTournament.id || "",
          tab: "definir",
        })
      : buildTeamsPath({ divisionId: id });
    const subtitleParts = [
      divTournament ? `${getTournamentLabel(divTournament)}` : "Sin torneo activo",
      categoryName,
    ].filter(Boolean);

    pushItem({
      id: `div-${id}`,
      kind: "division",
      title: div.name,
      subtitle: subtitleParts.join(" · "),
      badge: "División",
      divisionId: id,
      tournamentId: normalizeId(divTournament?.id),
      primaryAliases: [div.name],
      keywords: [categoryName, divTournament ? getTournamentLabel(divTournament) : "", "division"],
      href,
    });
  }

  for (const tournament of tournaments) {
    const id = normalizeId(tournament?.id);
    if (!id) continue;
    const divId = normalizeId(tournament?.division_id);
    const divName =
      divisionsById.get(divId)?.name ||
      searchContext.divisionName ||
      "";
    const label = getTournamentLabel(tournament);
    const subtitleParts = [tournament?.status || "En curso", divName].filter(Boolean);

    pushItem({
      id: `trn-${id}`,
      kind: "tournament",
      title: label,
      subtitle: subtitleParts.join(" · "),
      badge: "Torneo",
      divisionId: divId,
      tournamentId: id,
      primaryAliases: [label],
      keywords: [divName, tournament?.season, tournament?.status, "torneo"],
      href: buildTournamentPath({
        divisionId: divId || undefined,
        tournamentId: id,
        tab: "definir",
      }),
      sameModule: context.view.startsWith("torneos-") && divId === activeDivisionId,
    });
  }

  for (const jornada of jornadas) {
    const id = normalizeId(jornada?.id);
    if (!id) continue;
    const tournament = tournamentsById.get(normalizeId(jornada?.tournament_id));
    const divId = normalizeId(tournament?.division_id || activeDivisionId);
    const divName = divisionsById.get(divId)?.name || "";
    const number = extractJornadaNumber(jornada?.name);
    const startDate = formatMatchDate(jornada?.start_date);
    const endDate = formatMatchDate(jornada?.end_date);
    const aliases = uniqueStrings([
      jornada?.name,
      number ? `J${number}` : "",
      number ? `Jornada ${number}` : "",
    ]);
    const subtitleParts = [
      tournament ? getTournamentLabel(tournament) : "",
      divName,
      jornada?.status === "En Curso" ? "En curso" : "",
    ].filter(Boolean);

    pushItem({
      id: `jor-${id}`,
      kind: "jornada",
      title: jornada?.name || (number ? `Jornada ${number}` : "Jornada"),
      subtitle: subtitleParts.join(" · ") || "Torneos › Jornadas",
      badge: "Jornada",
      divisionId: divId,
      tournamentId: normalizeId(jornada?.tournament_id),
      jornadaId: id,
      primaryAliases: aliases,
      keywords: [divName, tournament ? getTournamentLabel(tournament) : "", startDate, endDate, jornada?.status],
      href: buildTournamentPath({
        divisionId: divId || undefined,
        tournamentId: normalizeId(jornada?.tournament_id) || undefined,
        tab: "jornadas",
        jornadaId: id,
        viewMode: "list",
      }),
      sameModule: context.view.startsWith("torneos-") && divId === activeDivisionId,
    });
  }

  const participatingSet = new Set(
    (searchContext.participatingIds || []).map((id) => normalizeId(id)),
  );
  for (const team of teams) {
    const id = normalizeId(team?.id);
    if (!id || !team?.name) continue;
    const divId = normalizeId(team?.division_id || activeDivisionId);
    const divName = divisionsById.get(divId)?.name || searchContext.divisionName || "";
    const statusHint = participatingSet.has(id)
      ? "En competencia"
      : "";
    const subtitleParts = [divName, statusHint].filter(Boolean);

    pushItem({
      id: `team-${id}`,
      kind: "team",
      title: team.name,
      subtitle: subtitleParts.join(" · ") || "Equipo",
      badge: "Equipo",
      divisionId: divId,
      teamId: id,
      primaryAliases: [team.name],
      keywords: [divName, statusHint, "equipo", "plantilla"],
      href: buildTeamsPath({ divisionId: divId || undefined, teamId: id }),
      sameModule: context.view === "equipos" && divId === activeDivisionId,
    });
  }

  const allPlayers = [...(searchContext.players || []), ...(data.players || [])];
  for (const player of allPlayers) {
    const id = normalizeId(player?.id);
    const teamId = normalizeId(player?.team_id);
    const team = teamsById.get(teamId);
    if (!id || !teamId) continue;

    const fullName = getPlayerFullName(player);
    const divId = normalizeId(team?.division_id || activeDivisionId);
    const divName = divisionsById.get(divId)?.name || searchContext.divisionName || "";
    const teamName = team?.name || "";
    const dorsalText =
      player?.dorsal !== null && player?.dorsal !== undefined && player?.dorsal !== ""
        ? `#${player.dorsal}`
        : "";
    const subtitleParts = [dorsalText, teamName, divName].filter(Boolean);

    const divHasActiveTournament = tournaments.some(
      (tournament) => normalizeId(tournament?.division_id) === divId,
    );
    const inActiveTournament =
      divHasActiveTournament &&
      (participatingSet.size > 0 && divId === activeDivisionId
        ? participatingSet.has(teamId)
        : true);

    pushItem({
      id: `player-${id}`,
      kind: "player",
      playerId: id,
      teamId,
      divisionId: divId,
      targetView: inActiveTournament ? "stats" : "players",
      title: fullName,
      subtitle: subtitleParts.join(" · ") || "Plantilla",
      badge: "Jugador",
      primaryAliases: uniqueStrings([
        fullName,
        player?.first_name,
        player?.last_name,
        dorsalText,
        dorsalText ? String(player.dorsal) : "",
      ]),
      keywords: [teamName, divName, player?.position || "", "jugador", "plantilla", "estadisticas"],
      href: buildTeamsPath({ divisionId: divId || undefined, teamId }),
      sameModule:
        (context.view === "equipos" || context.view === "team-detail") &&
        (!divId || divId === activeDivisionId),
    });
  }

  const allMatches = [...(searchContext.matches || []), ...(data.matches || [])];
  const seenMatchIds = new Set();
  for (const match of allMatches) {
    const id = normalizeId(match?.id);
    if (!id || seenMatchIds.has(id)) continue;
    seenMatchIds.add(id);

    const jornadaId = normalizeId(match?.jornada_id || match?.jornadas?.id);
    const jornada = jornadasById.get(jornadaId) || match?.jornadas || null;
    const tournamentId = normalizeId(jornada?.tournament_id || activeTournamentId);
    const tournament = tournamentsById.get(tournamentId) || null;
    const divId = normalizeId(tournament?.division_id || activeDivisionId);
    const divName = divisionsById.get(divId)?.name || searchContext.divisionName || "";
    const { name1, name2 } = getMatchTeams(match, teamsById);
    const jornadaLabel = jornada?.name || "";
    const jornadaNumber = extractJornadaNumber(jornadaLabel);
    const datePart = formatMatchDate(match?.date);
    const pending = isMatchPendingOrUnscored(match);
    const hasScore =
      match?.goals1 !== null &&
      match?.goals1 !== undefined &&
      match?.goals2 !== null &&
      match?.goals2 !== undefined;
    const scoreText = hasScore ? `${match.goals1}-${match.goals2}` : "";
    const subtitleParts = [
      scoreText,
      jornadaLabel,
      divName,
    ].filter(Boolean);

    pushItem({
      id: `match-${id}`,
      kind: "match",
      title: `${name1} vs. ${name2}`,
      subtitle: subtitleParts.join(" · ") || "Torneos › Jornadas",
      badge: pending ? "Pendiente" : "Partido",
      divisionId: divId,
      tournamentId,
      jornadaId,
      matchId: id,
      primaryAliases: [`${name1} vs ${name2}`, `${name2} vs ${name1}`, name1, name2],
      keywords: [
        name1,
        name2,
        jornadaLabel,
        jornadaNumber ? `j${jornadaNumber}` : "",
        datePart,
        divName,
        match?.status || "",
        pending ? "sin resultado pendiente pendientes de programar por jugar" : "resultado jugado",
      ],
      href: buildTournamentPath({
        divisionId: divId || undefined,
        tournamentId: tournamentId || undefined,
        tab: "jornadas",
        jornadaId: jornadaId || undefined,
        viewMode: "list",
      }),
      sameModule: context.view.startsWith("torneos-") && divId === activeDivisionId,
    });
  }

  for (const scorer of searchContext.scorers || []) {
    const id = normalizeId(scorer?.player_id || scorer?.id);
    if (!id) continue;
    const name = getScorerName(scorer);
    const teamName = scorer?.team_name || scorer?.team?.name || "";
    const goals = scorer?.goals ?? scorer?.goles ?? "";
    const subtitleParts = [
      teamName,
      goals !== "" ? `${goals} ${Number(goals) === 1 ? "gol" : "goles"}` : "",
      "Estadísticas",
    ].filter(Boolean);

    pushItem({
      id: `scorer-${id}`,
      kind: "scorer",
      title: name,
      subtitle: subtitleParts.join(" · "),
      badge: "Goleador",
      divisionId: activeDivisionId,
      tournamentId: activeTournamentId,
      primaryAliases: [name],
      keywords: [teamName, "goleador", "goles", "estadisticas", "goleo"],
      href: tournamentTabHref("goleadores"),
      sameModule: context.view.startsWith("torneos-"),
      onSelect:
        context.view.startsWith("torneos-") && searchContext.onSelectTab
          ? () => searchContext.onSelectTab("goleadores")
          : undefined,
    });
  }

  const allReferees = [...(searchContext.referees || []), ...(data.referees || [])];
  for (const referee of allReferees) {
    const id = normalizeId(referee?.id);
    if (!id || !referee?.full_name) continue;
    pushItem({
      id: `ref-${id}`,
      kind: "referee",
      title: referee.full_name,
      subtitle: referee.phone ? `Mi Liga › Árbitros · ${referee.phone}` : "Mi Liga › Árbitros",
      badge: "Árbitro",
      primaryAliases: [referee.full_name],
      keywords: [referee.phone || "", "arbitro", "cuerpo arbitral"],
      href: "/liga/referees",
      ligaTab: "referees",
    });
  }

  for (const sponsor of [...(searchContext.sponsors || []), ...(data.sponsors || [])]) {
    const id = normalizeId(sponsor?.id);
    if (!id || !sponsor?.name) continue;
    pushItem({
      id: `spon-${id}`,
      kind: "sponsor",
      title: sponsor.name,
      subtitle: "Mi Liga › Patrocinadores",
      badge: "Sponsor",
      primaryAliases: [sponsor.name],
      keywords: ["patrocinador", "sponsor"],
      href: "/liga/sponsors",
      ligaTab: "sponsors",
    });
  }

  if (isAdmin) {
    const allManagers = [...(searchContext.managers || []), ...(data.managers || [])];
    for (const manager of allManagers) {
      const id = normalizeId(manager?.id);
      if (!id) continue;
      const name = manager.full_name || manager.email || "Manager";
      const leagueNames = Array.isArray(manager.leagues)
        ? manager.leagues.map((league) => league?.name).filter(Boolean)
        : [];
      const subtitleParts = [manager.email, leagueNames.join(", ")].filter(Boolean);

      pushItem({
        id: `mgr-${id}`,
        kind: "manager",
        title: name,
        subtitle: subtitleParts.join(" · ") || "Manager",
        badge: "Manager",
        primaryAliases: uniqueStrings([name, manager.email]),
        keywords: [...leagueNames, "manager", "gestor"],
        href: ROUTES.ADMIN_MANAGERS,
        onSelect:
          context.view === "admin-managers" && searchContext.onOpenManagerDetail
            ? () => searchContext.onOpenManagerDetail(manager)
            : undefined,
      });
    }
  }

  return catalog;
}

const expandShorthandToken = (token) => {
  const jornadaMatch = token.match(/^j(\d+)$/);
  if (jornadaMatch) {
    return [token, `jornada ${jornadaMatch[1]}`];
  }
  return [token];
};

const matchesWordPrefix = (haystack, token) => {
  if (!haystack || !token) return false;
  if (haystack.startsWith(token)) return true;
  return haystack.includes(` ${token}`);
};

const scoreTokenMatch = ({ title, aliases, keywords, subtitle }, token) => {
  const variants = expandShorthandToken(token);
  let best = 0;

  for (const variant of variants) {
    if (title === variant || aliases.includes(variant)) {
      best = Math.max(best, 110);
    } else if (
      title.startsWith(variant) ||
      aliases.some((alias) => alias.startsWith(variant))
    ) {
      best = Math.max(best, 70);
    } else if (
      matchesWordPrefix(title, variant) ||
      aliases.some((alias) => matchesWordPrefix(alias, variant))
    ) {
      best = Math.max(best, 45);
    } else if (
      title.includes(variant) ||
      aliases.some((alias) => alias.includes(variant))
    ) {
      best = Math.max(best, 22);
    } else if (matchesWordPrefix(keywords, variant)) {
      best = Math.max(best, 18);
    } else if (keywords.includes(variant) || subtitle.includes(variant)) {
      best = Math.max(best, 12);
    }
  }

  return best;
};

const getViewContextScore = (item, context) => {
  const view = context?.view || "dashboard";
  const weights = VIEW_CONTEXT_WEIGHTS[view] || VIEW_CONTEXT_WEIGHTS.dashboard;
  let score = weights[item.kind] || 0;

  if (view.startsWith("liga-") && item.sectionTab && item.sectionTab === context.ligaTab) {
    score += 70;
  } else if (view.startsWith("liga-") && item.kind === "setting") {
    score += 10;
  }

  if (context.jornadaId && item.jornadaId && String(item.jornadaId) === String(context.jornadaId)) {
    score += 25;
  }
  if (context.teamId && item.teamId && String(item.teamId) === String(context.teamId)) {
    score += 25;
  }
  if (
    context.tournamentId &&
    item.tournamentId &&
    String(item.tournamentId) === String(context.tournamentId)
  ) {
    score += 18;
  }
  if (
    context.divisionId &&
    item.divisionId &&
    String(item.divisionId) === String(context.divisionId)
  ) {
    score += 14;
  }

  return score;
};

export function searchPanelCatalog(
  catalog = [],
  query = "",
  context = {},
  { limit = 10 } = {},
) {
  const normalizedQuery = normalizeSearchText(query);

  if (!normalizedQuery) {
    const view = context?.view || "dashboard";
    const preferredIds = DEFAULT_SECTION_IDS_BY_VIEW[view] || [];
    const defaults = [];
    const used = new Set();

    const add = (item) => {
      if (!item || used.has(item.id) || defaults.length >= Math.min(limit, 7)) return;
      used.add(item.id);
      defaults.push(item);
    };

    // Prioritize local view actions first
    for (const item of catalog) {
      if (item.kind === "view-action") add(item);
    }

    // Then top contextual entity items matching active view
    const entityCandidates = catalog
      .filter((item) => !["section", "setting", "view-action"].includes(item.kind))
      .map((item) => ({ item, score: getViewContextScore(item, context) }))
      .filter(({ score }) => score >= 30)
      .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title, "es"));

    for (const { item } of entityCandidates.slice(0, 3)) {
      add(item);
    }

    // Then curated sections/settings for this view
    for (const id of preferredIds) {
      const match = catalog.find((item) => item.id === id);
      if (match) add(match);
    }

    // Fill remainder with any available sections
    for (const item of catalog) {
      if (item.kind === "section") add(item);
    }

    return defaults;
  }

  const queryTokens = normalizedQuery.split(" ").filter(Boolean);
  const queryVariants = expandShorthandToken(normalizedQuery);
  const scored = [];

  for (const item of catalog) {
    const title = normalizeSearchText(item.title);
    const subtitle = normalizeSearchText(item.subtitle);
    const aliases = (item.primaryAliases || []).map(normalizeSearchText).filter(Boolean);
    const keywords = (item.keywords || []).map(normalizeSearchText).filter(Boolean).join(" ");
    const fields = { title, subtitle, aliases, keywords };

    let tokenScoreSum = 0;
    let allTokensMatched = true;

    for (const token of queryTokens) {
      const score = scoreTokenMatch(fields, token);
      if (score === 0) {
        allTokensMatched = false;
        break;
      }
      tokenScoreSum += score;
    }

    if (!allTokensMatched) continue;

    // Exact or prefix match on full query
    let exactBoost = 0;
    const isExactTitleOrAlias = queryVariants.some(
      (variant) => title === variant || aliases.includes(variant),
    );
    const isPrefixTitleOrAlias = queryVariants.some(
      (variant) =>
        title.startsWith(variant) || aliases.some((alias) => alias.startsWith(variant)),
    );

    if (isExactTitleOrAlias) {
      exactBoost += 60;
    } else if (isPrefixTitleOrAlias) {
      exactBoost += 28;
    }

    // Direct navigation priority for sections & settings
    if (item.kind === "section" || item.kind === "setting") {
      if (isExactTitleOrAlias) {
        exactBoost += 90;
      } else if (isPrefixTitleOrAlias) {
        exactBoost += 45;
      }
    }

    const contextBoost = getViewContextScore(item, context);
    scored.push({
      item,
      score: tokenScoreSum + exactBoost + contextBoost,
    });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.item.title.localeCompare(b.item.title, "es"),
  );

  return scored.slice(0, limit).map(({ item }) => item);
}
