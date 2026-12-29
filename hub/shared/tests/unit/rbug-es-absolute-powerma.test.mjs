// powerma (required information size) against the effectsize register classes for a baseline risk and Cohen's h:
//   C086-C089 impossible control risk or relative effect accepted; C071 arcsine difference outside its range;
//   C104 level of 0 or 1 accepted and failing later. Reference: exact mathematics (|h| <= pi; closed forms).
// Result on the tested inputs: the page does not show these specific faults.
import test from 'node:test';
import assert from 'node:assert/strict';
import { read, load } from './rbug-es-absolute-helpers.mjs';

const html = read('powerma/index.html');
const P = load(html, ['qnorm', 'sampleSize', 'inputError']);
const base = { alpha: 0.05, power: 0.8, ratio: 1, p0: 0.15, rrr: 0.2 };
const err = (o) => P.inputError('binary', { ...base, ...o }, 0.25, 0.25);

test('C086/C089: impossible control risk, and a relative risk reduction that gives an impossible risk, are refused with a reason', () => {
  assert.equal(err({}), '');
  for (const p0 of [0, -0.1, 1.5, 15, NaN]) assert.match(err({ p0 }), /control event rate/, 'p0 = ' + p0);
  for (const rrr of [1, 1.2, 25, 0, NaN, -6]) assert.match(err({ rrr }), /relative risk reduction/, 'rrr = ' + rrr);   // -6: 0.15 x 7 > 1
  assert.equal(err({ rrr: -0.5 }), '');   // a risk increase to 0.225 is possible
});

test('C104: alpha of 0 or 1 and power of 1 are refused before any computation', () => {
  for (const alpha of [0, 1, -0.05, 5]) assert.match(err({ alpha }), /α must be between 0 and 1/);
  for (const power of [1, 0, 80]) assert.match(err({ power }), /Power must be/);
});

test('C071: the arcsine effect size stays within its range and the sample size matches the closed form', () => {
  const za = P.qnorm(0.975), zb = P.qnorm(0.8);
  for (const p0 of [0.001, 0.15, 0.5, 0.999, 1]) for (const rrr of [0.999, 0.5, 0.2, 0.01]) {
    const p1 = p0 * (1 - rrr), h = Math.abs(2 * Math.asin(Math.sqrt(p1)) - 2 * Math.asin(Math.sqrt(p0)));
    assert.ok(h > 0 && h <= Math.PI);
    const s = P.sampleSize('binary', { ...base, p0, rrr });
    assert.ok(Math.abs(s.nPerArmRaw - 2 * (za + zb) ** 2 / (h * h)) < 1e-9 * s.nPerArmRaw, 'p0 ' + p0 + ' rrr ' + rrr);
    assert.ok(s.nPerArm >= s.nPerArmRaw && s.nPerArm - s.nPerArmRaw < 1, 'rounded up');
  }
  assert.ok(Math.abs(za - 1.959963984540054) < 1e-12);
});
