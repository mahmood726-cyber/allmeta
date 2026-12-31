/**
 * Forest plot: PNG download keeps its true size when the viewBox height is fractional (row height 22.5).
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('PNG of a tall plot with fractional viewBox is not squashed to the 780x600 fallback', async ({ page }) => {
  await page.goto(BASE + '/forest-plot/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  const rows = [];
  for (let i = 1; i <= 51; i++) rows.push(`Study_${i}, ${(-0.2 + (i % 7) * 0.05).toFixed(3)}, 0.12`);
  await page.locator('#f-data').fill(rows.join('\n'));
  await page.locator('#fpx-panel > summary').click();
  await page.locator('#fpx-panel details.fpx-group summary:has-text("Studies")').click();
  await page.locator('#fpx-rowHeight').fill('22.5');
  await page.waitForTimeout(500);
  const vb = await page.evaluate(() => document.querySelector('#svg-host svg').getAttribute('viewBox'));
  const [, , w, h] = vb.split(/\s+/).map(Number);
  expect(h % 1).not.toBe(0); // fractional height is the premise
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-png')]);
  const buf = fs.readFileSync(await dl.path());
  const pw = buf.readUInt32BE(16), ph = buf.readUInt32BE(20);
  expect(pw).toBe(Math.ceil(w) * 2);
  expect(ph).toBeGreaterThanOrEqual(Math.floor(h * 2));
  expect(ph).toBeLessThanOrEqual(Math.ceil(h) * 2 + 80); // TruthCert footer may add a little
});
