'use strict';
// PR #1553's outcome-origin regressions, adapted to the current page and offline
// Node harness. All fits and displayed statistics come from the actual page.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPage } = require('./p61_page.cjs');
const PAGE = path.resolve(__dirname, '..');
const SAMPLE = [
  ['S1', 'Placebo', 0, 0, .12], ['S1', 'DrugA', 5, .28, .15], ['S1', 'DrugB', 10, .42, .14],
  ['S2', 'Placebo', 0, 0, .11], ['S2', 'DrugA', 10, .56, .13], ['S2', 'DrugC', 15, .64, .15],
  ['S3', 'Placebo', 0, 0, .1], ['S3', 'DrugB', 20, .72, .13], ['S3', 'DrugC', 25, .83, .14],
  ['S4', 'Placebo', 0, 0, .12], ['S4', 'DrugA', 20, .82, .16],
  ['S4', 'DrugB', 30, .92, .15], ['S4', 'DrugC', 35, 1.02, .16]
];
const NOISE = [.03, -.02, .05, -.04, .01, .02, -.03, .04, -.01, .02, -.05, .03, .01];
const NOISY = SAMPLE.map((r, i) => [r[0], r[1], r[2], +(r[3] + NOISE[i]).toFixed(3), r[4]]);

async function fit(model, rows, add = 0, entry = 'index.html') {
  const p = await loadPage(PAGE, entry);
  const el = id => p.document.getElementById(id);
  el('modelSelect').value = model;
  el('referenceSelect').value = rows.some(r => r[1] === 'Placebo') ? 'Placebo' : rows[0][1];
  el('csvInput').value = 'study,treatment,dose,effect,se\n' + rows.map(r =>
    [r[0], r[1], r[2], r[3] + (typeof add === 'function' ? add(r) : add), r[4]].join(',')).join('\n');
  el('parseCsv').click();
  const s = p.ctx._nmaState;
  assert.equal(el('status').textContent, `Parsed ${rows.length} rows.`);
  return JSON.parse(JSON.stringify(s.lastStats.map(x => ({
    treatment: x.treatment, model: x.model, detail: x.modelDetail || '', target: x.target, auc: x.auc,
    curve: s.lastCurves.find(c => c.treatment === x.treatment).points.map(p => p.value)
  }))));
}
function assertSame(a, b, tol = 1e-9) {
  assert.deepEqual(b.map(x => [x.treatment, x.model, x.detail]), a.map(x => [x.treatment, x.model, x.detail]));
  a.forEach((x, i) => {
    const near = (u, v, t = tol) => assert.ok(Math.abs(u - v) <= t, `${x.treatment}: ${u} vs ${v}`);
    near(x.target, b[i].target);
    near(x.auc, b[i].auc, tol * 100);
    assert.equal(x.curve.length, b[i].curve.length);
    x.curve.forEach((v, j) => near(v, b[i].curve[j]));
  });
}

for (const model of ['fp', 'auto']) for (const [name, rows] of [['sample', SAMPLE], ['noisy sample', NOISY]]) {
  test(`${model}, ${name}: outcomes shifted by 5, -3 or 5000 retain curves and statistics`, async () => {
    const base = await fit(model, rows);
    assert.equal(base.length, 4);
    // Auto can now select different families by joint AICc on the noisy sample.
    if (model === 'fp') assert.ok(base.every(x => x.model === 'fp'));
    for (const add of [5, -3, 5000]) assertSame(base, await fit(model, rows, add));
  });
}
test('FP unshifted sample retains current main values (independent R weighted lm)', async () => {
  const base = await fit('fp', SAMPLE);
  assert.deepEqual(base.map(x => x.detail), ['FP(0)', 'FP(0.5)', 'FP(0.5)', 'FP(0)']);
  const expected = [0, .520150375069044, .419355095552357, .489415805163713];
  base.forEach((x, i) => assert.ok(Math.abs(x.target - expected[i]) < 1e-9));
});
for (const model of ['emax', 'hill', 'log_linear']) {
  test(`${model}: outcome shifts retain curves to optimiser tolerance`, async () => {
    const base = await fit(model, NOISY);
    assert.equal(base.length, 4);
    for (const add of [5, 5000]) assertSame(base, await fit(model, NOISY, add), model === 'log_linear' ? 1e-9 : 2e-5);
  });
}
for (const entry of ['index.prod.html', 'nma-studio-standalone.html']) {
  test(`${entry}: built FP curves agree with source and survive an outcome shift`, async () => {
    const base = await fit('fp', SAMPLE);
    assertSame(base, await fit('fp', SAMPLE, 0, entry));
    assertSame(base, await fit('fp', SAMPLE, 5, entry));
  });
}
test('FP: separate study offsets and tied lowest doses without placebo are shift invariant', async () => {
  // Synthetic variation: every study has tied lowest-dose arms, with unequal SEs.
  const rows = NOISY.filter(r => r[1] !== 'Placebo');
  for (const study of ['S1', 'S2', 'S3', 'S4']) {
    const arms = rows.filter(r => r[0] === study);
    arms[1] = rows[rows.indexOf(arms[1])] = [...arms[1]];
    arms[1][2] = arms[0][2];
  }
  const base = await fit('fp', rows);
  assert.ok(base.length > 0, 'at least one identified curve');
  assertSame(base, await fit('fp', rows, r => ({ S1: 5, S2: -3, S3: 5000, S4: 12 })[r[0]]));
});
