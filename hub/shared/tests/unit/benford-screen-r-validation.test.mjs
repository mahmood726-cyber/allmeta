// benford-screen against R (archived reference: benford-screen-r-validation.R -> .json; base R only).
// First digits from the decimal form (formatC "e"), chisq.test(counts, p = log10(1 + 1/d)) and its
// p-value, Nigrini MAD. 31 cases: lognormal, bounded integer and small-decimal sets, n 12-1500.
//
// Fault found on main b7df9fca (fail-first below): firstDigit scaled by repeated *10, which drifts in
// floating point: 0.0003 -> 2.9999999999999996 -> digit 2, and 0.0006 -> 5. Any data set with such
// values (p-values, small rates or proportions written to 4 decimals) got wrong digit counts. On the
// archived "small-decimals" case main reported chi2 8.50, p 0.387; R gives 13.92, p 0.084. 6 of 31
// R cases differed on main.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/benford-v1.js');
const REF = JSON.parse(readFileSync(new URL('./benford-screen-r-validation.json', import.meta.url), 'utf8'));

test('benford-screen: 0.0003 and 0.0006 have first digits 3 and 6', () => {
  assert.equal(B.firstDigit(0.0003), 3);
  assert.equal(B.firstDigit(0.0006), 6);
  assert.equal(B.firstDigit(3e70), 3);
  assert.equal(B.firstDigit(-0.07), 7);
});

test('benford-screen: counts, chi-square, p and MAD match R on 31 cases', () => {
  for (const c of REF.cases) {
    const r = B.analyze(c.values);
    assert.deepEqual(r.counts, c.counts, c.name);
    assert.ok(Math.abs(r.chi2 - c.chi2) <= 1e-10 * c.chi2, `${c.name} chi2 ${r.chi2} vs ${c.chi2}`);
    assert.ok(Math.abs(r.mad - c.mad) <= 1e-12, `${c.name} MAD`);
    // the page prints p to 4 decimals (or 1 significant figure below 1e-4): require 1e-8 relative
    assert.ok(Math.abs(r.chi2p - c.p) <= 1e-8 * c.p + 1e-15, `${c.name} p ${r.chi2p} vs R ${c.p}`);
  }
});
