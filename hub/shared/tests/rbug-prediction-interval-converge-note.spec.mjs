// R-package bug bench (class of metafor audit rows M03 and M11, here inherited from pimeta 1.1.4).
// Decision of 24 Dec 2026: the default keeps pimeta's stopping rule (so the numbers equal the R package), and the page
// says so in a note whenever a default interval differs from the "Iterate to convergence" interval by more than
// 1e-4 of the width of the converged confidence interval (the fourth significant digit that the page prints).
// BCG log risk ratios in natural units differ by 1.5e-5 (no note); the same data in units 100 times smaller
// differ by 1.2e-2 (note, naming the methods and the converged limits).
import { test, expect } from '@playwright/test';

const yi = [-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.0120, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173];
const vi = [0.3256, 0.1946, 0.4154, 0.0200, 0.0512, 0.0069, 0.2230, 0.0040, 0.0564, 0.0732, 0.0124, 0.5325, 0.0714];
const csv = c => 'study,y,se\n' + yi.map((y, i) => `S${i + 1},${y * c},${Math.sqrt(vi[i]) * c}`).join('\n');

async function run(page, c) {
  await page.goto('/prediction-interval-ma/index.html');
  await expect(page.locator('#tbl-methods')).toBeVisible({ timeout: 60_000 });
  if (await page.locator('#f-also-boot').isChecked()) await page.locator('#f-also-boot').uncheck();
  await page.locator('#f-method').selectOption('HK');
  await page.locator('#f-data').fill(csv(c));
  await page.locator('#btn-run').click();
  await expect.poll(async () => page.evaluate(() => window.__almPima && window.__almPima.studies.length === 13 && Math.abs(window.__almPima.studies[0].y)), { timeout: 60_000 }).toBeCloseTo(0.8893 * c, 12);
}

test('small units: a note says that the default (as pimeta) differs from the converged interval, and gives the converged one', async ({ page }) => {
  test.setTimeout(120_000);
  await run(page, 0.01);
  const note = page.locator('#converge-note');
  await expect(note).toBeVisible();
  await expect(note).toContainText('pimeta');
  await expect(note).toContainText('Iterate to convergence');
  await expect(note).toContainText('Hartung');
  const s = await page.evaluate(() => window.__almPima);
  const g = s.convergence.HK;
  expect(g.gap).toBeGreaterThan(1e-3);
  // the converged interval reported in the note is unit-free: times 100 it equals the natural-unit converged interval
  expect(Math.abs(g.lpi * 100 - (-2.0090))).toBeLessThan(1e-3);
  // the default numbers themselves are unchanged (still pimeta's)
  expect(s.opts.tight).toBe(false);
  expect(Math.abs(s.results.HK.tau2h / 1e-4 - 0.3083535193942907)).toBeLessThan(1e-9);
  // downloads carry the note too
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-r').click()]);
  const text = (await (await dl.createReadStream()).toArray()).join('');
  expect(text).toMatch(/differ from the values iterated to convergence/);
  expect(text).toMatch(/#   HK: prediction -0\.0200899/);
});

test('natural units: default and converged agree to the printed digits, so there is no note', async ({ page }) => {
  test.setTimeout(120_000);
  await run(page, 1);
  await expect(page.locator('#tbl-methods')).toBeVisible();
  await expect(page.locator('#converge-note')).toHaveCount(0);
  const s = await page.evaluate(() => window.__almPima);
  expect(s.convergence.HK.gap).toBeLessThan(1e-4);
});

test('with "Iterate to convergence" ticked there is nothing to compare, so no such note', async ({ page }) => {
  test.setTimeout(120_000);
  await run(page, 0.01);
  await page.locator('#f-tight').check();
  await page.locator('#btn-run').click();
  await expect(page.locator('#tight-note')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#converge-note')).toHaveCount(0);
});
