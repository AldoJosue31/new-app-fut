export const normalizeNavigationPath = (path = "") => {
  const pathname = String(path).split(/[?#]/, 1)[0] || "/";
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
};

const DIVISION_CAPABLE_ROUTE_RE = /^\/(?:division\/\d+\/)?(?:equipos|torneos)(?:\/|$)/;
const DIVISION_ID_PATH_RE = /^\/division\/(\d+)(?:\/|$)/;

export const shouldAutoCompleteNavigation = (transition, currentPathname = "/") => {
  if (!transition?.isVisible || transition.isDone) return false;

  const normalizedCurrent = normalizeNavigationPath(currentPathname);
  if (normalizedCurrent === transition.startedPath) return false;

  if (transition.kind !== "division") return true;

  if (transition.targetPath && !DIVISION_CAPABLE_ROUTE_RE.test(normalizedCurrent)) {
    return true;
  }

  const currentDivisionMatch = normalizedCurrent.match(DIVISION_ID_PATH_RE);
  if (
    currentDivisionMatch &&
    transition.targetDivisionId &&
    currentDivisionMatch[1] !== String(transition.targetDivisionId) &&
    !transition.startedPath.startsWith(`/division/${currentDivisionMatch[1]}/`) &&
    transition.startedPath !== `/division/${currentDivisionMatch[1]}`
  ) {
    return true;
  }

  return false;
};
