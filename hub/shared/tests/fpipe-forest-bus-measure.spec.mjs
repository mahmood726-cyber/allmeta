/**
 * Review pipeline hand-off (SENTENCES item 4): the effect measure tagged on the shared MA bus (by Extract)
 * was dropped by Forest plot's "Shared" button, so the pooled result went to GRADE as "Not specified".
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const URL_ = ALM_BASE_URL + '/forest-plot/';
const st = (m) => [
  { label: 'A 2019', est: -0.30, se: 0.10, measure: m }, { label: 'B 2020', est: -0.20, se: 0.12, measure: m },
  { label: 'C 2021', est: -0.40, se: 0.15, measure: m }];

test('Shared button carries a single bus measure into the measure selector', async ({ page }) => {
  await page.goto(URL_);
  await page.evaluate((s) => window.MaStudies.write(s), st('HR'));
  await page.click('#btn-bus-load');
  await expect(page.locator('#f-measure')).toHaveValue('HR');
});

test('mixed measures on the bus are not guessed: selector stays unspecified and the user is warned', async ({ page }) => {
  await page.goto(URL_);
  const mixed = st('HR'); mixed[1].measure = 'OR';
  await page.evaluate((s) => window.MaStudies.write(s), mixed);
  await page.click('#btn-bus-load');
  await expect(page.locator('#f-measure')).toHaveValue('');
  await expect(page.locator('body')).toContainText(/different measures|mixed/i);
});

test('editing the loaded rows clears the auto measure (existing rule still holds)', async ({ page }) => {
  await page.goto(URL_);
  await page.evaluate((s) => window.MaStudies.write(s), st('RR'));
  await page.click('#btn-bus-load');
  await expect(page.locator('#f-measure')).toHaveValue('RR');
  await page.fill('#f-data', 'X, -0.1, 0.1\nY, -0.2, 0.1');
  await expect(page.locator('#f-measure')).toHaveValue('');
});

test('rows without a measure are not sent to GRADE as ratios because the axis was', async ({ page }) => {
  await page.goto(URL_);
  await page.selectOption('#f-scale', 'exp');
  await page.evaluate(() => window.MaStudies.write([1, 2, 3].map(i => ({ label: 'S' + i, est: -2, se: 0.1 }))));
  await page.click('#btn-bus-load');
  await expect(page.locator('#f-scale')).toHaveValue('linear');
  const sent = await page.evaluate(() => { localStorage.removeItem('ma-pooled-v1'); document.querySelector('#btn-push-grade').click(); return window.MaPooled.read(); });
  expect(sent.length).toBe(1); expect(sent[0].scale).toBe('linear'); expect(sent[0].pointEstimate).toBeCloseTo(-2, 9);
});

test('a log OR and an MD: the warning stays on the page and the mixed pool is not sent to GRADE; the title follows the next load', async ({ page }) => {
  await page.goto(URL_);
  const load = async rows => { await page.evaluate(r => window.MaStudies.write(r), rows); await page.click('#btn-bus-load'); };
  await load([{ label: 'A', est: -0.4, se: 0.1, measure: 'OR' }, { label: 'B', est: -10, se: 1, measure: 'MD' }]);
  await expect(page.locator('#warn-banner').filter({ hasText: 'different effect measures (MD, OR)' }).first()).toBeVisible();
  const push = () => page.evaluate(() => { localStorage.removeItem('ma-pooled-v1'); document.querySelector('#btn-push-grade').click(); return window.MaPooled.read(); });
  expect(await push()).toEqual([]);
  const rr = [{ label: 'A', est: -0.4, se: 0.1, measure: 'RR' }, { label: 'B', est: -0.3, se: 0.1, measure: 'RR' }];
  await load(rr);
  await expect(page.locator('#f-title')).toHaveValue('Studies from the shared bus (log RR)');
  expect((await push())[0].measure).toBe('RR');
  await load(rr.map(r => ({ ...r, measure: 'SMD' })));
  await expect(page.locator('#f-title')).toHaveValue('Studies from the shared bus (SMD)');
});
