// Run from the repository root: node --test rct-extractor/tests/one-estimate-per-paper.test.mjs
// Needs Playwright with Chromium (PLAYWRIGHT_CHROMIUM may point at the browser binary).
// The effects extracted from one paper must reach the ma-studies-v1 bus as ONE study,
// and sending again must not add a second copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

// One NEJM-style abstract: primary outcome plus three secondary outcomes, all HRs.
const ABSTRACT = 'The primary outcome occurred in 386 patients (16.3%) in the dapagliflozin group and in 502 patients (21.2%) in the placebo group (hazard ratio, 0.74; 95% CI, 0.65 to 0.85; P<0.001). ' +
  'A first worsening heart failure event occurred in 237 patients (10.0%) and 326 patients (13.7%) (hazard ratio, 0.70; 95% CI, 0.59 to 0.83). ' +
  'Death from cardiovascular causes occurred in 227 patients (9.6%) and 273 patients (11.5%) (hazard ratio, 0.82; 95% CI, 0.69 to 0.98); ' +
  'death from any cause occurred in 276 patients (11.6%) and 329 patients (13.9%) (hazard ratio, 0.83; 95% CI, 0.71 to 0.97).';

test('one paper sends one study to the bus, and re-sending replaces it', async () => {
  const server = http.createServer(async (req, res) => {
    const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    try { res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(await readFile(p)); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {});
  try {
    const page = await browser.newPage();
    await page.route(/^http:\/\/(127\.0\.0\.1|localhost):(8000|11434)\//, r => r.abort());
    await page.goto(`http://127.0.0.1:${server.address().port}/rct-extractor/`);
    await page.evaluate(() => localStorage.setItem('ma-studies-v1', JSON.stringify({ _schema: 'ma-studies-v1', _savedAt: 'x',
      studies: [{ label: 'Earlier trial', est: -0.1, se: 0.1 }] })));
    await page.check('#use-native');
    await page.fill('#text', ABSTRACT);
    await page.click('#btn-run');
    await page.waitForFunction(() => (window.LAST_EXTRACTIONS || []).length >= 4, null, { timeout: 10000 });
    assert.equal(await page.locator('input[name="pool-pick"]').count(), await page.evaluate(() => window.LAST_EXTRACTIONS.length));
    await page.fill('#study-label', 'DAPA-HF 2019');
    await page.evaluate(() => { window.Toast = window.Toast || { show() {} }; });
    await page.click('#btn-send-workbench');
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.resolve(); });
    await page.click('#btn-send-forest');
    const bus = await page.evaluate(() => JSON.parse(localStorage.getItem('ma-studies-v1')).studies);
    assert.deepEqual(bus.map(s => s.label), ['Earlier trial', 'DAPA-HF 2019']);
    assert.ok(Math.abs(bus[1].est - Math.log(0.74)) < 1e-12, 'the picked (first) estimate is the primary outcome');
    assert.ok(Math.abs(bus[1].se - (Math.log(0.85) - Math.log(0.65)) / (2 * 1.959963984540054)) < 1e-12);

    // Picking another row and sending again replaces the study, it does not add one.
    await page.locator('input[name="pool-pick"]').nth(2).check();
    await page.click('#btn-send-workbench');
    const bus2 = await page.evaluate(() => JSON.parse(localStorage.getItem('ma-studies-v1')).studies);
    assert.deepEqual(bus2.map(s => s.label), ['Earlier trial', 'DAPA-HF 2019']);
    assert.ok(Math.abs(bus2[1].est - Math.log(0.82)) < 1e-12);
  } finally {
    await browser.close();
    server.close();
  }
});
