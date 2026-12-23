import test from 'node:test';
import assert from 'node:assert/strict';
import { getSponsorBands, getSponsorBandMetrics, getSponsorLayoutError, getSponsorRows, getSponsorSpace, normalizeLogoEdits, normalizeSponsorSettings } from '../src/utils/sponsorSettings.js';
import { normalizeStandingsExportSettings } from '../src/components/organismos/tabs/torneos/exports/standings/standingsExportPreferences.js';

const sponsors = [{ id: 'a', active: true, imageSrc: 'image' }, { id: 'b', active: false, imageSrc: 'image' }, { id: 'c', active: true, imageSrc: 'image' }];

test('las barras heredan patrocinadores activos y permiten selecciones independientes', () => {
  const bands = getSponsorBands(sponsors, { enabled: true, position: 'both', topIds: ['a', 'b', 'missing'], bottomIds: null });
  assert.deepEqual(bands.top.map(({ id }) => id), ['a']);
  assert.deepEqual(bands.bottom.map(({ id }) => id), ['a', 'c']);
  assert.deepEqual(getSponsorBands(sponsors, { enabled: true, bottomIds: [] }).bottom, []);
  assert.equal(getSponsorSpace(getSponsorBands(sponsors, {}), 12), 0);
  assert.equal(getSponsorSpace(bands, 12), 240);
});

test('el espacio de cada barra considera las filas y avisa si faltan logos o hay demasiados', () => {
  const many = Array.from({ length: 13 }, (_, index) => ({ id: `${index}`, active: true, imageSrc: 'image' }));
  const bands = getSponsorBands(many, { enabled: true, position: 'bottom', height: 100 });
  assert.equal(getSponsorBandMetrics(bands.bottom, bands.settings).rows, 2);
  assert.match(getSponsorLayoutError(bands), /hasta 12/);
  assert.match(getSponsorLayoutError(getSponsorBands([{ id: 'a' }], { enabled: true })), /cargar todos/);
});

test('distribuye las filas de 1 a 12 logos de forma equilibrada y conserva el orden', () => {
  const all = Array.from({ length: 12 }, (_, index) => ({ id: `${index}` }));
  for (const style of ['integrated', 'strip', 'tiles', 'hierarchy']) {
    for (let count = 1; count <= 12; count += 1) {
      const selected = all.slice(0, count);
      const settings = normalizeSponsorSettings({ style });
      const rows = getSponsorRows(selected, settings);
      assert.deepEqual(rows.flat(), selected);
      assert.ok(Math.max(...rows.map((row) => row.length)) <= (style === 'hierarchy' ? 4 : 6));
      assert.ok(Math.max(...rows.map((row) => row.length)) - Math.min(...rows.map((row) => row.length)) <= 1);
    }
  }
  assert.deepEqual(getSponsorRows(all.slice(0, 7), normalizeSponsorSettings()).map((row) => row.length), [4, 3]);
  assert.deepEqual(getSponsorRows(all.slice(0, 10), normalizeSponsorSettings({ style: 'hierarchy' })).map((row) => row.length), [4, 3, 3]);
});

test('las preferencias antiguas heredan la liga y los ajustes nuevos se normalizan', () => {
  assert.equal(normalizeStandingsExportSettings({ version: 1 }).sponsorSettings, null);
  const saved = normalizeStandingsExportSettings({ version: 1, sponsorSettings: { enabled: true, position: 'top', style: 'invalid', height: 999, topIds: ['a', 'a', 1] } });
  assert.deepEqual(saved.sponsorSettings, normalizeSponsorSettings({ enabled: true, position: 'top', height: 144, topIds: ['a'] }));
  assert.equal(normalizeLogoEdits({ zoom: 100, borderColor: 'transparent' }).zoom, 3);
  assert.equal(normalizeLogoEdits({ zoom: 100, borderColor: 'transparent' }).borderColor, '#ffffff');
});

test('el tamaño individual y la fila horizontal se guardan por exportación', () => {
  const all = Array.from({ length: 12 }, (_, index) => ({ id: `${index}`, display_scale: 1 }));
  const bands = getSponsorBands(all, { enabled: true, edgeToEdge: true, singleRow: true, logoScales: { 0: 1.25, 1: 0.8 } });
  assert.equal(bands.settings.edgeToEdge, true);
  assert.equal(getSponsorRows(bands.bottom, bands.settings).length, 1);
  assert.equal(bands.bottom[0].display_scale, 1.25);
  assert.equal(bands.bottom[1].display_scale, 0.8);
  assert.equal(all[0].display_scale, 1);
});
