// rmst-ma (pooling RMST differences) and registry-survival (KM, median and RMST from rebuilt patient rows): pins for bug
// classes taken from the 23 Dec 2026 audits of BUGSnet, pcnetmeta and multinma. rmst-ma is driven in a browser;
// registry-survival's engine (shared/vendor/registry-ipd/engine.js, the file the page loads) is called directly.
// The pages do not show these faults on the tested inputs; nothing here is a claim about the R packages.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');
const RIPD = require('../../../../shared/vendor/registry-ipd/engine.js');
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });
async function pool(t, text, method = 'REML') {
  const context = await browser.newContext();
  t.after(() => context.close());
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:8000') return route.abort();
    let file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    if (!file.startsWith(root) || !existsSync(file)) return route.fulfill({ status: 404, body: '' });
    if (statSync(file).isDirectory()) file = path.join(file, 'index.html');
    const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
    await route.fulfill({ body: readFileSync(file), contentType: types[path.extname(file)] || 'application/octet-stream' });
  });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:8000/rmst-ma/index.html');
  await page.locator('#f-method').selectOption(method);
  await page.locator('#f-data').fill(text);
  return page.evaluate(() => ({ last: window._almLastRMST(), headline: document.getElementById('headline').textContent }));
}
const ROWS = [['Trial one', 1.8, 0.6], ['Trial two', 0.4, 0.5], ['Trial three', 2.6, 0.9], ['Trial four', 1.1, 0.4], ['Trial five', -0.3, 0.7]];
const text = (rows, k = 1) => rows.map(r => `${r[0]}, ${r[1] * k}, ${r[2] * k}`).join('\n');

for (const method of ['REML', 'DL', 'PM']) {
  test(`rmst-ma ${method}: months or years, the pooled RMST difference is the same quantity (BUGSnet B07, B08; pcnetmeta P01)`, async t => {
    const m = (await pool(t, text(ROWS), method)).last;
    assert.equal(m.k, 5);
    for (const k of [1 / 12, 30.44, 1000]) {
      const y = (await pool(t, text(ROWS, k), method)).last;
      for (const f of ['mu', 'se', 'ciLo', 'ciHi', 'piLo', 'piHi']) close(y[f] / k, m[f], 1e-7 * Math.max(1, Math.abs(m[f])), `x${k} ${f}`);
      close(y.tau2 / (k * k), m.tau2, 1e-6 * Math.max(1, m.tau2), `x${k} tau2`);
      close(y.I2, m.I2, 1e-5, `x${k} I2`);
    }
  });
  test(`rmst-ma ${method}: row order does not matter, and reversing every sign reverses the pooled difference (BUGSnet B01)`, async t => {
    const m = (await pool(t, text(ROWS), method)).last;
    const r = (await pool(t, text(ROWS.slice().reverse()), method)).last;
    const n = (await pool(t, text(ROWS.map(x => [x[0], -x[1], x[2]])), method)).last;
    for (const f of ['mu', 'se', 'tau2']) close(r[f], m[f], 1e-9, `reversed ${f}`);
    close(n.mu, -m.mu, 1e-9, 'sign'); close(n.ciLo, -m.ciHi, 1e-9, 'CI'); close(n.tau2, m.tau2, 1e-9, 'tau2');
  });
}

test('rmst-ma: labels with ":" "[" "]" quotes and shared prefixes are kept as typed, one row each (BUGSnet B03; multinma 13)', async t => {
  const labels = ['Drug A', 'Drug AB', 'A:B [1]', '"Smith, 2019"', 'I'];
  const m = (await pool(t, ROWS.map((r, i) => `${labels[i]}, ${r[1]}, ${r[2]}`).join('\n'))).last;
  const base = (await pool(t, text(ROWS))).last;
  assert.equal(m.k, 5);
  close(m.mu, base.mu, 1e-12, 'mu');
  assert.deepEqual(m.studies.map(s => s.label), ['Drug A', 'Drug AB', 'A:B [1]', 'Smith, 2019', 'I']);
});

test('rmst-ma: a non-finite or non-positive SE is refused and named, not pooled (multinma 88)', async t => {
  const r = await pool(t, text(ROWS) + '\nBad one, 1.0, 0\nBad two, Inf, 0.5\nBad three, 1.0, -0.2');
  assert.equal(r.last.k, 5);
  close(r.last.mu, (await pool(t, text(ROWS))).last.mu, 1e-12, 'mu from the five valid rows');
});

// registry-survival engine
const { kmFromIPD, medianFromKM, rmst } = RIPD._;
const ipd = (...rows) => rows.map(([time, status]) => ({ time, status }));

test('registry-survival: RMST runs from time 0 and stops at the horizon (multinma 61, 62)', () => {
  const km = kmFromIPD(ipd([2, 1], [4, 1], [6, 0], [8, 1]));   // S: 0.75 at 2, 0.5 at 4, 0 at 8
  close(rmst(km, 8), 2 * 1 + 2 * 0.75 + 4 * 0.5, 1e-12, 'whole curve');
  close(rmst(km, 3), 2 * 1 + 1 * 0.75, 1e-12, 'horizon inside a step');
  close(rmst(km, 1), 1, 1e-12, 'horizon before the first event');
  close(rmst(km, 4), 2 + 1.5, 1e-12, 'horizon on an event time');
});

test('registry-survival: tied event times and tied event/censoring times give the Kaplan-Meier steps (multinma 64)', () => {
  const km = kmFromIPD(ipd([3, 1], [3, 1], [3, 0], [5, 1], [5, 0], [7, 0]));
  assert.deepEqual(km.map(s => [s.t, s.nRisk, s.d, s.c]), [[3, 6, 2, 1], [5, 3, 1, 1], [7, 1, 0, 1]]);
  close(km[0].S, 4 / 6, 1e-15, 'S(3)'); close(km[1].S, (4 / 6) * (2 / 3), 1e-15, 'S(5)');
  const shuffled = kmFromIPD(ipd([7, 0], [5, 0], [3, 1], [5, 1], [3, 0], [3, 1]));
  assert.deepEqual(shuffled, km, 'row order does not matter');
});

test('registry-survival: an arm with no events has S = 1, no median, and RMST equal to the horizon (multinma 63)', () => {
  const km = kmFromIPD(ipd([3, 0], [5, 0], [9, 0]));
  assert.ok(km.every(s => s.S === 1));
  assert.equal(medianFromKM(km), null);
  assert.equal(medianFromKM(km, { interpolate: true }), null);
  close(rmst(km, 6), 6, 1e-15, 'RMST');
});

test('registry-survival: the time unit rescales median and RMST and nothing else (BUGSnet B07, B08)', () => {
  const rows = [[2, 1], [4, 1], [5, 0], [6, 1], [8, 1], [9, 0], [11, 1], [12, 0]];
  const a = kmFromIPD(ipd(...rows)), b = kmFromIPD(ipd(...rows.map(([t, s]) => [t * 30.44, s])));
  a.forEach((s, i) => close(b[i].S, s.S, 1e-15, 'S'));
  close(medianFromKM(b) / 30.44, medianFromKM(a), 1e-12, 'median');
  close(medianFromKM(b, { interpolate: true }) / 30.44, medianFromKM(a, { interpolate: true }), 1e-12, 'interpolated median');
  close(rmst(b, 10 * 30.44) / 30.44, rmst(a, 10), 1e-12, 'RMST');
});
