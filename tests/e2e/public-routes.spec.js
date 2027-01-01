import { expect, test } from "@playwright/test";

const publicRoutes = [
  {
    pathname: "/",
    expectedText: /Gestiona tu liga de fútbol/i,
    expectedStatus: 200,
  },
  {
    pathname: "/landing",
    expectedText: /Gestiona tu liga de fútbol/i,
    expectedStatus: 200,
  },
  {
    pathname: "/login",
    expectedText: /Ingresar/i,
    expectedStatus: 200,
  },
  {
    pathname: "/share/standings/invalido",
    expectedText: /No pudimos encontrar el torneo/i,
    expectedStatus: 404,
  },
  {
    pathname: "/invitation/invalido",
    expectedText: /El enlace esta incompleto/i,
    expectedStatus: 200,
  },
  {
    pathname: "/delegate/invitation/invalido",
    expectedText: /El enlace esta incompleto/i,
    expectedStatus: 200,
  },
];

for (const route of publicRoutes) {
  test(`${route.pathname} supports direct navigation`, async ({ page }) => {
    const consoleErrors = [];
    const pageErrors = [];
    const serverErrors = [];

    page.on("console", (message) => {
      if (message.type() === "error") {
        consoleErrors.push(message.text());
      }
    });
    page.on("pageerror", (error) => {
      pageErrors.push(error.message);
    });
    page.on("response", (response) => {
      if (response.status() >= 500) {
        serverErrors.push(`${response.status()} ${response.url()}`);
      }
    });

    const response = await page.goto(route.pathname, {
      waitUntil: "domcontentloaded",
    });

    expect(response?.status()).toBe(route.expectedStatus);
    const expectedText =
      ["/", "/landing"].includes(route.pathname)
        ? /Gestiona tu liga/i
        : route.expectedText;
    await expect(page.getByText(expectedText).first()).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator("#modal-root")).toHaveCount(1);
    await expect
      .poll(() =>
        page.evaluate(() => window.getComputedStyle(document.body).backgroundColor),
      )
      .toMatch(/rgb\(237, 243, 251\)|rgb\(19, 31, 36\)/);
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText(expectedText).first()).toBeVisible({
      timeout: 30_000,
    });

    const hydrationOrStyleErrors = consoleErrors.filter((message) =>
      /hydration|hydrated|server-rendered html|did not match|styled-components/i.test(
        message,
      ),
    );
    expect(hydrationOrStyleErrors).toEqual([]);

    if (
      route.pathname === "/landing" &&
      (await page.evaluate(() => window.innerWidth <= 900))
    ) {
      const menuButton = page.getByRole("button", {
        name: "Menú",
        exact: true,
      });
      await expect(menuButton).toBeVisible();
      await menuButton.click();
      await expect(
        page.getByRole("button", {
          name: "Cerrar menú",
          exact: true,
        }),
      ).toHaveAttribute("aria-expanded", "true");
      await expect(
        page.getByRole("navigation", {
          name: "Navegación móvil",
          exact: true,
        }),
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(menuButton).toHaveAttribute("aria-expanded", "false");
    }
  });
}

test("unknown routes render the application 404", async ({ page }) => {
  const pageErrors = [];
  const serverErrors = [];

  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });
  page.on("response", (response) => {
    if (response.status() >= 500) {
      serverErrors.push(`${response.status()} ${response.url()}`);
    }
  });

  const response = await page.goto("/ruta-que-no-existe-m11", {
    waitUntil: "domcontentloaded",
  });

  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", {
      name: "Página no encontrada",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Volver al inicio" })).toHaveAttribute(
    "href",
    "/",
  );
  await expect(page.locator("#modal-root")).toHaveCount(1);
  expect(pageErrors).toEqual([]);
  expect(serverErrors).toEqual([]);

  const reloadResponse = await page.reload({
    waitUntil: "domcontentloaded",
  });
  expect(reloadResponse?.status()).toBe(404);
  await expect(
    page.getByRole("heading", {
      name: "Página no encontrada",
      exact: true,
    }),
  ).toBeVisible();
});

test.describe("reduced motion", () => {
  test.use({
    contextOptions: {
      reducedMotion: "reduce",
    },
  });

  test("landing disables decorative motion", async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => {
      pageErrors.push(error.message);
    });

    const response = await page.goto("/landing", {
      waitUntil: "domcontentloaded",
    });
    expect(response?.status()).toBe(200);
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        ),
      )
      .toBe(true);

    const reveal = page.locator(".landing-scope .lp-reveal").first();
    await expect(reveal).toBeVisible();
    const motionStyles = await reveal.evaluate((element) => {
      const styles = window.getComputedStyle(element);
      return {
        animationName: styles.animationName,
        opacity: styles.opacity,
        transform: styles.transform,
        transitionDuration: styles.transitionDuration,
      };
    });

    expect(motionStyles).toEqual({
      animationName: "none",
      opacity: "1",
      transform: "none",
      transitionDuration: "0s",
    });
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              Boolean(
                window.__BRACKET_CLIENT_INSTRUMENTATION_INSTALLED__,
              ),
          ),
        { timeout: 15_000 },
      )
      .toBe(true);
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              Array.isArray(window.__BRACKET_WEB_VITALS__) &&
              window.__BRACKET_WEB_VITALS__.some(
                (metric) => metric.name === "TTFB",
              ),
          ),
        { timeout: 15_000 },
      )
      .toBe(true);
    const bufferedClientErrors = await page.evaluate(
      () => window.__BRACKET_CLIENT_ERRORS__ || [],
    );
    expect(bufferedClientErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

test("landing lets visitors explore the league, sponsor strip, and 3-stage matchday demo", async ({ page }) => {
  await page.goto("/landing");

  const hero = page.locator("#top");
  const board = hero.getByRole("tabpanel");
  const standings = hero.getByRole("tab", { name: "Posiciones" });
  await expect(standings).toHaveAttribute("aria-selected", "true");
  await expect(board.getByRole("columnheader", { name: "PTS" })).toBeVisible();
  await standings.press("ArrowRight");
  await expect(hero.getByRole("tab", { name: "Goleadores" })).toBeFocused();
  await expect(board.getByRole("columnheader", { name: "Goles" })).toBeVisible();
  await hero.getByRole("tab", { name: "Resultados" }).click();
  await expect(board.getByRole("columnheader", { name: "Marcador" })).toBeVisible();

  const sponsorToggle = hero.getByRole("button", { name: "Vista con patrocinadores" });
  await expect(sponsorToggle).toHaveAttribute("aria-pressed", "false");
  await sponsorToggle.click();
  await expect(sponsorToggle).toHaveAttribute("aria-pressed", "true");
  await expect(hero.getByText("Deportes Central")).toBeVisible();

  await hero.getByRole("link", { name: "Explorar la demo" }).click();
  await expect(page).toHaveURL(/\/landing#preview$/);
  const demo = page.locator("#preview");

  // Stage 1: scan simulation
  await demo.getByRole("button", { name: "Simular lectura de cédula" }).click();
  await expect(demo.getByText("Foto de cédula archivada en el partido")).toBeVisible();
  await demo.getByRole("button", { name: "Confirmar resultado" }).click();

  // Stage 2: score adjustment, shootout extra point on tie, reset
  const remove = demo.getByRole("button", { name: "Quitar gol a Equipo Demo Norte" });
  const result = demo.getByRole("status");
  await expect(result).toContainText("Norte gana");
  await remove.click();
  await expect(result).toContainText("Empate");
  await demo.getByRole("button", { name: "Punto extra Norte" }).click();
  await expect(result).toContainText("punto extra en penales para Norte");
  await remove.click();
  await expect(result).toContainText("Sur gana");
  await expect(remove).toBeDisabled();
  await demo.getByRole("button", { name: "Reiniciar" }).click();
  await expect(result).toContainText("Norte gana");

  // Stage 3: export format and sponsor bar toggle
  await demo.getByRole("button", { name: "Ver publicación de la jornada" }).click();
  await demo.getByRole("button", { name: "Historia" }).click();
  await expect(demo.getByText("Historia 9:16")).toBeVisible();
  await demo.getByRole("button", { name: "Ocultar barra de patrocinadores" }).click();
  await expect(demo.getByRole("button", { name: "Mostrar barra de patrocinadores" })).toBeVisible();
});

for (const pathname of ["/", "/landing"]) {
  test(`${pathname} renders verified pricing, workflows tabs, and anonymized demo card`, async ({ page }) => {
    const response = await page.goto(pathname, { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBe(200);

    // Sección «Flujos reales de tu liga» con pestañas navegables por clic y teclado
    const workflowsSection = page.locator("#flujos");
    await expect(
      workflowsSection.getByRole("heading", { name: "Flujos reales de tu liga", exact: true }),
    ).toBeVisible();
    const tabs = workflowsSection.getByRole("tab");
    await expect(tabs).toHaveCount(3);
    await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
    await tabs.nth(0).focus();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(
      workflowsSection.getByText("Escanea la cédula arbitral y guarda la foto como respaldo"),
    ).toBeVisible();
    await tabs.nth(2).click();
    await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "true");
    await expect(
      workflowsSection.getByText("Publica tablas con patrocinadores y mantén informados a tus equipos"),
    ).toBeVisible();

    // Ausencia de testimonios retirados y valoraciones con estrellas
    const bodyText = await page.locator("body").innerText();
    for (const removed of ["Felipe Gonzalez", "Leopoldo Rodriguez", "Rafael Cruz", "Aldo García", "AFC Kravitt"]) {
      expect(bodyText.includes(removed)).toBe(false);
    }
    await expect(page.locator('[aria-label*="estrellas"]')).toHaveCount(0);

    // Demo anonimizada con etiqueta visible
    const preview = page.locator("#preview");
    const activeDemoPanel = preview.locator("#demo-panel-escanear");
    await expect(preview.getByText("Ejemplo ilustrativo · Datos ficticios", { exact: true })).toBeVisible();
    await expect(activeDemoPanel.getByText("Equipo Demo Norte", { exact: true })).toBeVisible();
    await expect(activeDemoPanel.getByText("Delegado de ejemplo", { exact: true })).toBeVisible();

    // Sin desbordamiento horizontal en escritorio ni móvil
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasOverflow).toBe(false);

    // Selector por divisiones y coherencia exacta de precios en Semestral y Anualidad
    const pricing = page.locator("#planes");
    await pricing.getByRole("tab", { name: /Semestral/i }).click();
    await pricing.getByRole("tab", { name: /2 Divisiones/i }).click();
    const selectedPanel = pricing.locator("#pricing-selected-plan");
    await expect(selectedPanel.getByText("INTERMEDIO", { exact: true })).toBeVisible();
    await expect(selectedPanel.getByText("5,900")).toBeVisible();
    await expect(selectedPanel.getByText("Ahorras $400 MXN · 6.3%")).toBeVisible();

    await pricing.getByRole("tab", { name: /Anualidad/i }).click();
    await pricing.getByRole("tab", { name: /6 a 8 Divisiones/i }).click();
    await expect(selectedPanel.getByText("ÉLITE", { exact: true })).toBeVisible();
    await expect(selectedPanel.getByText("27,000")).toBeVisible();
    await expect(selectedPanel.getByText("Ahorras $4,200 MXN · 13.5%")).toBeVisible();

    // Sincronización con el formulario de solicitud de acceso
    const requestSection = page.locator("#solicitar-acceso");
    await expect(requestSection.locator("#request-message-preview")).toHaveValue(/ÉLITE \(anualidad\)/i);

    // JSON-LD alineado con precios mensuales visibles solo en la raíz canónica (/)
    const ldJsonScripts = page.locator('script[type="application/ld+json"]');
    if (pathname === "/") {
      const ldJsonRaw = await ldJsonScripts.first().textContent();
      const ldJson = JSON.parse(ldJsonRaw || "{}");
      const software = ldJson["@graph"]?.find((node) => node["@type"] === "SoftwareApplication");
      expect(software?.offers?.lowPrice).toBe(600);
      expect(software?.offers?.highPrice).toBe(2600);
      expect(software?.offers?.priceCurrency).toBe("MXN");
      expect(software?.aggregateRating).toBeUndefined();
    } else {
      await expect(ldJsonScripts).toHaveCount(0);
    }
  });
}
