// OIS engine for the GRADE imprecision panel, checked against base R
// (grade-sof/tests/gen_reference.R). Run: node --test --test-isolation=none grade-sof/tests/ois.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const O = createRequire(import.meta.url)(path.join(root, 'grade-ois.js'));
const ref = JSON.parse(readFileSync(path.join(root, 'tests/ois-reference.json'), 'utf8'));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test('OIS per arm equals power.prop.test (40 settings, relative 1e-6)', () => {
  assert.equal(ref.ois.length, 40);
  for (const r of ref.ois) {
    const o = O.oisBinary({ p0: r.p0, rrr: r.rrr, alpha: 0.05, power: r.power });
    near(o.nPerArmExact / r.nPerArm, 1, 1e-6, JSON.stringify(r));
    assert.equal(o.total, 2 * Math.ceil(o.nPerArmExact));
  }
});
test('exact power equals full enumeration in R (36 settings, 1e-9)', () => {
  assert.equal(ref.exact.length, 36);
  for (const r of ref.exact) near(O.exactPower(r.n, r.p0, r.p0 * r.rr, 0.05), r.power, 1e-9, JSON.stringify(r));
});
test('SE from a CI, and continuous OIS', () => {
  for (const r of ref.se) near(O.seFromCI(r.lo, r.hi, 0.95), r.se, 1e-9, 'se');
  for (const r of ref.smd) near(O.oisContinuous({ d: r.d, alpha: 0.05, power: 0.8 }).nPerArmExact, r.nPerArm, 1e-6, 'smd');
});
test('width fraction uses the planned trial; participant fraction uses the displayed rounded OIS', () => {
  const p0 = 0.2, rrr = 0.25, o = O.oisBinary({ p0, rrr, alpha: 0.05, power: 0.8 });
  const n = o.nPerArmExact * 0.4, p1 = p0 * (1 - rrr), se = Math.sqrt((1 - p0) / (n * p0) + (1 - p1) / (n * p1));
  const z = O.qnorm(0.975), a = O.assess({ type: 'RR', p0, rrr, alpha: 0.05, power: 0.8, N: 2 * n, lo: Math.exp(-0.3 - z * se), hi: Math.exp(-0.3 + z * se) });
  near(a.sizeFraction, 2 * n / o.total, 1e-9, 'size'); near(a.widthFraction, 0.4, 1e-6, 'width');
});
test('states: shortcut fires with OIS met is named as spread, not size; silent shortcut under half the OIS is named', () => {
  const base = { type: 'RR', p0: 0.2, rrr: 0.25, alpha: 0.05, power: 0.8 };
  const big = O.assess({ ...base, N: 4000, lo: 0.4, hi: 1.4 });
  assert.equal(big.shortcut, true); assert.equal(big.state, 'spread-not-size');
  const small = O.assess({ ...base, N: 700, lo: 0.4, hi: 0.95 });
  assert.equal(small.shortcut, false); assert.ok(small.sizeFraction < 0.5); assert.equal(small.state, 'far-below-ois-shortcut-silent');
  assert.equal(O.assess({ ...base, N: 4000, lo: 0.6, hi: 0.72 }).state, 'met');
  assert.equal(O.assess({ ...base, N: 1500, lo: 0.6, hi: 0.95 }).state, 'below-ois');
  assert.equal(O.assess({ ...base, N: 100, lo: 0.2, hi: 0.95 }).state, 'far-below-ois');
});
test('cut-offs are strict and measure-specific (GRADE guidance 34: more than 3 for RR, more than 2.5 for OR)', () => {
  const b = { p0: 0.2, rrr: 0.25, alpha: 0.05, power: 0.8, N: 500 };
  assert.equal(O.assess({ ...b, type: 'RR', lo: 0.5, hi: 1.5 }).shortcut, false);
  assert.equal(O.assess({ ...b, type: 'RR', lo: 0.5, hi: 1.51 }).shortcut, true);
  assert.equal(O.assess({ ...b, type: 'OR', lo: 0.5, hi: 1.26 }).shortcut, true);
  assert.equal(O.assess({ ...b, type: 'OR', lo: 0.5, hi: 1.25 }).shortcut, false);
});
test('bad input is refused with a reason, never a number', () => {
  const ok = { type: 'RR', p0: 0.2, rrr: 0.25, alpha: 0.05, power: 0.8, N: 500, lo: 0.5, hi: 0.9 };
  for (const bad of [{ p0: 0 }, { p0: 1 }, { rrr: 0 }, { rrr: 1 }, { N: 0 }, { N: NaN }, { N: Infinity }, { lo: 0 }, { lo: 0.9, hi: 0.5 }, { lo: 0.5, hi: 0.5 }, { power: 1 }, { power: .01 }, { alpha: 0 }, { alpha: Number.MIN_VALUE }, { rrr: 1e-20 }, { type: 'XX' }, { type: 'constructor' }])
    assert.throws(() => O.assess({ ...ok, ...bad }), /must|unknown/i, JSON.stringify(bad));
});

test('every displayed binary number matches R across 36 constructed settings', () => {
  assert.equal(ref.assess.length, 36);
  for (const r of ref.assess) {
    const a = O.assess(r);
    assert.equal(a.ois.total, r.total);
    assert.equal(a.ois.events, r.events);
    for (const key of ['sizeFraction', 'widthFraction', 'ratio', 'ratioAtOIS', 'ratioAtHalfOIS']) {
      near(a[key], r[key], 1e-9, key);
      // Compare at the precision the panel prints, as well as before formatting.
      assert.equal(key.endsWith('Fraction') ? Math.round(100 * a[key]) : a[key].toFixed(2),
        key.endsWith('Fraction') ? Math.round(100 * r[key]) : r[key + 'Display'], key);
    }
  }
});

test('rounded OIS is the threshold used by the prompt', () => {
  const b = {type: 'RR', p0: .2, rrr: .25, alpha: .05, power: .8, lo: .6, hi: .72};
  const o = O.oisBinary(b);
  assert.equal(o.total, 1812);
  assert.equal(o.events, 318);
  assert.equal(O.assess({...b, N: 1811}).state, 'below-ois');
  assert.equal(O.assess({...b, N: 1812}).state, 'met');
  assert.equal(O.oisContinuous({d: .2, alpha: .05, power: .8}).total, 786);
});
test('R script carries the inputs and reproduces the OIS call', () => {
  const s = O.rScript({ type: 'RR', p0: 0.2, rrr: 0.25, alpha: 0.05, power: 0.8, N: 700, lo: 0.4, hi: 0.95 });
  assert.match(s, /power\.prop\.test/); assert.match(s, /N\s+<- 700/); assert.doesNotMatch(s, /undefined|NaN/);
});
