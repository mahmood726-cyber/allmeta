'use strict';
// B8: the pre-post change panel is mounted, computes in the real page, and feeds the page's R script.
// Headless Chromium via the playwright package; skips (never passes) when no browser is available.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
let chromium = null;
try { chromium = require('playwright').chromium; } catch (_) { /* skipped below */ }
const ROOT = path.join(__dirname, '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

test('pre-post panel: SMCR vtype UB in the page equals escalc and is in the R script', { skip: !chromium && 'playwright not installed' }, async (t) => {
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
    await page.selectOption('#pp-measure', 'SMCR');
    assert.deepEqual(await page.$$eval('#pp-vtype option', os => os.map(o => o.value)), ['LS', 'LS2', 'UB', 'H0']);
    assert.equal(await page.$('#pp-sd2i'), null);   // SMCR reads only the pre SD
    await page.selectOption('#pp-vtype', 'UB');
    for (const [k, v] of Object.entries({ m1i: '24.3', m2i: '19.8', sd1i: '6.1', ni: '30', ri: '0.62' })) await page.fill('#pp-' + k, v);
    await page.click('#pp-compute');
    const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/prepost-escalc-oracle.json'), 'utf8')).cases
      .find(c => c.measure === 'SMCR' && c.vtype === 'UB' && c.correct && c.inputs.ni === 30 && c.inputs.ri === 0.62);
    const got = await page.$$eval('#pp-output td[data-q]', ts => Object.fromEntries(ts.map(t => [t.dataset.q, Number(t.dataset.value)])));
    for (const [k, rk] of [['yi', 'yi'], ['vi', 'vi'], ['sei', 'sei'], ['ci.lb', 'ci_lb'], ['ci.ub', 'ci_ub']])
      assert.ok(Math.abs(got[k] - fx[rk]) <= 1e-10 * Math.max(1, Math.abs(fx[rk])), k);
    const script = await page.evaluate(() => window.__escRScript());
    assert.match(script, /metafor::escalc\(measure = "SMCR", m1i = 24.3, m2i = 19.8, sd1i = 6.1, ni = 30, ri = 0.62, correct = TRUE, vtype = "UB"\)/);
    // the page states the metafor version its defaults follow, and labels ROMC for metafor 5.x users
    assert.match(await page.textContent('#pp-version'), /metafor 4\.8-0 escalc.*metafor 5\.0-1.*ROMC and CVRC/);
    await page.selectOption('#pp-measure', 'ROMC');
    for (const [k, v] of Object.entries({ m1i: '24.3', m2i: '19.8', sd1i: '6.1', sd2i: '5.4', ni: '30', ri: '0.62' })) await page.fill('#pp-' + k, v);
    await page.click('#pp-compute');
    assert.match(await page.textContent('#pp-message'), /correct = FALSE.*metafor 5\.0-1 or later.*set correct = FALSE/);
    assert.match(await page.evaluate(() => window.__escRScript()), /metafor::escalc\(measure = "ROMC", .*, correct = FALSE, vtype = "LS"\)/);
    await page.selectOption('#pp-measure', 'SMCR'); await page.selectOption('#pp-vtype', 'UB');
    for (const [k, v] of Object.entries({ m1i: '24.3', m2i: '19.8', sd1i: '6.1', ni: '30', ri: '0.62' })) await page.fill('#pp-' + k, v);
    // a refusal clears the result and keeps it out of the R script
    await page.fill('#pp-ni', '4'); await page.click('#pp-compute');
    assert.match(await page.textContent('#pp-message'), /^Refused: .*more than 4 pairs/);
    assert.equal(await page.evaluate(() => window.AlmPrePost.result), null);
    // the existing panels are untouched
    assert.ok(await page.$('#parity-b3 #b3-measure')); assert.ok(await page.$('#esp-measure'));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
