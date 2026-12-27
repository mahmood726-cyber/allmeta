// Regression pins for faults found in R packages that this project uses as references or that cover the same methods:
// epiR 3.0.3, metamisc 0.4.0, fragility 2.0, exactmeta 1.0-2, hetmeta 0.1.0, poth 0.3-0, metarep 1.2.1, nmarank 0.3-0.1.
// Each test gives an Ahmadmeta engine an input on which the package goes wrong and checks the engine against an
// independent value: metafor / meta output (fixtures/rbug-refpkg-reference.R -> .json) or a formula written here.
// The package's own wrong value is recorded beside it, so the test also shows that the input is in the fault regime.
// A pass means only that the engine does not show these specific faults on the tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const load = p => require(path.join(root, p));
const Core = load('shared/ma-core.js');
globalThis.AlmMaCore = Core;
load('shared/stats-qt.js');
globalThis.AlmHetCI = load('shared/heterogeneity-ci.js');
globalThis.AlmFragility = load('shared/fragility.js');
load('mh-peto/random-effects.js');
const Rate = load('mh-peto/person-time.js');
const Forest = load('forest-plot/pooling-options.js');
const Tau2CI = load('heterogeneity/tau2-ci-panel.js');
const Pred = load('shared/prediction-model.js');
const FragParity = load('fragility/parity-engine.js');
const Poth = load('shared/poth.js');
const Multi = load('shared/multivariate-outcomes.js');
const Displays = load('nma/displays-panel.js');
const ref = load('hub/shared/tests/fixtures/rbug-refpkg-reference.json');

const Z = 1.959963984540054;
const near = (a, b, tol = 1e-9, msg = '') =>
  assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg} ${a} vs ${b}`);
const far = (a, b, gap, msg) => assert.ok(Math.abs(a - b) > gap, `${msg}: ${a} is too close to the package's faulty ${b}`);

// epiR::epi.dsl takes Q around the log of a weighted mean of odds ratios, or around a pooled risk ratio with
// odds-ratio Mantel-Haenszel weights. [Q, tau2] as epiR prints them:
const EPIR_DSL = [[40.35785, 0.282785], [174.7271, 0.7644713], [171.6451, 0.3868949], [152.3744, 0.3090715]];
ref.dl.forEach((d, i) => {
  test(`DerSimonian-Laird Q and tau2 around the inverse-variance mean, data set ${i + 1} (${d.measure})`, () => {
    const r = Core.pool(d.yi, d.vi, { method: 'DL' });
    near(r.Q, d.Q); near(r.tau2, d.tau2); near(r.mu, d.mu); near(r.ciLo, d.lo); near(r.ciHi, d.hi);
    far(r.Q, EPIR_DSL[i][0], 0.1, 'Q');
  });
});

// epi.dsl / epi.iv / epi.mh misplace a bracket in the Higgins-Thompson SE of log H and do not double it for log H^2.
// BCG odds ratios: epi.iv prints I2 91.36 to 93.74 %.
test('I2 interval: Higgins-Thompson limits as meta::metagen, two engines, four data sets', () => {
  for (const d of ref.dl) {
    const k = d.yi.length, h = Forest._calcH(d.Q, k), i2 = x => (x * x - 1) / (x * x);
    near(i2(h.lo), d.I2ci[0]); near(i2(h.hi), d.I2ci[1]);
    const t = Tau2CI.metaIH(Tau2CI.prep(d.yi.map((y, i) => ({ yi: y, est: y, y, se: Math.sqrt(d.vi[i]), v: d.vi[i], vi: d.vi[i] }))));
    near(t.I2lo, d.I2ci[0]); near(t.I2hi, d.I2ci[1]);
  }
  far(ref.dl[2].I2ci[0], 0.9135572, 0.02, 'lower I2 limit, BCG');
});

test('I2 for two studies with Q below its df is 0, not negative (epiR prints -5.72 %)', () => {
  const h = Forest._calcH(0.946, 2);
  assert.equal(h.H, 1);
});

// exactmeta::meta.RateR: the variance of the log rate ratio uses 1/events in place of the variance of a rate, and one
// pooled rate is not squared: 95% CI 0.0282 to 137.16 on these four trials.
test('Mantel-Haenszel incidence rate ratio interval equals metafor::rma.mh', () => {
  const j = ref.irr;
  const c = Rate.fit(j.x1.map((x, i) => ({ label: 's' + i, e1: x, t1: j.t1[i], e2: j.x2[i], t2: j.t2[i] })), { sm: 'IRR', method: 'MH' }).common;
  near(c.te, j.mu); near(c.lower, j.lo); near(c.upper, j.hi);
  assert.ok(Math.exp(c.upper) < 3.5 && Math.exp(c.lower) > 1.1);
});

// metamisc::ccalc: c from the SD of the linear predictor on the logit scale has logit(c) put where c belongs.
test('logit c-statistic from the SD of the linear predictor: SE from c itself', () => {
  const s = Pred.cstat([{ sdLP: 0.8, N: 1000, O: 100 }], { scale: 'logit' })[0];
  const c = s.c, n = 100, m = 900, star = 1000 / 2 - 1;
  const v = c * (1 - c) * (1 + star * (1 - c) / (2 - c) + star * c / (1 + c)) / (m * n) / (c * (1 - c)) ** 2;
  near(s.se, Math.sqrt(v)); near(s.theta, Math.log(c / (1 - c)));
  far(s.se, 0.1482582, 0.015, 'SE');
});

// metamisc::oecalc returns -Inf / NaN for a study without observed events on the log scale and says nothing.
test('O:E with no observed events is left out of the pooled set, not pooled as a number', () => {
  const r = Pred.valmeta('OE', [{ O: 0, E: 5, N: 100 }, { O: 10, E: 12, N: 100 }, { O: 20, E: 22, N: 300 }, { O: 30, E: 25, N: 300 }], {});
  assert.deepEqual([...r.used], [1, 2, 3]);
  assert.ok(Number.isFinite(r.fit.b) && Number.isFinite(r.fit.se));
});

// metamisc::riley stops when one outcome of one study is missing, although it only warns first.
// Its confidence limits ignore `level` (always 95%), and it prints a wrong SE for rho.
const RILEY = { outcomes: ['a', 'b'], studies: [[.42, .03, .45, .04], [.91, .05, .62, .03], [.10, .02, .28, .05], [.55, .04, null, null],
  [.33, .03, .20, .04], [.75, .06, .80, .05], [.20, .03, .05, .03], [.61, .02, .47, .04]].map((s, i) => ({ label: 's' + i, y: [s[0], s[2]], v: [s[1], s[3]] })) };
test('Riley overall-correlation model: a missing outcome is used, the limits follow the level', () => {
  const r95 = Multi.fitRiley(RILEY), r80 = Multi.fitRiley(RILEY, { level: 0.8 });
  assert.ok(r95.ok && r80.ok);
  assert.deepEqual([r95.outcomes[0].k, r95.outcomes[1].k, r95.N], [8, 7, 15]);
  const o95 = r95.outcomes[0], o80 = r80.outcomes[0];
  near((o95.ci_hi ?? o95.ci_ub) - o95.mu, Z * o95.se, 1e-9);
  near((o80.ci_hi ?? o80.ci_ub) - o80.mu, 1.2815515655446004 * o80.se, 1e-9);
});

// fragility::frag.ma.alpha compares the p-value of the test against OR = 1 with alpha when the user's null is OR = 0.5.
// These trials (OR 0.347, 95% CI 0.221 to 0.545) are not significant against 0.5 (p = 0.113): the package calls them
// significant and gives FI = 1 at every alpha; frag.ma itself gives 7, 5 and 3 (non-significant to significant).
test('fragility against a null other than 1: significance is judged against that null', () => {
  const rows = [20, 25, 30].map((e0, i) => ({ e0, n0: [100, 120, 150][i], e1: [8, 10, 12][i], n1: [100, 120, 150][i] }));
  for (const alpha of [0.01, 0.03, 0.05]) {
    const r = FragParity.calculate(rows, { nullValue: 0.5, alpha });
    assert.equal(r.FI, null); assert.match(r.status, /Initially non-significant/);
    assert.ok(r.pooled.lo < Math.log(0.5) && r.pooled.hi > Math.log(0.5));
  }
  assert.equal(FragParity.calculate(rows, {}).FI, 12);
});

// poth::poth accepts scores with a mean below 0.5 without the warning its check intends (the bracket of abs() closes
// too early) and returns -1.22 for 0.1, 0.2, 0.3.
test('POTH stays in [0, 1] and reports the mean when the scores do not average 0.5', () => {
  const r = Poth.poth([0.1, 0.2, 0.3]);
  assert.ok(r.poth >= 0 && r.poth <= 1); near(r.meanSucra, 0.2);
});

// poth::poth(samples) uses average ranks, so tied draws fall out of the rank table (row sums 0.5, 0.5, 1; POTH 0.594).
test('POTH refuses a rank table whose rows do not sum to 1, and is right when ties are split', () => {
  assert.throws(() => Poth.sucraFromRankProbs([[0.25, 0.25, 0], [0.25, 0.25, 0], [0, 0, 1]]), RangeError);
  near(Poth.poth(Poth.sucraFromRankProbs([[0.5, 0.5, 0], [0.5, 0.5, 0], [0, 0, 1]])).poth, 0.75);
});

// nmarank::condition("biggerCIV", "A", "B", 1) gives 0 when A minus B is 2.05 (SE 0.07), and 1 for B against A.
test('network rank draws keep the direction of a clear difference', () => {
  // effects of B and C against A: B is 2.05 below A, C is 1 below; rank 1 = smallest value
  const P = Displays.mvnRanks([-2.05, -1], [[0.005, 0], [0, 0.01]], 0, 2000, 1);
  assert.deepEqual(P.map(row => row.indexOf(1)), [2, 0, 1]);
});
