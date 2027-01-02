// Pins for rows of the 8-package register (MAd 0.8-4, metagam 0.4.1, clubSandwich 0.7.1, metaplus 1.0-10, metamedian
// 1.2.2, estmeansd 1.0.1, pimeta 1.1.4) that earlier pins (#1758, #1798, #1803, #1805) did not cover.
// These are faults the engines do NOT show on the tested inputs. Tests only.
//   MAd-22          R2 unbounded: NaN when the null-model tau2 is 0, negative when the moderator model is worse
//   MAd-24          I2 is NaN when Q = 0
//   MAd-26          fail-safe N with 1.96 where Rosenthal's formula has the one-tailed 1.645
//   MAd-05/08       a data column called id, es, var or mod is used instead of the column the user named
//   metaplus-04, meta4diag-03   a categorical moderator silently becomes integer codes
//   meta4diag-01    category names where one begins another (PET, PET-CT)
//   clubSandwich-18 no residual degrees of freedom: NaN p-value with only a warning
//   metagam-01      a simulation p-value reported as "< 1/nsim" for a flat effect
//   metamedian-14, estmeansd-06   no ordering or positivity checks on five-number summaries
//   pimeta-08, pimeta-11          k = 2, alpha 0 or 1, identical estimates
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../../../../shared/ma-core.js');
const P = require('../../../../shared/pima.js');
const E = require('../../../../meta-regression/estimator-panel.js');
const Fp = require('../../../../meta-regression/factor-panel.js');
const M = require('../../../../median-to-mean/fivenum-engine.js');
const PM = require('../../../../quantile-ma/pool-medians.js');
const FSN = require('../../../../pubbias-tests/fsn.js');

const yi = [0.1, 0.3, 0.2, 0.5, 0.4, 0.6, 0.2, 0.3], vi = [0.01, 0.02, 0.015, 0.02, 0.03, 0.01, 0.02, 0.025];

test('MAd-24: identical effects (Q = 0) give I2 = 0, tau2 = 0 and a finite SE with every estimator', () => {
  for (const method of ['FE', 'DL', 'REML', 'PM', 'ML', 'HE', 'HS', 'SJ']) {
    const r = C.pool([0.3, 0.3, 0.3, 0.3], [0.01, 0.02, 0.03, 0.04], { method });
    assert.equal(r.Q, 0, method);
    assert.ok(r.I2 >= 0 && r.I2 < 1e-20, `${method}: I2 ${r.I2}`);
    assert.ok(r.tau2 >= 0 && r.tau2 < 1e-20, `${method}: tau2 ${r.tau2}`);
    assert.ok(Math.abs(r.se - 0.06928203230275509) < 1e-12, `${method}: se ${r.se}`);
    assert.ok(Math.abs(r.mu - 0.3) < 1e-12);
  }
});

test('MAd-22: meta-regression R2 is 0, not NaN, when the null model has tau2 = 0, and 0, not negative, when the moderator model is worse', () => {
  const flat = E.fit({ yi: [0.3, 0.3, 0.3, 0.3, 0.3, 0.3], vi: vi.slice(0, 6), mods: [[1], [2], [3], [4], [5], [6]], names: ['x'], method: 'DL', test: 'z' });
  assert.equal(flat.tau2_0, 0); assert.equal(flat.R2, 0); assert.equal(flat.I2, 0);
  const worse = E.fit({ yi: [0.1, 0.5, 0.1, 0.5, 0.1, 0.5, 0.1, 0.5], vi, mods: [[3], [1], [4], [1], [5], [9], [2], [6]], names: ['x'], method: 'DL', test: 'z' });
  assert.ok(worse.tau2 > worse.tau2_0, 'the moderator model has the larger tau2 on this input');
  assert.equal(worse.R2, 0);
});

test('MAd-26: Rosenthal fail-safe N on pubbias-tests uses the one-tailed critical value', () => {
  const y = [0.5, 0.4, 0.6, 0.3, 0.5], v = [0.04, 0.05, 0.03, 0.06, 0.04];
  const z = y.reduce((s, e, i) => s + e / Math.sqrt(v[i]), 0);
  assert.equal(FSN.fsn(y, v, { type: 'Rosenthal' }).fsnum, Math.ceil((z / 1.6448536269514722) ** 2 - 5));
  assert.equal(FSN.fsn(y, v, { type: 'Rosenthal' }).fsnum, 44);
  assert.equal(Math.ceil((z / 1.959963984540054) ** 2 - 5), 30);   // what the two-tailed value would give
});

test('metaplus-04, meta4diag-03: a text moderator is coded as categories; numbers stay numeric unless factor() is written (as R); a mix is refused', () => {
  const k = 8;
  const text = Fp.parseColumns('grp\nlow\nhigh\nlow\nmid\nmid\nhigh\nlow\nmid', k);
  assert.equal(text[0].type, 'factor'); assert.deepEqual(Array.from(text[0].levels), ['high', 'low', 'mid']);
  const D = Fp.buildDesign(text, k);
  assert.deepEqual(Array.from(D.names), ['grplow', 'grpmid']);
  assert.deepEqual(Array.from(D.mods[0]), [1, 0]); assert.deepEqual(Array.from(D.mods[1]), [0, 0]); assert.deepEqual(Array.from(D.mods[3]), [0, 1]);
  assert.equal(Fp.parseColumns('grp\n1\n2\n3\n1\n2\n3\n1\n2', k)[0].type, 'numeric');
  const forced = Fp.parseColumns('factor(grp)\n1\n2\n3\n1\n2\n3\n1\n2', k);
  assert.equal(forced[0].type, 'factor'); assert.deepEqual(Array.from(forced[0].levels), ['1', '2', '3']);
  assert.throws(() => Fp.parseColumns('grp\n1\n2\nx\n1\n2\n3\n1\n2', k), /is not a number but 7 other values are/);
  assert.throws(() => Fp.parseColumns('grp\na\nb\nNA\na\nb\na\nb\na', k), /the value is missing/);
});

test('meta4diag-01: category names where one begins another, or with spaces and brackets, get their own columns', () => {
  const k = 8;
  const cols = Fp.parseColumns('test\nPET\nPET-CT\nPET\nPET-CT\nPET\nPET-CT\nPET\nCT', k), D = Fp.buildDesign(cols, k);
  assert.deepEqual(Array.from(cols[0].levels), ['CT', 'PET', 'PET-CT']);
  assert.deepEqual(Array.from(D.names), ['testPET', 'testPET-CT']);
  assert.deepEqual(Array.from(D.mods[0]), [1, 0]); assert.deepEqual(Array.from(D.mods[1]), [0, 1]); assert.deepEqual(Array.from(D.mods[7]), [0, 0]);
  const c2 = Fp.parseColumns('test\nCT\nCT angiography\nCT\nCT angiography\nCT\nCT angiography\nCT\nMRI (1.5T)', k);
  assert.deepEqual(Array.from(Fp.buildDesign(c2, k).names), ['testCT angiography', 'testMRI (1.5T)']);
});

test('MAd-05/08: moderator columns called id, es, var and mod are used as given; yi, vi and x are refused as names', () => {
  const k = 8;
  const c = Fp.parseColumns('id,es,var,mod\n1,5,2,a\n2,4,3,b\n3,3,1,a\n4,2,4,b\n5,1,5,a\n6,0,7,b\n7,2,6,a\n8,1,9,b', k), D = Fp.buildDesign(c, k);
  assert.deepEqual(Array.from(D.names), ['id', 'es', 'var', 'modb']);
  assert.deepEqual(Array.from(D.mods[0]), [1, 5, 2, 0]); assert.deepEqual(Array.from(D.mods[7]), [8, 1, 9, 1]);
  for (const nm of ['yi', 'vi', 'x']) assert.throws(() => Fp.parseColumns(nm + '\n1\n2\n3\n1\n2\n3\n1\n2', k), /is not usable as a moderator name/);
});

test('clubSandwich-18: as many coefficients as studies is refused; no NaN p-value is returned', () => {
  const cols = Fp.parseColumns('a,b,c\n1,2,3\n2,1,5\n3,5,1\n4,4,4', 4);
  assert.throws(() => Fp.analyse({ yi: yi.slice(0, 4), vi: vi.slice(0, 4), columns: cols, method: 'REML', test: 'knha' }), /k = 4 studies cannot fit 4 coefficients/);
});

test('metagam-01: a permutation p-value for a flat effect is 1, and the smallest value it can report is 1 / iterations', () => {
  const flat = Fp.permutest({ yi: [0.3, 0.3, 0.3, 0.3, 0.3, 0.3], vi: vi.slice(0, 6), mods: [[1], [2], [3], [4], [5], [6]], names: ['x'], method: 'DL', test: 'z' }, { iter: 200, seed: 1 });
  assert.equal(flat.pval[1], 1); assert.equal(flat.QMp, 1); assert.equal(flat.failed, 0);
  const strong = Fp.permutest({ yi: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8], vi: vi.map(v => v / 100), mods: [[1], [2], [3], [4], [5], [6], [7], [8]], names: ['x'], method: 'DL', test: 'z' }, { iter: 200, seed: 1 });
  assert.equal(strong.pval[1], 1 / 200); assert.equal(strong.QMp, 1 / 200);
});

test('metamedian-14, estmeansd-06: unordered five-number summaries and non-positive values for bc / mln are refused by name', () => {
  const row = (s, o) => M.fivenumRows([s], o || {}).rows[0];
  const bad = [{ min: 4, q1: 3, median: 5, q3: 8, max: 12, n: 50 }, { q1: 6, median: 5, q3: 8, n: 50 }, { q1: 3, median: 9, q3: 8, n: 50 }, { min: 1, q1: 3, median: 5, q3: 13, max: 12, n: 50 }];
  for (const s of bad) { const r = row(s); assert.match(r.error, /min <= q1 <= median <= q3 <= max/); assert.ok(Number.isNaN(r.mean) && Number.isNaN(r.sd)); }
  assert.match(row({ q1: 6, median: 5, q3: 8, n: 50 }, { method: 'qe' }).error, /min <= q1 <= median <= q3 <= max/);
  for (const method of ['bc', 'mln']) assert.match(row({ q1: -1, median: 2, q3: 5, n: 50 }, { method }).error, /non-positive values/);
  for (const n of [0, -5]) { const r = row({ q1: 3, median: 5, q3: 8, n }); assert.equal(r.excluded, true); assert.ok(Number.isNaN(r.mean)); }
  const ok = row({ min: 1, q1: 3, median: 5, q3: 8, max: 12, n: 50 });
  assert.equal(ok.error, null); assert.ok(Math.abs(ok.mean - 5.4652535698467855) < 1e-9);
});

test('metamedian-14: quantile-ma (pooling of medians) refuses unordered quartiles and a sample size of 0 or below', () => {
  const good = 'study, n.g1, q1.g1, med.g1, q3.g1, mean.g1, sd.g1\nA, 173, 2, 5, 9, NA, NA\nB, 430, 3, 5, 10, NA, NA\nC, 494, 3, 7, 12, NA, NA';
  const run = (t) => PM.cd(PM.parse(t).rows, 'RE', 0.95);
  assert.ok(Number.isFinite(run(good).est));
  assert.throws(() => run(good.replace('A, 173, 2, 5, 9', 'A, 173, 6, 5, 9')), /quartiles must satisfy q1 <= median <= q3/);
  assert.throws(() => run(good.replace('A, 173, 2, 5, 9', 'A, 173, 2, 5, 4')), /quartiles must satisfy q1 <= median <= q3/);
  assert.throws(() => run(good.replace('A, 173,', 'A, 0,')), /sample size must be positive/);
  assert.throws(() => run(good.replace('A, 173,', 'A, -5,')), /sample size must be positive/);
});

test('pimeta-08, pimeta-11: k = 2 with a t-based method, alpha 0 or 1 and a missing estimate are refused; identical estimates give finite limits', () => {
  for (const method of ['HTS', 'HK', 'SJ', 'KR', 'APX']) assert.throws(() => P.pima([0.1, 0.5], [0.1, 0.14], { method }), /At least 3 studies/);
  for (const alpha of [0, 1]) assert.throws(() => P.pima([0.1, 0.5, 0.3], [0.1, 0.14, 0.2], { method: 'HTS', alpha }), /alpha must be between 0 and 1/);
  assert.throws(() => P.pima([0.1, NaN, 0.3], [0.1, 0.14, 0.2], { method: 'HTS' }), /not a finite number/);
  for (const method of ['HTS', 'HK', 'SJ']) {
    const r = P.pima([1, 1, 1, 1], [0.1, 0.14, 0.17, 0.2], { method });
    assert.equal(r.tau2h, 0, method);
    assert.ok(Number.isFinite(r.lpi) && Number.isFinite(r.upi) && r.lpi <= 1 && r.upi >= 1, `${method}: ${r.lpi}, ${r.upi}`);
  }
  assert.equal(P.tau2DL([1, 1, 1], [0.1, 0.14, 0.2]).tau2h, 0);
  assert.equal(P.tau2REML([1, 1, 1], [0.1, 0.14, 0.2]), 0);
});
