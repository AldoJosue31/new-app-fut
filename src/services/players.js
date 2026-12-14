import { supabase } from "../lib/supabase/browserClient.js";
import { normalizeText } from "../utils/entityValidation.js";

const comparePlayerNames = new Intl.Collator("es", { sensitivity: "base" });

export async function insertPlayer(playerData) {
  const { data, error } = await supabase
    .from("players")
    .insert({ ...playerData, is_active: true })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function findOrCreateRosterPlayer(teamId, { first_name, last_name }) {
  const name = normalizeText(`${first_name} ${last_name}`);
  const { data, error } = await supabase
    .from("players")
    .select("id, first_name, last_name, dorsal, is_active")
    .eq("team_id", teamId);

  if (error) throw error;
  const matches = data.filter(player => (
    comparePlayerNames.compare(normalizeText(`${player.first_name} ${player.last_name}`), name) === 0
  ));
  const active = matches.filter(player => player.is_active);

  if (active.length === 1) return { player: active[0], created: false };
  if (active.length > 1) {
    throw new Error("Hay varios jugadores con ese nombre. Elige al jugador en la lista.");
  }
  if (matches.length) {
    throw new Error("Ese jugador está inactivo. Puedes reactivarlo desde el plantel del equipo.");
  }

  const player = await insertPlayer({
    team_id: teamId,
    first_name,
    last_name,
    dorsal: null,
    position: "No especificada",
  });
  return { player, created: true };
}
