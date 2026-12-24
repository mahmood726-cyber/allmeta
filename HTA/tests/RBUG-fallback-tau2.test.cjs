'use strict';
// The between-study variance estimators that HTA keeps for the case where the shared core
// (shared/ma-core.js) is not loaded must be the estimators they are named after, and must not depend on
// the unit of the outcome.
//   node --test HTA/tests/RBUG-fallback-tau2.test.cjs
// Covered:
//   frontierMeta.js  EditorialStandards._pauleMandel, _remlTau2, _mlTau2, _empiricalBayesTau2,
//                    _sidikJonkmanTau2, _hunterSchmidtTau2  (used by tau2Estimators only without the core)
//   performanceEngine.js  FallbackExecutor.execute('reml'), PerformanceEngine._metaAnalysisLocal(.., 'reml')
// Reference: shared/ma-core.js, which is pinned against metafor 4.8-0 elsewhere in this repository.
// Bug class: metafor register rows M01 and M02 (tau^2 estimators with absolute stopping constants or the
// wrong estimating equation; Paule-Mandel must solve Q(tau^2) = k - 1).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const core = require(path.join(__dirname, '..', '..', 'shared', 'ma-core.js'));
const { EditorialStandards } = require(path.join(__dirname, '..', 'src', 'engine', 'frontierMeta.js'));
const P = require(path.join(__dirname, '..', 'src', 'engine', 'performanceEngine.js'));

const SETS = {
  // BCG vaccine trials, log risk ratios (metafor dat.bcg)
  bcg: {
    yi: [-0.8893113339202054, -1.5853886572014306, -1.3480731482996933, -1.4415511900213054, -0.21754732221129558, -0.786115585818864, -1.6208982235983918, 0.011952333523840508, -0.4694176487381494, -1.3713448034727844, -0.3393588283383906, 0.44591340057137874, -0.017313948216879815],
    vi: [0.32558476500396133, 0.19458112139814385, 0.4153679653679654, 0.020010031902247573, 0.05121017216963086, 0.0069056184559087574, 0.22301724757231517, 0.0039615792978177295, 0.056434210463248966, 0.07302479361302891, 0.01241221397155972, 0.5325058452001528, 0.0714046596839863]
  },
  // proportions near 0.02: tau^2 is of the order 1e-4, below any absolute tolerance of 1e-8 once squared units shrink
  prop: {
    yi: [0.012, 0.031, 0.022, 0.009, 0.041, 0.018, 0.027, 0.015],
    vi: [0.0000118, 0.0000300, 0.0000215, 0.0000089, 0.0000393, 0.0000177, 0.0000263, 0.0000148]
  },
  k3: { yi: [0.1, 0.9, 0.35], vi: [0.04, 0.09, 0.02] }
};
const SCALES = [1e-6, 1e-3, 1, 1e3, 1e5];
const es = new EditorialStandards();
const HELPERS = [
  ['_pauleMandel', core.tau2PM], ['_remlTau2', core.tau2REML], ['_mlTau2', core.tau2ML],
  ['_empiricalBayesTau2', core.tau2PM], ['_sidikJonkmanTau2', core.tau2SJ], ['_hunterSchmidtTau2', core.tau2HS]
];
const close = (a, b, tol) => (b === 0 ? Math.abs(a) <= 1e-12 : Math.abs(a - b) <= tol * Math.abs(b));

for (const [name, ref] of HELPERS) {
  test('frontierMeta ' + name + ' equals the shared core and scales with the data', () => {
    for (const [set, d] of Object.entries(SETS)) {
      const want = ref(d.yi, d.vi);
      for (const c of SCALES) {
        const got = es[name](d.yi.map(y => y * c), d.vi.map(v => v * c * c)).estimate / (c * c);
        assert.ok(close(got, want, 1e-6), name + ' ' + set + ' scale ' + c + ': got ' + got + ' (per unit), shared core ' + want);
      }
    }
  });
}

test('frontierMeta _pauleMandel solves Q(tau2) = k - 1', () => {
  for (const [set, d] of Object.entries(SETS)) {
    const t2 = es._pauleMandel(d.yi, d.vi).estimate;
    if (t2 === 0) continue;
    const w = d.vi.map(v => 1 / (v + t2)), sw = w.reduce((a, b) => a + b, 0);
    const mu = d.yi.reduce((s, y, i) => s + w[i] * y, 0) / sw;
    const Q = d.yi.reduce((s, y, i) => s + w[i] * (y - mu) ** 2, 0);
    assert.ok(Math.abs(Q - (d.yi.length - 1)) < 1e-6, set + ': Q(tau2) = ' + Q + ', k - 1 = ' + (d.yi.length - 1));
  }
});

const engine = Object.create(P.PerformanceEngine.prototype);
const PATHS = [
  ['FallbackExecutor.execute("reml")', (y, v) => P.FallbackExecutor.execute('reml', { effects: y, variances: v })],
  ['PerformanceEngine._metaAnalysisLocal(.., "reml")', (y, v) => engine._metaAnalysisLocal(y, v, 'reml')]
];
for (const [name, fn] of PATHS) {
  test('performanceEngine ' + name + ' gives the REML estimate at every scale', () => {
    for (const [set, d] of Object.entries(SETS)) {
      const want = core.tau2REML(d.yi, d.vi);
      const w = d.vi.map(v => 1 / (v + want)), sw = w.reduce((a, b) => a + b, 0);
      const mu = d.yi.reduce((s, y, i) => s + w[i] * y, 0) / sw;
      for (const c of SCALES) {
        const r = fn(d.yi.map(y => y * c), d.vi.map(v => v * c * c));
        assert.ok(close(r.tau2 / (c * c), want, 1e-6), name + ' ' + set + ' scale ' + c + ': tau2 ' + (r.tau2 / (c * c)) + ' (per unit), shared core ' + want);
        assert.ok(close(r.effect / c, mu, 1e-6), name + ' ' + set + ' scale ' + c + ': effect ' + (r.effect / c) + ', expected ' + mu);
      }
    }
  });
}
