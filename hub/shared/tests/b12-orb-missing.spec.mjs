// Missing-results panel on the traffic-light page.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const h020 = JSON.parse(readFileSync(new URL('../../../validation/b12-orb-missing/bound-reference.json', import.meta.url), 'utf8'));
const BASE = process.env.ALM_BASE_URL || 'http://localhost:8088';
test.beforeEach(async ({ page }) => { await page.goto(`${BASE}/rob-traffic-light/index.html`); });

test('epilepsy example: significance is lost under all three assumptions, table untouched', async ({ page }) => {
  const before = await page.inputValue('#f-data');
  await page.click('#orb-example');
  const out = page.locator('#orb-out');
  await expect(out).toContainText('6 of 10 studies, holding 58% of participants');
  await expect(out).toContainText('1.169 (0.239 to 2.157)');
  await expect(out).toContainText('0.727 (-0.094 to 1.445)');
  await expect(out).toContainText('no longer excludes no difference under 3 of 3');
  expect(await page.inputValue('#f-data')).toBe(before);
});
test('direction mirrors the answer', async ({ page }) => {
  await page.fill('#orb-rep', 'A, -0.5, 0.1, 400\nB, -0.4, 0.1, 400');
  await page.fill('#orb-un', 'C, 50');
  await page.selectOption('#orb-dir', 'negative');
  await expect(page.locator('#orb-out')).toContainText('conclusion holds under all 3');
});
test('bad input gives a reason and no table', async ({ page }) => {
  await page.fill('#orb-rep', 'A, 0.5, 0.1, 400\nB, 0.4, 0.1');
  await page.fill('#orb-un', 'C, 50');
  await expect(page.locator('#orb-out')).toContainText('sample size must be a positive number');
  await expect(page.locator('#orb-out table')).toHaveCount(0);
});
test('R script, labels, unique ids, no overflow at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#orb-example');
  await page.locator('#orb-r summary').click();
  await expect(page.locator('#orb-r pre')).toContainText('metasens::orbbound');
  expect(await page.locator('#orb-panel input, #orb-panel select, #orb-panel textarea').evaluateAll(e => e.every(x => x.labels.length === 1))).toBe(true);
  const dup = await page.evaluate(() => { const c = {}; document.querySelectorAll('[id]').forEach(e => c[e.id] = (c[e.id] || 0) + 1); return Object.keys(c).filter(k => c[k] > 1); });
  expect(dup).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

// The panel deliberately caps input at 60 studies; H020 exercises its actual loaded engine.
test('H020: missing-results engine brackets the maximum and profile interval', async ({ page }) => {
  const result = await page.evaluate(input => OrbSelection.fit({
    y: input.y, s: input.s, su: Array(input.missingCount).fill(input.missingSE), selection: input.selection
  }), h020.input);
  for (const [key, value] of Object.entries(h020.expected))
    expect(Math.abs(result[key] - value), key).toBeLessThanOrEqual(1e-4);
});
