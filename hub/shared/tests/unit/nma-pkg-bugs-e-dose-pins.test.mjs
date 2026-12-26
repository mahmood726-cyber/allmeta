// nma-dose-response-app: pins for bug classes taken from the 23 Dec 2026 audits of gemtc, BUGSnet, pcnetmeta and
// multinma (row order, names that share a prefix or contain special characters, the unit of the outcome and of the
// dose). Each test drives the page (index.html) in a browser and reads the curves it fitted. The page does not show
// these faults on the tested inputs; nothing here is a claim about the R packages.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium, expect } = require('@playwright/test');
const root = fileURLToPath(new URL('../../../../', import.meta.url));
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });
async function open(t) {
  const context = await browser.newContext();
  t.after(() => context.close());
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:8000') return route.abort();
    let file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    if (!file.startsWith(root) || !existsSync(file)) return route.fulfill({ status: 404, body: '' });
    if (statSync(file).isDirectory()) file = path.join(file, 'index.html');
    const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
    await route.fulfill({ body: readFileSync(file), contentType: types[path.extname(file)] || 'application/octet-stream' });
  });
  await context.addInitScript(() => {
    for (const key of ['nma_wizard_completed', 'nma_tutorial_completed', 'nma-quickstart-dismissed']) localStorage.setItem(key, 'true');
  });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:8000/nma-dose-response-app/index.html');
  await expect(page.locator('#status')).toHaveText('Sample loaded.', { timeout: 60_000 });
  return page;
}

// The page's own sample network.
const SAMPLE = [['S1', 'Placebo', 0, 0, 0.12], ['S1', 'DrugA', 5, 0.28, 0.15], ['S1', 'DrugB', 10, 0.42, 0.14], ['S2', 'Placebo', 0, 0, 0.11],
  ['S2', 'DrugA', 10, 0.56, 0.13], ['S2', 'DrugC', 15, 0.64, 0.15], ['S3', 'Placebo', 0, 0, 0.1], ['S3', 'DrugB', 20, 0.72, 0.13],
  ['S3', 'DrugC', 25, 0.83, 0.14], ['S4', 'Placebo', 0, 0, 0.12], ['S4', 'DrugA', 20, 0.82, 0.16], ['S4', 'DrugB', 30, 0.92, 0.15], ['S4', 'DrugC', 35, 1.02, 0.16]];
const q = x => (/[,"]/.test(String(x)) ? '"' + String(x).replace(/"/g, '""') + '"' : x);
const csv = rows => 'study,treatment,dose,effect,se\n' + rows.map(r => r.map(q).join(',')).join('\n');

async function fit(t, model, rows) {
  const page = await open(t);
  await page.locator('.main-nav-tab[data-main-tab="model"]').click();
  await page.locator('#modelSelect').selectOption(model);
  await page.locator('.main-nav-tab[data-main-tab="data"]').click();
  await page.locator('#csvInput').fill(csv(rows));
  await page.locator('#parseCsv').click();
  await expect(page.locator('#status')).toHaveText('Parsed 13 rows.');
  return page.evaluate(() => {
    const s = window._nmaState;
    return s.lastStats.map(x => ({ treatment: x.treatment, model: x.model + (x.modelDetail ? ' ' + x.modelDetail : ''),
      curve: (s.lastCurves.find(c => c.treatment === x.treatment) || { points: [] }).points.map(p => p.value),
      doses: (s.lastCurves.find(c => c.treatment === x.treatment) || { points: [] }).points.map(p => p.dose) }));
  });
}
// same curves, treatment by treatment (names mapped back), at the same relative dose grid
function assertSame(a, b, tol, label, names = {}, doseFactor = 1) {
  assert.equal(b.length, a.length, `${label}: same number of fitted treatments`);
  a.forEach(x => {
    const y = b.find(z => z.treatment === (names[x.treatment] || x.treatment));
    assert.ok(y, `${label}: ${x.treatment} has a curve`);
    assert.equal(y.model, x.model, `${label} ${x.treatment} curve type`);
    assert.equal(y.curve.length, x.curve.length);
    x.curve.forEach((v, j) => {
      assert.ok(Math.abs(y.doses[j] - x.doses[j] * doseFactor) <= 1e-9 * Math.max(1, Math.abs(x.doses[j] * doseFactor)), `${label} dose grid`);
      assert.ok(Math.abs(v - y.curve[j]) <= tol, `${label} ${x.treatment} curve point ${j}: ${v} vs ${y.curve[j]}`);
    });
  });
}
const TOL = { emax: 1e-6, hill: 2e-5, fp: 1e-9, log_linear: 1e-9 };

for (const model of ['emax', 'hill', 'fp', 'log_linear']) {
  test(`${model}: row order does not change a curve (BUGSnet B01; multinma 1, 7)`, async t => {
    const base = await fit(t, model, SAMPLE);
    assert.equal(base.length, 4);
    assertSame(base, await fit(t, model, SAMPLE.slice().reverse()), TOL[model], 'reversed rows');
    assertSame(base, await fit(t, model, [3, 7, 0, 12, 5, 1, 9, 2, 11, 4, 8, 6, 10].map(i => SAMPLE[i])), TOL[model], 'shuffled rows');
  });
  test(`${model}: treatment and study names with spaces, shared prefixes, ":" "[" "]" and commas stay separate (BUGSnet B03; multinma 4, 5, 13, 43-47)`, async t => {
    const base = await fit(t, model, SAMPLE);
    for (const names of [{ DrugA: 'Drug A', DrugB: 'Drug AB', DrugC: 'Drug A:B [x]' }, { Placebo: 'I', DrugA: 'II', DrugB: 'III', DrugC: 'TNFplus' }, { Placebo: 'TNF', DrugA: 'TNFplus', DrugB: 'Yes', DrugC: 'Yes-mild' }, { DrugA: 'A, slow release', DrugB: '1', DrugC: '10' }]) {
      const rows = SAMPLE.map(r => ['st:' + r[0] + '[1]', names[r[1]] || r[1], r[2], r[3], r[4]]);
      assertSame(base, await fit(t, model, rows), TOL[model], JSON.stringify(names), names);
    }
  });
  test(`${model}: multiplying every outcome and SE by 1000 multiplies every curve by 1000 (gemtc G02; pcnetmeta P01)`, async t => {
    const base = await fit(t, model, SAMPLE);
    const big = await fit(t, model, SAMPLE.map(r => [r[0], r[1], r[2], r[3] * 1000, r[4] * 1000]));
    assertSame(base, big.map(x => ({ ...x, curve: x.curve.map(v => v / 1000) })), TOL[model], 'x1000');
  });
}

// Dose unit: Emax, Hill and fractional polynomials give the same curve in mg, g and micrograms.
// (The log-linear model without a free baseline does not: see the separate fail-first change for it.)
for (const model of ['emax', 'hill', 'fp']) {
  test(`${model}: the dose unit does not change a curve: mg, g and micrograms (dose x 0.001, x 1000)`, async t => {
    const base = await fit(t, model, SAMPLE);
    for (const k of [0.001, 1000]) assertSame(base, await fit(t, model, SAMPLE.map(r => [r[0], r[1], r[2] * k, r[3], r[4]])), TOL[model], `dose x${k}`, {}, k);
  });
}

test('a treatment with too few doses for a spline, and a network with no within-study comparison, are named: no curve is shown as an estimate', async t => {
  const page = await open(t);
  await page.locator('.main-nav-tab[data-main-tab="model"]').click();
  await page.locator('#modelSelect').selectOption('rcs');
  await page.locator('.main-nav-tab[data-main-tab="data"]').click();
  await page.locator('#csvInput').fill(csv(SAMPLE));
  await page.locator('#parseCsv').click();
  await expect(page.locator('#status')).toHaveText('Parsed 13 rows.');
  const s = await page.evaluate(() => ({ stats: window._nmaState.lastStats.map(x => x.treatment), warnings: window._nmaState.validation.warnings }));
  assert.deepEqual(s.stats, ['Placebo']);
  assert.ok(s.warnings.some(w => /No curve for DrugA, DrugB, DrugC/.test(w)), s.warnings.join(' | '));
});

// Log-linear and the dose unit. With "Free baseline" off the model is slope * log(dose + c): the result depends on the
// dose unit, and the page says so beside the model list. This pin keeps that statement on the page and records the size
// of the effect on the sample data, so that a change in either is noticed.
test('log-linear, free baseline off: the dependence on the dose unit is stated on the page (disclosed, not silent)', async t => {
  const page = await open(t);
  await expect(page.locator('#modelDoseUnitNote')).toContainText('the log-linear result changes with the dose unit');
  const mg = await fit(t, 'log_linear', SAMPLE);
  const g = await fit(t, 'log_linear', SAMPLE.map(r => [r[0], r[1], r[2] * 0.001, r[3], r[4]]));
  const top = x => x.find(z => z.treatment === 'DrugA').curve.at(-1);
  assert.ok(Math.abs(top(mg) - 0.815329) < 1e-5, `mg: ${top(mg)}`);
  assert.ok(Math.abs(top(g) - top(mg)) > 0.05, `the same data in g gives a different curve: ${top(g)}`);
});
