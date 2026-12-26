/** Every text and box of the PRISMA flow diagram must lie inside the drawing, in the SVG and in the PNG. */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const APP = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '') + '/prisma-flow/';
const TITLE = 'Sodium-glucose cotransporter-2 inhibitors for heart failure with mildly reduced or preserved ejection fraction in adults with and without type 2 diabetes: a systematic review and meta-analysis of randomised controlled trials';
const REASONS = Array.from({ length: 45 }, (_, i) => `wrong population group ${i + 1} n=${i + 1}`).join('; ');
const outside = (page) => page.evaluate(() => {
  const svg = document.querySelector('#svg-host svg'), f = svg.getBoundingClientRect(), bad = [];
  for (const e of svg.querySelectorAll('text, rect')) {
    const b = e.getBoundingClientRect();
    if (b.left < f.left - 1 || b.right > f.right + 1 || b.bottom > f.bottom + 1 || b.top < f.top - 1) bad.push(e.textContent || e.getAttribute('fill'));
  }
  return bad;
});

test('a long review title is wrapped, not cut off at both ends', async ({ page }) => {
  await page.goto(APP);
  await page.fill('#f-title', TITLE);
  expect(await outside(page)).toEqual([]);
  const words = await page.$$eval('#svg-host svg text', (t) => t.map((x) => x.textContent).join(' '));
  expect(words).toContain(TITLE);
});

test('a long list of exclusion reasons keeps the Included box in the drawing and in the PNG', async ({ page }) => {
  await page.goto(APP);
  await page.fill('#f-studies', '12');
  await page.fill('#f-excluded-breakdown', REASONS);
  expect(await outside(page)).toEqual([]);
  const box = await page.$eval('#svg-host svg', (s) => [s.viewBox.baseVal.width, s.viewBox.baseVal.height]);
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#btn-png')]);
  const png = readFileSync(await d.path());
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([box[0] * 2, box[1] * 2]);
});

test('a short diagram keeps its size', async ({ page }) => {
  await page.goto(APP);
  await page.fill('#f-title', 'Short title');
  expect(await page.$eval('#svg-host svg', (s) => s.getAttribute('viewBox'))).toBe('0 0 840 1060');
  expect(await outside(page)).toEqual([]);
});
