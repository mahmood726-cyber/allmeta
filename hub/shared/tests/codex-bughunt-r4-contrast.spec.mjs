/** Text contrast: sequential-ma "after-stop" badge, screen back link, synthesis-journal back links in dark mode. */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

test('sequential-ma after-stop badge is readable', async ({ page }) => {
  await page.goto(BASE + '/sequential-ma/');
  const [fg, bg] = await page.$eval('#looks .badge.after', e => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);
  expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
});
test('screen back link is readable on its dark pill', async ({ page }) => {
  await page.goto(BASE + '/screen/');
  const [fg, bg] = await page.$eval('#hub-back', e => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);
  const fgl = lum(fg), bgl = lum(bg.replace(/rgba\(([^,]+),([^,]+),([^,]+),.*\)/, 'rgb($1,$2,$3)'));
  expect((Math.max(fgl, bgl) + .05) / (Math.min(fgl, bgl) + .05)).toBeGreaterThanOrEqual(4.5);
});
test('synthesis-journal back links are readable in dark mode', async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: 'dark' }); const page = await ctx.newPage();
  await page.goto(BASE + '/synthesis-journal/');
  const fg = await page.$eval('.alm-bar a.hub-back', e => getComputedStyle(e).color);
  expect(ratio(fg, 'rgb(18,24,23)')).toBeGreaterThanOrEqual(4.5);
  await ctx.close();
});
