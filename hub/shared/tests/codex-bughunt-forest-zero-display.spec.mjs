/**
 * Forest plot: a nonzero value that rounds to zero must keep enough digits (-0.0044, not "-0.00"),
 * and a rounding residue (-3.6e-19) must print as 0.00 without a minus sign.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

async function load(page, rows) {
  await page.goto(ALM_BASE_URL + '/forest-plot/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  if (rows) {
    await page.locator('#f-data').fill(rows);
    await page.waitForTimeout(800);
  }
}

test('upper limits that round to -0.00 keep their digits (live plot)', async ({ page }) => {
  await load(page);
  const text = await page.locator('#svg-host svg').first().innerText().catch(() => '');
  const svg = await page.locator('#svg-host').innerHTML();
  const all = text + ' ' + svg;
  expect(all).not.toMatch(/-0\.00(?!\d)/);
  expect(all).toMatch(/-0\.0044/);
  expect(all).toMatch(/-0\.0036/);
  // ordinary values are unchanged
  expect(all).toMatch(/-0\.22/);
  expect(all).toMatch(/-0\.44/);
});

test('zero-rounded residue prints as 0.00 with no minus sign (cards and methods text)', async ({ page }) => {
  const rows = Array.from({ length: 100 }, (_, i) => `S${i},${((i % 5) - 2) * 0.1},0.1`).join('\n');
  await load(page, rows);
  await page.locator('#f-measure').selectOption(''); // set explicitly: the example's measure is cleared by the paste handler only in some browsers
  await page.waitForTimeout(800);
  const stats = await page.locator('#stats-wrap').innerText();
  expect(stats).not.toMatch(/-0\.00(?!\d)/);
  expect(stats).toMatch(/RE \(HKSJ\)\s*0\.00 \[-0\.03, 0\.03\]/);
  const methods = await page.locator('#methods-panel').innerText();
  expect(methods).toMatch(/pooled effect was 0\.00 /);
  expect(methods).not.toMatch(/was -0\.00/);
});
