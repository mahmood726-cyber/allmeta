// Browser check of cinema/index.html compute action. Run: node validation/b10-cinema-auto/ui-check.mjs  (needs playwright + a chromium/chrome)
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = require('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.statusCode = 404; r.end(); } else { r.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); r.end(d); } }); });
await new Promise(r => srv.listen(0, r)); const port = srv.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const out = {}; let bad = 0; const ck = (n, ok, extra) => { out[n] = ok; if (!ok) { bad++; console.log('FAIL', n, extra || ''); } else console.log('ok  ', n); };
for (const w of [390, 1280]) {
  const page = await browser.newPage({ viewport: { width: w, height: 800 } }); const errs = [];
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errs.push(m.text()); });
  await page.goto(`http://localhost:${port}/cinema/index.html`);
  await page.click('#btn-auto-demo'); await page.click('#btn-auto');
  const rows = await page.locator('#body tr').count();
  ck(`${w}px: 6 rows: 4 demo rows updated in place, 2 added`, rows === 6, rows);
  const st = await page.textContent('#auto-status'); ck(`${w}px: status announced`, /Computed 6 comparisons/.test(st), st);
  const sel = await page.locator('select[data-key="imprecision"]').nth(4).inputValue(); ck(`${w}px: imprecision select set`, ['none', 'some', 'major'].includes(sel), sel);
  const why = await page.locator('input[data-rationale="incoherence"]').nth(4).inputValue(); ck(`${w}px: per-cell reasoning text present`, /p = /.test(why), why);
  await page.locator('select[data-key="imprecision"]').nth(4).selectOption('major');
  ck(`${w}px: manual override removes computed tag`, (await page.locator('#body tr').nth(4).locator('.auto-tag').count()) === 2, '');
  const sw = await page.evaluate(() => document.documentElement.scrollWidth); ck(`${w}px: no page-level horizontal overflow (scrollWidth ${sw})`, sw <= w);
  ck(`${w}px: no console/page errors`, errs.length === 0, errs.join('|'));
  if (w === 390) await page.screenshot({ path: path.join(root, 'validation/b10-cinema-auto/cinema-390.png'), fullPage: false });
  await page.close();
}
await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
