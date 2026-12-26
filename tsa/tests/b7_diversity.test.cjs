// B7: the TSA diversity factor D (RIS multiplier 1/(1 - D^2), >= 1) must not silently become 1.
// A user who types the diversity D^2 itself (0.30, as RTSA's ris(D2 = 0.30) and the TSA program report it) got
// an RIS with no heterogeneity adjustment at all and no message: Math.max(1, 0.30) = 1.
// Run: node --test tsa/tests/b7_diversity.test.cjs   (Playwright for Node + Chromium)
const {test, before, after} = require('node:test'); const assert = require('node:assert/strict');
const http = require('node:http'); const fs = require('node:fs'); const path = require('node:path');
let chromium; try { ({chromium} = require('playwright')); } catch (e) { try { ({chromium} = require('/opt/node22/lib/node_modules/playwright')); } catch (e2) {} }
const ROOT = path.resolve(__dirname, '../..');
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json'};
let server, base, browser;
before(async () => {
  if (!chromium) return;
  server = http.createServer((q, r) => {
    const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, {'content-type': TYPES[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(r);
  }).listen(0, '127.0.0.1');
  await new Promise(ok => server.once('listening', ok));
  base = `http://127.0.0.1:${server.address().port}/tsa/`;
  browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });
async function ris(diversity) {
  const p = await browser.newPage();
  await p.goto(base); await p.waitForFunction(() => typeof window.__almTsaRState === 'function');
  await p.click('#btn-example').catch(() => {});
  if (!(await p.inputValue('#f-data')).trim()) await p.fill('#f-data', 'A, -0.2, 0.1\nB, -0.3, 0.1');
  await p.fill('#f-diversity', diversity); await p.dispatchEvent('#f-diversity', 'input'); await p.dispatchEvent('#f-diversity', 'change');
  const out = await p.evaluate(() => ({ st: window.__almTsaRState(), stats: document.getElementById('stats-wrap').innerText,
    notes: document.getElementById('warn-banner').innerText }));
  await p.close(); return out;
}
test('D below 1 (e.g. D^2 = 0.30 typed as D) is refused with a message, not used as D = 1', {skip: !chromium && 'playwright not found'}, async () => {
  const one = await ris('1');
  const bad = await ris('0.30');
  assert.ok(one.st && one.st.page.ris > 0, 'baseline RIS');
  assert.equal(bad.st, null, 'D = 0.30 still gave an analysis');
  assert.match(bad.notes, /[Dd]iversity/, bad.notes);
});
// Codex review of #849: a malformed D in an imported state reached a number input, which emptied it, and an empty D
// means "no adjustment"; and a refusal must leave no analysis at all, in either RIS mode.
test('a malformed D, typed or imported, leaves no analysis', {skip: !chromium && 'playwright not found'}, async () => {
  for (const mode of ['auto', 'manual']) for (const D of ['0,30', 'NA', '0.30']) {
    const p = await browser.newPage();
    await p.goto(base); await p.waitForFunction(() => typeof window.__almTsaRState === 'function');
    const good = {data: 'A, -0.2, 0.1\nB, -0.3, 0.1', risMode: mode, delta: '0.2', alpha: '0.05', power: '0.8', risManual: '200', diversity: D, title: ''};
    const input = p.locator('input[type=file]').first();
    await input.setInputFiles({name: 's.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(good))});
    await p.waitForFunction(() => document.getElementById('f-data').value.startsWith('A, -0.2'));
    const o = await p.evaluate(() => ({ st: window.__almTsaRState(), svg: document.getElementById('svg-host').textContent,
      stats: document.getElementById('stats-wrap').textContent, notes: document.getElementById('warn-banner').textContent }));
    await p.close();
    assert.equal(o.st, null, mode + ' ' + D);
    assert.doesNotMatch(o.stats, /RIS|Cumulative Z|boundary/, mode + ' ' + D);
    assert.match(o.svg, /valid RIS setup/); assert.match(o.notes, /[Dd]iversity/);
  }
});
test('a valid D still multiplies the RIS', {skip: !chromium && 'playwright not found'}, async () => {
  const one = await ris('1'), d = await ris('1.43');
  assert.ok(Math.abs(d.st.page.ris - 1.43 * one.st.page.ris) < 1e-9 * one.st.page.ris);
});
