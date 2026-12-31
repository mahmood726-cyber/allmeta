/**
 * Funnel plot: downloaded SVG carries the trim-and-fill imputed points and the same x-axis as the screen.
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const ASYM = ['S1, -0.10, 0.05', 'S2, -0.12, 0.06', 'S3, -0.08, 0.05', 'S4, -0.15, 0.07', 'S5, -0.60, 0.15',
  'S6, -0.80, 0.18', 'S7, -1.10, 0.20', 'S8, -1.30, 0.22', 'S9, -1.50, 0.25', 'S10, -1.80, 0.28'].join('\n');

test('exported funnel SVG keeps imputed points and axis of the on-screen plot', async ({ page }) => {
  await page.goto(BASE + '/funnel-plot/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.locator('#f-data').fill(ASYM);
  await page.waitForTimeout(800);
  const screen = await page.evaluate(() => {
    const svg = document.querySelector('#svg-host svg');
    return { circles: svg.querySelectorAll('circle').length, imputed: svg.querySelectorAll('circle[stroke-dasharray]').length,
      cx: svg.querySelector('circle').getAttribute('cx') };
  });
  expect(screen.imputed).toBeGreaterThan(0);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-svg')]);
  const fs = await import('node:fs');
  const svg = fs.readFileSync(await dl.path(), 'utf8');
  expect((svg.match(/<circle\b/g) || []).length).toBe(screen.circles);
  expect((svg.match(/<circle\b[^>]*stroke-dasharray/g) || []).length).toBe(screen.imputed);
  expect((svg.match(/<circle[^>]*cx="([^"]+)"/) || [])[1]).toBe(screen.cx);
});
