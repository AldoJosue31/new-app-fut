import { supabase } from '../lib/supabase/browserClient.js';
import { normalizeLogoEdits, normalizeSponsorSettings } from '../utils/sponsorSettings.js';

const BUCKET = 'sponsors';
const pendingSettings = new Map();
const storage = () => supabase.storage.from(BUCKET);
export const SPONSOR_MAX_FILE_SIZE = 5 * 1024 * 1024;
const EXTENSIONS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

export function validateSponsorFile(file) {
  if (!file || !EXTENSIONS[file.type]) throw new Error('Selecciona una imagen PNG, JPG o WebP.');
  if (file.size > SPONSOR_MAX_FILE_SIZE) throw new Error('La imagen debe pesar hasta 5 MB.');
}

function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function downloadSponsorFile(path) {
  if (!path) return null;
  const { data, error } = await storage().download(path);
  if (error) throw error;
  return new File([data], path.split('/').at(-1), { type: EXTENSIONS[data.type] ? data.type : `image/${path.endsWith('.jpg') ? 'jpeg' : path.split('.').at(-1)}` });
}

export async function loadLeagueSponsors(leagueId, { signal } = {}) {
  // A new division can open while the previous export is still saving.
  const pending = [...pendingSettings.values()].filter((entry) => entry.leagueId === String(leagueId));
  await Promise.allSettled(pending.map((entry) => entry.promise));
  signal?.throwIfAborted();
  const query = supabase.from('league_sponsors').select('*').eq('league_id', leagueId).order('sort_order').order('id');
  const settingsQuery = supabase.from('league_sponsor_export_settings').select('export_type, settings').eq('league_id', leagueId);
  if (signal) { query.abortSignal(signal); settingsQuery.abortSignal(signal); }
  const [sponsorResult, settingsResult] = await Promise.all([query, settingsQuery]);
  if (sponsorResult.error) throw sponsorResult.error;
  if (settingsResult.error) throw settingsResult.error;
  const sponsors = await Promise.all((sponsorResult.data || []).map(async (sponsor) => {
    try {
      const file = await downloadSponsorFile(sponsor.processed_path);
      return { ...sponsor, imageSrc: await dataUrl(file) };
    } catch (error) {
      console.error('No se pudo cargar el logo de patrocinador', error);
      return { ...sponsor, imageSrc: null };
    }
  }));
  const settings = Object.fromEntries((settingsResult.data || []).map((row) => [row.export_type, normalizeSponsorSettings(row.settings)]));
  return { sponsors, settings };
}

async function removeFiles(paths) {
  const files = paths.filter(Boolean);
  if (!files.length) return;
  try {
    const { error } = await storage().remove(files);
    if (error) console.error('No se pudieron limpiar los archivos del patrocinador', error);
  } catch (error) { console.error('No se pudieron limpiar los archivos del patrocinador', error); }
}

async function uploadFile(folder, name, file, uploaded) {
  validateSponsorFile(file);
  const path = `${folder}/${name}.${EXTENSIONS[file.type]}`;
  const { error } = await storage().upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  uploaded.push(path);
  return path;
}

export async function saveLeagueSponsor(leagueId, previous, draft, image) {
  const id = previous?.id || crypto.randomUUID();
  const updates = {
    name: draft.name.trim(), active: draft.active, display_scale: draft.display_scale,
    tile_color: draft.tile_color || null, updated_at: new Date().toISOString(),
  };
  if (!updates.name || updates.name.length > 100) throw new Error('Escribe un nombre de hasta 100 caracteres.');
  const uploaded = [];
  const folder = `${leagueId}/${id}/${crypto.randomUUID()}`;
  const imageSrc = image ? await dataUrl(image.processed) : previous?.imageSrc;
  let saveStarted = false;
  try {
    if (image) {
      updates.original_path = await uploadFile(folder, 'original', image.original, uploaded);
      updates.processed_path = await uploadFile(folder, 'processed', image.processed, uploaded);
      updates.cutout_path = image.cutout ? await uploadFile(folder, 'cutout', image.cutout, uploaded) : null;
      updates.edit_settings = normalizeLogoEdits(image.settings);
    } else if (!previous) {
      throw new Error('Carga y confirma un logo antes de guardar.');
    }

    const query = previous
      ? supabase.from('league_sponsors').update(updates).eq('league_id', leagueId).eq('id', id).eq('updated_at', previous.updated_at)
      : supabase.from('league_sponsors').insert({ ...updates, id, league_id: leagueId, sort_order: draft.sort_order });
    saveStarted = true;
    const { data, error } = await query.select('*').single();
    if (error) throw error;
    if (image && previous) await removeFiles([previous.original_path, previous.processed_path, previous.cutout_path]);
    return { ...data, imageSrc };
  } catch (error) {
    if (!saveStarted) {
      await removeFiles(uploaded);
    } else if (uploaded.length) {
      // Si se interrumpió la respuesta después de guardar, conservar archivos referenciados.
      try {
        const { data: current, error: readError } = await supabase.from('league_sponsors').select('*').eq('league_id', leagueId).eq('id', id).maybeSingle();
        if (!readError) {
          const referenced = [current?.original_path, current?.processed_path, current?.cutout_path];
          if (current?.processed_path === updates.processed_path) {
            if (previous) await removeFiles([previous.original_path, previous.processed_path, previous.cutout_path]);
            return { ...current, imageSrc };
          }
          await removeFiles(uploaded.filter((file) => !referenced.includes(file)));
        }
      } catch (readError) { console.error('No se pudo verificar la carga del patrocinador', readError); }
    }
    throw error;
  }
}

export async function deleteLeagueSponsor(leagueId, sponsor) {
  const { error } = await supabase.from('league_sponsors').delete().eq('league_id', leagueId).eq('id', sponsor.id).eq('updated_at', sponsor.updated_at).select('id').single();
  if (error) throw error;
  await removeFiles([sponsor.original_path, sponsor.processed_path, sponsor.cutout_path]);
}

export async function reorderLeagueSponsors(leagueId, ids) {
  const { error } = await supabase.rpc('reorder_league_sponsors', { p_league_id: leagueId, p_ids: ids });
  if (error) throw error;
}

export async function saveLeagueSponsorSettings(leagueId, exportType, settings) {
  const normalized = normalizeSponsorSettings(settings);
  const key = `${leagueId}:${exportType}`;
  const queued = pendingSettings.get(key);
  if (queued) {
    queued.next = normalized;
    return queued.promise;
  }

  const entry = { leagueId: String(leagueId), next: normalized, promise: null };
  pendingSettings.set(key, entry);
  entry.promise = (async () => {
    let saved;
    try {
      while (entry.next) {
        const next = entry.next;
        entry.next = null;
        try {
          const { error } = await supabase.from('league_sponsor_export_settings').upsert({
            league_id: leagueId, export_type: exportType, settings: next,
          }, { onConflict: 'league_id,export_type' });
          if (error) throw error;
          saved = next;
        } catch (error) {
          if (!entry.next) throw error;
        }
      }
      return saved;
    } finally {
      pendingSettings.delete(key);
    }
  })();
  return entry.promise;
}
