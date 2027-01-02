import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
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

test("gestiona patrocinadores y permite configurar su posición en las exportaciones", async ({ page }, testInfo) => {
  const logo = readFileSync(new URL("../../public/bracket-unity-mark.png", import.meta.url));
  const sponsorId = "84917f55-0e15-4755-9ac3-74c88ba40e07";
  let registered = [{ id: sponsorId, league_id: league.id, name: "Marca de prueba", active: true, display_scale: 1, sort_order: 0, original_path: `${league.id}/${sponsorId}/original.png`, processed_path: `${league.id}/${sponsorId}/processed.png`, cutout_path: null, edit_settings: {}, updated_at: "2026-12-19T00:00:00.000Z" }];
  const settings = [];
  await page.route("**/rest/v1/league_sponsors?**", (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      const row = request.postDataJSON();
      registered = [...registered, row];
      return route.fulfill({ status: 201, json: row });
    }
    return route.fulfill({ json: registered });
  });
  await page.route("**/rest/v1/league_sponsor_export_settings?**", async (route) => {
    if (route.request().method() === "POST") {
      const next = route.request().postDataJSON();
      const index = settings.findIndex((row) => row.league_id === next.league_id && row.export_type === next.export_type);
      if (index === -1) settings.push(next);
      else settings[index] = next;
      return route.fulfill({ status: 201, json: [] });
    }
    return route.fulfill({ json: settings });
  });
  await page.route("**/storage/v1/object/**", (route) => {
    const method = route.request().method();
    if (method === "GET") return route.fulfill({ contentType: "image/png", body: logo });
    return route.fulfill({ status: 200, json: { Key: "sponsors/test.png" } });
  });
  await page.goto("/liga/sponsors");
  await expect(page.getByRole("heading", { name: "Patrocinadores", exact: true })).toBeVisible();
  await page.getByRole("switch", { name: /Mostrar patrocinadores/ }).check();
  await expect(page.getByText("Marca de prueba", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ambas", exact: true }).click();
  await expect(page.locator('[data-sponsor-bars-preview] section[aria-label="Patrocinadores"]')).toHaveCount(2);
  await page.getByRole("button", { name: "Apariencia", exact: true }).click();
  await page.getByRole("button", { name: "Franja sólida", exact: true }).click();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect.poll(() => settings.length).toBe(1);
  expect(settings[0].settings).toMatchObject({ enabled: true, position: "both", style: "strip" });
  const viewport = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth, scrollX: window.scrollX, visualOffset: window.visualViewport?.offsetLeft, headingLeft: document.querySelector('.heading').getBoundingClientRect().left, scrolled: [...document.querySelectorAll('*')].filter((el) => el.scrollLeft > 1).map((el) => ({ name: el.tagName, className: String(el.className), scrollLeft: el.scrollLeft })).slice(0, 10) }));
  expect(viewport.scrollWidth, JSON.stringify(viewport)).toBeLessThanOrEqual(viewport.width + 1);
  expect(viewport.scrollX, JSON.stringify(viewport)).toBe(0);
  expect(viewport.headingLeft, JSON.stringify(viewport)).toBeGreaterThanOrEqual(0);
  expect(viewport.visualOffset || 0, JSON.stringify(viewport)).toBe(0);
  await page.screenshot({ path: testInfo.outputPath("sponsors-preview.png"), fullPage: true });
  await page.getByRole("button", { name: "Agregar patrocinador", exact: true }).click();
  await page.getByText("Nombre", { exact: true }).locator("input").fill("Segunda marca");
  const contrastSamples = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 200;
    const context = canvas.getContext('2d');
    return ['#111111', '#ffffff'].map((color) => {
      context.clearRect(0, 0, 200, 200);
      context.fillStyle = color;
      context.fillRect(color === '#ffffff' ? 65 : 60, color === '#ffffff' ? 55 : 60, 80, 80);
      return canvas.toDataURL('image/png').split(',')[1];
    });
  });
  const logoFileInput = page.locator('input[type="file"][accept="image/png,image/jpeg,image/webp"]');
  const logoEditor = page.getByRole('dialog', { name: 'Editar logo' });
  for (const [index, tone] of ['light', 'dark'].entries()) {
    await logoFileInput.setInputFiles({ name: `contraste-${index}.png`, mimeType: 'image/png', buffer: Buffer.from(contrastSamples[index], 'base64') });
    await expect(logoEditor.locator('.artboard')).toHaveAttribute('data-checker-tone', tone);
    await expect(logoEditor.locator('.crop-corner')).toHaveCount(4);
    await expect(logoEditor.locator('.crop-grid i')).toHaveCount(4);
    if (tone === 'dark') {
      await logoEditor.getByLabel('Formato del logo').selectOption('wide');
      await expect.poll(async () => {
        const box = await logoEditor.locator('.crop-frame').boundingBox();
        return box.width / box.height;
      }).toBeCloseTo(2, 1);
      await logoEditor.getByLabel('Formato del logo').selectOption('square');
      await expect.poll(async () => {
        const box = await logoEditor.locator('.crop-frame').boundingBox();
        return box.width / box.height;
      }).toBeCloseTo(1, 1);
      await logoEditor.getByRole('button', { name: 'Centrar', exact: true }).click();
      const editable = logoEditor.locator('canvas');
      const box = await editable.boundingBox();
      const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const touch = testInfo.project.use.hasTouch ? await page.context().newCDPSession(page) : null;
      const touchEvent = (type, x, y) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
      if (touch) await touchEvent('touchStart', center.x, center.y);
      else {
        await page.mouse.move(center.x, center.y);
        await page.mouse.down();
      }
      const move = (x, y) => touch ? touchEvent('touchMove', x, y) : page.mouse.move(x, y);
      await move(center.x + 35, center.y + 30);
      await move(center.x + 4, center.y + 30);
      await expect(logoEditor.locator('[data-axis="x"]')).toHaveAttribute('data-active', 'true');
      await expect(logoEditor.locator('[data-axis="y"]')).toHaveAttribute('data-active', 'false');
      await move(center.x + 4, center.y + 4);
      if (touch) {
        await touchEvent('touchEnd');
        await touch.detach();
      } else await page.mouse.up();
      await expect(logoEditor.locator('[data-axis="y"]')).toHaveAttribute('data-active', 'true');
      await expect(logoEditor.locator('[data-axis="x"]')).toHaveAttribute('data-active', 'true');
      const visibleCenter = await editable.evaluate((canvas) => {
        const { width, height } = canvas;
        const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
        let minX = width, minY = height, maxX = 0, maxY = 0;
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4 + 3] < 12) continue;
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
        return { x: (minX + maxX + 1) / 2 - width / 2, y: (minY + maxY + 1) / 2 - height / 2 };
      });
      expect(Math.abs(visibleCenter.x)).toBeLessThan(1.5);
      expect(Math.abs(visibleCenter.y)).toBeLessThan(1.5);
      await page.screenshot({ path: testInfo.outputPath('sponsor-center-guides.png') });
      await expect(logoEditor.locator('[data-axis="x"]')).toHaveAttribute('data-active', 'false', { timeout: 1800 });
      await expect(logoEditor.locator('[data-axis="y"]')).toHaveAttribute('data-active', 'false', { timeout: 1800 });
      await logoEditor.getByRole('button', { name: 'Cuadrícula', exact: true }).click();
      await expect(logoEditor.locator('.crop-grid')).toHaveCount(0);
      await expect(logoEditor.locator('.crop-corner')).toHaveCount(4);
    }
    await logoEditor.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(logoEditor).toHaveCount(0);
  }
  await expect(page.getByText('Pegar con Ctrl/Cmd + V')).toBeVisible();
  const pasted = await page.getByText('Nombre', { exact: true }).locator('input').evaluate((input, encoded) => {
    const textClipboard = new DataTransfer();
    textClipboard.setData('text/plain', 'Marca');
    const textPaste = new ClipboardEvent('paste', { clipboardData: textClipboard, bubbles: true, cancelable: true });
    input.dispatchEvent(textPaste);
    const clipboard = new DataTransfer();
    const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
    clipboard.items.add(new File([bytes], 'marca.png', { type: 'image/png' }));
    const imagePaste = new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true });
    input.dispatchEvent(imagePaste);
    return { textPrevented: textPaste.defaultPrevented, imagePrevented: imagePaste.defaultPrevented };
  }, logo.toString('base64'));
  expect(pasted).toEqual({ textPrevented: false, imagePrevented: true });
  await expect(page.getByRole("dialog", { name: "Editar logo" })).toBeVisible();
  const editorPreview = page.locator('.artboard canvas');
  await page.getByRole("slider", { name: /Rotación/ }).fill("25");
  await page.getByRole('button', { name: 'Fondo y contorno' }).click();
  await page.getByRole("checkbox", { name: "Contorno del logo" }).check();
  await page.getByRole('slider', { name: 'Grosor', exact: true }).fill('16');
  await expect(editorPreview).toBeInViewport({ ratio: 0.95 });
  await expect(page.getByRole('button', { name: 'Centrar', exact: true })).toBeInViewport({ ratio: 0.95 });
  await expect(page.getByRole('button', { name: 'Restablecer', exact: true })).toBeInViewport({ ratio: 0.95 });
  await page.getByRole('button', { name: 'Encuadre', exact: true }).click();
  await expect(page.getByRole('slider', { name: /Rotación/ })).toHaveValue('25');
  await page.getByRole('button', { name: 'Fondo y contorno' }).click();
  await page.screenshot({ path: testInfo.outputPath("sponsor-editor.png"), fullPage: true });
  await page.getByRole("button", { name: "Aplicar ajustes" }).click();
  await page.getByRole("button", { name: "Guardar patrocinador" }).click();
  await page.getByRole("button", { name: /Biblioteca/ }).click();
  await expect(page.locator('.sponsor-row').getByText("Segunda marca", { exact: true })).toBeVisible();
  expect(registered[1].edit_settings).toMatchObject({ rotation: 25, border: true, borderWidth: 16 });
  await page.reload();
  await expect(page.locator('.placement-table').getByText("Segunda marca", { exact: true })).toBeVisible();
  await expect(page.locator('[data-sponsor-bars-preview] section[aria-label="Patrocinadores"]')).toHaveCount(2);
  settings.push({ league_id: league.id, export_type: "goleadores", settings: { enabled: true, position: "bottom", style: "integrated" } });
  const secondDivision = { ...division, id: 95, name: 'Segunda' };
  const secondTournament = { ...tournament, id: 124, division_id: 95, division: secondDivision };
  await page.route('**/rest/v1/divisions?**', (route) => route.fulfill({ json: [division, secondDivision] }));
  await page.route('**/api/divisions/95/workspace', (route) => route.fulfill({ json: { division: secondDivision, league, activeTournament: secondTournament, teams, matches, standings: [] } }));
  await page.route("**/rest/v1/tournaments?**", (route) => {
    const object = route.request().headers().accept?.includes("application/vnd.pgrst.object+json");
    const params = new URL(route.request().url()).searchParams;
    const selected = params.get('id') === 'eq.124' || params.get('division_id') === 'eq.95' ? secondTournament : tournament;
    const record = { ...selected, division: { ...selected.division, league } };
    return route.fulfill({ json: object ? record : [record] });
  });
  for (const [tab, title, count] of [["standings", "Exportar Tabla", 2], ["goleadores", "Exportar tabla de goleo", 1]]) {
    await page.goto(`/division/94/torneos/123/${tab}`);
    await page.getByTitle(title, { exact: true }).click();
    const currentSlide = page.locator('[data-standings-slide][data-current="true"]');
    await expect(currentSlide.locator('section[aria-label="Patrocinadores"]')).toHaveCount(count);
    await expect(currentSlide.locator('section[aria-label="Patrocinadores"] img').first()).toHaveJSProperty("complete", true);
    const previewSize = await page.locator('.preview-viewport').boundingBox();
    if (!testInfo.project.use.hasTouch) {
      expect(previewSize.width).toBeGreaterThan(1180);
    }
    await page.getByRole("button", { name: /Patrocinadores Visibles/ }).click();
    await expect(page.getByRole('complementary', { name: 'Patrocinadores' })).toBeVisible();
    const openPreviewSize = await page.locator('.preview-viewport').boundingBox();
    expect(openPreviewSize.height).toBeGreaterThan(170);
    if (!testInfo.project.use.hasTouch) expect(openPreviewSize.height).toBeGreaterThanOrEqual(previewSize.height - 2);
    await page.getByRole("switch", { name: /Mostrar patrocinadores/ }).uncheck();
    await expect(currentSlide.locator('section[aria-label="Patrocinadores"]')).toHaveCount(0);
    await expect(page.getByText('Guardado para todas las divisiones')).toBeVisible();
    expect(settings.find((row) => row.export_type === tab).settings.enabled).toBe(false);
    await page.getByRole("switch", { name: /Mostrar patrocinadores/ }).check();
    await expect(currentSlide.locator('section[aria-label="Patrocinadores"]')).toHaveCount(count);
    await page.getByRole('button', { name: 'Apariencia', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Integrado', exact: true })).toBeVisible();
    await page.getByRole('checkbox', { name: 'De borde a borde' }).check();
    await expect(page.getByRole('slider', { name: 'Tamaño del logo de Marca de prueba' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Distribución', exact: true }).click();
    const logoRow = page.getByRole('row', { name: /Marca de prueba/ });
    await logoRow.getByRole('slider', { name: 'Tamaño del logo de Marca de prueba', exact: true }).fill('1.3');
    await expect(page.getByRole('slider', { name: 'Tamaño del logo de Segunda marca', exact: true })).toHaveValue('1');
    await expect(page.getByText('Guardado para todas las divisiones')).toBeVisible();
    expect(settings.find((row) => row.export_type === tab).settings).toMatchObject({ enabled: true, edgeToEdge: true, logoScales: { [sponsorId]: 1.3 } });
    await page.screenshot({ path: testInfo.outputPath(`${tab}-sponsor-inspector.png`) });
    await page.getByRole("button", { name: /Patrocinadores Visibles/ }).click();
    await page.getByRole('button', { name: 'Datos', exact: true }).click();
    await expect(page.getByRole('switch', { name: /fecha de generación/ })).toBeVisible();
    await page.getByRole('button', { name: 'Diseño', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Personalizar', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar panel de configuración' }).click();
    await page.screenshot({ path: testInfo.outputPath(`${tab}-sponsors.png`) });
    if (!testInfo.project.use.hasTouch) {
      const downloadPromise = page.waitForEvent("download");
      await page.getByRole("button", { name: "Descargar", exact: true }).click();
      const download = await downloadPromise;
      const png = readFileSync(await download.path());
      expect(png.readUInt32BE(16)).toBe(2160);
      expect(png.readUInt32BE(20)).toBe(2700);
      const logoPixels = await page.evaluate(async (encoded) => {
        const img = new Image();
        img.src = `data:image/png;base64,${encoded}`;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width; canvas.height = img.height;
        const context = canvas.getContext('2d');
        context.drawImage(img, 0, 0);
        const { data } = context.getImageData(0, img.height - 240, img.width, 240);
        let count = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i] < 80 && data[i + 1] > 140 && data[i + 2] > 140) count += 1;
        return count;
      }, png.toString('base64'));
      expect(logoPixels).toBeGreaterThan(25);
    }
    await page.goto(`/division/95/torneos/124/${tab}`);
    await page.getByTitle(title, { exact: true }).click();
    await expect(currentSlide.locator('section[aria-label="Patrocinadores"]')).toHaveCount(count);
    await page.getByRole('button', { name: /Patrocinadores Visibles/ }).click();
    await page.getByRole('button', { name: 'Apariencia', exact: true }).click();
    await expect(page.getByRole('checkbox', { name: 'De borde a borde' })).toBeChecked();
    await page.getByRole('button', { name: 'Distribución', exact: true }).click();
    await expect(page.getByRole('slider', { name: 'Tamaño del logo de Marca de prueba', exact: true })).toHaveValue('1.3');
  }
  await page.goto('/liga/sponsors');
  await page.getByRole('button', { name: 'Apariencia', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'De borde a borde' })).toBeChecked();
  await page.getByRole('button', { name: 'Distribución', exact: true }).click();
  await expect(page.getByRole('slider', { name: 'Tamaño del logo de Marca de prueba', exact: true })).toHaveValue('1.3');
});

test("distribuye varios logos sin solapamientos y conserva las asignaciones por barra", async ({ page }, testInfo) => {
  const logoImages = await page.evaluate(() => {
    const shapes = [[280, 64], [68, 240], [120, 120], [240, 100]];
    return Array.from({ length: 12 }, (_, index) => {
      const [width, height] = shapes[index % shapes.length];
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const context = canvas.getContext('2d');
      context.fillStyle = `hsl(${index * 29} 70% 35%)`;
      context.fillRect(0, 0, width, height);
      context.fillStyle = '#fff';
      context.font = `bold ${Math.min(width, height) * 0.5}px Arial`;
      context.textAlign = 'center'; context.textBaseline = 'middle';
      context.fillText(`M${index + 1}`, width / 2, height / 2);
      return { base64: canvas.toDataURL('image/png').split(',')[1], color: [...context.getImageData(0, 0, 1, 1).data].slice(0, 3) };
    });
  });
  const sponsors = Array.from({ length: 12 }, (_, index) => {
    const id = `84917f55-0e15-4755-9ac3-${String(index + 1).padStart(12, '0')}`;
    return { id, league_id: league.id, name: `Marca ${String(index + 1).padStart(2, '0')}`, active: true, display_scale: [0.5, 1, 1.5, 1.25][index % 4], sort_order: index, original_path: `${league.id}/${id}/original.png`, processed_path: `${league.id}/${id}/processed.png`, cutout_path: null, edit_settings: {}, updated_at: '2026-12-19T00:00:00.000Z' };
  });
  const storedSettings = [
    { league_id: league.id, export_type: 'standings', settings: { enabled: true, position: 'both', style: 'integrated', gap: 36, height: 76 } },
    { league_id: league.id, export_type: 'goleadores', settings: { enabled: true, position: 'both', style: 'hierarchy', topIds: sponsors.slice(9).map((item) => item.id), bottomIds: sponsors.slice(0, 9).map((item) => item.id), gap: 36, height: 76 } },
  ];
  await page.route('**/rest/v1/league_sponsors?**', (route) => route.fulfill({ json: sponsors }));
  await page.route('**/rest/v1/league_sponsor_export_settings?**', (route) => {
    if (route.request().method() === 'POST') {
      const next = route.request().postDataJSON();
      const index = storedSettings.findIndex((item) => item.export_type === next.export_type);
      storedSettings[index] = next;
      return route.fulfill({ status: 201, json: [] });
    }
    return route.fulfill({ json: storedSettings });
  });
  await page.route('**/storage/v1/object/**', (route) => {
    const index = sponsors.findIndex(({ id }) => route.request().url().includes(id));
    return route.fulfill({ contentType: 'image/png', body: Buffer.from(logoImages[index < 0 ? 0 : index].base64, 'base64') });
  });
  await page.route('**/rest/v1/tournaments?**', (route) => {
    const object = route.request().headers().accept?.includes('application/vnd.pgrst.object+json');
    const record = { ...tournament, division: { ...division, league } };
    return route.fulfill({ json: object ? record : [record] });
  });

  const assertBar = async (scope, position, indices) => {
    const bar = scope.locator(`[data-sponsor-position="${position}"]`);
    await expect(bar.locator('[data-sponsor-id]')).toHaveCount(indices.length);
    const ids = await bar.locator('[data-sponsor-id]').evaluateAll((items) => items.map((item) => item.dataset.sponsorId));
    expect(ids).toEqual(indices.map((index) => sponsors[index].id));
    await bar.locator('img').evaluateAll((images) => Promise.all(images.map((image) => image.decode())));
    const result = await bar.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const cells = [...element.querySelectorAll('[data-sponsor-id]')].map((cell) => {
        const image = cell.querySelector('img');
        return { cell: cell.getBoundingClientRect(), image: image?.getBoundingClientRect(), fit: image && getComputedStyle(image).objectFit, imageLoaded: image?.complete && image?.naturalWidth > 0 };
      });
      const exceeds = (inner, outer) => inner.left < outer.left - 0.75 || inner.right > outer.right + 0.75 || inner.top < outer.top - 0.75 || inner.bottom > outer.bottom + 0.75;
      const overflow = cells.some(({ cell, image, fit, imageLoaded }) => !imageLoaded || !image || cell.width <= 0 || cell.height <= 0 || image.width <= 0 || image.height <= 0 || fit !== 'contain' || exceeds(cell, rect) || exceeds(image, cell));
      const overlap = cells.some(({ cell }, index) => cells.slice(index + 1).some(({ cell: other }) => Math.min(cell.right, other.right) - Math.max(cell.left, other.left) > 0.75 && Math.min(cell.bottom, other.bottom) - Math.max(cell.top, other.top) > 0.75));
      const rows = [...element.querySelectorAll('[data-sponsor-row]')].map((row) => row.querySelectorAll('[data-sponsor-id]').length);
      return { overflow, overlap, rows };
    });
    expect(result.overflow, `${position}: ${JSON.stringify(result)}`).toBe(false);
    expect(result.overlap, `${position}: ${JSON.stringify(result)}`).toBe(false);
    expect(Math.max(...result.rows) - Math.min(...result.rows)).toBeLessThanOrEqual(1);
    return result.rows;
  };

  await page.goto('/liga/sponsors');
  const fullPreview = page.locator('.preview-stage');
  await page.getByRole('button', { name: /Biblioteca/ }).click();
  const thumbnails = page.locator('.logo-thumbnail img');
  await expect(thumbnails).toHaveCount(12);
  expect(await thumbnails.evaluateAll((images) => images.every((image) => {
    const bounds = image.getBoundingClientRect();
    const parent = image.parentElement.getBoundingClientRect();
    return bounds.left >= parent.left - 0.5 && bounds.right <= parent.right + 0.5 && bounds.top >= parent.top - 0.5 && bounds.bottom <= parent.bottom + 0.5;
  }))).toBe(true);
  await page.getByRole('button', { name: 'Configurar barras', exact: true }).click();
  await page.getByRole('button', { name: 'Imagen completa', exact: true }).click();
  await page.getByRole('button', { name: 'Apariencia', exact: true }).click();
  const all = Array.from({ length: 12 }, (_, index) => index);
  for (const style of ['Integrado', 'Franja sólida', 'Individual', 'Jerárquico']) {
    await page.getByRole('button', { name: style, exact: true }).click();
    await assertBar(fullPreview, 'top', all);
    await assertBar(fullPreview, 'bottom', all);
  }
  await page.getByRole('button', { name: 'Historia', exact: true }).click();
  await assertBar(fullPreview, 'top', all);
  await assertBar(fullPreview, 'bottom', all);

  await page.getByRole('button', { name: 'Barras', exact: true }).click();
  const barPreview = page.locator('[data-sponsor-bars-preview]');
  await expect(barPreview).toBeVisible();
  await page.getByRole('button', { name: 'Distribución', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Todos arriba', exact: true }).uncheck();
  await page.getByRole('checkbox', { name: 'Todos abajo', exact: true }).uncheck();
  const top = all.slice(0, 7);
  const bottom = all.slice(7);
  for (const index of top) await page.getByRole('checkbox', { name: `Mostrar ${sponsors[index].name} arriba`, exact: true }).check();
  for (const index of bottom) await page.getByRole('checkbox', { name: `Mostrar ${sponsors[index].name} abajo`, exact: true }).check();
  await page.getByRole('button', { name: 'Apariencia', exact: true }).click();
  await page.getByRole('button', { name: 'Integrado', exact: true }).click();
  await page.getByRole('button', { name: 'Distribución', exact: true }).click();
  expect(await assertBar(barPreview, 'top', top)).toEqual([4, 3]);
  expect(await assertBar(barPreview, 'bottom', bottom)).toEqual([5]);
  await page.getByRole('checkbox', { name: `Mostrar ${sponsors[0].name} abajo`, exact: true }).check();
  const both = [0, ...bottom];
  await assertBar(barPreview, 'bottom', both);
  await page.locator('.placement-table').screenshot({ path: testInfo.outputPath('sponsor-placement.png') });
  await page.getByRole('button', { name: 'Goleadores', exact: true }).click();
  await page.getByRole('button', { name: 'Apariencia', exact: true }).click();
  await page.getByRole('slider', { name: 'Altura de barra', exact: true }).fill('80');
  await page.getByRole('checkbox', { name: 'De borde a borde' }).check();
  await page.getByRole('checkbox', { name: 'Una sola fila horizontal' }).check();
  await page.getByRole('button', { name: 'Tabla general', exact: true }).click();
  await page.getByRole('checkbox', { name: 'De borde a borde' }).check();
  await page.getByRole('checkbox', { name: 'Una sola fila horizontal' }).check();
  await page.getByRole('button', { name: 'Distribución', exact: true }).click();
  await page.getByRole('slider', { name: 'Tamaño del logo de Marca 01', exact: true }).fill('1.2');
  await expect(page.getByText('2 exportaciones · Sin guardar', { exact: true })).toBeVisible();
  await assertBar(barPreview, 'top', top);
  await assertBar(barPreview, 'bottom', both);
  if (testInfo.project.use.hasTouch) {
    await page.locator('.inspector-panel').scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeInViewport({ ratio: 0.95 });
  }
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect.poll(() => storedSettings[0].settings.topIds).toEqual(top.map((index) => sponsors[index].id));
  await expect.poll(() => storedSettings[1].settings.height).toBe(80);
  await expect.poll(() => storedSettings[0].settings.logoScales[sponsors[0].id]).toBe(1.2);
  await page.getByRole('button', { name: 'Ampliar barras' }).click();
  const dialog = page.getByRole('dialog', { name: 'Vista previa de las barras' });
  await assertBar(dialog, 'top', top);
  await assertBar(dialog, 'bottom', both);
  await page.screenshot({ path: testInfo.outputPath('multiple-sponsors-bars.png') });
  await dialog.getByRole('button', { name: 'Cerrar vista previa' }).click();
  await page.reload();
  await assertBar(barPreview, 'top', top);
  await assertBar(barPreview, 'bottom', both);
  await page.screenshot({ path: testInfo.outputPath('new-sponsor-workspace.png'), fullPage: true });

  for (const [tab, button, topIds, bottomIds] of [['standings', 'Exportar Tabla', top, both], ['goleadores', 'Exportar tabla de goleo', [9, 10, 11], all.slice(0, 9)]]) {
    await page.goto(`/division/94/torneos/123/${tab}`);
    await page.getByTitle(button, { exact: true }).click();
    const slide = page.locator('[data-standings-slide][data-current="true"]');
    await assertBar(slide, 'top', topIds);
    await assertBar(slide, 'bottom', bottomIds);
    const edgeBounds = await slide.evaluate((element) => {
      const page = element.querySelector('.slide-image > div').getBoundingClientRect();
      return ['top', 'bottom'].map((position) => {
        const bar = element.querySelector(`[data-sponsor-position="${position}"]`);
        const bounds = bar.getBoundingClientRect();
        return { left: Math.abs(bounds.left - page.left), right: Math.abs(bounds.right - page.right), edge: Math.abs(bounds[position] - page[position]), rows: bar.querySelectorAll('[data-sponsor-row]').length };
      });
    });
    for (const bounds of edgeBounds) {
      expect(bounds.left).toBeLessThan(1);
      expect(bounds.right).toBeLessThan(1);
      expect(bounds.edge).toBeLessThan(1);
      expect(bounds.rows).toBe(1);
    }
    await page.screenshot({ path: testInfo.outputPath(`${tab}-multiple-sponsors.png`) });
    if (!testInfo.project.use.hasTouch) {
      const positions = await slide.evaluate((element) => {
        const root = element.querySelector('.slide-image > div').getBoundingClientRect();
        return [...element.querySelectorAll('[data-sponsor-id]')].map((cell) => {
          const image = cell.querySelector('img');
          const rect = image.getBoundingClientRect();
          const fit = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
          const width = image.naturalWidth * fit;
          const height = image.naturalHeight * fit;
          return { id: cell.dataset.sponsorId, x: (rect.left + rect.width / 2 - width * 0.25 - root.left) / root.width, y: (rect.top + rect.height / 2 - height * 0.25 - root.top) / root.height };
        });
      });
      const downloadPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Descargar', exact: true }).click();
      const png = readFileSync(await (await downloadPromise).path());
      const pixels = await page.evaluate(async ({ encoded, positions: points }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${encoded}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width; canvas.height = image.height;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        return points.map(({ id, x, y }) => ({ id, color: [...context.getImageData(Math.round(x * image.width), Math.round(y * image.height), 1, 1).data].slice(0, 3) }));
      }, { encoded: png.toString('base64'), positions });
      for (const { id, color } of pixels) {
        const expected = logoImages[sponsors.findIndex((sponsor) => sponsor.id === id)].color;
        expect(Math.max(...color.map((channel, index) => Math.abs(channel - expected[index]))), `Logo ${id} en PNG de ${tab}`).toBeLessThan(20);
      }
    }
  }
});

test("el menú de cuenta del sidebar compacto permite navegar y cerrar sesión", async ({ page, isMobile }) => {
  test.skip(isMobile, "El sidebar compacto se muestra en escritorio");
  await page.goto("/dashboard");

  const trigger = page.locator("#app-sidebar").getByRole("button", { name: "Mi cuenta" });
  const menu = page.getByRole("menu", { name: "Cuenta", exact: true });
  const account = menu.getByRole("menuitem", { name: "Mi cuenta" });
  const logout = menu.getByRole("menuitem", { name: "Cerrar sesión" });

  await trigger.click();
  await expect(account).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(logout).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await logout.click();
  await expect(menu).toBeHidden();
  await expect(page.getByRole("button", { name: "Salir", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();

  await trigger.press("Enter");
  await account.click();
  await expect(page).toHaveURL(/\/configuracion\?tab=cuenta$/);
  await expect(page.getByRole("textbox", { name: "Nombre completo" })).toBeVisible();
});

test("resalta y selecciona divisiones del sidebar compacto al mantener pulsado el ratón", async ({ page }, testInfo) => {
  test.skip(testInfo.project.use.hasTouch, "El sidebar compacto se muestra en pantallas de escritorio");
  await page.setViewportSize({ width: 1280, height: 650 });
  await page.addInitScript(() => window.localStorage.setItem("theme", "light"));
  await page.route("**/rest/v1/divisions?**", (route) => route.fulfill({
    json: [division, { ...division, id: 95, name: "Segunda" }, { ...division, id: 96, name: "Tercera" }],
  }));

  await page.goto("/dashboard");
  const sidebar = page.locator("#app-sidebar");
  const logout = sidebar.getByRole("button", { name: "Cerrar sesión" });
  await expect(logout).toHaveCount(0);
  const trigger = sidebar.getByRole("button", { name: /^Cambiar división/ });
  const menu = page.getByRole("menu", { name: "Divisiones" });
  const option = (name) => menu.getByRole("menuitemradio", { name, exact: true });

  await trigger.click();
  await expect(menu).toHaveCSS("background-color", "rgb(255, 255, 255)");
  const [triggerBounds, menuBounds] = await Promise.all([trigger.boundingBox(), menu.boundingBox()]);
  const triggerCenter = triggerBounds.y + triggerBounds.height / 2;
  const menuCenter = menuBounds.y + menuBounds.height / 2;
  expect(Math.abs(triggerCenter - menuCenter)).toBeLessThanOrEqual(1);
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
  await expect(logout).toBeVisible();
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
  const accountBottomOffset = () => sidebar.locator(".account-panel").evaluate((panel) =>
    Math.abs(panel.getBoundingClientRect().bottom - window.visualViewport.height));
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
  await expect.poll(accountBottomOffset).toBeLessThanOrEqual(1);
  await expect(sidebar.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();

  await page.mouse.move(100, 200);
  await page.mouse.wheel(0, 1000);
  await expect.poll(() => sidebar.evaluate((panel) => panel.scrollTop)).toBeGreaterThan(0);
  await expect.poll(accountBottomOffset).toBeLessThanOrEqual(1);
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

test("el sidebar móvil ajusta sus botones y opciones al 100% sin scroll", async ({ page, isMobile }, testInfo) => {
  test.skip(!isMobile, "Verifica el ajuste responsivo del menú móvil");

  await page.goto("/configuracion");
  const sidebar = page.locator("#app-sidebar");
  const trigger = page.getByRole("button", { name: "Abrir menú" });
  await expect(trigger).toBeVisible();
  await trigger.evaluate((button) => button.click());
  await expect(sidebar).toHaveAttribute("data-open", "true");

  for (const viewport of [
    { width: 375, height: 560 },
    { width: 360, height: 640 },
    { width: 375, height: 667 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => sidebar.evaluate((panel) => ({
      overflow: panel.scrollHeight - panel.clientHeight,
      bottomGap: Math.abs(panel.getBoundingClientRect().bottom - window.visualViewport.height),
    }))).toEqual({ overflow: 0, bottomGap: 0 });

    const controls = [
      sidebar.getByRole("link", { name: "Partidos" }),
      sidebar.getByRole("link", { name: "Torneos" }),
      sidebar.getByRole("link", { name: "Equipos" }),
      sidebar.getByRole("link", { name: "Mi Liga" }),
      sidebar.locator(".theme-toggle-row .toggle"),
      sidebar.getByRole("combobox", { name: "División actual" }),
      sidebar.getByRole("link", { name: "Configuración" }),
      sidebar.getByRole("link", { name: "Mi cuenta" }),
      sidebar.getByRole("button", { name: "Cerrar sesión" }),
    ];

    for (const control of controls) {
      await expect(control).toBeVisible();
      await expect(control).toBeInViewport({ ratio: 1 });
    }

    await page.screenshot({
      path: testInfo.outputPath(`mobile-sidebar-${viewport.width}x${viewport.height}.png`),
    });
  }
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
