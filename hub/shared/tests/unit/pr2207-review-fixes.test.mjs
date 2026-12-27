// Faults found by the outside review of the combined pull request #2207 (27 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const app = fileURLToPath(new URL('../../../../IPD-Meta-Pro/', import.meta.url));
process.env.IPD_TEST_PAGE = process.env.IPD_TEST_PAGE || path.join(app, 'ipd-meta-pro.html');
const { page } = createRequire(import.meta.url)(path.join(app, 'tests', 'lane-harness.cjs'));
const p = page();
const call = (code, data) => { p.sandbox.__d = data; return JSON.parse(p.run(`JSON.stringify(${code})`)); };

// R 4.5.1 with metafor 4.8-0 on the three trials that can be fitted
const R_WITHIN = 0.2120132, R_SE = 0.1133990;
const R5 = 0.3843991, R5_SE = 0.1413871;
const trial = (name, n, seed) => Array.from({ length: n }, (_, i) => {
  const t = i % 2, c = 50 + (i * 7) % 11;
  return { study: name, arm: t ? 'Treatment' : 'Control', age: c, y: Number((20 + 0.3 * c - 2 * t + 0.1 * t * (c - 50) * seed + 3 * Math.sin(i * (seed + 2))).toFixed(4)) };
});

test('ecological bias: a trial of 8 patients is used, and a trial too small to fit is named', () => {
  const rows = [...trial('small', 8, 1), ...trial('b', 20, 2), ...trial('c', 20, 3), ...trial('tiny', 4, 1)];
  const r = call(`BeyondR40.ecologicalBiasDecomp(__d, 'y', 'arm', 'age', 'study')`, rows);
  assert.equal(r.nStudies, 3);
  assert.equal(r.nPatients, 48); // not 52: the 4 patients of the excluded trial were not used
  assert.equal(r.excludedTrials.length, 1);
  assert.match(r.excludedTrials[0], /^tiny \(2 treated, 2 control/);
  // R: per trial lm(y ~ t * (age - mean(age))), pooled by metafor::rma(method = "REML")
  assert.ok(Math.abs(r.withinStudyEffect.estimate - R_WITHIN) < 1e-4, String(r.withinStudyEffect.estimate));
  assert.ok(Math.abs(r.withinStudyEffect.se - R_SE) < 1e-4, String(r.withinStudyEffect.se));
});

test('internal-external CV: 250 of 250 covered gives p = 1, not 0 (0.05^250 underflows)', () => {
  const studies = Array.from({ length: 250 }, (_, i) => ({ study: 'T' + i, yi: 0.1 + 0.001 * (i % 3), vi: 0.04 }));
  const r = call(`(APP.config = { ...APP.config, confLevel: 0.95 }, BeyondR40.internalExternalCV(__d))`, studies);
  assert.equal(r.summary.coverage, 100);
  assert.ok(Math.abs(r.summary.coveragePValue - 1) < 1e-9, String(r.summary.coveragePValue));
});

test('multi-outcome NMA: a covariance that the matrix repair moved away from 0 is shown, not called "0 used"', () => {
  const html = readFileSync(new URL('../../../../multi-outcome-nma/index.html', import.meta.url), 'utf8');
  const src = html.slice(html.indexOf('function sigmaCell('), html.indexOf('function run()'));
  const sigmaCell = new Function('fmt', src + '; return sigmaCell;')((x, d) => x.toFixed(d));
  const fit = v => ({ tauEstimable: [true, true], corrNotEstimated: [[0, 1]], Sigma_RE_outcomes: [[1, v], [v, 1]] });
  assert.equal(sigmaCell(fit(0.1506), 0, 1), '0.1506 (not estimated from the data)');
  assert.equal(sigmaCell(fit(0), 0, 1), 'not estimated (0 used)');
});

test('ecological bias: a small trial that fits exactly is named and left out, not given an SE of rounding noise', () => {
  const rows = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 40; j++) rows.push({ study: 'B' + i, arm: j % 2 ? 'Treatment' : 'Control', age: Number((45 + ((j * 7 + i * 3) % 23) * 0.9).toFixed(1)), y: (j * 13 + i * 5) % 11 < 3 ? 1 : 0 });
  const run = d => call(`BeyondR40.ecologicalBiasDecomp(__d, 'y', 'arm', 'age', 'study')`, d);
  // two treated patients and no events among four controls: four coefficients fit the six patients exactly (R: "essentially perfect fit")
  const small = [['Treatment', 51.3, 1], ['Treatment', 58.7, 0], ['Control', 44.1, 0], ['Control', 49.9, 0], ['Control', 55.2, 0], ['Control', 61.7, 0]].map(([arm, age, y]) => ({ study: 'small', arm, age, y }));
  const without = run(rows), withSmall = run([...rows, ...small]);
  assert.equal(withSmall.nStudies, 4);
  assert.match(withSmall.excludedTrials[0], /^small .*fit is exact/);
  assert.deepEqual(withSmall.withinStudyEffect, without.withinStudyEffect);
  assert.equal(withSmall.ecologicalBias.pValue, without.ecologicalBias.pValue); // was 0.0086 against 0.1139
});

test('ecological bias: a trial of 5 patients has one residual df and is used', () => {
  const rows = [...trial('a', 8, 1), ...trial('b', 20, 2), ...trial('c', 20, 3), ...trial('five', 5, 1)];
  const r = call(`BeyondR40.ecologicalBiasDecomp(__d, 'y', 'arm', 'age', 'study')`, rows);
  assert.equal(r.nStudies, 4);
  assert.equal(r.nPatients, 53);
  // R 4.5.1, metafor 4.8-0, as above
  assert.ok(Math.abs(r.withinStudyEffect.estimate - R5) < 1e-4, String(r.withinStudyEffect.estimate));
  assert.ok(Math.abs(r.withinStudyEffect.se - R5_SE) < 1e-4, String(r.withinStudyEffect.se));
});
