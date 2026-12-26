// HTA Pro advancedStatistics.js (MetaRegression, MultiStateMarkov), livingHTA.js and gradeAutomation.js against R
// (hta-advstats-r-validation.R -> .json: metafor rma, exact Markov occupancy, closed forms with qnorm).
// None of these classes is used by a panel of the page today; the page only loads the files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture, relDiff } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');   // the page loads it before the engines
const { MetaRegression, MultiStateMarkov, LivingHTAEngine, GRADEAutomationEngine } = loadHTA(
  [...CORE, 'engine/evppi.js', 'engine/advancedStatistics.js', 'engine/livingHTA.js', 'engine/gradeAutomation.js'],
  ['MetaRegression', 'MultiStateMarkov', 'LivingHTAEngine', 'GRADEAutomationEngine'], { AlmTail });
const fx = readFixture('hta-advstats-r-validation.json');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: page ${a} R ${b} (diff ${Math.abs(a - b)}, tol ${tol})`);
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

for (const method of ['REML', 'DL', 'ML']) {
  test(`MetaRegression ${method} equals metafor rma (45 datasets, 0 to 2 covariates, three units)`, () => {
    assert.equal(fx.metaRegression.length, 45);
    for (const c of fx.metaRegression) {
      const R = c[method], id = `${c.id} ${method}`;
      const r = new MetaRegression({ method }).fit(c.yi, c.vi, c.p > 0 ? c.X : c.yi.map(() => []));
      near(r.tau2, R.tau2, 1e-8 * (R.tau2 + mean(c.vi)), `${id} tau2`);
      R.beta.forEach((b, j) => {
        near(r.coefficients[j], b, 1e-7 * R.se[j], `${id} beta${j}`);
        assert.ok(relDiff(r.se[j], R.se[j]) <= 1e-7, `${id} se${j}: page ${r.se[j]} R ${R.se[j]}`);
      });
      if (c.p > 0) {
        assert.ok(relDiff(r.QE, R.QE) <= 1e-9, `${id} QE: page ${r.QE} R ${R.QE}`);
        near(r.QM, R.QM, 1e-6 * (1 + R.QM), `${id} QM`);
        near(r.pQM, R.pQM, 1e-6, `${id} pQM`);
      }
    }
  });
}

test('MetaRegression default method is REML', () => {
  const c = fx.metaRegression[0];
  near(new MetaRegression().fit(c.yi, c.vi, c.X).tau2, c.REML.tau2, 1e-8 * (c.REML.tau2 + mean(c.vi)), 'tau2');
});

test('LivingHTAEngine pooled analysis equals metafor rma(method = "DL")', () => {
  const eng = new LivingHTAEngine();
  assert.equal(fx.pooled.length, 30);
  for (const c of fx.pooled) {
    const r = eng._runPooledAnalysis(c.yi.map((y, i) => ({ yi: y, vi: c.vi[i] })));
    near(r.mu, c.mu, 1e-11, `${c.id} mu`); near(r.se, c.se, 1e-12, `${c.id} se`);
    near(r.tau2, c.tau2, 1e-12, `${c.id} tau2`); near(r.I2, c.I2, 1e-9, `${c.id} I2`); near(r.Q, c.Q, 1e-9, `${c.id} Q`);
  }
});

test('MultiStateMarkov state occupancy matches the exact Markov chain within simulation error', () => {
  const n = 20000;
  for (const c of fx.multiState) {
    const [p1, p2, p3] = c.p;
    const m = new MultiStateMarkov({ timeStep: 1, maxTime: 20 }).defineModel(
      [{ id: 'H' }, { id: 'S' }, { id: 'D' }],
      [{ from: 'H', to: 'S', probability: p1 }, { from: 'H', to: 'D', probability: p2 }, { from: 'S', to: 'D', probability: p3 }]);
    const r = m.simulate('H', { nPatients: n, seed: 12345 });
    for (const s of ['H', 'S', 'D']) for (let t = 0; t <= 20; t++) {
      const e = c[s][t];
      near(r.stateOccupancy[s][t], e, 4.5 * Math.sqrt(e * (1 - e) / n) + 1e-9, `p=${c.p} state ${s} t=${t}`);
    }
  }
});

test('normal quantile of LivingHTAEngine and GRADEAutomationEngine equals qnorm', () => {
  const living = new LivingHTAEngine(), grade = new GRADEAutomationEngine();
  fx.p.forEach((p, i) => {
    const q = fx.qnorm[i], tol = 1e-12 * (1 + Math.abs(q));
    near(living._normalQuantile(p), q, tol, `living qnorm(${p})`);
    near(grade._normalQuantile(p), q, tol, `grade qnorm(${p})`);
  });
});

test('GRADE optimal information size equals the closed form evaluated in R', () => {
  const grade = new GRADEAutomationEngine(), o = fx.ois;
  assert.equal(o.total.length, 100);
  o.total.forEach((total, i) => {
    if (Math.abs(o.raw[i] - Math.round(o.raw[i])) < 1e-6) return;          // rounding edge
    assert.equal(grade.optimalInformationSize({ controlRate: o.pC[i] }, o.rrr[i], o.alpha[i], o.power[i]), total,
      `pC ${o.pC[i]} RRR ${o.rrr[i]} alpha ${o.alpha[i]} power ${o.power[i]}`);
  });
});
