// Inline code words in page headers, and the "Browser-native extraction" notice of rct-extractor, must be readable
// (WCAG AA, 4.5:1) in light and dark. Before: 1.5:1 in dark headers and 1.2:1 in the light notice.
// Every page that takes its header style from hub/app-style.css and has a <code> in the header is visited.
import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
const ROOT = new URL('../../../', import.meta.url);
const pages = readdirSync(ROOT, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(new URL(d.name + '/index.html', ROOT))).map((d) => d.name).filter((name) => {
  const html = readFileSync(new URL(name + '/index.html', ROOT), 'utf8');
  return /hub\/app-style\.css/.test(html) && /<header[^>]*>(?:(?!<\/header>)[\s\S])*<code/.test(html);
}).sort();

// lowest contrast of the text in the elements given; backgrounds are blended from the page down to the element
const lowest = (page, selector) => page.locator(selector).evaluateAll((els) => {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3]));
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  return els.map((el) => {
    const chain = []; for (let n = el; n; n = n.parentElement) chain.unshift(n);
    let bg = [255, 255, 255]; for (const n of chain) bg = over(rgba(getComputedStyle(n).backgroundColor), bg);
    const a = lum(over(rgba(getComputedStyle(el).color), bg)), b = lum(bg);
    return { text: el.textContent.trim().slice(0, 40), ratio: Math.round(100 * (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) / 100 };
  }).sort((x, y) => x.ratio - y.ratio)[0];
});

for (const scheme of ['light', 'dark']) {
  test(`header code words are readable, ${scheme}`, async ({ page }) => {
    test.setTimeout(120000);
    expect(pages.length).toBeGreaterThan(3);
    await page.emulateMedia({ colorScheme: scheme });
    const faint = [];
    for (const name of pages) {
      await page.goto('/' + name + '/index.html', { waitUntil: 'load' });
      const low = await lowest(page, 'header code');
      if (low && low.ratio < 4.5) faint.push(`${name}: "${low.text}" ${low.ratio}:1`);
    }
    expect(faint).toEqual([]);
  });
  test(`rct-extractor: the browser-native notice is readable, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/rct-extractor/index.html', { waitUntil: 'load' });
    await page.locator('#native-note').evaluate((n) => { n.style.display = ''; });
    for (const part of ['#native-note', '#native-note code', '#native-note strong']) expect((await lowest(page, part)).ratio, part).toBeGreaterThanOrEqual(4.5);
  });
}
