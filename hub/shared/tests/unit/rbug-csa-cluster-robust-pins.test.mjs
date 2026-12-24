// Pins for the clubSandwich 0.7.1 defect classes that these engines do not show on the tested inputs
// (lane D "csa" of the clubSandwich / medians / pimeta / metaplus audit, 24 Dec 2026). Tests only.
//
// clubSandwich 0.7.1 (R/matrix-functions.R, matrix_power(x, p, tol = -12)) sets every eigenvalue at or below the
// FIXED value 1e-12 to 0. Consequences reproduced in R (clubSandwich 0.7.1 and robumeta 2.1 sources in webR,
// R 4.5.1, metafor 4.8-0; scripts and outputs in csmed-evidence/csa/csa_ref1_webr.*, csa_ref2_webr.*):
//   1. CR2 on metafor::rma.mv depends on the units of the effect sizes. dat.assink2016, CHE working model
//      (vcalc rho 0.6, ~ 1 | study/esid), variance components fixed at the rescaled values:
//        x 1 .. x 1e6: SE/s 0.0969720180337, df 14.5333375844;  x 0.001: SE/s 0.0881136874784, df 3.73386915894;
//        x 1e-4 and x 1e-6: SE exactly 0, df NaN;  x 3e7 and x 1e8: SE/s 0.0933721036339, df 14.6577031961 (= its CR0).
//      Three-level model with diagonal V (~ 1 | study/esid): x 1: SE/s 0.118649606337, df 15.4476153974;
//        x 0.001: 0.111933444654, df 9.54412152975;  x 1e-4: 0;  x 3e7: 0.114772259622, df 15.4952340178.
//   2. Wald_test(test = "HTZ") on robumeta::robu (corrdat, effectsize ~ males + binge, H0: both slopes 0):
//        x 1: F 0.809749134355, df 19.0416134023, p 0.459714243017;  outcome x 0.01: F 0.839657878007, df 66.5523941123;
//        outcome x 0.001 or smaller: NaN;  predictor "males" x 1e4: F 0.839664996141, df 66.5905281963.
//   3. robumeta::robu refuses a predictor in very large units or far from zero ("system is computationally
//      singular"): males x 1e6, or males/10 + 1e5. That is loud; the page refuses the same designs in words.
// The engines below use relative (unit-free) rules. These tests pin that; they say nothing beyond the inputs used.
// Outcome-unit pins of CORR, HIER, CHE and the three-level extras from x1e-8 to x1e6 are in #1695
// (rbug-robu-*.test.mjs); this file adds the clubSandwich-specific regimes, predictor units, row order and
// few-cluster cases, the HTA engine, and (when the file is present, open PR #883) the joint HTZ test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { loadHTA, CORE } from './_hta_load.mjs';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
require('../../../../shared/stats-qt.js');
const eigen = require('../../../../shared/rve-eigen.js');
const RVE = require('../../../../shared/rve.js');
const CHE = require('../../../../multilevel-ma/che-engine.js');
const plusCtx = vm.createContext({});
vm.runInContext(readFileSync(new URL('multilevel-ma/plus-engine.js', root), 'utf8'), plusCtx);
const PLUS = plusCtx.AlmMultilevelPlusEngine || vm.runInContext('this.AlmMultilevelPlusEngine || globalThis.AlmMultilevelPlusEngine', plusCtx);
const AlmTail = require('../../../../shared/upper-tail.js');
const { AdvancedMetaAnalysis } = loadHTA([...CORE, 'engine/advancedMeta.js'], ['AdvancedMetaAnalysis'], { AlmTail });

const hier = JSON.parse(readFileSync(new URL('./rve-hier-r-validation.json', import.meta.url), 'utf8'));
const corrdat = hier.cases.find(c => c.name === 'corrdat-two-moderators').rows;      // robumeta corrdat: X = [1, males, binge]
const che = JSON.parse(readFileSync(new URL('multilevel-ma/validate/che-reference.json', root), 'utf8'));
const assink = (c = 1) => { const s = che.sets.assink2016; return s.study.map((st, i) => ({ cluster: st, y: s.yi[i] * c, v: s.vi[i] * c * c })); };
const rel = (a, b) => Math.abs(a / b - 1);
const SCALES = [1e-6, 1e-4, 1e-3, 3e-3, 1e-2, 1, 1e3, 1e6, 1e8];
const shuffle = rows => rows.map((r, i) => [Math.abs(Math.sin((i + 1) * 12.9898) * 43758.5453) % 1, r]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
const corr = (rows, o) => RVE.summary(RVE.fitCORR(rows, o || { rho: 0.8 }));

test('CHE panel: CR2 SE, Satterthwaite df, p and limits do not depend on the units, where clubSandwich 0.7.1 gives 0, too small, or its CR0 value', () => {
  const b = CHE.fit(assink(), { rho: 0.6 });
  assert.ok(rel(b.cr2.se, 0.0969720180337) < 1e-8 && rel(b.cr2.df, 14.5333375844) < 1e-7, 'scale 1 equals R (R at the default convergence of rma.mv)');
  for (const model of ['CHE', 'CE']) for (const method of ['REML', 'ML']) {
    const base = CHE.fit(assink(), { rho: 0.6, model, method });
    for (const s of [...SCALES, 3e7, 1e10]) {
      const r = CHE.fit(assink(s), { rho: 0.6, model, method }), id = `${model} ${method} x${s}`;
      assert.ok(rel(r.cr2.se / s, base.cr2.se) < 1e-8, id + ' SE/s'); assert.ok(rel(r.cr2.df, base.cr2.df) < 1e-8, id + ' df');
      assert.ok(Math.abs(r.cr2.p - base.cr2.p) < 1e-9, id + ' p');
      assert.ok(rel(r.cr2.lower / s, base.cr2.lower) < 1e-7 && rel(r.cr2.upper / s, base.cr2.upper) < 1e-7, id + ' limits');
      assert.ok(rel(r.tau2 / s / s, base.tau2 || 1) < 1e-6 || (base.tau2 === 0 && r.tau2 === 0), id + ' tau2');
      assert.ok(rel(r.cr1.se / s, base.cr1.se) < 1e-8, id + ' CR1 SE/s');
    }
  }
  // the values clubSandwich 0.7.1 prints for these units are not what the page shows
  assert.ok(rel(CHE.fit(assink(1e-3), { rho: 0.6 }).cr2.se / 1e-3, 0.0881136874784) > 0.09);
  assert.ok(CHE.fit(assink(1e-4), { rho: 0.6 }).cr2.se > 0);
  assert.ok(rel(CHE.fit(assink(3e7), { rho: 0.6 }).cr2.se / 3e7, 0.0933721036339) > 0.03);
});

test('CHE panel: row order does not matter; one study and bad rows are refused; two studies give a df warning', () => {
  const a = CHE.fit(assink(), { rho: 0.6 }), b = CHE.fit(shuffle(assink()), { rho: 0.6 });
  assert.ok(rel(b.cr2.se, a.cr2.se) < 1e-10 && rel(b.cr2.df, a.cr2.df) < 1e-10 && rel(b.mu, a.mu) < 1e-10 && rel(b.tau2, a.tau2) < 1e-8);
  const few = assink().slice(0, 14);
  assert.throws(() => CHE.fit(few.map(r => ({ ...r, cluster: 'a' }))), e => e.refusal && /two studies/.test(e.message));
  for (const bad of [{ v: 0 }, { v: -1 }, { v: NaN }, { y: NaN }, { cluster: '' }]) assert.throws(() => CHE.fit(few.map((r, i) => i ? r : { ...r, ...bad })), e => e.refusal === true);
  const two = CHE.fit(few.map((r, i) => ({ ...r, cluster: i < 7 ? 'a' : 'b' })));
  assert.ok(two.cr2.df < 1.1 && two.notes.some(n => /degrees of freedom are below 4/.test(n)));
  assert.throws(() => CHE.fit(few.map((r, i) => ({ ...r, cluster: 's' + i }))), e => e.refusal && /one effect size/.test(e.message));   // every row its own study: CHE refused
  assert.ok(CHE.fit(few.map((r, i) => ({ ...r, cluster: 's' + i })), { model: 'CE' }).cr2.df > 4);
});

test('three-level extras (plus-engine CR2): unit-free where clubSandwich 0.7.1 on rma.mv is not', () => {
  const rows = c => assink(c), base = PLUS.fit(rows(1)).robust;
  assert.ok(rel(base.se, 0.118649606337) < 1e-6 && rel(base.df, 15.4476153974) < 1e-6, 'scale 1 near R (R values at metafor default convergence)');
  for (const s of [...SCALES, 3e7]) {
    const r = PLUS.fit(rows(s)).robust;
    assert.ok(rel(r.se / s, base.se) < 1e-8 && rel(r.df, base.df) < 1e-8 && Math.abs(r.p - base.p) < 1e-9 && rel(r.lower / s, base.lower) < 1e-7, 'x' + s);
  }
  assert.ok(rel(PLUS.fit(rows(1e-3)).robust.se / 1e-3, 0.111933444654) > 0.05);   // clubSandwich at x0.001
  assert.ok(rel(PLUS.fit(rows(3e7)).robust.se / 3e7, 0.114772259622) > 0.03);     // clubSandwich at x3e7
  const sh = PLUS.fit(shuffle(rows(1))).robust;
  assert.ok(rel(sh.se, base.se) < 1e-9 && rel(sh.df, base.df) < 1e-9, 'row order');
  // a study that carries almost all the weight: CR2 is refused or the df says so, never a confident value
  const dom = PLUS.fit(rows(1).slice(0, 14).map((r, i) => ({ ...r, cluster: i < 7 ? 'a' : i < 10 ? 'b' : 'c', v: i < 7 ? r.v * 1e-12 : r.v }))).robust;
  assert.ok(dom.status === 'unavailable' || dom.df < 4);
});

test('rve-meta CORR: predictor units and a raw year-like predictor do not change SE (rescaled), df or p; unusable units are refused in words', async () => {
  if (eigen.ready) await eigen.ready;
  const base = corr(corrdat);
  for (const a of [1e-6, 1e-3, 10, 1e3, 1e5]) {
    const r = corr(corrdat.map(x => ({ ...x, X: [1, x.X[1] * a, x.X[2]] })));
    assert.ok(rel(r[1].se * a, base[1].se) < 1e-8 && rel(r[1].df, base[1].df) < 1e-8 && Math.abs(r[1].p - base[1].p) < 1e-9, 'males x' + a);
    assert.ok(rel(r[0].se, base[0].se) < 1e-8 && rel(r[2].se, base[2].se) < 1e-8 && rel(r[2].df, base[2].df) < 1e-8, 'other coefficients, males x' + a);
  }
  // males/10 + 1976 (a calendar-year-like column) against the same column centred at 0
  const y0 = corr(corrdat.map(x => ({ ...x, X: [1, x.X[1] / 10, x.X[2]] }))), y1 = corr(corrdat.map(x => ({ ...x, X: [1, x.X[1] / 10 + 1976, x.X[2]] })));
  assert.ok(rel(y1[1].se, y0[1].se) < 1e-7 && rel(y1[1].df, y0[1].df) < 1e-7 && Math.abs(y1[1].p - y0[1].p) < 1e-8 && rel(y1[2].se, y0[2].se) < 1e-7);
  // R: robu() stops with "system is computationally singular" for males x 1e6 and for males/10 + 1e5; so does the engine
  assert.throws(() => corr(corrdat.map(x => ({ ...x, X: [1, x.X[1] * 1e6, x.X[2]] }))), /computationally singular/);
  assert.throws(() => corr(corrdat.map(x => ({ ...x, X: [1, x.X[1] / 10 + 1e5, x.X[2]] }))), /computationally singular/);
});

test('rve-meta CORR: row order, one cluster, two clusters, every row its own cluster, bad rows', async () => {
  if (eigen.ready) await eigen.ready;
  const base = corr(corrdat), sh = corr(shuffle(corrdat));
  base.forEach((b, j) => assert.ok(rel(sh[j].se, b.se) < 1e-10 && rel(sh[j].df, b.df) < 1e-10 && Math.abs(sh[j].p - b.p) < 1e-10, 'row order, coefficient ' + j));
  const small = corrdat.slice(0, 12).map(r => ({ cluster: r.cluster, yi: r.yi, vi: r.vi, X: [1] }));
  assert.throws(() => corr(small.map(r => ({ ...r, cluster: 'a' }))), /insufficient clusters/);
  const two = corr(small.map((r, i) => ({ ...r, cluster: i < 6 ? 'a' : 'b' })));
  assert.ok(Math.abs(two[0].df - 1) < 1e-9 && two[0].p > 0.05, 'two clusters: df 1, never a confident p');
  const own = corr(small.map((r, i) => ({ ...r, cluster: 's' + i })));
  assert.ok(own[0].df > 4 && own[0].df < 11 && own[0].se > 0);
  for (const bad of [{ vi: 0 }, { vi: -0.1 }, { vi: NaN }, { yi: NaN }, { cluster: ' ' }, { cluster: null }]) assert.throws(() => corr(small.map((r, i) => i ? r : { ...r, ...bad })), /invalid row/);
});

test('HTA AdvancedMetaAnalysis.robustVariance (engine only, no page calls it): CR0, CR1, CR2 SEs unit-free in outcome and predictor', () => {
  const mk = (s, a = 1) => corrdat.map(r => ({ study: r.cluster, yi: r.yi * s, vi: r.vi * s * s, x: r.X[1] * a }));
  const run = (d, type) => new AdvancedMetaAnalysis().robustVariance(d, { moderators: ['x'], smallSampleCorrection: type }).coefficients;
  for (const type of ['CR0', 'CR1', 'CR2']) {
    const b = run(mk(1), type);
    for (const s of SCALES) { const r = run(mk(s), type); r.forEach((z, j) => assert.ok(rel(z.se / s, b[j].se) < 1e-9 && Math.abs(z.pValue - b[j].pValue) < 1e-9, `${type} outcome x${s}`)); }
    for (const a of [1e-6, 1e-3, 1e3, 1e6]) { const r = run(mk(1, a), type); assert.ok(rel(r[1].se * a, b[1].se) < 1e-9 && rel(r[0].se, b[0].se) < 1e-9 && Math.abs(r[1].pValue - b[1].pValue) < 1e-9, `${type} predictor x${a}`); }
  }
});

const waldPath = new URL('shared/rve-wald.js', root);
test('joint HTZ Wald test (shared/rve-wald.js, open PR #883): unit-free where clubSandwich 0.7.1 HTZ gives NaN or another df', { skip: !existsSync(waldPath) && 'shared/rve-wald.js is not on this branch (PR #883 not merged)' }, async () => {
  if (eigen.ready) await eigen.ready;
  const W = require('../../../../shared/rve-wald.js');
  const run = rows => W.waldTest(rows, RVE.fitCORR(rows, { rho: 0.8 }), W.zeroConstraints(3, [1, 2]));
  const b = run(corrdat);
  assert.ok(rel(b.HTZ.F, 0.809749134355) < 1e-9 && rel(b.HTZ.df2, 19.0416134023) < 1e-9 && Math.abs(b.HTZ.p - 0.459714243017) < 1e-10, 'scale 1 equals clubSandwich');
  for (const s of [1e-8, ...SCALES]) { const r = run(corrdat.map(x => ({ ...x, yi: x.yi * s, vi: x.vi * s * s }))); assert.ok(rel(r.HTZ.F, b.HTZ.F) < 1e-9 && rel(r.HTZ.df2, b.HTZ.df2) < 1e-9 && Math.abs(r.HTZ.p - b.HTZ.p) < 1e-10, 'outcome x' + s); }
  for (const a of [1e-6, 1e-3, 1e3, 1e4, 1e5]) { const r = run(corrdat.map(x => ({ ...x, X: [1, x.X[1] * a, x.X[2]] }))); assert.ok(rel(r.HTZ.F, b.HTZ.F) < 1e-9 && rel(r.HTZ.df2, b.HTZ.df2) < 1e-9, 'males x' + a); }
  const fit = RVE.fitCORR(corrdat, { rho: 0.8 }), one = W.waldTest(corrdat, fit, [[0, 1, 0]]), t = RVE.summary(fit)[1];
  assert.ok(rel(one.HTZ.F, t.t * t.t) < 1e-10 && rel(one.HTZ.df2, t.df) < 1e-10 && Math.abs(one.HTZ.p - t.p) < 1e-10, 'q = 1 equals the coefficient t test');
});
