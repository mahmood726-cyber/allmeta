// Faults found in the R packages dmetar 0.1.1 and metaviz 0.4.0, tested on the Ahmadmeta engines that do the same job.
// Each test uses an input on which the package gives the wrong value and compares Ahmadmeta with metafor or meta.
// It shows that these specific faults are absent on these inputs, nothing more.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../..');
const require = createRequire(import.meta.url);
const R = JSON.parse(fs.readFileSync(path.join(HERE, 'rbug-dmmv-r-reference.json'), 'utf8'));
const load = f => require(path.join(ROOT, f));
globalThis.AlmMaCore = load('shared/ma-core.js');
const Subgroups = load('cumulative-subgroup/subgroup-tests.js');
const Plots = load('shared/diagnostic-plots.js');
const Egger = load('shared/egger.js');
const Accuracy = load('shared/effect-size-accuracy.js');
const Multi = load('meta-regression/multimodel.js');
const Multilevel = load('multilevel-ma/likelihood-panel.js');

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a}, R ${b}`);
const tw = R.thirdWave;

test('dmetar se.from.p with a negative effect (reversed limits): the SE uses |effect|', () => {
  // p = .013, effect -0.71: SE = 0.71 / qnorm(1 - .013/2)
  const se = Accuracy.seFromTwoSidedWaldP(0.013, Math.abs(-0.71));
  near(se, 0.71 / 2.483769, 1e-6, 'SE');
  assert.ok(se > 0 && -0.71 - 1.96 * se < -0.71 + 1.96 * se);
  assert.throws(() => Accuracy.seFromTwoSidedWaldP(0.013, -0.71), RangeError);
});

test('dmetar eggers.test (normal interval for a t statistic): t with k - 2 df', () => {
  const e = Egger.eggerTest(tw.yi.map((y, i) => ({ y, se: tw.sei[i] })));
  assert.equal(e.df, R.egger.df);
  for (const key of ['intercept', 'se', 't', 'p']) near(e[key], R.egger[key], 1e-9, key);
});

for (const ref of R.subgroup) {
  test(`dmetar subgroup function (normal limits with a Hartung-Knapp SE, common tau2 ignored): ${ref.tau} tau2, ${ref.ci}`, () => {
    const studies = tw.yi.map((yi, i) => ({ yi, vi: tw.sei[i] ** 2, group: tw.rob[i] }));
    const got = Subgroups.analyze(studies, { method: 'REML', tau: ref.tau, ci: ref.ci });
    assert.deepEqual(got.groups.map(g => g.name), ['high', 'low']);
    got.groups.forEach((g, i) => {
      near(g.est, ref.est[i], 1e-6, g.name + ' estimate'); near(g.se, ref.se[i], 1e-6, g.name + ' SE');
      near(g.lo, ref.lower[i], 1e-6, g.name + ' lower'); near(g.hi, ref.upper[i], 1e-6, g.name + ' upper');
    });
    near(got.between.Q, ref.Qb, 1e-6, 'Q between');
  });
}

test('dmetar InfluenceAnalysis (Baujat y mixing two estimators): the full and the reduced fits use one estimator', () => {
  const b = Plots.baujat(tw.yi, tw.sei.map(s => s * s), 'REML');
  b.x.forEach((x, i) => near(x, R.reml.baujatX[i], 1e-6, tw.study[i] + ' x'));
  b.y.forEach((y, i) => near(y, R.reml.baujatY[i], 1e-6, tw.study[i] + ' y'));
});

test('dmetar multimodel.inference (REML likelihoods across moderator sets): ML by default, all 16 models as metafor', () => {
  const m = R.multimodel, names = ['reputation', 'quality', 'pubyear', 'continent'];
  const data = { y: m.yi, v: m.sei.map(s => s * s), names, cols: names.map(n => m[n]) };
  const got = Multi.allSubsets(data);
  assert.equal(got.options.method, 'ML');
  assert.equal(got.models.length, 16);
  for (const ref of m.ML) {
    const model = got.models.find(x => x.terms.join('+') === ref.terms.join('+'));
    near(model.AICc, ref.AICc, 1e-6, ref.terms.join('+') || 'intercept only');
    near(model.tau2, ref.tau2, 1e-5, 'tau2 ' + ref.terms.join('+'));
  }
  // The best model differs between the two likelihoods, so the default matters here.
  const best = list => list.reduce((a, b) => (a.AICc < b.AICc ? a : b)).terms.join('+');
  assert.equal(got.models[0].terms.join('+'), best(m.ML));
  assert.notEqual(best(m.ML), best(m.REML));
});

test('dmetar multimodel.inference (models fitted to different study sets): a missing moderator value is refused', () => {
  const m = R.multimodel, quality = m.quality.slice(); quality[4] = NaN;
  assert.throws(() => Multi.allSubsets({ y: m.yi, v: m.sei.map(s => s * s), names: ['reputation', 'quality'], cols: [m.reputation, quality] }),
    /"quality" has a missing or non-numeric value/);
});

test('dmetar multimodel.inference (coefficient table with fewer than five models): two and four models work', () => {
  const m = R.multimodel, y = m.yi, v = m.sei.map(s => s * s);
  for (const names of [['quality'], ['quality', 'pubyear']]) {
    const got = Multi.allSubsets({ y, v, names, cols: names.map(n => m[n]) });
    assert.equal(got.models.length, 2 ** names.length);
    assert.equal(got.full.length, names.length + 1);
    assert.ok(got.full.every(r => [r.est, r.se, r.p].every(Number.isFinite)));
  }
});

test('dmetar mlm.variance.distribution, metaviz viz_tlma_forest: three-level fit with studies out of alphabetical order', () => {
  const t = R.threeLevel;
  const fit = Multilevel.fit(t.study.map((cluster, i) => ({ cluster, y: t.yi[i], v: t.vi[i] })), { method: 'REML', test: 'z' });
  near(fit.estimate, t.est, 1e-5, 'estimate'); near(fit.se, t.se, 1e-5, 'SE');
  near(fit.ciLower, t.lower, 1e-5, 'lower'); near(fit.ciUpper, t.upper, 1e-5, 'upper');
  near(fit.sigma2Between, t.sigma2[0], 1e-5, 'between'); near(fit.sigma2Within, t.sigma2[1], 1e-5, 'within');
  near(100 * fit.I2.between, t.I2[0], 1e-3, 'I2 level 3'); near(100 * fit.I2.within, t.I2[1], 1e-3, 'I2 level 2');
});
