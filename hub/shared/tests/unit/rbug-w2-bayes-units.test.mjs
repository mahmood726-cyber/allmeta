// R-package bug bench, wave 2. Bug classes: a result that changes with the unit of the outcome (metafor audit rows
// M01-M03, M11; netmeta register rows 1, 2) and with the order of the rows (netmeta rows 11, 12), on the Bayesian engines.
// A Bayesian answer is unit-free only when the prior is rescaled with the data, so every prior scale is multiplied by
// the same c as the effects and standard errors. Engines:
//   shared/prior-sensitivity.js (bma-tau-priors panel, bayesian pages' sliders)   shared/bma-tau.js (bma-tau-priors)
//   shared/robma.js (robma)   shared/reverse-bayes.js (reverse-bayes)   bayesian-ma/bayes-full.js (bayesian-ma)
//   shared/benefit-risk-v1.js (benefit-risk; unit of one criterion)
// Data: BCG vaccine log risk ratios (metafor dat.bcg), c from 1e-6 to 1e6. The tolerances are what the engines reach;
// the largest differences are printed. Outside this range (c = 1e-9) prior-sensitivity (7.6e-5) and robma (2.9e-5)
// lose digits to absolute tolerances: see the lane report.
// bayesian-mcmc is not here: its fixed N(0, 1000^2) prior for mu and fixed start for tau depend on the unit (open PR #1522).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PS = require('../../../../shared/prior-sensitivity.js');
const BMA = require('../../../../shared/bma-tau.js');
const RB = require('../../../../shared/robma.js');
const RV = require('../../../../shared/reverse-bayes.js');
const BF = require('../../../../bayesian-ma/bayes-full.js');
const BR = require('../../../../shared/benefit-risk-v1.js');

const yi = [-0.889311333920205, -1.58538865720143, -1.34807314829969, -1.44155119002131, -0.217547322211296, -0.786115585818864, -1.62089822359839, 0.0119523335238405, -0.469417648738149, -1.37134480347278, -0.339358828338391, 0.445913400571379, -0.0173139482168798];
const vi = [0.325584765003961, 0.194581121398144, 0.415367965367965, 0.0200100319022476, 0.0512101721696309, 0.00690561845590876, 0.223017247572315, 0.00396157929781773, 0.056434210463249, 0.0730247936130289, 0.0124122139715597, 0.532505845200153, 0.0714046596839863];
const se = vi.map(Math.sqrt);
const SCALES = [1e-6, 1e-4, 1e-3, 1e-2, 1e2, 1e3, 1e5, 1e6];
const PERM = [7, 2, 11, 0, 5, 9, 1, 12, 4, 3, 10, 6, 8];
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const stats = {};
// f(c, order) returns { name: value in natural units }; every value must equal the c = 1 value
function check(name, f, tol, tolOrder = 1e-9) {
  const base = f(1, null);
  let worst = 0;
  for (const c of SCALES) {
    const r = f(c, null);
    for (const k of Object.keys(base)) {
      const d = base[k] === 0 && r[k] === 0 ? 0 : rel(r[k], base[k]);
      if (!(d <= worst)) worst = d;
      assert.ok(d < tol, `${name}, ${k} at scale ${c}: ${r[k]} vs ${base[k]} (relative ${d})`);
    }
  }
  const p = f(1, PERM);
  let worstP = 0;
  for (const k of Object.keys(base)) { const d = base[k] === 0 && p[k] === 0 ? 0 : rel(p[k], base[k]); if (!(d <= worstP)) worstP = d; assert.ok(d < tolOrder, `${name}, ${k} after reordering the rows: ${p[k]} vs ${base[k]}`); }
  stats[name] = { unit: worst, order: worstP };
}
const data = (c, order) => { const ix = order || yi.map((_, i) => i); return { y: ix.map(i => yi[i] * c), v: ix.map(i => vi[i] * c * c), s: ix.map(i => se[i] * c) }; };

for (const family of ['halfCauchy', 'halfNormal', 'uniform']) for (const mu of [null, { m0: 0, sd: 2 }]) {
  test(`prior-sensitivity (${family}, ${mu ? 'normal' : 'flat'} prior for mu): unit-free and order-free`, () => {
    check(`prior-sensitivity ${family} ${mu ? 'normal mu' : 'flat mu'}`, (c, o) => {
      const d = data(c, o), f = PS.fit(d.y, d.v, { family, scale: 0.5 * c, mu: mu ? { m0: mu.m0 * c, sd: mu.sd * c } : null });
      assert.ok(f.ok, f.error);
      return { mean: f.mean / c, sd: f.sd / c, lo: f.lo / c, hi: f.hi / c, tauMean: f.tauMean / c };
    }, 5e-7);
  });
}

test('prior-sensitivity: the tipping scales (where the interval starts to exclude 0) are unit-free', () => {
  check('prior-sensitivity tipping', (c, o) => {
    const d = data(c, o), t = PS.tipping(d.y.slice(0, 4), d.v.slice(0, 4), { family: 'halfNormal' });
    const out = { n: t.points.length, small: t.excludesAtSmallest ? 1 : 0, large: t.excludesAtLargest ? 1 : 0 };
    t.points.forEach((p, i) => { out['scale' + i] = p.scale / c; });
    return out;
  }, 1e-5, Infinity);   // first four studies only: another order is another data set
});

test('bma-tau (model averaging over tau priors): estimate, interval and model weights are unit-free and order-free', () => {
  check('bma-tau', (c, o) => {
    const d = data(c, o);
    const f = BMA.fit(d.y, d.v, [{ name: 'hn', prior: BMA.halfNormal(0.5 * c) }, { name: 'hc', prior: BMA.halfCauchy(1 * c) }, { name: 'u', prior: BMA.uniform(5 * c) }]);
    assert.ok(f.ok);
    const out = { mu: f.muHat / c, se: f.sePost / c, lo: f.ci_lo / c, hi: f.ci_hi / c };
    f.perModel.forEach((m, i) => { out['w' + i] = m.weight; out['mu' + i] = m.muHat / c; out['tau2mode' + i] = m.tau2_mode / (c * c); });
    return out;
  }, 1e-11);
});

test('robma (effect by heterogeneity): Bayes factors, posterior probabilities and averaged estimates are unit-free and order-free', () => {
  check('robma', (c, o) => {
    const d = data(c, o), f = RB.analysis(d.y, d.s, { muSD: 1 * c, tauSD: 0.5 * c }), out = {};
    for (const k of Object.keys(f)) if (typeof f[k] === 'number' && Number.isFinite(f[k])) out[k] = /^(mu|tau)/.test(k) ? f[k] / c : f[k];
    assert.ok('bfEffect' in out && 'muMA' in out, 'expected fields');
    return out;
  }, 1e-6);
});

test('reverse-bayes: every dimensionless output is identical in any unit; estimates scale with the unit', () => {
  const base = RV.analyze(-0.7145, 0.1798, {});
  assert.ok(!base.error);
  let worst = 0;
  for (const c of SCALES) {
    const r = RV.analyze(-0.7145 * c, 0.1798 * c, {});
    for (const k of Object.keys(base)) {
      if (typeof base[k] !== 'number' || !Number.isFinite(base[k])) continue;
      const d = Math.min(rel(r[k], base[k]), rel(r[k] / c, base[k]), rel(r[k] / (c * c), base[k]));
      if (d > worst) worst = d;
      assert.ok(d < 1e-12, `${k} at scale ${c}: ${r[k]} vs ${base[k]}`);
    }
  }
  stats['reverse-bayes'] = { unit: worst };
});

const PRIORS = [{ type: 'halfnormal', scale: 0.5 }, { type: 'halfcauchy', scale: 0.5 }, { type: 'halft', scale: 0.5, df: 4 }, { type: 'uniform', upper: 4 },
  { type: 'exponential', rate: 2 }, { type: 'lognormal', meanlog: -1, sdlog: 1 }, { type: 'jeffreys' }, { type: 'dumouchel' }];
for (const pr of PRIORS) {
  test(`bayesian-ma full Bayes (${pr.type} prior for tau): posterior summaries are unit-free and order-free`, () => {
    check(`bayes-full ${pr.type}`, (c, o) => {
      const p = { ...pr };
      if (p.scale) p.scale *= c; if (p.upper) p.upper *= c; if (p.rate) p.rate /= c; if (p.meanlog != null) p.meanlog += Math.log(c);
      const d = data(c, o), f = BF.fit(d.y.map((y, i) => ({ est: y, se: d.s[i], label: 'S' + i })), { tauPrior: p }), out = {};
      for (const part of ['mu', 'tau', 'pred']) for (const k of ['mean', 'median', 'sd', 'lower', 'upper', 'mode']) {
        const v = f[part] && f[part][k];
        if (typeof v === 'number' && Number.isFinite(v)) out[part + '.' + k] = v / c;
      }
      assert.ok(Object.keys(out).length >= 12, 'summaries present: ' + Object.keys(out).join(' '));
      return out;
    }, 2e-7, 2e-7);   // modes come from a golden-section search (about 1e-8)
  });
}

test('benefit-risk: changing the unit of one criterion (means, SEs and entered endpoints) changes nothing', () => {
  const make = (c, endpoints) => ({
    seed: 2026, iterations: 4000,
    criteria: [Object.assign({ id: 'wt', type: 'benefit', weight: 3 }, endpoints ? { worst: 0 * c, best: 20 * c } : {}), { id: 'gi', type: 'harm', weight: 2 }, { id: 'dc', type: 'harm', weight: 1 }],
    treatments: [['A', 14.9, 0.6, 0.44, 0.03, 0.07, 0.012], ['B', 17.8, 0.7, 0.33, 0.03, 0.062, 0.011], ['C', 8.0, 0.5, 0.40, 0.04, 0.064, 0.013], ['P', 2.4, 0.4, 0.17, 0.02, 0.031, 0.008]]
      .map(t => ({ id: t[0], name: t[0], perf: { wt: { mean: t[1] * c, se: t[2] * c }, gi: { mean: t[3], se: t[4] }, dc: { mean: t[5], se: t[6] } } })),
  });
  let worst = 0;
  for (const endpoints of [false, true]) {
    const base = BR.analyze(make(1, endpoints));
    assert.ok(base.ok, base.error);
    for (const c of [1e-6, 1e-3, 1e3, 1e6]) {
      const r = BR.analyze(make(c, endpoints));
      assert.ok(r.ok, r.error);
      base.deterministic.forEach((d, i) => { const x = Math.abs(r.deterministic[i].value - d.value); worst = Math.max(worst, x); assert.equal(r.deterministic[i].id, d.id); assert.ok(x < 1e-9, `value of ${d.id} at ${c}`); });
      base.smaa.forEach((s, i) => { const x = Math.abs(r.smaa[i].pBest - s.pBest); worst = Math.max(worst, x); assert.equal(r.smaa[i].id, s.id); assert.ok(x < 2e-3, `P(best) of ${s.id} at ${c}: ${r.smaa[i].pBest} vs ${s.pBest}`); });
      assert.ok(Math.abs(r.evpi - base.evpi) < 2e-4, `EVPI at ${c}`);
    }
  }
  stats['benefit-risk'] = { unit: worst };
});

test('Bayesian engines: largest relative differences (printed for the record)', () => {
  console.log('rbug-w2-bayes-units:', JSON.stringify(stats));
});
