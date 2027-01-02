'use strict';
// EVPPI of the Pairwise AI bundle against its defining properties, exact for a net benefit that is linear in one
// parameter (voi::evppi and a linear metamodel in R agree with these on the CI job validation-r-robma-misc.yml).
// Before the repair the page returned sqrt(explained variance / 2 pi), which ignores the mean net benefit: on the
// data below it gave 46.09 for the driving parameter with EVPI 12.52 (EVPPI cannot exceed EVPI); all five tests failed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./r4_extract.cjs');
const m = load(['calculateEVPI', 'calculateEVPPI'], ['calculateEVPI', 'calculateEVPPI']);
const N = 2001, LAMBDA = 20000;
// th1 on a symmetric grid in [-1, 1]; th2 = th1^2 is exactly uncorrelated with th1 on that grid.
const th1 = Array.from({ length: N }, (_, i) => -1 + (2 * i) / (N - 1));
const psa = (a, b) => ({ rawResults: th1.map((t) => ({ parameters: { th1: t, th2: t * t }, outputs: { effect: (a + b * t) / LAMBDA, cost: 0 } })) });
const refEvpi = (a, b) => th1.reduce((s, t) => s + Math.max(a + b * t, 0), 0) / N - Math.max(a, 0);   // mean NB is a on the symmetric grid

for (const [a, b] of [[100, 200], [-100, 200], [0, 200], [300, 200]]) {
  test(`EVPPI (a=${a}, b=${b}): driving parameter equals EVPI, uncorrelated parameter is 0, and EVPPI <= EVPI`, () => {
    const p = psa(a, b), evpi = m.calculateEVPI(p, LAMBDA).evpiPerPatient;
    assert.ok(Math.abs(evpi - refEvpi(a, b)) < 1e-9);
    const e1 = m.calculateEVPPI(p, 'th1', LAMBDA).evppiPerPatient, e2 = m.calculateEVPPI(p, 'th2', LAMBDA).evppiPerPatient;
    assert.ok(Math.abs(e1 - evpi) < 1e-8, `EVPPI(th1) ${e1} vs EVPI ${evpi}`);
    assert.ok(Math.abs(e2) < 1e-8, `EVPPI(th2) ${e2}`);
  });
}
test('EVPPI for a=100, b=200 is 12.5 (EVPI of 100 + 200 theta, theta uniform on [-1, 1]) up to the grid', () => {
  assert.ok(Math.abs(m.calculateEVPPI(psa(100, 200), 'th1', LAMBDA).evppiPerPatient - 12.5) < 0.05);   // 0.019 is the error of the 2001-point grid against the continuous value
});
