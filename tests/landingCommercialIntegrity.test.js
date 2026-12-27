import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import { landingCopy } from "../src/views/landing/copy.js";
import { buildLandingStructuredData } from "../src/lib/seo/landingStructuredData.js";

const REPO_ROOT = process.cwd();

test("los 5 planes x 3 ciclos cumplen coherencia matematica exacta en copy.js", () => {
  const plans = landingCopy.pricing.plans;
  assert.equal(plans.length, 5);

  for (const plan of plans) {
    const monthly = plan.prices.monthly.amount;
    assert.ok(Number.isFinite(monthly) && monthly > 0, `${plan.id}.monthly invalido`);

    for (const [cycle, months] of [
      ["semester", 6],
      ["annual", 12],
    ]) {
      const entry = plan.prices[cycle];
      const reference = monthly * months;
      const expectedSave = reference - entry.amount;
      const expectedPercent = `${((expectedSave / reference) * 100).toFixed(1)}%`;

      assert.equal(
        entry.save,
        expectedSave,
        `${plan.id}.${cycle}: ahorro ${entry.save} != esperado ${expectedSave}`,
      );
      assert.equal(
        entry.percent,
        expectedPercent,
        `${plan.id}.${cycle}: descuento ${entry.percent} != esperado ${expectedPercent}`,
      );
    }
  }

  const intermedio = plans.find((plan) => plan.id === "intermedio");
  assert.deepEqual(intermedio.prices.semester, {
    amount: 5900,
    percent: "6.3%",
    save: 400,
  });

  const elite = plans.find((plan) => plan.id === "elite");
  assert.deepEqual(elite.prices.annual, {
    amount: 27000,
    percent: "13.5%",
    save: 4200,
  });
});

test("PricingSection consume landingCopy sin tarifas hardcodeadas y JSON-LD coincide con precios visibles", () => {
  const pricingSource = fs.readFileSync(
    path.join(REPO_ROOT, "src/components/landing/PricingSection.jsx"),
    "utf8",
  );
  assert.match(pricingSource, /landingCopy/);
  for (const rawPrice of ["5100", "5900", "27000", "13.9%", "13.5%"]) {
    assert.equal(
      pricingSource.includes(rawPrice),
      false,
      `PricingSection.jsx no debe hardcodear ${rawPrice}`,
    );
  }

  const graph = buildLandingStructuredData();
  const org = graph["@graph"].find((node) => node["@type"] === "Organization");
  const software = graph["@graph"].find((node) => node["@type"] === "SoftwareApplication");
  const monthlyAmounts = landingCopy.pricing.plans.map((plan) => plan.prices.monthly.amount);

  assert.equal(org.email, undefined);
  assert.equal(software.aggregateRating, undefined);
  assert.equal(software.review, undefined);
  assert.equal(software.offers.priceCurrency, landingCopy.pricing.currency);
  assert.equal(software.offers.lowPrice, Math.min(...monthlyAmounts));
  assert.equal(software.offers.highPrice, Math.max(...monthlyAmounts));
  assert.equal(software.offers.offerCount, monthlyAmounts.length);
});

test("landing no contiene testimonios sin respaldo ni datos personales en LiveAppPreview", () => {
  assert.equal("testimonial" in landingCopy, false);
  assert.equal(
    fs.existsSync(path.join(REPO_ROOT, "src/components/landing/TestimonialSection.jsx")),
    false,
  );
  assert.ok(landingCopy.nav.links.some((link) => link.href === "#flujos"));
  assert.equal(
    landingCopy.nav.links.some((link) => link.href === "#testimonios"),
    false,
  );

  const workflowsSource = fs.readFileSync(
    path.join(REPO_ROOT, "src/components/landing/LeagueWorkflowsSection.jsx"),
    "utf8",
  );
  const landingSource = fs.readFileSync(
    path.join(REPO_ROOT, "src/views/Landing.jsx"),
    "utf8",
  );
  const footerSource = fs.readFileSync(
    path.join(REPO_ROOT, "src/components/landing/LandingFooter.jsx"),
    "utf8",
  );
  assert.equal(footerSource.includes("#testimonios"), false);
  assert.equal(/testimonios/i.test(footerSource), false);
  assert.equal(footerSource.includes("#flujos"), true);
  const combined = `${JSON.stringify(landingCopy)}\n${workflowsSource}\n${landingSource}\n${footerSource}`;

  for (const forbidden of [
    "Felipe Gonzalez",
    "Leopoldo Rodriguez",
    "Rafael Cruz",
    "Green Sport",
    "Xicotepec",
    "Huauchinango",
    "RiStarFill",
    "Aldo García",
    "AFC Kravitt",
  ]) {
    assert.equal(
      combined.includes(forbidden),
      false,
      `No debe aparecer "${forbidden}" en la landing`,
    );
  }

  assert.match(workflowsSource, /Flujos reales de tu liga/);
  assert.match(landingSource, /Equipo Demo Norte/);
  assert.match(landingSource, /Delegado de ejemplo/);
  assert.match(landingSource, /Ejemplo ilustrativo · Datos ficticios/);
});
