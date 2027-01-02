// DTA package register (24 Dec 2026), lane B: neighbouring case on the diagmeta port (dta-sroc/cutoffs.js), found
// while probing the unit of the cutoff (x1000, x0.001: see dtapkg-diagmeta-pins). Not a register row.
//
// Adding a constant to every cutoff does not change the model when each random slope comes with its random intercept
// (CI, DI, CICS, DICS, DIDS): the intercepts absorb the shift. So the REML criterion, sensitivity, specificity and AUC
// must stay the same and the optimal cutoff must move by exactly the constant. On main this holds up to a shift of
// about 1e4 times the spread of the cutoffs and then fails silently: with simA + 100000 the default model CICS ends
// at REML criterion 132.97 instead of 125.58 (the page adds the note "more than one local minimum", which is not
// the reason), and the optimal cutoff is 26.44 instead of 26.56 above the constant.
// The expected criterion is computed here by dense matrices in the SHIFTED unit from the covariance the page
// reports for the unshifted data, transformed by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../../../../dta-sroc/cutoffs.js');
const base = () => C.EXAMPLES.simA.rows.map((r) => ({ study: r[0], cutoff: r[1], TP: r[2], FP: r[3], FN: r[4], TN: r[5] }));
const shifted = (d) => base().map((r) => Object.assign({}, r, { cutoff: r.cutoff + d }));
const INVARIANT = ['CI', 'DI', 'CICS', 'DICS', 'DIDS'];

test('a constant added to every cutoff (100, 1e4, 1e5, 1e6): same criterion, sensitivity, specificity and AUC; the optimal cutoff moves by the constant', () => {
  for (const model of ['CI', 'CICS', 'DIDS']) {
    const A = C.analyse(base(), { model });
    for (const d of [100, 1e4, 1e5, 1e6]) {
      const S = C.analyse(shifted(d), { model }), tag = `${model} +${d}`;
      assert.ok(Math.abs(S.fit.remlCrit - A.fit.remlCrit) < 1e-4, `${tag}: REML criterion ${S.fit.remlCrit}, unshifted ${A.fit.remlCrit}`);
      assert.ok(Math.abs((S.optcut.value - d) - A.optcut.value) < 1e-3, `${tag}: optimal cutoff ${S.optcut.value - d} above the constant, unshifted ${A.optcut.value}`);
      assert.ok(Math.abs((S.optcut.lower - d) - A.optcut.lower) < 2e-3 && Math.abs((S.optcut.upper - d) - A.optcut.upper) < 2e-3, tag + ' interval');
      assert.ok(Math.abs(S.atOptcut.Sens - A.atOptcut.Sens) < 1e-5 && Math.abs(S.atOptcut.Spec - A.atOptcut.Spec) < 1e-5 && Math.abs(S.aucExact - A.aucExact) < 1e-5, tag);
      assert.ok(Math.abs(S.atOptcut.lowerSens - A.atOptcut.lowerSens) < 1e-5 && Math.abs(S.atOptcut.upperSpec - A.atOptcut.upperSpec) < 1e-5, tag + ' intervals of sensitivity and specificity');
    }
  }
});

test('by hand: the covariance of the study effects after a shift d is A S A\' with A = [[1, -d], [0, 1]] (model CICS), and the slope coefficients do not change', () => {
  const A = C.fit(base(), { model: 'CICS' }), d = 1000, S = C.fit(shifted(d), { model: 'CICS' });
  // y = a + b c + u0 + u1 c  with  c = c' - d  gives intercept a - b d, and study effects (u0 - d u1) + u1 c'
  const s = A.Sigma, want = [[s[0][0] - 2 * d * s[0][1] + d * d * s[1][1], s[0][1] - d * s[1][1]], [s[0][1] - d * s[1][1], s[1][1]]];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) assert.ok(Math.abs(S.Sigma[i][j] - want[i][j]) < 1e-5 * Math.sqrt(want[i][i] * want[j][j]), `Sigma[${i}][${j}] ${S.Sigma[i][j]} against ${want[i][j]}`);
  assert.ok(Math.abs(S.regr.beta0 - A.regr.beta0) < 1e-8 && Math.abs(S.regr.beta1 - A.regr.beta1) < 1e-8);
  assert.ok(Math.abs(S.regr.alpha0 - (A.regr.alpha0 - d * A.regr.beta0)) < 1e-6 && Math.abs(S.regr.alpha1 - (A.regr.alpha1 - d * A.regr.beta1)) < 1e-6);
  assert.ok(Math.abs(S.regr.varBeta0 / A.regr.varBeta0 - 1) < 1e-6);
});

test('models with a random slope but not its intercept (CS, DS, CIDS) are different models after a shift: no claim is made, they still fit at a moderate shift', () => {
  for (const model of ['CS', 'DS', 'CIDS']) { assert.ok(INVARIANT.indexOf(model) < 0); const F = C.fit(shifted(100), { model }); assert.ok(Number.isFinite(F.remlCrit)); }
});
