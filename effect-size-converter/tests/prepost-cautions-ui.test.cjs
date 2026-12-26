'use strict';
// The pre-post panel shows its cautions in the real page (vtype H0, CLESCN estimand), keeps the vtype option values,
// and drops the cautions when an input changes. Headless Chromium; skips when no browser is available.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
let chromium = null;
try { chromium = require('playwright').chromium; } catch (_) { /* skipped below */ }
const ROOT = path.join(__dirname, '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

test('pre-post panel: cautions are shown and cleared in the page', { skip: !chromium && 'playwright not installed' }, async (t) => {
  const srv = http.createServer((req, res) => {
    const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const exe = fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {};
  let browser;
  try { browser = await chromium.launch(exe); } catch (e) { srv.close(); t.skip('no Chromium: ' + e.message.split('\n')[0]); return; }
  try {
    const page = await browser.newPage();
    const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`http://127.0.0.1:${srv.address().port}/effect-size-converter/index.html`);
    const fill = async (v) => { for (const [k, x] of Object.entries(v)) await page.fill('#pp-' + k, String(x)); };
    await page.selectOption('#pp-measure', 'SMCC');
    assert.deepEqual(await page.$$eval('#pp-vtype option', os => os.map(o => o.value)), ['LS', 'LS2', 'UB', 'H0']);
    assert.match(await page.$eval('#pp-vtype option[value="H0"]', o => o.textContent), /true change is zero.*not for an interval/);
    await fill({ m1i: 8, m2i: 5, sd1i: 2, sd2i: 2, ni: 10, ri: 0.5 });
    await page.click('#pp-compute');
    assert.equal(await page.$('#pp-cautions'), null);                       // default LS: nothing to caution
    await page.selectOption('#pp-vtype', 'H0');
    await page.click('#pp-compute');
    assert.match(await page.textContent('#pp-cautions'), /only when the true change is zero/);
    assert.match(await page.textContent('#pp-message'), /vtype = "H0"/);
    await page.fill('#pp-m1i', '9');                                        // an input change clears result and cautions
    assert.equal(await page.$('#pp-cautions'), null);
    await page.selectOption('#pp-measure', 'CLESCN');
    await fill({ m1i: 5, m2i: 0, sd1i: 2, sd2i: 2, ni: 5, ri: 0.2 });
    await page.click('#pp-compute');
    const items = await page.$$eval('#pp-cautions li', ls => ls.map(l => l.textContent));
    assert.equal(items.length, 2);
    assert.match(items[0], /drawn independently/);
    assert.match(items[1], /upper limit is above 1/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
