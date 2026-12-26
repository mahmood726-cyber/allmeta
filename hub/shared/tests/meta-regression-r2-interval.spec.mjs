// meta-regression: 95% interval for R². The reference values come from R (validation/metareg-r2-interval/reference.json,
// written by reference.R).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const ref = JSON.parse(readFileSync(new URL('../../../validation/metareg-r2-interval/reference.json', import.meta.url), 'utf8'));
const lines = s => s.y.map((y, i) => `S${i + 1}, ${y}, ${s.se[i]}, ${s.x[i]}`).join('\n');
const pct = x => (100 * x).toFixed(1) + '%';

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors|ERR_CONNECTION/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + '/meta-regression/index.html', { waitUntil: 'load' });
  return errors;
}
async function run(page, data) {
  await page.locator('#f-data').fill(data);
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-status')).toBeVisible();
}
const card = page => page.locator('#stats-wrap .stat', { hasText: '95% interval for R²' });

test('the R² interval on screen equals R on every reference data set', async ({ page }) => {
  const errors = await open(page);
  for (const s of ref.sets) {
    await run(page, lines(s));
    const got = await page.evaluate(() => window._almLastR2CI());
    expect(Math.abs(got.lo - s.lo), s.name).toBeLessThan(1e-7);
    expect(Math.abs(got.hi - s.hi), s.name).toBeLessThan(1e-7);
    await expect(card(page)).toContainText(`${pct(s.lo)} to ${pct(s.hi)}`);
    // The wide-interval sentence is a note under the cards (not a warning), shown exactly when the width exceeds 0.5.
    await expect(page.locator('#r2-wide-note[role="note"]')).toHaveCount(s.hi - s.lo > 0.5 ? 1 : 0);
    await expect(page.locator('#warn-banner')).not.toContainText('interval for R²');
  }
  expect(errors).toEqual([]);
});

test('with 3 studies the page says the interval needs 4, and the script button is off', async ({ page }) => {
  await open(page);
  await run(page, 'A, 0.1, 0.2, 1\nB, 0.3, 0.2, 2\nC, 0.2, 0.2, 3');
  await expect(card(page)).toContainText('needs 4 studies');
  await expect(page.locator('#btn-r2-script')).toBeDisabled();
});

test('the interval does not depend on the units of the moderator or the effect', async ({ page }) => {
  await open(page);
  const s = ref.sets[0];
  await run(page, lines(s));
  const a = await page.evaluate(() => window._almLastR2CI());
  await run(page, lines({ y: s.y.map(v => 100 * v), se: s.se.map(v => 100 * v), x: s.x.map(v => 1000 + v / 10) }));
  const b = await page.evaluate(() => window._almLastR2CI());
  expect(Math.abs(a.lo - b.lo) + Math.abs(a.hi - b.hi)).toBeLessThan(1e-6);
});

test('the R script carries the data, the page limits and the metafor bootstrap', async ({ page }) => {
  await open(page);
  await run(page, lines(ref.sets[0]));
  const got = await page.evaluate(() => window._almLastR2CI());
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-r2-script').click()]);
  const text = readFileSync(await d.path(), 'utf8');
  expect(text).toContain(`page <- c(lo = ${got.lo}, hi = ${got.hi})`);
  expect(text).toContain('boot::boot.ci');
  const res = await page.evaluate(() => window.__almResults());
  expect(res.R2_lb).toBe(got.lo);
  expect(res.R2_ub).toBe(got.hi);
});
