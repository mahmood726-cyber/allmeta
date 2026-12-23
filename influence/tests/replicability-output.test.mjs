import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';

const require = createRequire(import.meta.url);
const R = require('../replicability.js');
const { chromium } = createRequire(new URL('../../tests/playwright/package.json', import.meta.url))('playwright');
const root = fileURLToPath(new URL('../../', import.meta.url));
const ref = JSON.parse(readFileSync(new URL('../validate/replicability-reference.json', import.meta.url), 'utf8'));
// Synthetic numerical stress input from the review; no clinical study claims.
const tiny = Array.from({ length: 9 }, (_, i) => ({ te: 4 + 0.05 * i, se: 0.1, label: `S${i + 1}` }));
const sim9 = ref.sets.sim9.te.map((te, i) => ({ te, se: ref.sets.sim9.se[i], label: `S${i + 1}` }));
const options = { u: 1, t: 1, alternative: 'greater' };
const baseURL = 'http://127.0.0.1:8000';
let browser;

before(async () => {
  browser = await chromium.launch({ headless: true });
});
after(async () => { await browser?.close(); });

async function panel(t, rows, u, model) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  t.after(() => context.close());
  // Serve this checkout through browser routing: no external requests or dependency on a running server.
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    const file = resolve(root, '.' + decodeURIComponent(url.pathname));
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) return route.abort();
    try { return route.fulfill({ contentType: types[extname(file)] || 'application/octet-stream', body: readFileSync(file) }); }
    catch { return route.fulfill({ status: 404, body: 'Not found' }); }
  });
  const page = await context.newPage();
  await page.goto(baseURL + '/influence/index.html');
  await page.fill('#src', rows.map(r => `${r.te}, ${r.se}, ${r.label}`).join('\n'));
  await page.fill('#repl-u', String(u));
  await page.selectOption('#repl-alt', 'greater');
  await page.selectOption('#repl-model', model);
  await page.click('#repl-run');
  assert.match(await page.locator('#repl-status').textContent(), /Calculated for/);
  return page;
}

function checkCSV(csv, result) {
  const lines = csv.trim().split('\n').map(line => line.split(','));
  const logColumn = lines[0].indexOf('log_r_value');
  assert.ok(logColumn >= 0, 'CSV must preserve full-precision natural logarithms');
  for (const fields of lines.filter(fields => /^(claim|curve|lower_bound_)/.test(fields[0]))) {
    const value = fields[0] === 'claim' ? result : fields[0] === 'curve' ? result.curve[fields[1]][Number(fields[2]) - 1] : result.umax[fields[1]];
    assert.equal(Number(fields[logColumn]), value.logR);
    assert.equal(fields[3], value.r === 0 ? R._fmtP(value.r, value.logR) : String(value.r));
    if (value.r === 0 && Number.isFinite(value.logR)) assert.notEqual(fields[3], '0');
  }
}

test('underflowed headline agrees with the visible curve and the log-space R reference', async t => {
  const page = await panel(t, tiny, 1, 't1');
  const result = R.analyse(tiny, options);
  assert.ok(Math.abs(result.logR - (-7926.12895334101)) < 1e-8);
  assert.match(await page.locator('#repl-body td[data-key="greater.1"]').textContent(), /5\.32e-3443/);
  assert.match(await page.locator('#repl-result').textContent(), /5\.32e-3443/);
});

test('CSV retains claim, curve and bound logarithms for one-sided, two-sided and common-effect analyses', () => {
  for (const extra of [{}, { alternative: 'two-sided' }, { common: true }]) {
    const result = R.analyse(tiny, { ...options, ...extra });
    checkCSV(R.csv(result, tiny), result);
  }
});

test('downloaded CSV preserves the nonzero headline probability', async t => {
  const page = await panel(t, tiny, 1, 't1');
  const pending = page.waitForEvent('download');
  await page.click('#repl-csv');
  const download = await pending;
  assert.equal(download.suggestedFilename(), 'replicability.csv');
  checkCSV(readFileSync(await download.path(), 'utf8'), R.analyse(tiny, options));
});

test('saved sim9 REML failure must not be exported as actual metarep output', () => {
  const call = ref.calls.find(c => c.set === 'sim9' && c.u === 4 && c.t === 0.05 && c.alternative === 'greater');
  assert.match(call.error, /Fisher scoring algorithm did not converge/);
  const result = R.analyse(sim9, { u: call.u, t: call.t, alternative: call.alternative });
  assert.ok(Math.abs(result.r - call.own) < 1e-12);
  const csv = R.csv(result, sim9);
  assert.doesNotMatch(csv, /r_value_printed_by_metarep/);
  assert.match(csv, /emulated_metarep_r_value,greater,4,/);
  assert.match(csv, /R was not run/);
  assert.match(csv, /REML refit convergence is not checked/);
});

test('the panel discloses unverified R execution even when the emulation equals its result', async t => {
  const page = await panel(t, sim9, 4, 't0.05');
  const notes = await page.locator('#repl-notes').textContent();
  assert.match(notes, /R was not run/);
  assert.match(notes, /REML refit convergence is not checked/);
  assert.doesNotMatch(notes, /metarep prints an r-value/);
});
