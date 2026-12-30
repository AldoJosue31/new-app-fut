import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "../../lib/supabase/browserClient.js";
import { notify } from "../../lib/notifications/notify.js";
import { deleteDivisionById } from "../../services/divisions.js";
import { useAuthStore } from "../../store/AuthStore";
import { invalidateHomeDashboardCache } from "./useHomeDashboard.js";

const EMPTY_LIGA_CACHE = Object.freeze({
  userId: null,
  isFetched: false,
  leagueData: null,
  allDivisions: [],
  referees: [],
});

let ligaCache = { ...EMPTY_LIGA_CACHE };
let inFlightLigaRequest = null;

export const resetLigaCache = () => {
  ligaCache = { ...EMPTY_LIGA_CACHE };
  inFlightLigaRequest = null;
};

const fetchLigaBundle = async (userId) => {
  if (!userId) return { ...EMPTY_LIGA_CACHE };

  const { data: league, error: leagueError } = await supabase
    .from("leagues")
    .select("*")
    .eq("owner_id", userId)
    .single();

  if (leagueError && leagueError.code !== "PGRST116") throw leagueError;

  if (!league) {
    return {
      userId,
      isFetched: true,
      leagueData: null,
      allDivisions: [],
      referees: [],
    };
  }

  const [{ data: divisions, error: divError }, { data: refs, error: refError }] =
    await Promise.all([
      supabase
        .from("divisions")
        .select("*")
        .eq("league_id", league.id)
        .order("id", { ascending: true }),
      supabase
        .from("referees")
        .select("*")
        .eq("league_id", league.id)
        .order("created_at", { ascending: false }),
    ]);

  if (divError) throw divError;
  if (refError) throw refError;

  return {
    userId,
    isFetched: true,
    leagueData: league,
    allDivisions: divisions || [],
    referees: refs || [],
  };
};

export const prefetchLigaData = (userId) => {
  if (!userId) return Promise.resolve(null);
  if (ligaCache.isFetched && ligaCache.userId === userId) {
    return Promise.resolve(ligaCache);
  }
  if (inFlightLigaRequest?.userId === userId) {
    return inFlightLigaRequest.promise;
  }

  const promise = fetchLigaBundle(userId)
    .then((bundle) => {
      if (inFlightLigaRequest?.promise === promise) {
        ligaCache = bundle;
      }
      return bundle;
    })
    .catch(() => null)
    .finally(() => {
      if (inFlightLigaRequest?.promise === promise) {
        inFlightLigaRequest = null;
      }
    });

  inFlightLigaRequest = { userId, promise };
  return promise;
};

function notifyDeleteError(error, dependencyMessage, fallbackMessage) {
  if (error.code === "PT409") {
    notify.warning(error.message);
  } else if (error.code === "23503") {
    notify.warning(dependencyMessage);
  } else {
    console.error(fallbackMessage, error);
    notify.error(fallbackMessage);
  }
}

export const useLigaLogic = () => {
  const { user } = useAuthStore();
  const userId = user?.id || null;
  const isCacheValidForUser = Boolean(
    userId && ligaCache.isFetched && ligaCache.userId === userId,
  );

  const [loading, setLoading] = useState(!isCacheValidForUser);
  const [leagueData, setLeagueData] = useState(
    isCacheValidForUser ? ligaCache.leagueData : null,
  );
  const [allDivisions, setAllDivisions] = useState(
    isCacheValidForUser ? ligaCache.allDivisions : [],
  );
  const [referees, setReferees] = useState(
    isCacheValidForUser ? ligaCache.referees : [],
  );
  const requestSequenceRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fetchData = useCallback(async () => {
    const requestId = ++requestSequenceRef.current;

    if (!userId) {
      if (isMountedRef.current) {
        setLeagueData(null);
        setAllDivisions([]);
        setReferees([]);
        setLoading(false);
      }
      return;
    }

    const cacheMatchesUser =
      ligaCache.isFetched && ligaCache.userId === userId;
    if (!cacheMatchesUser) {
      setLoading(true);
    }

    try {
      const bundle =
        inFlightLigaRequest?.userId === userId
          ? await inFlightLigaRequest.promise
          : await fetchLigaBundle(userId);

      if (
        !bundle ||
        !isMountedRef.current ||
        requestId !== requestSequenceRef.current
      ) {
        return;
      }

      ligaCache = bundle;
      setLeagueData(bundle.leagueData);
      setAllDivisions(bundle.allDivisions);
      setReferees(bundle.referees);
    } catch (error) {
      if (!isMountedRef.current || requestId !== requestSequenceRef.current) {
        return;
      }
      console.error("Error cargando datos:", error);
      notify.error("Error al cargar la información de la liga.");
    } finally {
      if (isMountedRef.current && requestId === requestSequenceRef.current) {
        setLoading(false);
      }
    }
  }, [userId]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleUpdateLeague = async (updates) => {
    try {
      const { data: savedLeague, error } = await supabase
        .from("leagues")
        .update(updates)
        .eq("id", leagueData.id)
        .select("*")
        .single();

      if (error) throw error;

      const updatedInfo = { ...leagueData, ...savedLeague };
      if (ligaCache.userId === userId) {
        ligaCache.leagueData = updatedInfo;
      }
      setLeagueData(updatedInfo);
      return true;
    } catch (error) {
      console.error(error);
      notify.error("Error al actualizar la liga.");
      return false;
    }
  };

  const handleAddCategory = async (name) => {
    try {
      const { error } = await supabase
        .from("categories")
        .insert([{ name, league_id: leagueData.id, tier: 99 }])
        .select()
        .single();

      if (error) throw error;
      invalidateHomeDashboardCache();
      return true;
    } catch (error) {
      console.error(error);
      notify.error("No se pudo crear la categoría.");
      return false;
    }
  };

  const handleEditCategory = async (id, name) => {
    try {
      const { error } = await supabase
        .from("categories")
        .update({ name })
        .eq("id", id)
        .eq("league_id", leagueData.id)
        .select("id")
        .single();
      if (error) throw error;
      invalidateHomeDashboardCache();
      return true;
    } catch (error) {
      console.error(error);
      notify.error("No se pudo editar la categoría.");
      return false;
    }
  };

  const handleDeleteCategory = async (id) => {
    try {
      const { error } = await supabase
        .from("categories")
        .delete()
        .eq("id", id)
        .eq("league_id", leagueData.id)
        .select("id")
        .single();
      if (error) throw error;
      invalidateHomeDashboardCache();
      return true;
    } catch (error) {
      notifyDeleteError(
        error,
        "No se puede eliminar la categoría porque tiene divisiones asociadas.",
        "No se pudo eliminar la categoría.",
      );
      return false;
    }
  };

  const handleAddDivision = async (divisionData) => {
    try {
      const newDivision = {
        name: divisionData.name,
        category_id: divisionData.category_id,
        tier: Number(divisionData.tier) || 99,
        league_id: leagueData.id,
      };

      const { data, error } = await supabase
        .from("divisions")
        .insert([newDivision])
        .select()
        .single();

      if (error) throw error;

      const nextDivisions = [...allDivisions, data];
      if (ligaCache.userId === userId) {
        ligaCache.allDivisions = nextDivisions;
      }
      setAllDivisions(nextDivisions);
      invalidateHomeDashboardCache();
      return true;
    } catch (error) {
      console.error("Error al crear división:", error);
      notify.error("No se pudo crear la división.");
      return false;
    }
  };

  const handleEditDivision = async (id, { name, category_id, tier }) => {
    try {
      const updateData = {};
      if (name !== undefined) updateData.name = name;
      if (category_id !== undefined) updateData.category_id = category_id;
      if (tier !== undefined) updateData.tier = Number(tier);
      const { data, error } = await supabase
        .from("divisions")
        .update(updateData)
        .eq("id", id)
        .eq("league_id", leagueData.id)
        .select()
        .single();

      if (error) throw error;

      const nextDivisions = allDivisions.map((division) =>
        division.id === id ? data : division,
      );
      if (ligaCache.userId === userId) {
        ligaCache.allDivisions = nextDivisions;
      }
      setAllDivisions(nextDivisions);
      invalidateHomeDashboardCache();
      return true;
    } catch (error) {
      console.error("Error al editar división:", error);
      notify.error("No se pudo editar la división.");
      return false;
    }
  };

  const handleDeleteDivision = async (id) => {
    try {
      await deleteDivisionById(id, leagueData.id);

      const nextDivisions = allDivisions.filter((division) => division.id !== id);
      if (ligaCache.userId === userId) {
        ligaCache.allDivisions = nextDivisions;
      }
      setAllDivisions(nextDivisions);
      invalidateHomeDashboardCache();
      return true;
    } catch (error) {
      notifyDeleteError(
        error,
        "No se puede eliminar la división porque tiene equipos o torneos asociados.",
        "No se pudo eliminar la división.",
      );
      return false;
    }
  };

  const handleAddReferee = async (refereeData) => {
    try {
      const { data, error } = await supabase
        .from("referees")
        .insert([{ ...refereeData, league_id: leagueData.id }])
        .select()
        .single();

      if (error) throw error;

      const nextReferees = [data, ...referees];
      if (ligaCache.userId === userId) {
        ligaCache.referees = nextReferees;
      }
      setReferees(nextReferees);
      return true;
    } catch (error) {
      console.error(error);
      notify.error("Error al agregar árbitro.");
      return false;
    }
  };

  const handleEditReferee = async (id, refereeData) => {
    try {
      const { error } = await supabase
        .from("referees")
        .update(refereeData)
        .eq("id", id);

      if (error) throw error;

      const nextReferees = referees.map((referee) =>
        referee.id === id ? { ...referee, ...refereeData } : referee,
      );
      if (ligaCache.userId === userId) {
        ligaCache.referees = nextReferees;
      }
      setReferees(nextReferees);
      return true;
    } catch (error) {
      console.error(error);
      notify.error("Error al editar árbitro.");
      return false;
    }
  };

  const handleDeleteReferee = async (id) => {
    try {
      const { error } = await supabase.from("referees").delete().eq("id", id);
      if (error) throw error;

      const nextReferees = referees.filter((referee) => referee.id !== id);
      if (ligaCache.userId === userId) {
        ligaCache.referees = nextReferees;
      }
      setReferees(nextReferees);
      return true;
    } catch (error) {
      console.error(error);
      notify.error("Error al eliminar árbitro.");
      return false;
    }
  };

  return {
    state: {
      loading,
      leagueData,
      allDivisions,
      referees,
    },
    actions: {
      handleUpdateLeague,
      handleAddCategory,
      handleEditCategory,
      handleDeleteCategory,
      handleAddDivision,
      handleEditDivision,
      handleDeleteDivision,
      handleAddReferee,
      handleEditReferee,
      handleDeleteReferee,
    },
  };
};
