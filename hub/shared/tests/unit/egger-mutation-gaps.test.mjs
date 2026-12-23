// Gaps found by mutation-testing shared/egger.js: each test below fails on at least one
// mutant of the engine that the existing suite let through.
// Reference values: R 4.6.0, summary(lm(I(y/se) ~ I(1/se))) for the intercept row,
// p = 2 * pt(-abs(t), df) (the classic Egger regression, as in tests/test_egger.py).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../../../../shared/egger.js');

const rows = (y, se) => y.map((v, i) => ({ y: v, se: se[i] }));
function close(got, want, rel, what) {
  assert.ok(Math.abs(got - want) <= rel * Math.abs(want), `${what}: got ${got}, R ${want}`);
}
function matchesR(r, ref) {
  assert.ok(r, 'eggerTest returned null');
  close(r.intercept, ref.intercept, 1e-8, 'intercept');
  close(r.se, ref.se, 1e-8, 'se');
  close(r.t, ref.t, 1e-8, 't');
  assert.equal(r.df, ref.df);
  close(r.p, ref.p, 1e-8, 'p');
}

test('Egger: non-significant funnel, p matches R (upper branch of the incomplete beta)', () => {
  // x = df/(df+t^2) = 0.65 > (a+1)/(a+b+2) = 0.625, so the p-value comes from the
  // second branch of _betai; the shipped R case (t = -6.5) only reaches the first branch.
  // R: int=-0.0926808342 se=0.0730208332 t=-1.2692382463 df=3 p=0.293879203023
  matchesR(E.eggerTest(rows([0.32, 0.28, 0.31, 0.29, 0.30], [0.10, 0.20, 0.30, 0.40, 0.50])),
    { intercept: -0.0926808342, se: 0.0730208332, t: -1.2692382463, df: 3, p: 0.293879203023 });
});

test('Egger: k = 3 is the smallest testable case (df = 1) and matches R', () => {
  // R: int=0.6411392405 se=0.6032747917 t=1.0627648450 df=1 p=0.4806352057
  matchesR(E.eggerTest(rows([0.10, 0.25, 0.18], [0.10, 0.20, 0.35])),
    { intercept: 0.6411392405, se: 0.6032747917, t: 1.0627648450, df: 1, p: 0.4806352057 });
});

test('Egger: similar SEs (n*Sxx - Sx^2 well below 1) still give R\'s fit', () => {
  // R: int=-2.4931667078 se=3.0391861559 t=-0.8203402424 df=2 p=0.498237800849
  matchesR(E.eggerTest(rows([0.20, 0.35, 0.10, 0.28], [0.50, 0.52, 0.55, 0.51])),
    { intercept: -2.4931667078, se: 3.0391861559, t: -0.8203402424, df: 2, p: 0.498237800849 });
});

test('Egger: rows with zero, negative, infinite or missing SE or effect are dropped before the fit', () => {
  // The seven valid rows are the tests/test_egger.py case; R on them:
  // int=-3.1757691777 se=0.4881193744 t=-6.5061321967 df=5 p=0.00128115026974
  const ok = rows([-0.42, -0.31, -0.55, -0.18, -0.62, -0.27, -0.10], [0.18, 0.20, 0.25, 0.15, 0.30, 0.17, 0.12]);
  const r = E.eggerTest([ok[0], { y: 0.3, se: 0 }, ok[1], null, ok[2], { y: NaN, se: 0.2 }, ok[3],
    { y: 0.1, se: -0.2 }, ok[4], { y: 0.2, se: Infinity }, ok[5], { y: 0.4 }, ok[6]]);
  matchesR(r, { intercept: -3.1757691777, se: 0.4881193744, t: -6.5061321967, df: 5, p: 0.00128115026974 });
  assert.equal(r.k, 7);
});

test('Egger: p stays accurate at the extremes of the t distribution (huge t with df = 1; t near 0)', () => {
  // Which side of (a+1)/(a+b+2) the incomplete beta is evaluated from decides whether its continued
  // fraction converges; evaluating from the wrong side gave p = 0.00725 instead of 0.00693 here.
  // R: int=-0.7951855196 se=0.0086514952 t=-91.9130738404 df=1 p=0.00692605119642
  matchesR(E.eggerTest(rows([-0.5286, -0.5516, -0.2521], [0.4145, 0.4511, 0.0705])),
    { intercept: -0.7951855196, se: 0.0086514952, t: -91.9130738404, df: 1, p: 0.00692605119642 });
  // R: int=-0.0133512005 se=0.3659246276 t=-0.0364862036 df=4 p=0.972642934008
  matchesR(E.eggerTest(rows([-0.3832, -0.2599, -0.1902, -0.0718, -0.243, -0.3348], [0.2705, 0.0575, 0.0768, 0.264, 0.3941, 0.3802])),
    { intercept: -0.0133512005, se: 0.3659246276, t: -0.0364862036, df: 4, p: 0.972642934008 });
});
