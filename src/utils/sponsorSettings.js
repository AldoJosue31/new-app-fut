export const SPONSOR_EXPORT_TYPES = ['standings', 'goleadores'];
export const SPONSOR_STYLES = [
  { value: 'integrated', label: 'Integrado' },
  { value: 'strip', label: 'Franja sólida' },
  { value: 'tiles', label: 'Individual' },
  { value: 'hierarchy', label: 'Jerárquico' },
];

const color = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value || '') ? value : fallback;
const bounded = (value, min, max, fallback) => Number.isFinite(Number(value)) && value !== null && value !== ''
  ? Math.min(max, Math.max(min, Number(value))) : fallback;
const ids = (value) => Array.isArray(value) ? [...new Set(value.filter((id) => typeof id === 'string'))] : null;

export function normalizeSponsorSettings(value = {}) {
  const settings = value && typeof value === 'object' ? value : {};
  return {
    enabled: settings.enabled === true,
    position: ['top', 'bottom', 'both'].includes(settings.position) ? settings.position : 'bottom',
    topIds: ids(settings.topIds),
    bottomIds: ids(settings.bottomIds),
    style: SPONSOR_STYLES.some((item) => item.value === settings.style) ? settings.style : 'integrated',
    tone: ['auto', 'light', 'dark', 'custom'].includes(settings.tone) ? settings.tone : 'auto',
    color: color(settings.color, '#ffffff'),
    label: typeof settings.label === 'string' ? settings.label.slice(0, 60) : '',
    height: bounded(settings.height, 76, 144, 108),
    gap: bounded(settings.gap, 8, 36, 20),
    edgeToEdge: settings.edgeToEdge === true,
    singleRow: settings.singleRow === true,
    logoScales: Object.fromEntries(Object.entries(settings.logoScales && typeof settings.logoScales === 'object' && !Array.isArray(settings.logoScales) ? settings.logoScales : {}).filter(([, scale]) => typeof scale === 'number' && Number.isFinite(scale)).map(([id, scale]) => [id, bounded(scale, 0.5, 1.5, 1)])),
  };
}

export function getSponsorBands(sponsors = [], value) {
  const settings = normalizeSponsorSettings(value);
  const active = sponsors.filter((sponsor) => sponsor.active !== false).map((sponsor) => Object.hasOwn(settings.logoScales, sponsor.id) ? { ...sponsor, display_scale: settings.logoScales[sponsor.id] } : sponsor);
  const select = (chosen) => chosen === null ? active : active.filter((sponsor) => chosen.includes(sponsor.id));
  return {
    settings,
    top: settings.enabled && settings.position !== 'bottom' ? select(settings.topIds) : [],
    bottom: settings.enabled && settings.position !== 'top' ? select(settings.bottomIds) : [],
  };
}

export function getSponsorBandMetrics(sponsors, settings) {
  if (!sponsors?.length) return { height: 0, rows: 0, columns: 0 };
  const count = Math.min(sponsors.length, 12);
  const rows = settings.singleRow ? 1 : Math.ceil(count / (settings.style === 'hierarchy' ? 4 : 6));
  const columns = Math.ceil(count / rows);
  return { rows, columns, height: Math.min(252, settings.height * rows + (settings.label ? 24 : 0)) };
}

export function getSponsorRows(sponsors, settings) {
  const shown = sponsors.slice(0, 12);
  const { rows } = getSponsorBandMetrics(shown, settings);
  if (!rows) return [];
  const base = Math.floor(shown.length / rows);
  const extra = shown.length % rows;
  let offset = 0;
  return Array.from({ length: rows }, (_, index) => {
    const count = base + (index < extra ? 1 : 0);
    const row = shown.slice(offset, offset + count);
    offset += count;
    return row;
  });
}

export function getSponsorSpace(bands, gap) {
  return [bands?.top, bands?.bottom].reduce((total, list) => {
    const { height } = getSponsorBandMetrics(list, bands?.settings);
    return total + (height ? height + gap : 0);
  }, 0);
}

export function getSponsorLayoutError(bands) {
  if (bands.top.length > 12 || bands.bottom.length > 12) {
    return 'Selecciona hasta 12 patrocinadores por barra para que sus logos se mantengan legibles.';
  }
  if ([...bands.top, ...bands.bottom].some((sponsor) => !sponsor.imageSrc)) {
    return 'No se pudieron cargar todos los logos. Vuelve a abrir la exportación o ajusta la selección.';
  }
  return '';
}

export const DEFAULT_LOGO_EDITS = Object.freeze({
  zoom: 1, x: 0, y: 0, rotation: 0, aspect: 'auto', trim: true,
  removeBg: false, border: false, borderColor: '#ffffff', borderWidth: 12,
  fill: false, fillColor: '#ffffff',
});

export function normalizeLogoEdits(value = {}) {
  const settings = value || {};
  return {
    zoom: bounded(settings.zoom, 0.5, 3, 1),
    x: bounded(settings.x, -320, 320, 0), y: bounded(settings.y, -320, 320, 0),
    rotation: bounded(settings.rotation, -180, 180, 0),
    aspect: ['auto', 'square', 'wide', 'tall'].includes(settings.aspect) ? settings.aspect : 'auto',
    trim: settings.trim !== false, removeBg: settings.removeBg === true,
    border: settings.border === true, borderColor: color(settings.borderColor, '#ffffff'),
    borderWidth: bounded(settings.borderWidth, 1, 36, 12),
    fill: settings.fill === true, fillColor: color(settings.fillColor, '#ffffff'),
  };
}
