/**
 * Regression: a RevMan comparison with a binary AND a continuous outcome (same
 * study in both) used to push only the first outcome; the continuous one could
 * never reach the bus. The importer now has an outcome picker and each outcome
 * goes through unchanged.
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const URL = ALM_BASE_URL + '/revman-importer/index.html';
const FIXTURE = path.resolve(import.meta.dirname, '../fixtures/revman/tiny.rm5');

test('revman: binary and continuous outcomes of one comparison are each pushable', async ({ page }) => {
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => window.RevmanReader && window.MaComparisons);
  await page.setInputFiles('#picker', FIXTURE);
  await expect(page.locator('#outcome-pick')).toBeEnabled();
  await expect(page.locator('#outcome-pick option')).toHaveCount(2);

  await page.selectOption('#outcome-pick', '1');
  await page.click('#btn-push');
  let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ma-comparisons-v1')));
  expect(stored.effectMeasure).toBe('MD');
  expect(stored.studies.map(s => s.id)).toEqual(['GUSTO-1', 'GISSI-2']);
  expect(stored.studies[0].arms[0]).toMatchObject({ mean: 2.3, sd: 1.1, n: 13780 });
  await expect(page.locator('#push-status')).toContainText('Not sent (one outcome per push): 30-day mortality');

  await page.selectOption('#outcome-pick', '0');
  await page.click('#btn-push');
  stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ma-comparisons-v1')));
  expect(stored.effectMeasure).toBe('OR');
  expect(stored.studies).toHaveLength(3);
});
