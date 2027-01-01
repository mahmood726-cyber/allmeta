/**
 * plot-export: with a dark colour scheme, the exported SVG (white background) keeps the light-theme text colours.
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

for (const app of [
  { path: 'influence/index.html', btn: 'Download Leave-one-out forest' },
  { path: 'pubbias-tests/index.html', btn: 'Download Funnel plot' },
]) {
  test(`dark scheme: ${app.path} plot export has no near-white text on its white background`, async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: 'dark', acceptDownloads: true });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/${app.path}`, { waitUntil: 'load' });
    await page.waitForTimeout(800);
    const ex = page.locator('#btn-example, #load-example, button:has-text("Load example")').first();
    if (await ex.count()) { await ex.click(); await page.waitForTimeout(500); }
    await page.selectOption('#alm-plot-mount select[id$="-format"]', 'svg');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`#alm-plot-mount button:has-text("${app.btn}")`)]);
    const svg = fs.readFileSync(await dl.path(), 'utf8');
    const texts = [...svg.matchAll(/<text\b[^>]*>/g)].map(m => m[0]).filter(t => !t.includes('data-truthcert'));
    expect(texts.length).toBeGreaterThan(3);
    const pale = texts.filter(t => /fill:rgb\(2[0-5]\d,\s*2[0-5]\d,\s*2[0-5]\d\)/.test(t));
    expect(pale).toEqual([]);
    // the page itself is back in its dark scheme afterwards
    expect(await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)).toBe(true);
    await ctx.close();
  });
}
