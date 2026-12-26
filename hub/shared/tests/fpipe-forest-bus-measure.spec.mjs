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
