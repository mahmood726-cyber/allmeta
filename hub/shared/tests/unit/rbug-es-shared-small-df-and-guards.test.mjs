// Pins from checking allmeta's shared engines against a register of faults reported in the R package
// effectsize. These engines do not show these specific faults on the tested inputs; the pins keep it so.
// References are exact maths unless a line says otherwise:
//   Hedges correction J(m) = gamma(m/2) / (sqrt(m/2) * gamma((m-1)/2)); J(2) = 1/sqrt(pi); for large m,
//   J = 1 - 3/(4m - 1) + O(m^-3). Normal quantiles: qnorm(0.975) = 1.959963984540054,
//   qnorm(0.75) = 0.6744897501960817, qnorm(0.995) = 2.5758293035489 (R 4.5.1 qnorm).
// Fault classes (register rows): Hedges correction at 1 degree of freedom (C024); t to d with a huge t or
// infinite df (C058, C091); negative F or chi-square accepted (C090); confidence level handling (C064, C104).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../../../../shared/effect-size-accuracy.js');
const CI = require('../../../../shared/copas-input.js');
const MC = require('../../../../shared/ma-comparisons-v1.js');
const MA = require('../../../../shared/ma-core.js');
const U = require('../../../../shared/upper-tail.js');

const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

test('C024: the Hedges correction is refused below 2 df, never returned as 0', () => {
  for (const df of [1, 0, -1, 1.5, Infinity, NaN]) assert.throws(() => E.hedgesJ(df), /degrees of freedom must be an integer >= 2/, 'df ' + df);
  assert.ok(rel(E.hedgesJ(2), 1 / Math.sqrt(Math.PI)) < 1e-12);
  assert.ok(rel(E.hedgesJ(1e6), 1 - 3 / (4e6 - 1)) < 1e-12);
  assert.throws(() => E.fromMeans(5, 1, 2, 3, 1, 1), /group sizes must be integers >= 2/);
  assert.throws(() => E.fromT(2, 1, 1), /group sizes must be integers >= 2/);
});

test('C024: the smallest allowed design (2 and 2) gives g = 2/sqrt(pi) from means and from t', () => {
  const g = 2 / Math.sqrt(Math.PI);
  const a = E.fromMeans(5, 1, 2, 3, 1, 2), b = E.fromT(2, 2, 2);
  assert.ok(rel(a.g, g) < 1e-12 && rel(b.g, g) < 1e-12);
  assert.ok(rel(a.se, Math.sqrt(1 + g * g / 8)) < 1e-12);
});

test('C024: copas-input marks an SMD with 1 df as excluded, with a reason', () => {
  for (const [n1, n2] of [[2, 1], [1, 1]]) {
    const r = CI.convertContinuous(n1, 5, 1, n2, 3, 1, 'SMD');
    assert.equal(r.state, 'excluded');
    assert.match(r.reason, /no finite effect or SE/);
    assert.ok(!Number.isFinite(r.seTE), 'no standard error');
  }
  const ok = CI.convertContinuous(2, 5, 1, 2, 3, 1, 'SMD');
  assert.equal(ok.state, 'ok');
  assert.ok(rel(ok.TE, 2 / Math.sqrt(Math.PI)) < 1e-11);
});

test('C024: the network contrast converter emits no SMD row at 1 df (and never g = 0)', () => {
  const env = (n1, n2) => MC.buildEnvelope([{ id: 's', arms: [{ treatment: 'A', mean: 5, sd: 1, n: n1 }, { treatment: 'B', mean: 3, sd: 1, n: n2 }] }], 'SMD');
  assert.deepEqual(MC.toContrasts(env(2, 1)), []);
  assert.deepEqual(MC.toContrasts(env(1, 1)), []);
  const rows = MC.toContrasts(env(2, 2));
  assert.equal(rows.length, 1);
  assert.ok(rel(rows[0].te, 2 / Math.sqrt(Math.PI)) < 1e-10);
});

test('C058/C091: t to d with a huge t stays exact or is refused; an infinite t is refused', () => {
  const r = E.fromT(1e150, 10, 10);                       // d = t * sqrt(1/10 + 1/10)
  assert.ok(rel(r.d, 1e150 * Math.sqrt(0.2)) < 1e-12);
  assert.ok(Number.isFinite(r.se) && r.se > 0);
  assert.throws(() => E.fromT(1e308, 10, 10), /overflow/);
  assert.throws(() => E.fromT(Infinity, 10, 10), /t must be finite/);
  assert.throws(() => E.fromT(NaN, 10, 10));
  const big = E.fromT(2, 1e8, 1e8);                       // huge df: J -> 1, d = 2 * sqrt(2e-8)
  assert.ok(rel(big.d, 2 * Math.sqrt(2e-8)) < 1e-12);
  assert.ok(rel(big.J, 1 - 3 / (4 * 199999998 - 1)) < 1e-12);
});

test('C090: a negative F is refused, and an F without a direction is refused', () => {
  assert.throws(() => E.fromF(-4, 10, 10, 1), /F must be nonnegative/);
  assert.throws(() => E.fromF(4, 10, 10), /no direction/);
  assert.throws(() => E.fromF(4, 10, 10, 0), /no direction/);
  assert.ok(rel(E.fromF(4, 10, 10, -1).d, -2 * Math.sqrt(0.2)) < 1e-12);   // d = -sqrt(F) * sqrt(1/n1 + 1/n2)
  assert.equal(E.fromF(0, 10, 10, 1).d, 0);
});

test('C091: the upper-tail t probability at infinite df is the normal tail', () => {
  assert.ok(rel(U.ptUpper(3, Infinity), U.pnormUpper(3)) < 1e-14);
  assert.ok(rel(U.ptUpper(3, Infinity), 0.0013498980316300946) < 1e-12);   // R pnorm(3, lower.tail = FALSE)
  assert.ok(Number.isNaN(U.ptUpper(3, 0)) && Number.isNaN(U.ptUpper(NaN, 5)));
});

test('C064/C104: the pooled interval follows the requested level (half-width = qnorm * se)', () => {
  const yi = [0.1, 0.5, 0.3, 0.8, 0.4], vi = [0.04, 0.05, 0.03, 0.06, 0.02];
  const z = { 0.95: 1.959963984540054, 0.5: 0.6744897501960817, 0.99: 2.5758293035489 };
  let mu = null;
  for (const level of [0.95, 0.5, 0.99]) {
    const f = MA.pool(yi, vi, { method: 'REML', level });
    if (mu == null) mu = f.mu;
    assert.equal(f.mu, mu, 'the estimate does not depend on the level');
    assert.ok(rel((f.ciHi - f.mu) / f.se, z[level]) < 1e-8, 'upper ' + level);
    assert.ok(rel((f.mu - f.ciLo) / f.se, z[level]) < 1e-8, 'lower ' + level);
  }
  const d = MA.pool(yi, vi, { method: 'REML' });
  assert.ok(rel((d.ciHi - d.mu) / d.se, z[0.95]) < 1e-8, 'default is 95%');
});
