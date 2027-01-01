/**
 * nma-dose-response-app against three faults of MBNMAdose 0.5.1 (audit of 24 Dec 2026, rows M1-M3):
 *  M1  rank() gives rank 1 to the WORST agent: order(order(x, decreasing = lower_better)). On a hand-made set of
 *      relative effects 1, 2, 3 with lower_better = FALSE the largest effect got mean rank 2.99 of the three, and
 *      with lower_better = TRUE the smallest got 2.99.
 *  M2  rank.relative.array() always puts the reference last (its own column is NA): mean rank 4.00 of 4, SD 0,
 *      under both settings.
 *  M3  calc.edx() with p.expon = TRUE reports log(ED50) as the dose (4.89 for a true ED50 of 133).
 * The page ranks the predicted effect at the target dose from study-resampling replicates. Pinned here: the
 * treatment with the largest target effect has the highest SUCRA and P(best) when higher is better and the lowest
 * when lower is better; Placebo is last or first on merit, and a chosen reference gets no rank rather than the last one;
 * and the Emax ED50 is on the dose scale (it scales with the dose unit: nma-dose-response-app/tests/b4_emax_ed50_unit.test.cjs).
 */
import { test, expect } from '@playwright/test';

const COL = { treatment: 0, target: 20, sucra: 24, pbest: 25 };
async function open(page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('nma_wizard_completed', 'true');
      localStorage.setItem('nma_tutorial_completed', 'true');
      localStorage.setItem('nma-quickstart-dismissed', 'true');
    } catch (_) { /* ignore */ }
  });
  await page.goto('/nma-dose-response-app/index.html');
  await expect(page.locator('#status')).toHaveText('Sample loaded.', { timeout: 60_000 });
  await expect(page.locator('#summaryBody tr')).toHaveCount(4);
}
const tab = (page, name) => page.locator(`.main-nav-tab[data-main-tab="${name}"]`).click();
const table = (page) => page.locator('#summaryBody tr').evaluateAll(trs => trs.map(tr => [...tr.cells].map(c => c.textContent.trim())));
const pct = (s) => Number(String(s).replace('%', ''));

test.describe.configure({ timeout: 240_000 });

test('M1/M2: rank 1 is the best treatment in both directions, and the reference is not ranked last', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('log_linear');
  await page.locator('#targetDose').fill('10');
  await page.locator('#referenceSelect').selectOption('');
  await page.locator('#bootstrapIter').fill('200');
  await page.locator('#bootstrapSeed').fill('2412');
  const run = async () => {
    await page.locator('#runBootstrap').click();
    await expect(page.locator('#bootstrapStatus')).toContainText(/^Completed \(\d+\/200 bands/, { timeout: 180_000 });
    const rows = await table(page);
    return Object.fromEntries(rows.map(r => [r[COL.treatment], { target: Number(r[COL.target]), sucra: r[COL.sucra], pbest: r[COL.pbest] }]));
  };

  await expect(page.locator('#higherBetterToggle')).toBeChecked();
  const hi = await run();
  // Current log-linear sample fit at dose 10: DrugC < DrugB < DrugA (Placebo is zero).
  expect(hi.DrugC.target).toBeLessThan(hi.DrugB.target);
  expect(hi.DrugB.target).toBeLessThan(hi.DrugA.target);
  expect(pct(hi.DrugA.sucra)).toBeGreaterThan(pct(hi.DrugB.sucra));
  expect(pct(hi.DrugB.sucra)).toBeGreaterThan(pct(hi.DrugC.sucra));
  expect(pct(hi.DrugA.pbest)).toBeGreaterThan(pct(hi.DrugC.pbest));
  expect(pct(hi.DrugA.pbest)).toBeGreaterThan(50);
  // no reference chosen: Placebo (effect 0) is ranked like any other treatment, so here it is last on merit
  expect(pct(hi.Placebo.sucra)).toBeLessThan(1);
  const sum = pct(hi.Placebo.pbest) + pct(hi.DrugC.pbest) + pct(hi.DrugB.pbest) + pct(hi.DrugA.pbest);
  expect(Math.abs(sum - 100)).toBeLessThan(0.41);

  await page.locator('#higherBetterToggle').uncheck();
  const lo = await run();
  expect(lo.DrugC.target).toBeCloseTo(hi.DrugC.target, 3);        // the effects do not change, only the direction
  expect(pct(lo.DrugC.sucra)).toBeGreaterThan(pct(lo.DrugB.sucra));
  expect(pct(lo.DrugB.sucra)).toBeGreaterThan(pct(lo.DrugA.sucra));
  expect(pct(lo.DrugC.pbest)).toBeGreaterThanOrEqual(pct(lo.DrugA.pbest));   // Placebo (0) takes P(best) here
  // same replicates, mirrored ranks: SUCRA under one direction is 100 minus SUCRA under the other
  // ... and first when lower is better: it is not pinned to the last place (MBNMAdose: last under both settings)
  expect(pct(lo.Placebo.sucra)).toBeGreaterThan(99);
  expect(pct(lo.Placebo.pbest)).toBeGreaterThan(95);
  for (const d of ['Placebo', 'DrugC', 'DrugB', 'DrugA']) expect(Math.abs(pct(hi[d].sucra) + pct(lo[d].sucra) - 100)).toBeLessThan(0.21);

  // with a reference chosen, effects are differences from it and the reference itself is shown without a rank ("-"),
  // not with the last one; the others are ranked among themselves in the chosen direction
  await page.locator('#higherBetterToggle').check();
  await page.locator('#referenceSelect').selectOption('DrugB');
  const ref = await run();
  expect(ref.DrugB.sucra).toBe('-');
  expect(ref.DrugB.pbest).toBe('-');
  expect(ref.DrugA.target).toBeGreaterThan(0);
  expect(ref.Placebo.target).toBeLessThan(ref.DrugC.target);
  expect(pct(ref.DrugA.sucra)).toBeGreaterThan(pct(ref.DrugC.sucra));
  expect(pct(ref.DrugC.sucra)).toBeGreaterThan(pct(ref.Placebo.sucra));
  expect(errors).toEqual([]);
});
