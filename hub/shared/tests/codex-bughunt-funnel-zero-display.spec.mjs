/**
 * Funnel plot: tiny nonzero numbers keep their digits (not "-0.000"), and a rounding residue prints as 0
 * without a minus sign.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

async function load(page, rows) {
  await page.goto(ALM_BASE_URL + '/funnel-plot/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.locator('#f-data').fill(rows);
  const run = page.locator('#btn-run');
  if (await run.isVisible().catch(() => false)) await run.click();
  await page.waitForTimeout(800);
}

test('effects per small unit are not printed as -0.000 (screen and methods text)', async ({ page }) => {
  const y = [-0.2, -0.35, 0.05, -0.5, 0.12, -0.28, -0.1, -0.45], s = [0.1, 0.12, 0.18, 0.15, 0.11, 0.09, 0.14, 0.2];
  await load(page, y.map((v, i) => 'Trial ' + String.fromCharCode(65 + i) + ', ' + v / 10000 + ', ' + s[i] / 10000).join('\n'));
  const stats = await page.locator('#stats-wrap').innerText();
  expect(stats).not.toMatch(/-0\.000(?!\d)/);
  expect(stats).toMatch(/FE POOLED\s*-0\.0000\d+ \[-0\.0000\d+, -0\.0000\d+\]/i);
  const methods = await page.locator('#methods-panel, [id^="alm-mp"]').first().innerText();
  expect(methods).not.toMatch(/-0\.000(?!\d)/);
  expect(methods).toMatch(/common-effect estimate was -0\.0000\d+ \(95% CI -0\.0000\d+ to -0\.0000\d+\)/);
});

test('a small LFK index is not printed as -0.00', async ({ page }) => {
  // 100 balanced equal-SE studies
  const rows = Array.from({ length: 100 }, (_, i) => `S${i},${((i % 5) - 2) * 0.1},0.1`).join('\n');
  await load(page, rows);
  const stats = await page.locator('#stats-wrap').innerText();
  const chart = await page.locator('svg').evaluateAll(a => a.map(s => s.textContent).join(' '));
  expect(stats).not.toMatch(/LFK INDEX\s*-0\.00(?!\d)/i);
  expect(chart).not.toMatch(/LFK = -0\.00(?!\d)/);
  expect(chart).toMatch(/LFK = -?0\.000\d/);
});
