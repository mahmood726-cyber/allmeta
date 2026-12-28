// living-rob-pool: the anytime check from symmetry (#sym), equal to living-rob-pool/symmetry-anytime.js.
import { test, expect } from '@playwright/test';
const URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '') + '/living-rob-pool/';

test('default example: one row per study in date order, numbers from the engine, R script offered', async ({ page }) => {
  await page.goto(URL);
  await expect(page.locator('#sym tbody tr')).toHaveCount(8);
  const r = await page.evaluate(() => AlmSymmetryAnytime.sequence(__almLastLivingRoB().rows.slice().sort((a, b) => new Date(a.published_date) - new Date(b.published_date))).at(-1));
  const last = page.locator('#sym tbody tr').last().locator('td');
  await expect(last.nth(2)).toHaveText(r.e.toPrecision(3));
  await expect(last.nth(3)).toHaveText(r.lo.toFixed(3) + ', ' + r.hi.toFixed(3));
  await expect(page.locator('#sym tbody tr').first()).toContainText('needs 6 studies');
  await expect(page.locator('#sym-r')).toContainText('plogis');
});
test('settings: a bad value is named and the old result is cleared', async ({ page }) => {
  await page.goto(URL);
  await page.getByLabel('Expected effect size').fill('0');
  await page.locator('#btn-run').click();
  await expect(page.locator('#sym-note')).toContainText('expected effect size');
  await expect(page.locator('#sym tbody tr')).toHaveCount(0);
});
test('no sideways scroll at 390 px; boxes are labelled; ids are unique', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(URL);
  await expect(page.locator('#sym tbody tr')).toHaveCount(8);
  const r = await page.evaluate(() => { const ids = [...document.querySelectorAll('[id]')].map((e) => e.id); return { w: document.documentElement.scrollWidth, dup: ids.filter((x, i) => ids.indexOf(x) !== i), un: [...document.querySelectorAll('input,textarea,select')].filter((e) => !e.labels?.length && !e.getAttribute('aria-label')).length }; });
  expect(r.dup).toEqual([]); expect(r.un).toBe(0); expect(r.w).toBeLessThanOrEqual(390);
});
