// nma-dose-response-app: pins for bug classes taken from the 23 Dec 2026 audits of gemtc, BUGSnet, pcnetmeta and
// multinma (row order, names that share a prefix or contain special characters, the unit of the outcome and of the
// dose). Each test runs the page scripts in Node and reads the curves they fitted. The page does not show
// these faults on the tested inputs; nothing here is a claim about the R packages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadPage } from './p61_page.cjs';

// Exercise the real CSV parser, model-change and parse-button handlers in the existing
// Node page harness. Canvas/export helpers are stubs; this does not test browser layout.
const pageDir = fileURLToPath(new URL('../', import.meta.url));
async function open() {
  const page = await loadPage(pageDir);
  assert.equal(page.document.getElementById('status').textContent, 'Sample loaded.');
  return page;
}
function selectModel(page, model) {
  const select = page.document.getElementById('modelSelect');
  select.value = model;
  for (const listener of select._listeners.change || []) listener({ target: select });
}
function parse(page, rows) {
  page.document.getElementById('csvInput').value = csv(rows);
  page.document.getElementById('parseCsv').click();
  assert.equal(page.document.getElementById('status').textContent, `Parsed ${rows.length} rows.`);
}

// The page's own sample network.
const SAMPLE = [['S1', 'Placebo', 0, 0, 0.12], ['S1', 'DrugA', 5, 0.28, 0.15], ['S1', 'DrugB', 10, 0.42, 0.14], ['S2', 'Placebo', 0, 0, 0.11],
  ['S2', 'DrugA', 10, 0.56, 0.13], ['S2', 'DrugC', 15, 0.64, 0.15], ['S3', 'Placebo', 0, 0, 0.1], ['S3', 'DrugB', 20, 0.72, 0.13],
  ['S3', 'DrugC', 25, 0.83, 0.14], ['S4', 'Placebo', 0, 0, 0.12], ['S4', 'DrugA', 20, 0.82, 0.16], ['S4', 'DrugB', 30, 0.92, 0.15], ['S4', 'DrugC', 35, 1.02, 0.16]];
const q = x => (/[,"]/.test(String(x)) ? '"' + String(x).replace(/"/g, '""') + '"' : x);
const csv = rows => 'study,treatment,dose,effect,se\n' + rows.map(r => r.map(q).join(',')).join('\n');

async function fit(t, model, rows) {
  const page = await open();
  selectModel(page, model);
  parse(page, rows);
  const s = page.ctx.__p61.state;
  return s.lastStats.map(x => ({ treatment: x.treatment, model: x.model + (x.modelDetail ? ' ' + x.modelDetail : ''),
    curve: (s.lastCurves.find(c => c.treatment === x.treatment) || { points: [] }).points.map(p => p.value),
    doses: (s.lastCurves.find(c => c.treatment === x.treatment) || { points: [] }).points.map(p => p.dose) }));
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
// Log-linear invariance and the current page disclosure are checked below.
for (const model of ['emax', 'hill', 'fp']) {
  test(`${model}: the dose unit does not change a curve: mg, g and micrograms (dose x 0.001, x 1000)`, async t => {
    const base = await fit(t, model, SAMPLE);
    for (const k of [0.001, 1000]) assertSame(base, await fit(t, model, SAMPLE.map(r => [r[0], r[1], r[2] * k, r[3], r[4]])), TOL[model], `dose x${k}`, {}, k);
  });
}

test('treatments with too few doses for a spline are named; no unidentified curve is shown as an estimate', async () => {
  const page = await open();
  selectModel(page, 'rcs');
  parse(page, SAMPLE);
  const s = page.ctx.__p61.state;
  assert.deepEqual(Array.from(s.lastStats, x => x.treatment), ['Placebo']);
  assert.ok(s.validation.warnings.some(w => /No curve for DrugA, DrugB, DrugC/.test(w)), s.validation.warnings.join(' | '));
});

// Main now anchors log-linear curves at dose zero, making them unit invariant too.
test('log-linear, free baseline off: dose-unit invariance agrees with the page disclosure', async t => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const note = html.match(/id="modelDoseUnitNote"[^>]*>([^<]*)</)?.[1];
  assert.match(note, /Every curve is measured from dose 0/);
  assert.match(note, /results are the same in any dose unit/);
  const mg = await fit(t, 'log_linear', SAMPLE);
  for (const k of [0.001, 1000]) {
    const scaled = await fit(t, 'log_linear', SAMPLE.map(r => [r[0], r[1], r[2] * k, r[3], r[4]]));
    assertSame(mg, scaled, TOL.log_linear, `dose x${k}`, {}, k);
  }
  for (const treatment of mg) closeToZero(treatment.curve[0], treatment.treatment);
});
function closeToZero(value, label) {
  assert.ok(Number.isFinite(value) && Math.abs(value) <= 1e-12, `${label}: curve starts at zero (${value})`);
}
