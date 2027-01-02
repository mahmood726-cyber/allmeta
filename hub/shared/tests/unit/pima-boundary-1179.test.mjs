import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../../../../shared/pima.js');
// Synthetic adversarial inputs from review #1179, not study records.
const y = [-.394, -1.222, 2.399, .904, 1.382, .145, .042, .964];
const se = [.18, 1.539, 1.147, 1.394, .888, .018, .334, 1.923];
const mu = y.reduce((s, v, i) => s + v / se[i] ** 2, 0) / se.reduce((s, v) => s + 1 / v ** 2, 0);
const close = (a, b, tol, label) => assert.ok(Math.abs(a - b) < tol, `${label}: ${a} vs ${b}`);

for (const tight of [false, true]) test(`PL compares the zero-variance ML boundary (tight=${tight})`, () => {
  const r = P.cima(y, se, { method: 'PL', tight });
  console.log('adversarial PL:', { tight, mu: r.muhat, tau2: r.tau2h, lb: r.lci, ub: r.uci });
  assert.equal(r.tau2h, 0);
  close(r.muhat, mu, 1e-12, 'inverse-variance mean');
  // Independent base-R likelihood optimization in review #1179.
  const tol = tight ? 1e-6 : 1e-4; // default retains R uniroot's stopping tolerance
  close(r.lci, -0.269561, tol, 'lower limit');
  close(r.uci, 0.678272, tol, 'upper limit');
});

test('fixed-mean likelihood also compares zero variance, and BC uses the same ML fit', () => {
  assert.equal(P.tau2PL(mu, y, se, 100000, 1e-13), 0);
  assert.equal(P.tau2ML(y, se, 100000, 1e-13), 0);
  const bc = P.cima(y, se, { method: 'BC', tight: true });
  assert.equal(bc.tau2h, 0);
  close(bc.muhat, mu, 1e-12, 'BC mean');
});
