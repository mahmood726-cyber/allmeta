'use strict';
// node --test surrogate-validation/tests/r2-calibrated.test.cjs
// Calibrated interval for the trial-level R2: its test statistic equals metafor's, the comparator formula equals
// Surrogate::TrialLevelMA, results are repeatable, and bad input is refused. References: validation/surrogate-r2-interval/.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const C = require('../r2-calibrated.js'), P = require('../r2-panel.js'), V = path.join(__dirname, '..', '..', 'validation', 'surrogate-r2-interval');
const S = require(path.join(V, 'simulate.cjs')), read = f => JSON.parse(fs.readFileSync(path.join(V, f), 'utf8')), D = read('datasets.json'), REF = read('reference.json').results;

test('likelihood-ratio statistics equal metafor rma.mv (REML)', () => {
  assert.strictEqual(REF.length, 24);
  D.forEach((p, i) => { const d = C._prep(p), m = C._moments(d), hat = C._overall(d, m, null, true); REF[i].rho0.forEach((r, j) => { const T = 2 * (C._atRho(d, r, m, true).f - hat.f); assert.ok(Math.abs(T - REF[i].T[j]) < 1e-3, i + ' rho ' + r + ': ' + T + ' vs ' + REF[i].T[j]); }); });
});
test('the simulated comparator equals Surrogate::TrialLevelMA', () => { D.forEach((p, i) => S.trialLevelMA(p).forEach((x, j) => assert.ok(Math.abs(x - REF[i].surrogate[[0, 2, 3][j]]) < 1e-9, i + ' ' + j + ': ' + x + ' vs ' + REF[i].surrogate[[0, 2, 3][j]]))); });
test('interval: repeatable, contains the estimate, unchanged by units', () => {
  const p = D[1], a = C.run({ pairs: p, B: 39 }), b = C.run({ pairs: p, B: 39 }), u = C.run({ pairs: p.map(q => Object.assign({}, q, { s: 10 * q.s + 3, seS: 10 * q.seS })), B: 39 });
  assert.ok(a.ok && a.done); assert.deepStrictEqual(a.rho, b.rho); a.rho.forEach((x, j) => assert.ok(Math.abs(x - u.rho[j]) < 0.011));
  const d = C._prep(p), r = Math.tanh(C._overall(d, C._moments(d), null, true).x[2]); assert.ok(a.rho[0] <= r && r <= a.rho[1]); assert.ok(a.r2[0] >= 0 && a.r2[1] <= 1); assert.match(P.text(a), /from \d+ trials/);
});
test('refusals', () => {
  assert.match(C.run({ pairs: D[0].slice(0, 3) }).error, /at least 4/);
  for (const bad of [{ seS: 0 }, { seF: -1 }, { rho: 1 }, { s: NaN }]) assert.match(C.run({ pairs: D[0].map((q, i) => i ? q : Object.assign({}, q, bad)) }).error, /row 1/);
});
