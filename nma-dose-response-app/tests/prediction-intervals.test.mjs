// Regression tests ported from draft PR #1797, using synthetic study effects.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { ComprehensivePIEvaluation } from '../src/meta-analysis/prediction-intervals.js';

const P = createRequire(import.meta.url)('../../shared/pima.js');
const y = [0.21, 0.55, -0.10, 0.40, 0.32];
const se = [0.11, 0.25, 0.18, 0.32, 0.15], vi = se.map(s => s * s);

test('ComprehensivePIEvaluation returns a result for five studies', () => {
  const r = ComprehensivePIEvaluation(y, vi, { bootstrapReplicates: 200 });
  assert.ok(r && typeof r === 'object');
  assert.ok(Number.isFinite(r.hts.lower) && Number.isFinite(r.hts.upper));
});

test('a Nagashima entry matches the shared bootstrap, or is absent', () => {
  const r = ComprehensivePIEvaluation(y, vi, { bootstrapReplicates: 200 });
  const named = Object.keys(r).filter(k => r[k] && typeof r[k] === 'object' &&
    /nagashima/i.test(k + ' ' + (r[k].name || '')));
  if (!named.length) return;
  const ref = P.pima(y, se, { method: 'boot', B: 5000, seed: 1 });
  const width = ref.upi - ref.lpi;
  for (const k of named) {
    assert.ok(Number.isFinite(r[k].lower) && Number.isFinite(r[k].upper));
    assert.ok(Math.abs(r[k].lower - ref.lpi) < 0.1 * width &&
      Math.abs(r[k].upper - ref.upi) < 0.1 * width);
  }
});

const refs = readFileSync(new URL('./prediction-intervals-r460.csv', import.meta.url), 'utf8')
  .trim().split(/\r?\n/).slice(1).map(line => line.split(',').slice(1).map(Number));
const repeat = values => Array.from({ length: 24 }, () => values).flat();
const cases = [
  ['five', y, se, 0.05],
  ['three', [-0.4, 0.2, 0.8], [0.1, 0.2, 0.3], 0.05],
  ['homogeneous', Array(5).fill(0.3), se, 0.05],
  ['large', repeat(y), repeat(se), 0.1]
];
for (const [i, [name, effects, errors, alpha]] of cases.entries()) {
  test(`HTS and predictive quantiles agree with R 4.6.0: ${name}`, () => {
    const r = ComprehensivePIEvaluation(effects, errors.map(s => s * s), { alpha });
    const d = r.predictionDistribution;
    const actual = [d.location, d.scale, d.df, r.hts.lower, r.hts.upper,
      d.percentiles.find(p => p.p === 0.01).value,
      d.percentiles.find(p => p.p === 0.975).value];
    actual.forEach((v, j) => assert.ok(Math.abs(v - refs[i][j]) < 1e-9,
      `${name} column ${j}: ${v} versus R ${refs[i][j]}`));
    assert.equal(r.coverage.nominal, 1 - alpha);
    assert.ok(r.hts.lower < r.hts.upper);
    assert.ok(d.percentiles.every((p, j, ps) => j === 0 || p.value > ps[j - 1].value));
    assert.equal(r.summary.widest, 'hts');
  });
}

test('unsupported methods and coverage recommendations are absent', () => {
  const r = ComprehensivePIEvaluation(y, vi);
  for (const key of ['partlettRiley', 'nagashima', 'jacksonKenward', 'makowskiTian']) {
    assert.equal(r[key], undefined);
  }
  assert.equal(r.summary.recommended, undefined);
  assert.equal(r.coverage.recommendations, undefined);
});

test('invalid study inputs and significance levels are rejected clearly', () => {
  for (const [effects, variances] of [
    [[], []], [y.slice(0, 2), vi.slice(0, 2)], [y, [0.1]],
    [[NaN, 0, 1], [1, 1, 1]], [[0, 1, 2], [1, 0, 1]],
    [[0, 1, 2], [1, -1, 1]], [[0, 1, 2], [1, Infinity, 1]]
  ]) assert.throws(() => ComprehensivePIEvaluation(effects, variances), /at least three/);
  for (const alpha of [0, 1, -0.05, NaN, Infinity]) {
    assert.throws(() => ComprehensivePIEvaluation(y, vi, { alpha }), /alpha/);
  }
});
