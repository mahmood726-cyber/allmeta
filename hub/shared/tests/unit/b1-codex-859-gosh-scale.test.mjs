// Codex #859: GOSH estimators panel dropped converged ML/REML/EB subsets on large-scale effects, because Fisher scoring
// stopped only at an absolute |change| <= 1e-10, finer than the rounding noise of a step once tau2 + vi ~ 1e5.
// R (webR, R 4.5.1, metafor 4.8):
//   yi <- c(3200, 4500, 4200); sei <- c(450, 150, 100)
//   gosh(rma(yi, sei = sei, method = "REML", control = list(threshold = 1e-10, tol = 1e-10, maxiter = 1000)))$res
//     all 7 subsets fit; rows 4-7 (studies {1,2}, {1,3}, {2,3}, {1,2,3}):
//     tau2     732499.99999999965  393750  28749.999999999989  251275.29881261912
//     estimate 3919.2307692307672  3796.2499999999986  4329.1666666666642  4085.5871621147089
//   (page before the fix: rows 4 and 5 NA, "Fisher scoring did not converge in 1000 iterations").
//   Same call, ML row 7: tau2 17495.575544638719, estimate 4244.8328637095756; EB row 7: 328965.1293663347, 4066.0903995039207.
//   dat.woods2010::001 of limit-ma/validate/corpus/corpus.json with te and se multiplied by 1000, same control:
//     REML row 73 tau2 111777.24688108383 est -56.124299154604785; row 81 19661.963515754305, -520.21606026330471;
//     row 127 11886.690730084489, -438.40686465342935; EB row 201 13374.264152818532, -269.19749086618333
//     (all four NA on the page before the fix; R fits them).
// On the whole x1000 corpus (30 datasets with 3 <= k <= 8, all 8 estimators, 18,248 subset rows) every row R fits the
// page now fits, agreeing to 7.6e-13 relative. The 55 rows where R itself stops (its own Fisher scoring alternating by
// an ulp at that scale) the page now fits; they equal R's fit of the same subset on the original scale (tau2 x 1e6,
// estimate x 1e3) to 4.2e-10 relative. On ordinary scales the stopping rule is metafor's unchanged (see
// b1-gosh-estimators.test.mjs, whose reference fixture still matches).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../../../../gosh/estimators.js');
const corpus = JSON.parse(readFileSync(new URL('../../../../limit-ma/validate/corpus/corpus.json', import.meta.url), 'utf8'));
const near = (a, b, rel, what) => assert.ok(Math.abs(a - b) <= rel * Math.max(1, Math.abs(b)), what + ': ' + a + ' vs R ' + b);

test('large-scale three-study example: every subset fits, as metafor::gosh', () => {
  const te = [3200, 4500, 4200], se = [450, 150, 100];
  const R = {
    REML: { tau2: [0, 0, 0, 732499.99999999965, 393750, 28749.999999999989, 251275.29881261912],
      estimate: [3200, 4500, 4200, 3919.2307692307672, 3796.2499999999986, 4329.1666666666642, 4085.5871621147089] },
  };
  const res = E.enumerate(te, se, 'REML');
  assert.equal(res.nFit, 7); assert.equal(res.nRFails, 0);
  for (let r = 0; r < 7; r++) { near(res.tau2[r], R.REML.tau2[r], 1e-12, 'REML tau2 row ' + (r + 1)); near(res.estimate[r], R.REML.estimate[r], 1e-12, 'REML estimate row ' + (r + 1)); }
  const ml = E.enumerate(te, se, 'ML'), eb = E.enumerate(te, se, 'EB');
  assert.equal(ml.nFit, 7); assert.equal(eb.nFit, 7);
  near(ml.tau2[6], 17495.575544638719, 1e-10, 'ML tau2'); near(ml.estimate[6], 4244.8328637095756, 1e-12, 'ML estimate');
  near(eb.tau2[6], 328965.1293663347, 1e-12, 'EB tau2'); near(eb.estimate[6], 4066.0903995039207, 1e-12, 'EB estimate');
  for (const m of E.METHODS) assert.equal(E.enumerate(te, se, m).nFit, 7, m + ': all 7 subsets fit');
});

test('dat.woods2010::001 x 1000: subsets R fits are no longer dropped', () => {
  const d = corpus.find((x) => x.id === 'dat.woods2010::001');
  const te = d.te.map((x) => x * 1000), se = d.se.map((x) => x * 1000);
  const want = [['REML', 73, 111777.24688108383, -56.124299154604785], ['REML', 81, 19661.963515754305, -520.21606026330471],
    ['REML', 127, 11886.690730084489, -438.40686465342935], ['EB', 201, 13374.264152818532, -269.19749086618333]];
  const runs = {};
  for (const [m, row, tau2, est] of want) {
    const res = runs[m] || (runs[m] = E.enumerate(te, se, m));
    assert.equal(res.fit[row - 1], 1, m + ' row ' + row + ' fits');
    near(res.tau2[row - 1], tau2, 1e-12, m + ' tau2 row ' + row); near(res.estimate[row - 1], est, 1e-12, m + ' estimate row ' + row);
  }
});


// Codex review of 8efbd045: Fisher scoring started with change = threshold + 1 (about 1), below the scale-aware floor
// (about 1.07 here), so no step was taken and the HE start was reported as the ML fit. R 4.6.0, metafor 5.2.1:
//   yi <- c(0, 3e7, 0); sei <- rep(1e7, 3)
//   gosh(rma(yi, sei = sei, method = "ML", control = list(threshold = 90000, tol = 1e-10, maxiter = 1000)))$res$tau2
//     0 0 0 125000000000000.02 0 125000000000000.02 100000000000000.03   (I2 rows 4, 6, 7: 55.5556, 55.5556, 50)
//   (page before the fix: rows 4, 6, 7 = 3.5e14, 3.5e14, 2e14, the HE start; mean I2 31.7460 instead of 23.0159)
//   REML and EB on the same data: 0 0 0 3.5e14 0 3.5e14 2e14 (equal to HE here).
test('first Fisher-scoring step is always taken: ML on large-unit effects is not the HE start', () => {
  const te = [0, 3e7, 0], se = [1e7, 1e7, 1e7];
  const R = { ML: [0, 0, 0, 125000000000000.02, 0, 125000000000000.02, 100000000000000.03],
    REML: [0, 0, 0, 350000000000000.06, 0, 350000000000000.06, 199999999999999.84], EB: [0, 0, 0, 3.5e14, 0, 3.5e14, 199999999999999.91] };
  for (const m of Object.keys(R)) {
    const res = E.enumerate(te, se, m);
    assert.equal(res.nFit, 7, m); assert.equal(res.nRFails, 0, m);
    R[m].forEach((t, r) => assert.ok(Math.abs(res.tau2[r] - t) <= 1e-9 * 1e14, m + ' tau2 row ' + (r + 1) + ': ' + res.tau2[r] + ' vs R ' + t));
  }
  const ml = E.enumerate(te, se, 'ML'), i2 = E.summary(ml).find((s) => s.key === 'I2').stats.mean;
  near(i2, (2 * 55.555555555555557 + 50.000000000000021) / 7, 1e-9, 'mean I2');
});

// Codex review of ac99a22a: on 1364, 1026, -2336, 0 (SE 372, 228, 1194, 500), ML, the page records subset {1,2,3} as NA
// after 1000 iterations (as tight-control R does), but the displayed call's scaled threshold (0.00137) lets rma() fit it
// (tau2 0, estimate 1029.1): 15/15 fits in R vs 14/15 on the page, mean I2 30.25% vs 32.42%. The panel no longer says
// its call "reproduces" the panel; it says where the two can differ.
test('the panel does not claim its R call reproduces the failed-subset pattern', () => {
  const ui = readFileSync(new URL('../../../../gosh/estimators-ui.js', import.meta.url), 'utf8');
  assert.doesNotMatch(ui, /R call that reproduces this panel/);
  assert.match(ui, /can fit a subset the page records as NA/);
  assert.match(ui, /Record NA/);
  const r = E.enumerate([1364, 1026, -2336, 0], [372, 228, 1194, 500], 'ML');
  assert.equal(r.nFit, 14);
});
