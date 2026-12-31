/**
 * chart-download: exports are readable on white paper -- light-theme colours under a dark scheme, and a white
 * background that also covers the padded margin (where the TruthCert footer sits).
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

async function grab(page, sel) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click(sel)]);
  return fs.readFileSync(await dl.path());
}

for (const app of ['bucher', 'copas']) {
  test(`dark scheme: ${app} SVG has no pale text and has a white background`, async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: 'dark', acceptDownloads: true });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/${app}/index.html`, { waitUntil: 'load' });
    await page.waitForTimeout(800);
    const ex = page.locator('#btn-example, #load-example, button:has-text("Load example")').first();
    if (await ex.count()) { await ex.click(); await page.waitForTimeout(500); }
    const svg = (await grab(page, '.alm-dl button[data-fmt="svg"]')).toString('utf8');
    const texts = [...svg.matchAll(/<text\b[^>]*>/g)].map(m => m[0]).filter(t => !t.includes('data-truthcert'));
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.filter(t => /fill:rgb\(2[0-5]\d,\s*2[0-5]\d,\s*2[0-5]\d\)/.test(t))).toEqual([]);
    const vb = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
    const bg = svg.match(/<rect\b[^>]*>/)[0];
    expect(bg).toContain('fill="#fff"');
    expect(Number(bg.match(/ x="([^"]+)"/)[1])).toBe(vb[0]);
    expect(Number(bg.match(/ width="([^"]+)"/)[1])).toBe(vb[2]);
    await ctx.close();
  });
}

test('cumulative-subgroup PNG has no transparent pixels (footer strip is on white)', async ({ page }) => {
  await page.goto(`${BASE}/cumulative-subgroup/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  const png = await grab(page, '#alm-chart-mount button[data-fmt="png"]');
  const frac = await page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64;
    await new Promise((r, j) => { img.onload = r; img.onerror = j; });
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, c.height - 24, c.width, 24).data;
    let tr = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 255) tr++;
    return tr / (c.width * 24);
  }, png.toString('base64'));
  expect(frac).toBe(0);
});
