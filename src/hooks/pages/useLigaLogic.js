import { useState, useEffect, useCallback } from "react";
import { supabase } from "../../lib/supabase/browserClient.js";
import { notify } from "../../lib/notifications/notify.js";
import { deleteDivisionById } from "../../services/divisions.js";
import { useAuthStore } from "../../store/AuthStore";

let ligaCache = {
  isFetched: false,
  leagueData: null,
  allDivisions: [],
  referees: [],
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
  const [loading, setLoading] = useState(!ligaCache.isFetched);
  const [leagueData, setLeagueData] = useState(ligaCache.leagueData);
  const [allDivisions, setAllDivisions] = useState(ligaCache.allDivisions);
  const [referees, setReferees] = useState(ligaCache.referees);

  const fetchData = useCallback(async () => {
    try {
      if (!ligaCache.isFetched) {
        setLoading(true);
      }

      if (!user?.id) return;

      const { data: league, error: leagueError } = await supabase
        .from("leagues")
        .select("*")
        .eq("owner_id", user.id)
        .single();

      if (leagueError && leagueError.code !== "PGRST116") throw leagueError;

      if (!league) {
        ligaCache = {
          isFetched: true,
          leagueData: null,
          allDivisions: [],
          referees: [],
        };
        setLeagueData(null);
        setAllDivisions([]);
        setReferees([]);
        setLoading(false);
        return;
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

      ligaCache = {
        isFetched: true,
        leagueData: league,
        allDivisions: divisions || [],
        referees: refs || [],
      };

      setLeagueData(ligaCache.leagueData);
      setAllDivisions(ligaCache.allDivisions);
      setReferees(ligaCache.referees);
    } catch (error) {
      console.error("Error cargando datos:", error);
      alert("Error al cargar la información de la liga.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchData();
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
      ligaCache.leagueData = updatedInfo;
      setLeagueData(updatedInfo);
      return true;
    } catch (error) {
      console.error(error);
      alert("Error al actualizar liga");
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

      ligaCache.allDivisions = [...allDivisions, data];
      setAllDivisions(ligaCache.allDivisions);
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

      ligaCache.allDivisions = allDivisions.map((division) =>
        division.id === id ? data : division
      );
      setAllDivisions(ligaCache.allDivisions);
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

      ligaCache.allDivisions = allDivisions.filter((division) => division.id !== id);
      setAllDivisions(ligaCache.allDivisions);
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

      ligaCache.referees = [data, ...referees];
      setReferees(ligaCache.referees);
    } catch (error) {
      console.error(error);
      alert("Error al agregar árbitro");
    }
  };

  const handleEditReferee = async (id, refereeData) => {
    try {
      const { error } = await supabase
        .from("referees")
        .update(refereeData)
        .eq("id", id);

      if (error) throw error;

      ligaCache.referees = referees.map((referee) =>
        referee.id === id ? { ...referee, ...refereeData } : referee
      );
      setReferees(ligaCache.referees);
    } catch (error) {
      console.error(error);
      alert("Error al editar árbitro");
    }
  };

  const handleDeleteReferee = async (id) => {
    try {
      const { error } = await supabase.from("referees").delete().eq("id", id);
      if (error) throw error;

      ligaCache.referees = referees.filter((referee) => referee.id !== id);
      setReferees(ligaCache.referees);
    } catch (error) {
      console.error(error);
      alert("Error al eliminar árbitro");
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
