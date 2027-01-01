import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const enginePath = require.resolve('../../../../shared/dta-small-study-lrt.js');
const E = require(enginePath);
const ref = JSON.parse(readFileSync(new URL('../../../../validation/dta-small-study-lrt/reference.json', import.meta.url), 'utf8'));
const near = (a, b, what, tolerance = 1e-6) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tolerance, `${what}: ${a} vs ${b}, tolerance ${tolerance}`);
const rows = () => ref.cases[0].data.map(r => ({ ...r }));

test('Table 1: accuracy null leaves threshold free; log-DOR null is different except at symmetry', () => {
  for (const shape of [0.25, 0.5, 1, 2, 4]) {
    const p = E.fromLatent(0, 2, shape), t = E.trends(p.slopeSensitivity, p.slopeFPR, shape);
    near(t.accuracy, 0, 'accuracy null'); near(t.threshold, 2, 'unrestricted threshold');
    near(t.thresholdPart + t.accuracyPart, t.logDOR, 'decomposition');
    if (shape === 1) near(t.logDOR, 0, 'symmetric nulls coincide');
    else assert.notEqual(t.logDOR, 0);
    near(E.trends(2, 2, shape).logDOR, 0, 'ln DOR null');
    if (shape !== 1) assert.notEqual(E.trends(2, 2, shape).accuracy, 0);
  }
});

test('Table 2: printed component sums reproduce printed fitted ln-DOR trends for both reviews', () => {
  // Printed summary arithmetic only: no FIT/Cochrane count tables are used.
  near(2.95 - 3.94, -0.99, 'FIT sum'); assert.equal((2.95 - 3.94).toFixed(1), '-1.0');
  near(-0.02 - 9.65, -9.67, 'IPG minimum-count sum'); assert.equal((-0.02 - 9.65).toFixed(1), '-9.7');
});

test('Table 2: four printed t-test p values are compatible with rounding of slopes and SEs', () => {
  // These are rounding-consistency checks, NOT reproduction of review fits.
  for (const [name, k, slope, se, p] of [
    ['FIT Deeks', 23, -3.5, 4.1, 0.406], ['FIT fitted lnDOR', 23, -1.0, 2.7, 0.710],
    ['IPG minimum Deeks', 42, -10.7, 4.1, 0.012], ['IPG minimum fitted lnDOR', 42, -9.7, 3.6, 0.010]
  ]) {
    const lo = E.tTwoSided((Math.abs(slope) + 0.05) / (se - 0.05), k - 2);
    const hi = E.tTwoSided((Math.abs(slope) - 0.05) / (se + 0.05), k - 2);
    assert.ok(p + .0005 >= lo && p - .0005 <= hi, `${name}: printed ${p} outside [${lo},${hi}]`);
  }
});

test('Table 2: trend decomposition is rounding-compatible with all four printed contributions', () => {
  for (const [shape, acc, thr, printedThreshold, printedAccuracy] of [[2.11, -3.7, 3.9, 2.95, -3.94], [1.00, -9.7, 6.3, -0.02, -9.65]]) {
    const values = [];
    for (const s of [shape - .005, shape + .005]) for (const a of [acc - .05, acc + .05]) for (const t of [thr - .05, thr + .05]) {
      const b = E.fromLatent(a, t, s); values.push(E.trends(b.slopeSensitivity, b.slopeFPR, s));
    }
    for (const [key, printed] of [['thresholdPart', printedThreshold], ['accuracyPart', printedAccuracy]]) {
      assert.ok(printed + .005 >= Math.min(...values.map(t => t[key])) && printed - .005 <= Math.max(...values.map(t => t[key])));
    }
  }
});

test('Table S1/C.2: three printed generating log-DOR trends and accuracy contributions', () => {
  // Synthetic generating parameters, not clinical data: SD(theta)=sqrt(.75^2*(1+.4)/2).
  for (const [shape, printed, accuracyPart] of [[.25, .249, .625], [1, .500, .500], [4, 1.001, .625]]) {
    const p = E.fromLatent(.5, .4 * Math.sqrt(.75 ** 2 * 1.4 / 2), shape);
    const t = E.trends(p.slopeSensitivity, p.slopeFPR, shape);
    assert.equal(t.logDOR.toFixed(3), printed.toFixed(3)); near(t.accuracyPart, accuracyPart, 'printed accuracy contribution');
  }
});

test('Table 2 shape estimates and intervals are compatible with rounded H and SE in Table S9', () => {
  for (const [k, H, se, point, lower, upper] of [[23, -.75, .09, 2.11, 1.73, 2.56], [42, 0, .21, 1, .65, 1.53]]) {
    const corners = [];
    for (const h of [H - .005, H + .005]) for (const s of [se - .005, se + .005]) corners.push(E.shapeInterval(h, s, k));
    for (const [key, printed] of [['estimate', point], ['lower', lower], ['upper', upper]]) {
      assert.ok(printed + .005 >= Math.min(...corners.map(c => c[key])) && printed - .005 <= Math.max(...corners.map(c => c[key])));
    }
  }
});

test('24 synthetic likelihood-ratio reference cases agree with R pt, including heavy and small tails', () => {
  assert.equal(ref.tails.length, 24);
  for (const t of ref.tails) {
    const result = E.likelihoodRatio(-100, -100 - t.D / 2, t.k);
    near(result.statistic, t.D, 'LR statistic'); near(result.p, t.p, 'R pt', 1e-11);
    assert.equal(result.df, t.k - 2);
  }
});

test('four fixed-parameter adaptive likelihood evaluations agree with independent R quadrature', () => {
  for (const c of ref.cases) for (const order of [9, 15]) near(E.logLikelihood(c.data, c.fixedParameters, order), c[`fixedLogLik${order}`], `${c.id} fixed likelihood ${order}`);
  const c = ref.cases[0];
  near(E.logLikelihood([...c.data].reverse(), c.fixedParameters, 15), c.fixedLogLik15, 'row ordering invariance');
});

test('two complete synthetic fits agree with independent R nlminb and constrained refits', () => {
  for (const c of ref.cases) for (const order of [9, 15]) {
    const fit = E.fit(c.data, { order });
    near(fit.logLik, c.logLik, c.id + ' full likelihood');
    for (const kind of ['accuracy', 'threshold']) {
      near(fit[kind].nullLogLik, c[kind].logLik, c.id + ' ' + kind + ' null likelihood');
      near(fit[kind].statistic, c[kind].statistic, c.id + ' ' + kind + ' LR');
      near(fit[kind].p, c[kind].p, c.id + ' ' + kind + ' p');
      const p = fit[kind].nullParameters, t = E.trends(p[1], p[3], Math.exp(p[4] - p[5]));
      near(t[kind], 0, c.id + ' exact constrained trend');
    }
    near(fit.deeks.slope, c.deeks[0], c.id + ' Deeks slope');
    near(fit.deeks.se, c.deeks[1], c.id + ' Deeks SE'); near(fit.deeks.p, c.deeks[2], c.id + ' Deeks p');
    assert.ok(fit.diagnostics.gradients.every(x => x < 2e-5));
  }
});

test('size axis is centered inverse square-root ESS using uncorrected denominators', () => {
  const d = rows(); d[0].tp = 0;
  const before = JSON.stringify(d), pb = E.prepare(d);
  for (const r of pb.data) near(r.ess, 4 * r.n1 * r.n0 / (r.n1 + r.n0), 'ESS');
  near(pb.data.reduce((s, r) => s + r.x, 0), 0, 'centered axis');
  assert.equal(JSON.stringify(d), before);
  assert.ok(Number.isFinite(E.logLikelihood(d, ref.cases[0].fixedParameters)));
});

test('delta method includes shape uncertainty and slope-shape covariance', () => {
  const p = [1, 2, -2, 1, Math.log(2), 0, 0];
  const V = Array.from({ length: 7 }, (_, i) => Array.from({ length: 7 }, (_, j) => i === j ? .04 : 0));
  V[1][4] = V[4][1] = .01;
  const r = E.summarize(p, V, 23);
  const g = [0, 1 / Math.sqrt(2), 0, -Math.sqrt(2), -Math.sqrt(2), Math.sqrt(2), 0];
  const variance = g.reduce((s, x, i) => s + x * g.reduce((t, y, j) => t + V[i][j] * y, 0), 0);
  near(r.accuracy.se ** 2, variance, 'full delta variance');
  assert.ok(r.shape.lower < r.shape.estimate && r.shape.upper > r.shape.estimate);
});

test('invalid count tables, degenerate sizes and k below three are refused with messages', () => {
  for (const input of [null, [], [rows()[0]], rows().slice(0, 2), Array(3).fill(rows()[0])]) assert.throws(() => E.prepare(input), /Studies|At least 3|no variation/);
  for (const value of [NaN, Infinity, -1, 1.5, '3', null, 1e8]) {
    const d = rows(); d[0].tp = value; assert.throws(() => E.prepare(d), /finite|integer/);
  }
  const empty = rows(); empty[0].tp = empty[0].fn = 0; assert.throws(() => E.prepare(empty), /needs diseased/);
  const malformed = rows(); malformed[0] = null; assert.throws(() => E.prepare(malformed), /count table/);
  assert.throws(() => E.fit(rows(), { bogus: true }), /Unknown option/);
  assert.throws(() => E.fit(rows(), { maxIterations: 1 }), /did not converge/);
  const separation = rows().map(r => ({ ...r, tp: 0 })); assert.throws(() => E.fit(separation), /no finite/);
});

test('no NaN sentinels: likelihood and covariance errors are refused', () => {
  assert.throws(() => E.likelihoodRatio(-12, -10, 23), /exceeds full/);
  near(E.likelihoodRatio(-10 - 1e-8, -10, 23).statistic, 0, 'roundoff only');
  assert.throws(() => E.likelihoodRatio(NaN, -10, 23), /finite/);
  assert.throws(() => E.likelihoodRatio(0, -1, 2), /At least 3/);
  assert.throws(() => E.logLikelihood(rows(), [1]), /seven finite/);
  const p = [...ref.cases[0].fixedParameters]; p[6] = 5; assert.throws(() => E.logLikelihood(rows(), p), /bounds/);
  assert.throws(() => E.logLikelihood(rows(), ref.cases[0].fixedParameters, 10), /order/);
  assert.throws(() => E.summarize(ref.cases[0].fixedParameters, [], 23), /Covariance/);
  assert.throws(() => E.trends(1, 2, 0), /positive/);
  assert.throws(() => E.tTwoSided(1, 0), /positive/);
  assert.throws(() => E.shapeInterval(0, 0, 23), /positive/);
  assert.throws(() => E.shapeInterval(1000, 1, 23), /numeric range/);
  const singular = Array.from({ length: 7 }, () => Array(7).fill(0));
  assert.throws(() => E.summarize(ref.cases[0].fixedParameters, singular, 23), /positive definite/);
});

test('logit and Fisher-z boundary clamping is finite, and invalid values are refused', () => {
  for (const p of [0, 1]) assert.ok(Number.isFinite(E.logit(p)));
  for (const r of [-1, 1]) assert.ok(Number.isFinite(E.fisherZ(r)));
  for (const p of [-.1, 1.1, NaN]) assert.throws(() => E.logit(p), /must/);
  for (const r of [-1.1, 1.1, Infinity]) assert.throws(() => E.fisherZ(r), /must/);
});

test('planted defect: k-1 instead of paper k-2 is detected by the independent R oracle', () => {
  const source = readFileSync(enginePath, 'utf8'), from = 'tTwoSided(Math.sqrt(statistic), k - 2)';
  assert.ok(source.includes(from));
  const module = { exports: {} };
  new Function('module', source.replace(from, 'tTwoSided(Math.sqrt(statistic), k - 1)'))(module);
  const c = ref.tails.find(t => t.k === 3 && t.D === 4);
  assert.throws(() => near(module.exports.likelihoodRatio(0, -2, 3).p, c.p, 'planted df defect'), /planted df defect/);
  near(E.likelihoodRatio(0, -2, 3).p, c.p, 'correct df');
});
