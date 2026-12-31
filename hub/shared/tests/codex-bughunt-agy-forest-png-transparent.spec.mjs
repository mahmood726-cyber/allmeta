/**
 * Forest plot: with "Transparent background" on, the PNG download has transparent pixels (like the SVG);
 * with it off the PNG stays opaque white.
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

async function cornerAlpha(page, buf) {
  return page.evaluate(async (b64) => {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/png;base64,' + b64; });
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    return x.getImageData(2, 2, 1, 1).data[3];
  }, buf.toString('base64'));
}
async function png(page) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-png')]);
  return fs.readFileSync(await dl.path());
}

test('PNG honours Transparent background; default stays opaque', async ({ page }) => {
  await page.goto(BASE + '/forest-plot/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  expect(await cornerAlpha(page, await png(page))).toBe(255);
  await page.locator('#fpx-panel > summary').click();
  await page.evaluate(() => { const d = document.getElementById('fpx-transparentBg').closest('details.fpx-group'); if (d) d.open = true; });
  await page.locator('#fpx-transparentBg').check();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => document.querySelector('#svg-host svg > rect').getAttribute('fill') === 'none')).toBe(true);
  expect(await cornerAlpha(page, await png(page))).toBe(0);
});
