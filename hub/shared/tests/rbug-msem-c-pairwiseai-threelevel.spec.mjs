// Pairwiseai "Three-Level Model (Multilevel)" card: threeLevelMA() -> rma_mv_multilevel().
// Written as a failing test; green since threeLevelMA() calls the REML engine of
// shared/multilevel-reml.js, inlined in the Pairwiseai builds (see LANE_C.md). metaSEM 2.0
// register classes M1 (I2 per level) and M3 (variance components that depend on the unit
// of the outcome). What follows describes the card before the fix.
//
// The card appears when study names repeat. Its variance components come from an update
// "v = max(0, (A - R) / R)" that has no units, the between-study variance is added to every
// pair of rows (not only rows of the same study), and I2 per level is v / (v_within +
// v_between), so the two levels always add up to 100 % and sampling variance is left out.
//
// Reference numbers (independent dense REML, method as in rbug-msem-c-multilevel.spec.mjs on
// the lane branch): pooled 0.2580732, SE 0.0926069, between-study variance 0.0379817,
// within-study variance 0.0194626; I2 level 2 (within) 23.77 %, level 3 (between) 46.38 %,
// with the Higgins-Thompson typical sampling variance 0.0244492 in the denominator.
// On main the card gives SE 0.4260, within 0.9533, between 0.0435, I2 95.6 % / 4.4 %, and
// 0.2 % / 99.8 % after multiplying every effect and SE by 100.
import { test, expect } from '@playwright/test';

const D = [['A', 0.31, 0.14], ['A', 0.52, 0.17], ['A', 0.12, 0.21], ['B', -0.08, 0.11], ['B', 0.15, 0.19], ['C', 0.74, 0.25], ['C', 0.41, 0.13], ['C', 0.66, 0.16], ['C', 0.93, 0.3], ['D', 0.05, 0.09], ['E', 0.37, 0.22], ['E', -0.21, 0.18], ['F', 0.58, 0.12], ['F', 0.29, 0.15], ['G', 0.02, 0.2], ['G', 0.44, 0.24]];

async function open(page) {
  page.on('dialog', (d) => d.dismiss());
  await page.goto('/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', { waitUntil: 'load', timeout: 90_000 });
  await page.waitForFunction(() => typeof window.threeLevelMA === 'function', null, { timeout: 30_000 });
}
const fit = (page, c) => page.evaluate(([D, c]) => {
  const x = window.threeLevelMA(D.map((r) => r[1] * c), D.map((r) => (r[2] * c) ** 2), D.map((r) => r[0]));
  return { est: x.pooled.estimate / c, se: x.pooled.se / c, within: x.varianceComponents.sigma2_within / c / c, between: x.varianceComponents.sigma2_between / c / c, I2L2: x.heterogeneity.I2_level2, I2L3: x.heterogeneity.I2_level3 };
}, [D, c]);

test('Pairwiseai three-level card: estimates and I2 per level agree with a three-level REML fit', async ({ page }) => {
  test.setTimeout(150_000);
  await open(page);
  const o = await fit(page, 1);
  expect.soft(Math.abs(o.est - 0.2580732), `pooled ${o.est}`).toBeLessThan(0.005);
  expect.soft(Math.abs(o.se - 0.0926069), `SE ${o.se}`).toBeLessThan(0.005);
  expect.soft(Math.abs(o.between - 0.0379817), `between-study variance ${o.between}`).toBeLessThan(0.004);
  expect.soft(Math.abs(o.within - 0.0194626), `within-study variance ${o.within}`).toBeLessThan(0.004);
  expect.soft(Math.abs(o.I2L2 - 23.77), `I2 level 2 ${o.I2L2}`).toBeLessThan(2);
  expect.soft(Math.abs(o.I2L3 - 46.38), `I2 level 3 ${o.I2L3}`).toBeLessThan(2);
  // The card prints structure.nStudies, structure.nEffects and interpretation as text.
  const shape = await page.evaluate((D) => { const x = window.threeLevelMA(D.map((r) => r[1]), D.map((r) => r[2] ** 2), D.map((r) => r[0])); return [x.structure.nStudies, x.structure.nEffects, typeof x.interpretation]; }, D);
  expect(shape).toEqual([7, 16, 'string']);
  // A missing effect is refused with a reason instead of a NaN card.
  const bad = await page.evaluate(() => window.threeLevelMA([0.1, NaN, 0.3, 0.2], [0.04, 5, 0.04, 0.04], ['a', 'a', 'b', 'b']));
  expect(bad.heterogeneity).toBeUndefined();
  expect(bad.interpretation).toContain('Not calculated');
});

test('Pairwiseai three-level card: I2 per level does not depend on the unit of the outcome', async ({ page }) => {
  test.setTimeout(150_000);
  await open(page);
  const base = await fit(page, 1);
  for (const c of [100, 30000, 1e-5]) {
    const o = await fit(page, c);
    expect.soft(Math.abs(o.I2L2 - base.I2L2), `I2 level 2 at c=${c}: ${o.I2L2} vs ${base.I2L2}`).toBeLessThan(0.01);
    expect.soft(Math.abs(o.I2L3 - base.I2L3), `I2 level 3 at c=${c}: ${o.I2L3} vs ${base.I2L3}`).toBeLessThan(0.01);
    expect.soft(Math.abs(o.se - base.se) / base.se, `SE/c at c=${c}: ${o.se} vs ${base.se}`).toBeLessThan(1e-6);
  }
});
