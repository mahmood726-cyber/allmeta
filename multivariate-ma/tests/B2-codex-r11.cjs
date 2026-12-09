'use strict';
// Codex re-review of allmeta #810 @2ceca16f: ten studies, y1 = (2e154, -2e154, 0, ...), y2 = 0, variances 1e307,
// covariance 0. The head fits REML, but Q formed e[0] * e[0] / v, which overflows before the division: inference threw
// "invalid chi-square argument" and the page left the estimator panel's previous results on show. Outcome-1 Q is
// exactly (2e154^2 + 2e154^2) / 1e307 = 80 (the FE mean is 0 by symmetry).
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const engine = require('../../shared/multivariate-ma.js');
const inf = require('../inference.js');
const y1 = [2e154, -2e154, 0, 0, 0, 0, 0, 0, 0, 0];
const rows = y1.map(y => ({ y: [y, 0], v: [1e307, 1e307], cov: 0 }));
const fit = engine.fit(rows.map(r => ({ y: r.y, S: [[r.v[0], r.cov], [r.cov, r.v[1]]] })));
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-12 * Math.abs(b), what + ': ' + a + ' vs ' + b);

test('Codex #810: Q at residuals of 2e154 with variances 1e307 is 80, without overflow', () => {
  const r = inf.compute(rows, fit, 95);
  assert.equal(r.status, 'ok');
  near(r.het.Q[1], 80, 'Q outcome 1'); near(r.het.Q[0], 80, 'Q both outcomes'); assert.equal(r.het.Q[2], 0);
  assert.ok(Number.isFinite(r.het.p[0]) && Number.isFinite(r.het.p[1]));
});

// The inference and estimator panels: a compute that throws is shown as a refusal, never as the previous results.
for (const [file, api, statusId, bodies] of [
  ['inference-ui.js', 'AlmMvInference', 'inf-status', ['inf-het-body', 'inf-fe-body', 'inf-re-body', 'inf-joint-body', 'inf-fit-body']],
  ['estimators-ui.js', 'AlmMvEstimators', 'est-status', ['est-g-body', 'est-mu-body', 'est-blup-body', 'est-res-body']],
]) {
  test(`Codex #810: ${file} clears and refuses when compute throws`, () => {
    const els = new Map(), el = id => { if (!els.has(id)) els.set(id, { id, innerHTML: 'OLD', textContent: 'OLD', hidden: false, value: '95',
      setAttribute() {}, removeAttribute() {}, appendChild() {}, addEventListener() {} }); return els.get(id); };
    const window = { [api]: { compute() { throw new Error('invalid chi-square argument'); }, describe() { return ''; }, floorNote() { return ''; } } };
    const ctx = vm.createContext({ window, document: { getElementById: el, createElement: () => el('x' + Math.random()), querySelectorAll: () => [] }, console });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), ctx);
    const ui = window[api + 'UI'];
    ui.update({ rows, outcomes: ['a', 'b'] }, fit);
    assert.match(el(statusId).textContent, /^Refused: numerical failure \(invalid chi-square argument\)/);
    bodies.forEach(id => assert.equal(el(id).innerHTML, '', id + ' still shows the previous results'));
  });
}
