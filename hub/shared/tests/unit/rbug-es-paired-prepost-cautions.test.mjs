// effect-size-converter, pre-post change panel (prepost-escalc.js): results whose 95% limits are easy to misread now
// carry a plain caution. No number changes (every value still equals metafor escalc; the archived corpus test is untouched).
//  1. vtype H0 (SMCC, SMCR): the variance under "no change" has no term for the size of the change, so the limits have
//     the same width for any effect. Shown as "95% lower / upper" with no comment before. Simulated coverage of a true
//     standardised change of 1.5 (n = 12, r = 0.8): 0.677 (SMCC) and 0.626 (SMCR); with r = 0.95 and change 3: 0.22.
//  2. SMCR and SMCRP variances assume equal SDs at the two time points. Simulated coverage with a time-2 SD twice the
//     time-1 SD: SMCR 0.77 to 0.85, SMCRP 0.87 to 0.90; SMCRH / SMCRPH 0.94 to 0.96 in the same samples.
//  3. CLESCN / AUCCN is the probability for two independently drawn scores (pnorm(d_av / sqrt 2)), not the probability
//     that a person's own change is positive (pnorm(d_z)); the label "of the change" did not say which. Its Wald limits can
//     also leave [0, 1] (e.g. 0.961 [0.857, 1.066]).
// Found while checking the page against a register of faults reported in the R package effectsize (classes: an SE
// with no term for the effect size, register row C016; interval coverage, C017; an estimand other than the one the
// label suggests, C003 and C018; limits beyond the possible range, C070).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const PP = require('../../../../effect-size-converter/prepost-escalc.js');
const base = { m1i: 8, m2i: 5, sd1i: 2, sd2i: 2, ni: 10, ri: 0.5 };
const said = (r, re) => (r.cautions || []).some(c => re.test(c));

test('vtype H0: the interval has the same width for any effect, and the result says so', () => {
  for (const m of ['SMCC', 'SMCR']) {
    const a = PP.compute(m, { ...base, m1i: 6 }, { vtype: 'H0' }), b = PP.compute(m, { ...base, m1i: 46 }, { vtype: 'H0' });
    assert.ok(Math.abs((a.ub - a.lb) - (b.ub - b.lb)) < 1e-12);            // the property that makes it unfit as a CI
    assert.ok(said(a, /only when the true change is zero/), `${m} H0: no caution`);
    assert.ok(!said(PP.compute(m, base, { vtype: 'LS' }), /true change is zero/));
  }
  assert.match(PP.VTYPE_TEXT.H0, /not for an interval/);
});

test('SMCR and SMCRP: the equal-SD assumption is said (SMCRP only when the SDs differ by 1.5 times or more)', () => {
  assert.ok(said(PP.compute('SMCR', base), /SMCRH allows unequal SDs/));
  assert.ok(!said(PP.compute('SMCRH', base), /unequal SDs/));
  assert.ok(!said(PP.compute('SMCRP', base), /SMCRPH/));
  assert.ok(!said(PP.compute('SMCRP', { ...base, sd2i: 2.9 }), /SMCRPH/));
  assert.ok(said(PP.compute('SMCRP', { ...base, sd2i: 3 }), /SMCRPH allows unequal SDs/));
  assert.ok(said(PP.compute('SMCRP', { ...base, sd1i: 4, sd2i: 2 }), /factor of 2\.00/));
  assert.ok(said(PP.compute('SMCRP', { ...base, sd1i: 0 }), /SMCRPH/));
  assert.ok(!said(PP.compute('SMCRPH', { ...base, sd2i: 6 }), /SMCRPH allows/));
});

test('CLESCN / AUCCN: the estimand is stated, and a limit outside [0, 1] is said', () => {
  for (const m of ['CLESCN', 'AUCCN']) {
    const r = PP.compute(m, base);
    assert.ok(said(r, /drawn independently/) && said(r, /not the probability that a person's own change is positive/));
    assert.ok(!said(r, /possible range/));
    const hi = PP.compute(m, { m1i: 5, m2i: 0, sd1i: 2, sd2i: 2, ni: 5, ri: 0.2 });
    assert.ok(hi.ub > 1 && said(hi, /upper limit is above 1/));
    const lo = PP.compute(m, { m1i: 0, m2i: 5, sd1i: 2, sd2i: 2, ni: 5, ri: 0.2 });
    assert.ok(lo.lb < 0 && said(lo, /lower limit is below 0/));
  }
  // the value itself: pnorm((m1 - m2) / pooled SD / sqrt 2), whatever the correlation
  const a = PP.compute('CLESCN', { ...base, ri: 0 }).yi, b = PP.compute('CLESCN', { ...base, ri: 0.9 }).yi;
  assert.equal(a, b);
  assert.ok(Math.abs(a - 0.8555778168267576) < 1e-12);   // pnorm(1.5 / sqrt(2))
});

test('cautions change no number and other measures carry none', () => {
  const r = PP.compute('SMCC', base, { vtype: 'H0' });
  assert.ok(Math.abs(r.vi - (PP._cmi(9, true) ** 2 / 10 * 9 / 7)) < 1e-15);
  for (const m of ['SMCC', 'SMCRH', 'SMCRPH', 'ROMC', 'CVRC', 'VRC']) assert.deepEqual(PP.compute(m, base).cautions, []);
});
