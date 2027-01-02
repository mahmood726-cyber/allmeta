// shared/ma-comparisons-v1.js toContrastsDetailed: a continuous arm pair whose standardised mean difference
// cannot be estimated must be NAMED in `excluded`, as the function's own contract says ("never dropped
// silently") and as the binary path already does. Before this fix an SMD pair with n1 + n2 - 2 < 2 (the exact
// Hedges correction J = gamma(m/2) / (sqrt(m/2) gamma((m-1)/2)) is 0 or undefined at m <= 1; metafor::escalc
// gives yi = NA there) or with a pooled SD of 0 vanished: rows [], omissions [], excluded []. The nma page
// prints `excluded` as "# Left out: ..." lines, so the user saw nothing about the missing study.
// Found while checking the page against a register of faults reported in the R package effectsize
// (class: Hedges correction at 1 degree of freedom). Reference values are exact maths:
// n 2/2, means 5/3, SDs 1/1: m = 2, J = gamma(1) / (1 * gamma(1/2)) = 1 / sqrt(pi), g = 2 / sqrt(pi),
// se = sqrt(1/2 + 1/2 + g^2 / 8).
import test from 'node:test';
import assert from 'node:assert/strict';
import M from '../../../../shared/ma-comparisons-v1.js';

// buildEnvelope refuses SD 0 at storage time; `raw` builds the envelope a stored record could still hold.
const raw = (measure, studies) => Object.assign(M.buildEnvelope([], measure), { studies: studies.map(([id, arms]) => ({ id, arms: arms.map(([treatment, mean, sd, n]) => ({ treatment, mean, sd, n })) })) });
const env = (measure, studies) => M.buildEnvelope(studies.map(([id, arms]) => ({ id, arms: arms.map(([treatment, mean, sd, n]) => ({ treatment, mean, sd, n })) })), measure);

test('SMD with 1 residual degree of freedom is left out by name, not silently', () => {
  const out = M.toContrastsDetailed(env('SMD', [['Tiny', [['A', 5, 1, 2], ['B', 3, 1, 1]]], ['Ok', [['A', 5, 1, 20], ['B', 3, 1, 20]]]]));
  assert.deepEqual(out.rows.map(r => r.study), ['Ok']);
  assert.equal(out.excluded.length, 1);
  assert.equal(out.excluded[0].study, 'Tiny');
  assert.equal(out.excluded[0].treatment1, 'A');
  assert.equal(out.excluded[0].treatment2, 'B');
  assert.match(out.excluded[0].reason, /at least 4 participants/);
  assert.deepEqual(out.omissions, []);
});

test('SMD with one participant per arm (0 degrees of freedom) is left out by name', () => {
  const out = M.toContrastsDetailed(env('SMD', [['One', [['A', 5, 1, 1], ['B', 3, 1, 1]]]]));
  assert.deepEqual(out.rows, []);
  assert.deepEqual(out.excluded.map(x => x.study), ['One']);
});

test('SMD with a pooled SD of 0 is left out by name', () => {
  const out = M.toContrastsDetailed(raw('SMD', [['Flat', [['A', 5, 0, 10], ['B', 3, 0, 10]]]]));
  assert.deepEqual(out.rows, []);
  assert.equal(out.excluded.length, 1);
  assert.match(out.excluded[0].reason, /pooled standard deviation 0/);
});

test('MD with a standard error of 0 is left out by name', () => {
  const out = M.toContrastsDetailed(raw('MD', [['Flat', [['A', 5, 0, 10], ['B', 3, 0, 10]]]]));
  assert.deepEqual(out.rows, []);
  assert.equal(out.excluded.length, 1);
  assert.match(out.excluded[0].reason, /standard error 0 or not finite/);
});

test('every pair of a multi-arm study is named separately', () => {
  const out = M.toContrastsDetailed(env('SMD', [['Three', [['A', 5, 1, 1], ['B', 3, 1, 1], ['C', 4, 1, 30]]]]));
  assert.deepEqual(out.excluded.map(x => x.treatment1 + ':' + x.treatment2), ['A:B']);
  assert.deepEqual(out.rows.map(r => r.treatment1 + ':' + r.treatment2), ['A:C', 'B:C']);
});

test('the smallest estimable SMD (n 2 and 2) is unchanged: g = 2 / sqrt(pi), never 0', () => {
  const out = M.toContrastsDetailed(env('SMD', [['Small', [['A', 5, 1, 2], ['B', 3, 1, 2]]]]));
  assert.equal(out.rows.length, 1);
  const g = 2 / Math.sqrt(Math.PI);
  assert.ok(Math.abs(out.rows[0].te - g) < 1e-10, 'g ' + out.rows[0].te);
  assert.ok(Math.abs(out.rows[0].se - Math.sqrt(1 + g * g / 8)) < 1e-10, 'se ' + out.rows[0].se);
  assert.deepEqual(out.excluded, []);
});
