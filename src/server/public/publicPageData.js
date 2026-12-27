import { cache } from "react";
import "server-only";

import { getPublicSupabaseConfig } from "../../lib/supabase/config.js";
import { createServerSupabaseClient } from "../../lib/supabase/serverClient.js";
import { publicPhotoBundle } from "../../utils/publicPhotoBundle.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const METRICS_FETCH_TIMEOUT_MS = 1500;

export const normalizeLandingMetrics = (row) => {
  if (!row || typeof row !== "object") return null;
  const toCount = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  };
  return {
    leagues: toCount(row.leagues_count),
    matches: toCount(row.matches_count),
    players: toCount(row.players_count),
    teams: toCount(row.teams_count),
  };
};

export const loadLandingPublicMetrics = async () => {
  try {
    const { supabasePublishableKey, supabaseUrl } = getPublicSupabaseConfig();
    if (!supabaseUrl || !supabasePublishableKey) return null;
    if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(supabaseUrl)) {
      return null;
    }

    const endpoint = new URL("/rest/v1/landing_public_metrics", supabaseUrl);
    endpoint.searchParams.set(
      "select",
      "leagues_count,teams_count,players_count,matches_count",
    );
    endpoint.searchParams.set("id", "eq.1");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), METRICS_FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(endpoint, {
        headers: {
          apikey: supabasePublishableKey,
        },
        next: { revalidate: 300 },
        signal: controller.signal,
      });
      if (!response.ok) return null;
      const rows = await response.json();
      return Array.isArray(rows) ? normalizeLandingMetrics(rows[0]) : null;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
};

export const classifyPublicTournamentResult = ({ data, error } = {}) => {
  if (error || !data) {
    return {
      bundle: null,
      error: "TEMPORARY_ERROR",
      status: "unavailable",
    };
  }

  if (data.success === true) {
    return {
      bundle: publicPhotoBundle(data),
      error: null,
      status: "ok",
    };
  }

  if (data.locked === true) {
    return {
      bundle: null,
      error: "LOCKED",
      status: "locked",
    };
  }

  if (/no encontrado/i.test(String(data.message || ""))) {
    return {
      bundle: null,
      error: "NOT_FOUND",
      status: "not_found",
    };
  }

  return {
    bundle: null,
    error: "TEMPORARY_ERROR",
    status: "unavailable",
  };
};

export const loadPublicTournament = async (
  tournamentId,
  { createClient = createServerSupabaseClient } = {},
) => {
  const parsedTournamentId = Number(tournamentId);
  if (
    !Number.isInteger(parsedTournamentId) ||
    parsedTournamentId <= 0
  ) {
    return { bundle: null, error: "NOT_FOUND", status: "not_found" };
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc(
      "get_public_tournament_bundle",
      { p_tournament_id: parsedTournamentId },
    );

    return classifyPublicTournamentResult({ data, error });
  } catch {
    return {
      bundle: null,
      error: "TEMPORARY_ERROR",
      status: "unavailable",
    };
  }
};

export const getCachedPublicTournament = cache((tournamentId) =>
  loadPublicTournament(tournamentId),
);

const loadInvitation = async ({
  invalidMessage,
  rpcName,
  token,
}) => {
  if (!UUID_PATTERN.test(String(token || ""))) {
    return { invitation: null, error: invalidMessage };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc(rpcName, {
    p_token: token,
  });

  if (error) {
    return {
      invitation: null,
      error: "No fue posible validar la invitacion. Intenta nuevamente.",
    };
  }

  if (!data?.success) {
    return {
      invitation: null,
      error: data?.message || "Invitacion invalida o expirada.",
    };
  }

  return { invitation: data, error: null };
};

export const loadManagerInvitation = (token) =>
  loadInvitation({
    invalidMessage:
      "El enlace esta incompleto o fue copiado incorrectamente.",
    rpcName: "get_manager_invitation",
    token,
  });

export const loadDelegateInvitation = (token) =>
  loadInvitation({
    invalidMessage:
      "El enlace esta incompleto o fue copiado incorrectamente. Solicita al manager que te comparta la invitacion nuevamente.",
    rpcName: "get_delegate_invitation",
    token,
  });
