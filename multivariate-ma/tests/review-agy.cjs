'use strict';
// Cross-family review findings (agy, verified by lane p18par2): refused Wald test text, blank assumed rho_w,
// unit-dependent covariance-boundary floor.
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const engine = require('../../shared/multivariate-ma.js');
global.AlmMultivariate = engine;
const plus = require('../plus.js');
const raw = [[0.47, 0.0075, -0.32, 0.0077, 0.0030], [0.20, 0.0057, -0.60, 0.0008, 0.0009], [0.40, 0.0021, -0.12, 0.0014, 0.0007],
  [0.26, 0.0029, -0.31, 0.0015, 0.0009], [0.56, 0.0148, -0.39, 0.0304, 0.0072]];
const rows = raw.map((r, i) => ({ line: i + 1, label: 'S' + (i + 1), y: [r[0], r[2]], v: [r[1], r[3]], cov: r[4], r: r[4] / Math.sqrt(r[1] * r[3]) }));
const parsed = { mode: 'cov', rhoW: null, rows, omitted: [], outcomes: ['PD', 'AL'] };
test('a refused Wald test is not reported as "p < 0.0001" in the Results text', () => {
  const res = plus.compute(parsed);
  assert.equal(res.status, 'ok');
  const ok = plus.texts(parsed, res, null).results;
  res.tests = res.tests.map(() => ({ z: null, p: null, reason: 'SE must be positive and finite' }));
  const t = plus.texts(parsed, res, null).results;
  assert.ok(!/p < 0\.0001/.test(t), t);
  assert.match(t, /p not available/);
  assert.ok(ok.includes('p < 0.0001') || /p = 0\.\d{4}/.test(ok), 'valid tests still printed');
});
test('the covariance-boundary floor is unit-free: scaling y by c and S by c^2 does not create a boundary verdict', () => {
  for (const c of [1e-5, 1e-3, 1, 1e3]) {
    const f = engine.fit(raw.map(r => ({ y: [r[0] * c, r[2] * c], S: [[r[1] * c * c, r[4] * c * c], [r[4] * c * c, r[3] * c * c]] })));
    assert.equal(f.diagnostic.verdict, 'interior maximum', 'c = ' + c);
    assert.deepEqual(f.diagnostic.boundary.zeroVariances, [], 'c = ' + c);
  }
});
test('a blank or non-numeric assumed rho_w is refused, not read as 0 (index.html parse path)', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const m = html.match(/var mode = getMode\(\), rw = ([^;]*);/);
  assert.ok(m, 'rho_w read line');
  assert.ok(!/^Number\(el\("f-rhow"\)\.value\)$/.test(m[1].trim()), 'Number("") is 0: blank must not become 0');
  assert.match(html, /Assumed within-study correlation ρw is required/);
});
