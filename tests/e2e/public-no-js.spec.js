import { expect, test } from "@playwright/test";

test.use({ javaScriptEnabled: false });

const serverRenderedRoutes = [
  {
    pathname: "/",
    expectedText: /Gestiona tu liga de fútbol/i,
  },
  {
    pathname: "/landing",
    expectedText: /Gestiona tu liga de fútbol/i,
  },
  {
    pathname: "/login",
    expectedText: /Ingresar/i,
  },
  {
    pathname: "/delegate/invitation/invalido",
    expectedText: /El enlace esta incompleto/i,
  },
];

for (const route of serverRenderedRoutes) {
  test(`${route.pathname} renders useful HTML without JavaScript`, async ({
    page,
  }) => {
    const response = await page.goto(route.pathname, {
      waitUntil: "domcontentloaded",
    });

    expect(response?.status()).toBe(200);
    await expect(page.getByText(route.expectedText).first()).toBeVisible();
    await expect(page.locator("#modal-root")).toHaveCount(1);
  });
}

test("/share/standings/invalido returns HTTP 404 with noindex and serialized fallback", async ({
  page,
}) => {
  const response = await page.goto("/share/standings/invalido", {
    waitUntil: "domcontentloaded",
  });

  expect(response?.status()).toBe(404);
  const body = await response.text();
  expect(body).toMatch(/noindex/i);
  expect(body).toMatch(/Torneo no encontrado/i);
  expect(body).toMatch(/No pudimos encontrar el torneo/i);
});
