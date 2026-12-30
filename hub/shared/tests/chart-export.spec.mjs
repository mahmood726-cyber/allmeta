/**
 * Regression for the zero-config chart export (hub/shared/chart-export-auto.js):
 * every app that includes it gets a download bar on each chart, and the bar
 * actually produces files in multiple formats (SVG/PNG/JPG/PDF — jsPDF is
 * lazy-loaded from vendor/ on the first PDF click). Auto-injection must not
 * raise console errors.
 */
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const BENIGN = /frame-ancestors|ERR_CONNECTION/;

// Representative sample of apps wired with chart-export-auto.js (the full rollout
// covers ~30 apps; this sample keeps the spec fast while spanning SVG/canvas/RoB types).
const WIRED = ['nma-meta-reg', 'km-reconstructor', 'pet-peese', 'median-to-mean',
  'component-nma', 'powerma', 'sequential-ma', 'bayesian-mcmc', 'rob2', 'cross-design'];

for (const app of WIRED) {
  test(`chart export bar present, no errors — ${app}`, async ({ page }) => {
    const errs = [];
    page.on('console', m => { if (m.type() === 'error' && !BENIGN.test(m.text())) errs.push(m.text()); });
    page.on('pageerror', e => errs.push('PAGE:' + e.message));
    await page.goto(ALM_BASE_URL + '/' + app + '/index.html', { waitUntil: 'load' });
    for (const sel of ['#btn-run', '#btn-example']) { const b = await page.$(sel); if (b) await b.click().catch(() => {}); }
    await page.waitForTimeout(1500);
    const bars = await page.$$eval('.alm-xbar', els => els.length);
    expect(bars, 'at least one export bar').toBeGreaterThan(0);
    const fmts = await page.$$eval('.alm-xbar button', els => [...new Set(els.map(e => e.textContent))]);
    expect(fmts).toEqual(expect.arrayContaining(['SVG', 'PNG', 'JPG', 'PDF']));
    expect(errs, 'no console errors').toEqual([]);
  });
}

test('export actually downloads files with correct extensions', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/nma-meta-reg/index.html', { waitUntil: 'load' });
  const b = await page.$('#btn-run'); if (b) await b.click();
  await page.waitForTimeout(1200);
  for (const fmt of ['SVG', 'PNG', 'JPG']) {
    const [dl] = await Promise.all([
      page.waitForEvent('download', { timeout: 6000 }),
      page.click('.alm-xbar button:has-text("' + fmt + '")'),
    ]);
    expect(dl.suggestedFilename().endsWith('.' + fmt.toLowerCase())).toBe(true);
  }
});

test('PDF export lazy-loads jsPDF from vendor/ and downloads a .pdf', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/nma-meta-reg/index.html', { waitUntil: 'load' });
  const b = await page.$('#btn-run'); if (b) await b.click();
  await page.waitForTimeout(1200);
  // jsPDF must NOT be present until the first PDF click (lazy-loaded).
  expect(await page.evaluate(() => !!(window.jspdf || window.jsPDF))).toBe(false);
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 10000 }),
    page.click('.alm-xbar button:has-text("PDF")'),
  ]);
  expect(dl.suggestedFilename().endsWith('.pdf')).toBe(true);
  expect(await page.evaluate(() => !!(window.jspdf && window.jspdf.jsPDF))).toBe(true);
});

test('journal formats: PNG, TIFF and EPS hold the same picture at 300 dpi', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/evalue/index.html', { waitUntil: 'load' });
  await page.waitForSelector('.alm-xbar');
  for (const [mm, width] of [['170', 2008], ['85', 1004]]) {
    await page.selectOption('.alm-xbar__w', mm);
    const file = {};
    for (const [fmt, ext] of [['PNG', '.png'], ['TIFF', '.tif'], ['EPS', '.eps']]) {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`.alm-xbar button:has-text("${fmt}")`)]);
      expect(dl.suggestedFilename().endsWith(ext)).toBe(true);
      file[fmt] = readFileSync(await dl.path());
    }
    // PNG: width in IHDR, 11811 pixels per metre (300 dpi) in pHYs.
    expect(file.PNG.readUInt32BE(16)).toBe(width);
    const phys = file.PNG.indexOf('pHYs');
    expect(file.PNG.readUInt32BE(phys + 4)).toBe(11811);
    const rgb = Buffer.from(await page.evaluate(async (b64) => {
      const im = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))]));
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
      const x = c.getContext('2d'); x.drawImage(im, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data; let s = '';
      for (let i = 0; i < d.length; i += 4) s += String.fromCharCode(d[i], d[i + 1], d[i + 2]);
      return btoa(s);
    }, file.PNG.toString('base64')), 'base64');
    // TIFF: baseline tags, 300 dpi, LZW (5), 8-bit RGB.
    const t = file.TIFF, le = t.toString('latin1', 0, 2) === 'II', u16 = o => le ? t.readUInt16LE(o) : t.readUInt16BE(o), u32 = o => le ? t.readUInt32LE(o) : t.readUInt32BE(o);
    const tag = {}, ifd = u32(4);
    for (let i = 0; i < u16(ifd); i++) { const o = ifd + 2 + 12 * i; tag[u16(o)] = u16(o + 2) === 3 ? u16(o + 8) : u32(o + 8); }
    expect(tag[256]).toBe(width); expect(tag[259]).toBe(5); expect(tag[296]).toBe(2);
    expect(u32(tag[282]) / u32(tag[282] + 4)).toBe(300);
    // EPS: right box, no data line that reads as a comment, and the same pixels as the PNG.
    const e = file.EPS.toString('latin1'), a = e.indexOf('>> image\n') + 9, z = e.indexOf('~>'), body = e.slice(a, z);
    expect(e).toContain(`%%BoundingBox: 0 0 ${Math.ceil(mm / 25.4 * 72)} `);
    expect(body.split('\n').filter(l => l.startsWith('%'))).toEqual([]);
    const chars = body.replace(/\s/g, ''), bytes = [];
    for (let i = 0; i < chars.length;) {
      if (chars[i] === 'z') { bytes.push(0, 0, 0, 0); i++; continue; }
      const g = chars.slice(i, i + 5); let v = 0;
      for (let k = 0; k < 5; k++) v = v * 85 + (k < g.length ? g.charCodeAt(k) - 33 : 84);
      for (let k = 0; k < g.length - 1; k++) bytes.push(Math.floor(v / 256 ** (3 - k)) % 256);
      i += 5;
    }
    expect(inflateSync(Buffer.from(bytes)).equals(rgb), 'EPS pixels equal PNG pixels').toBe(true);
  }
});

test('a dark screen gives the same file as a light one', async ({ page }) => {
  const out = [];
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    await page.goto(ALM_BASE_URL + '/evalue/index.html', { waitUntil: 'load' });
    await page.waitForSelector('.alm-xbar');
    const ink = () => page.evaluate(() => getComputedStyle(document.body).color);
    const before = await ink();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.alm-xbar button:has-text("SVG")')]);
    out.push({ ink: before, svg: readFileSync(await dl.path(), 'utf8') });
    expect(await ink(), 'the page itself keeps its colours').toBe(before);
  }
  expect(out[0].ink).not.toBe(out[1].ink);
  expect(out[1].svg).toBe(out[0].svg);
});

// Pages whose plots had no download at all.
for (const [app, clicks = []] of [['effect-size-converter'], ['p-curve'], ['synthesis-journal'], ['surrogate-validation', ['Load example']], ['multivariate-ma'], ['bma-tau-priors', ['Run BMA', 'Show sensitivity curve and tipping points']]]) {
  for (const width of [1280, 360]) test(`every visible plot has a download bar: ${app} at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(ALM_BASE_URL + '/' + app + '/index.html', { waitUntil: 'load' });
    for (const name of clicks) await page.getByRole('button', { name }).click();
    await page.waitForSelector('.alm-xbar');
    await page.waitForTimeout(700);
    const bare = await page.$$eval('svg', els => els.filter(e => e.getBoundingClientRect().width >= 200 &&
      !e.previousElementSibling?.classList.contains('alm-xbar') && !e.nextElementSibling?.classList.contains('alm-xbar') &&
      !(e.closest('[data-alm-bar-after]') || {}).nextElementSibling?.classList.contains('alm-xbar')).map(e => e.id || e.getAttribute('aria-label')));
    expect(bare).toEqual([]);
    // No button may be cut off by its bar or by the panel around it.
    const cut = await page.$$eval('.alm-xbar', bars => bars.flatMap(bar => { const r = bar.getBoundingClientRect();
      return [...bar.querySelectorAll('button, select')].filter(b => { const q = b.getBoundingClientRect();
        return q.right > r.right + 1 || q.left < r.left - 1 || q.bottom > r.bottom + 1; }).map(b => b.textContent.slice(0, 6)); }));
    expect(cut).toEqual([]);
  });
}
