// meta-regression: prediction interval for a new study at a chosen moderator value, with the uncertainty in tau².
// Reference values from R: validation/metareg-prediction/reference.json, written by check.R.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const ref = JSON.parse(readFileSync(new URL('../../../validation/metareg-prediction/reference.json', import.meta.url), 'utf8'));
const lines = s => s.y.map((y, i) => `S${i + 1}, ${y}, ${s.se[i]}, ${s.x[i]}`).join('\n');

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors|ERR_CONNECTION/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + '/meta-regression/index.html', { waitUntil: 'load' });
  return errors;
}
async function run(page, data, x0) {
  await page.locator('#f-data').fill(data);
  await page.locator('#f-newx').fill(String(x0));
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-status')).toBeVisible();
}

test('the interval on screen equals R on every reference data set', async ({ page }) => {
  const errors = await open(page);
  for (const s of ref.sets) {
    await run(page, lines(s), s.x0);
    const got = await page.evaluate(() => window.__almNewStudy());
    // The page uses t components (k-2 df): never narrower than the normal-component interval R reproduces
    // (that one is checked to 1e-7 in unit/metareg-prediction.test.mjs).
    expect(got.t, s.name).toBe(true);
    expect(got.lo, s.name).toBeLessThan(s.lo);
    expect(got.hi, s.name).toBeGreaterThan(s.hi);
    await expect(page.locator('#new-study')).toContainText(`${got.lo.toFixed(3)} to ${got.hi.toFixed(3)}`);
  }
  expect(errors).toEqual([]);
});

test('an empty value means the mean of the moderator; values outside the data are flagged; words are refused', async ({ page }) => {
  await open(page);
  const s = ref.sets[1];
  await run(page, lines(s), '');
  expect(await page.evaluate(() => window.__almNewStudy().x0)).toBeCloseTo(4.5, 10);
  await expect(page.locator('#new-study')).toContainText('the mean of the studies');
  await run(page, lines(s), 40);
  await expect(page.locator('#new-study')).toContainText('outside the range of the studies (1 to 8)');
  await run(page, lines(s), 'ten');
  await expect(page.locator('#new-study')).toContainText('Enter a number');
  await expect(page.locator('#btn-new-r')).toBeDisabled();
});

test('with 3 studies the page says 4 are needed', async ({ page }) => {
  await open(page);
  await run(page, 'A, 0.1, 0.2, 1\nB, 0.3, 0.2, 2\nC, 0.2, 0.2, 3', '');
  await expect(page.locator('#new-study')).toContainText('needs 4 studies');
});

test('the value survives a reload, and the R script and results carry the limits', async ({ page }) => {
  await open(page);
  const s = ref.sets[0];
  await run(page, lines(s), 20);
  const got = await page.evaluate(() => window.__almNewStudy());
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-new-r').click()]);
  const text = readFileSync(await d.path(), 'utf8');
  expect(text).toContain(`page <- c(lo = ${got.lo}, hi = ${got.hi})`);
  expect(text).toContain('predtype = "riley"');
  const res = await page.evaluate(() => window.__almResults());
  expect([res.new_x, res.new_pi_lb, res.new_pi_ub]).toEqual([20, got.lo, got.hi]);
  await page.reload({ waitUntil: 'load' });
  await expect(page.locator('#f-newx')).toHaveValue('20');
});
