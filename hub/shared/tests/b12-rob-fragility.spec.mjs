// Rating-fragility panel on the traffic-light page.
import { test, expect } from '@playwright/test';
const BASE = process.env.ALM_BASE_URL || 'http://localhost:8088';
const RATINGS = 'A, low, low\nB, low, low\nC, high, high\nD, low, some\nE, low, low';
async function open(page, data) {
  await page.goto(`${BASE}/rob-traffic-light/index.html`);
  await page.fill('#f-domains', 'D1, Overall');
  await page.fill('#f-data', RATINGS);
  await page.fill('#frag-data', data);
}
test('names the single rating that alters the conclusion and leaves the table alone', async ({ page }) => {
  await open(page, 'A, 0.10, 0.10\nB, 0.12, 0.10\nC, 0.60, 0.10\nD, 0.15, 0.10\nE, 0.08, 0.12');
  await expect(page.locator('#frag-out')).toContainText('changed rating');
  await expect(page.locator('#frag-out')).toContainText('% chance of falling on the other side');
  await expect(page.locator('#f-data')).toHaveValue(RATINGS);
});
test('a stable result says no change of up to three ratings matters', async ({ page }) => {
  await open(page, 'A, 0.5, 0.05\nB, 0.5, 0.05\nC, 0.5, 0.05\nD, 0.5, 0.05\nE, 0.5, 0.05');
  await expect(page.locator('#frag-out')).toContainText('No change of up to 3 ratings');
});
test('follows the ratings, the rule and skips unmatched studies by name', async ({ page }) => {
  await open(page, 'A, 0.1, 0.1\nB, 0.1, 0.1\nC, 0.6, 0.1\nD, 0.1, 0.1\nZed, 0.1, 0.1');
  await expect(page.locator('#frag-out')).toContainText(', 3 studies');
  await expect(page.locator('#frag-out')).toContainText('Not used, no Low, Some or High Overall rating above: Zed');
  await page.selectOption('#frag-rule', 'low');
  await expect(page.locator('#frag-out')).toContainText(', 2 studies');
});
test('bad input gives a reason, and study names are escaped', async ({ page }) => {
  await open(page, 'A, 0.1, 0\nB, 0.1, 0.1\nD, 0.1, 0.1');
  await expect(page.locator('#frag-out')).toContainText('standard error must be a positive number');
  await page.fill('#frag-data', 'A, 0.1, 0.1\nB, 0.1, 0.1\nD, 0.1, 0.1\n<img src=x onerror=window.bad=1>, 1, 1');
  await expect(page.locator('#frag-out')).toContainText('<img');
  expect(await page.evaluate(() => window.bad)).toBeUndefined();
});
test('R script, labels, unique ids, no overflow at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/rob-traffic-light/index.html`);
  await page.click('#frag-example');
  await page.locator('#frag-r summary').click();
  await expect(page.locator('#frag-r pre')).toContainText('library(metafor)');
  expect(await page.locator('#frag-panel input, #frag-panel select, #frag-panel textarea').evaluateAll(e => e.every(x => x.labels.length === 1))).toBe(true);
  const dup = await page.evaluate(() => { const c = {}; document.querySelectorAll('[id]').forEach(e => c[e.id] = (c[e.id] || 0) + 1); return Object.keys(c).filter(k => c[k] > 1); });
  expect(dup).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
