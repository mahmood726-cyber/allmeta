// Related-package fault register, lane "sel": publication-bias tests and selection engines under a change of unit.
// Register rows: altmeta 219 (pb.reg and related tests: an absolute 1e-5 cut-off treats small-unit data as constant
// and returns p = 1), altmeta 222 (default model silently switching between random and fixed effects),
// selectMeta 201 (alpha ignored: 0.05 hard-coded), selectMeta 202 (search range in outcome units),
// weightr 191 (p-values misaligned after a row with missing data is dropped).
// Rule checked: multiplying every effect and SE by c must leave every test statistic and p-value unchanged and
// multiply estimates by c (variances by c^2). Small closed-form cases are worked out in the comments.
// Not covered here because sibling PRs deal with them: REML/ML/EB tau^2 in the regression-test and trim-and-fill
// panels (#1563), the SE of shared/selmodel.js (#1614), Copas (#1616, #1625).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
const Egger = require('../../../../shared/egger.js');
globalThis.AlmEgger = Egger;
const Regtest = require('../../../../pubbias-tests/regtest-variants.js');
const Uwls = require('../../../../shared/uwls.js');
const TrimFill = require('../../../../shared/trimfill.js');
const Sens = require('../../../../shared/pubbias-sensitivity.js');
const Registry = require('../../../../shared/registry-pubbias-v1.js');
const Fsn = require('../../../../pubbias-tests/fsn.js');
const Puni = require('../../../../p-curve/puni-star.js');
const Fixed = require('../../../../pubbias-tests/fixed-weights.js');

const Y = [0.8893, 1.5854, 1.3481, 1.4416, 0.2175, 0.7861, 1.6209, -0.0120, 0.4694, 1.3713, 0.3394, -0.4459, 0.0173];
const V = [0.3256, 0.1946, 0.4154, 0.0200, 0.0512, 0.0069, 0.2230, 0.0040, 0.0564, 0.0730, 0.0124, 0.5325, 0.0714];
const SE = V.map(Math.sqrt);
const SCALES = [1e-6, 1e-4, 1e3];
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b), 1e-300), `${what}: ${a} vs ${b}`);
// same(base, scaled, c, {key: power}): scaled[key] = base[key] * c^power
function same(base, scaled, c, spec, what, tol = 1e-8) {
  for (const [key, pw] of Object.entries(spec)) {
    const a = key.split('.').reduce((o, q) => o[q], base), b = key.split('.').reduce((o, q) => o[q], scaled);
    if (typeof a !== 'number') assert.deepEqual(b, a, `${what} ${key} x${c}`);
    else near(b, a * Math.pow(c, pw), tol, `${what} ${key} x${c}`);
  }
}

test('row 219: Egger regression worked by hand, and unchanged by the unit of the effects', () => {
  // y = 0.2, 0.5, 1.0 with SE 0.1, 0.2, 0.4: z = y/se = 2, 2.5, 2.5 on x = 1/se = 10, 5, 2.5.
  // Sxx = 175/6, Sxz = -25/12, slope = -1/14, intercept = 7/3 + (1/14)(35/6) = 11/4.
  // RSS = 1/56 on 1 df; SE(intercept) = sqrt((1/56)(1/3 + (35/6)^2 / (175/6))) = sqrt(3/112); t = 2.75 / sqrt(3/112);
  // two-sided p on 1 df (Cauchy) = 1 - 2 atan(t) / pi.
  const rows = [{ y: 0.2, se: 0.1 }, { y: 0.5, se: 0.2 }, { y: 1.0, se: 0.4 }];
  const e = Egger.eggerTest(rows), t = 2.75 / Math.sqrt(3 / 112);
  near(e.intercept, 2.75, 1e-12, 'intercept'); near(e.se, Math.sqrt(3 / 112), 1e-12, 'se'); assert.equal(e.df, 1);
  near(e.p, 1 - 2 * Math.atan(t) / Math.PI, 1e-10, 'p');
  for (const c of SCALES) {
    const s = Egger.eggerTest(rows.map((r) => ({ y: r.y * c, se: r.se * c })));
    same(e, s, c, { intercept: 0, se: 0, t: 0, p: 0 }, 'Egger k=3');
    const b = Egger.eggerTest(Y.map((y, i) => ({ y, se: SE[i] }))), q = Egger.eggerTest(Y.map((y, i) => ({ y: y * c, se: SE[i] * c })));
    same(b, q, c, { intercept: 0, se: 0, t: 0, p: 0 }, 'Egger BCG');
    assert.ok(q.p < 0.99, 'not the p = 1 of a predictor treated as constant');
  }
});

test('row 219: regression, rank, fail-safe N, UWLS and trim-and-fill results do not depend on the unit', () => {
  const b = {
    lm: Regtest.regtest(Y, V, { model: 'lm', predictor: 'sei' }), lmv: Regtest.regtest(Y, V, { model: 'lm', predictor: 'vi' }),
    dl: Regtest.regtest(Y, V, { model: 'rma', predictor: 'sei', method: 'DL' }), pm: Regtest.regtest(Y, V, { model: 'rma', predictor: 'sei', method: 'PM' }),
    rank: Regtest.ranktest(Y, V, {}), uwls: Uwls.uwls(Y, V, {}), tf: TrimFill.trimAndFill(Y, V, { method: 'DL' }),
    ros: Fsn.fsn(Y, V, { type: 'Rosenthal' }), orw: Fsn.fsn(Y, V, { type: 'Orwin' }), rsb: Fsn.fsn(Y, V, { type: 'Rosenberg' }),
  };
  // PET (lm on SE) is the Egger test: slope t and p equal the Egger intercept's
  const eg = Egger.eggerTest(Y.map((y, i) => ({ y, se: SE[i] })));
  near(b.lm.zval, eg.t, 1e-10, 'PET slope t = Egger t'); near(b.lm.pval, eg.p, 1e-9, 'PET slope p = Egger p');
  for (const c of SCALES) {
    const y = Y.map((x) => x * c), v = V.map((x) => x * c * c);
    same(b.lm, Regtest.regtest(y, v, { model: 'lm', predictor: 'sei' }), c, { zval: 0, pval: 0, est: 1, 'beta.1': 0, 'se.0': 1 }, 'regtest lm sei');
    same(b.lmv, Regtest.regtest(y, v, { model: 'lm', predictor: 'vi' }), c, { zval: 0, pval: 0, est: 1, 'beta.1': -1 }, 'regtest lm vi');
    same(b.dl, Regtest.regtest(y, v, { model: 'rma', predictor: 'sei', method: 'DL' }), c, { zval: 0, pval: 0, est: 1, tau2: 2 }, 'regtest rma DL');
    same(b.pm, Regtest.regtest(y, v, { model: 'rma', predictor: 'sei', method: 'PM' }), c, { zval: 0, pval: 0, est: 1, tau2: 2 }, 'regtest rma PM', 1e-6);
    same(b.rank, Regtest.ranktest(y, v, {}), c, { tau: 0, pval: 0, S: 0 }, 'ranktest');
    same(b.uwls, Uwls.uwls(y, v, {}), c, { mu: 1, se: 1, phi: 0, Q: 0 }, 'UWLS');
    same(b.tf, TrimFill.trimAndFill(y, v, { method: 'DL' }), c, { k0: 0, side: 0, mu: 1, se: 1, tau2: 2 }, 'trim and fill');
    same(b.ros, Fsn.fsn(y, v, { type: 'Rosenthal' }), c, { fsnum: 0, pval: 0 }, 'fsn Rosenthal');
    same(b.orw, Fsn.fsn(y, v, { type: 'Orwin' }), c, { fsnum: 0, est: 1 }, 'fsn Orwin');
    same(b.rsb, Fsn.fsn(y, v, { type: 'Rosenberg' }), c, { fsnum: 0, est: 1 }, 'fsn Rosenberg');
  }
});

test('rows 202, 219: selection and sensitivity engines scale exactly (PublicationBias port, p-uniform*, registry check)', () => {
  const b = {
    fixed: Sens.meta({ yi: Y, vi: V, selectionRatio: 4, modelType: 'fixed', returnWorstMeta: true }),
    robust: Sens.meta({ yi: Y, vi: V, selectionRatio: 4, modelType: 'robust' }),
    sval: Sens.svalue({ yi: Y, vi: V, q: 0, modelType: 'fixed' }),
    puni: Puni.fit(Y, V, { side: 'right' }),
    reg: Registry.assess({ published: Y.map((y, i) => ({ est: y, se: SE[i] })), ghosts: [{ est: -0.2, se: 0.05 }] }),
  };
  // 8 of the 13 studies have z > 1.96 (see relpkg-sel-selection-steps): the affirmative ones
  assert.equal(b.fixed.kAffirmative, 8); assert.equal(b.puni.ksig, 8);
  for (const c of SCALES) {
    const y = Y.map((x) => x * c), v = V.map((x) => x * c * c), se = SE.map((x) => x * c);
    same(b.fixed, Sens.meta({ yi: y, vi: v, selectionRatio: 4, modelType: 'fixed', returnWorstMeta: true }), c,
      { 'stats.estimate': 1, 'stats.se': 1, 'stats.pValue': 0, kAffirmative: 0, 'worst.estimate': 1, 'worst.pValue': 0 }, 'pubbias_meta fixed');
    same(b.robust, Sens.meta({ yi: y, vi: v, selectionRatio: 4, modelType: 'robust' }), c, { 'stats.estimate': 1, 'stats.se': 1, 'stats.pValue': 0, 'stats.df': 0, tau2Naive: 2 }, 'pubbias_meta robust', 1e-7);
    const sv = Sens.svalue({ yi: y, vi: v, q: 0, modelType: 'fixed' });
    assert.deepEqual(Object.keys(sv).sort(), Object.keys(b.sval).sort());
    same(b.sval, sv, c, { 'uncorrected.estimate': 1, 'uncorrected.pValue': 0 }, 'pubbias_svalue');
    same(b.puni, Puni.fit(y, v, { side: 'right' }), c, { est: 1, lower: 1, upper: 1, tau2: 2, L0: 0, p0: 0, Lhet: 0, pHet: 0, ksig: 0 }, 'p-uniform*', 1e-6);
    const r = Registry.assess({ published: y.map((x, i) => ({ est: x, se: se[i] })), ghosts: [{ est: -0.2 * c, se: 0.05 * c }] });
    same(b.reg, r, c, { 'published.mu': 1, 'published.i2': 0, 'complete.mu': 1, measuredShift: 1, meaningfulShift: 0, 'egger.p': 0, classification: 0 }, 'registry check', 1e-7);
  }
});

test('row 201: the significance level chosen by the user reaches the calculation', () => {
  // one-sided z values (see relpkg-sel-selection-steps): 8 studies exceed 1.96; a ninth (z = 1.56) exceeds
  // 1.2816, the two-sided 0.20 level
  const a = Sens.meta({ yi: Y, vi: V, selectionRatio: 4, modelType: 'fixed', alphaSelect: 0.05 });
  const b = Sens.meta({ yi: Y, vi: V, selectionRatio: 4, modelType: 'fixed', alphaSelect: 0.20 });
  assert.equal(a.kAffirmative, 8); assert.equal(b.kAffirmative, 9);
  assert.ok(Math.abs(a.stats.estimate - b.stats.estimate) > 1e-3);
  const p5 = Puni.fit(Y, V, { side: 'right', alpha: 0.05 }), p20 = Puni.fit(Y, V, { side: 'right', alpha: 0.20 });
  assert.equal(p5.ksig, 8); assert.equal(p20.ksig, 9);
  assert.ok(Math.abs(p5.est - p20.est) > 1e-3);
  // a level typed as 95 instead of 0.95 is refused, not read as something else
  assert.throws(() => Fixed.fit(Y, V, { steps: [0.025, 1], delta: [1, 0.5], level: 95 }), /between 0 and 1/);
  assert.throws(() => Puni.fit(Y, V, { side: 'right', level: 95 }), /between 0 and 1/);
});

test('row 191: p-values are computed from the rows that are analysed; a row with a missing value is refused, not shifted', () => {
  // the selection engines take no p-values from the user: each study's p-value comes from its own effect and SE
  const r = Fixed.fit(Y, V, { steps: [0.025, 1], delta: [1, 0.5] });
  r.pvalues.forEach((p, i) => near(p, globalThis.AlmTail.pnormUpper(Y[i] / SE[i]), 1e-12, 'p of study ' + (i + 1)));
  const y = Y.slice(); y[3] = NaN;
  assert.throws(() => Fixed.fit(y, V, { steps: [0.025, 1], delta: [1, 0.5] }), /Study 4 needs a finite effect/);
  const P = require('../../../../pubbias-tests/selmodel-panel.js');
  assert.throws(() => P.fit(y, V, { type: 'stepfun', steps: [0.025] }), /finite number/);
  // dropping study 4 from both lists gives the p-values of the remaining 12 studies, in their order
  const keep = (a) => a.filter((_, i) => i !== 3), r12 = Fixed.fit(keep(Y), keep(V), { steps: [0.025, 1], delta: [1, 0.5] });
  assert.deepEqual(r12.pvalues, keep(r.pvalues));
  // p-curve takes p-values from the user: an upload with an unreadable row is refused as a whole
  const pc = read('p-curve/index.html');
  assert.match(pc, /p is missing or not a number/); assert.match(pc, /Upload refused, nothing was computed/);
});

test('row 222: the model is the one the caller names; heterogeneity does not switch it', () => {
  // homogeneous data (Q below its df) and heterogeneous data: regtest keeps model "rma" with REML, and the
  // registry check keeps Paule-Mandel random effects (tau2 = 0 is still that model)
  const yh = [0.50, 0.52, 0.49, 0.51, 0.50], vh = [0.01, 0.04, 0.09, 0.0225, 0.02];
  for (const [y, v] of [[yh, vh], [Y, V]]) {
    const r = Regtest.regtest(y, v, {});
    assert.equal(r.model, 'rma'); assert.equal(r.method, 'REML'); assert.equal(r.test, 'z');
  }
  assert.equal(Regtest.regtest(yh, vh, {}).tau2, 0);
  const ctx = vm.createContext({ console, Math, Number, Array, Object, JSON, Error }); ctx.globalThis = ctx;
  for (const f of ['shared/ma-core.js', 'shared/trimfill.js', 'limit-ma/plus-opt.js', 'limit-ma/plus-selmodel.js', 'limit-ma/plus.js']) vm.runInContext(read(f), ctx, { filename: f });
  const hom = ctx.AlmLimitPlus.compute({ te: yh, se: vh.map(Math.sqrt) }, null);
  assert.equal(hom.RE.status, 'ok'); assert.equal(hom.RE.values.tau2, 0);
  // inverse-variance mean of the homogeneous set by hand: sum(y/v) / sum(1/v)
  let sw = 0, swy = 0; yh.forEach((y, i) => { sw += 1 / vh[i]; swy += y / vh[i]; });
  near(hom.RE.values.mu, swy / sw, 1e-12, 'pooled mean'); near(hom.RE.values.se, Math.sqrt(1 / sw), 1e-12, 'pooled SE');
});
