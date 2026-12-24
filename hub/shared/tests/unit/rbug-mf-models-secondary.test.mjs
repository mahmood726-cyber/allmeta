// Bug-bench, lane mf-models: classes of fault seen in metafor (register rows M04, M06, M07, M12-M15, M53, M68), run
// against the allmeta code that does the same job. Each test drives the shipped engine a page calls.
//   M04      a cluster-robust (sandwich) SE must not depend on the test chosen for the model-based row
//   M06/M68  trim-and-fill refits the filled data with the model's own estimator; identical estimates do not crash
//   M07/M12/M13  AIC/BIC/AICc count every estimated parameter (fit statistics = metafor's fit.stats)
//   M14/M15/M53  each cumulative / leave-one-out step is a full refit with that step's own tau^2
// Reference numbers: rbug-mf-models-r-reference.json (metafor 4.8-0 in webR; rbug-mf-models-r-reference.R).
// Wording for reports: these pages do not show these specific faults on the tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmInfluenceExtra = require('../../../../influence/influence-extra.js');
const UW = require('../../../../multiplicative-ma/user-weights.js');
const CHE = require('../../../../multilevel-ma/che-engine.js');
const LP = require('../../../../multilevel-ma/likelihood-panel.js');
const CX = require('../../../../shared/crossed-ma.js');
const TF = require('../../../../pubbias-tests/trimfill-options.js');
const STF = require('../../../../shared/trimfill.js');
const CE = require('../../../../cumulative-subgroup/cumulative-estimators.js');
const INF = require('../../../../influence/estimator-panel.js');
const REF = JSON.parse(readFileSync(new URL('./rbug-mf-models-r-reference.json', import.meta.url), 'utf8'));

const stats = {};
const bump = (k, v) => { if (!(stats[k] >= v)) stats[k] = v; };
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const SCALES = [1e-6, 1e-4, 1e-3, 1e-2, 100, 1e3, 1e5];
const yi = REF.bcg.yi, vi = REF.bcg.vi, k = yi.length;
const perm = [7, 2, 11, 0, 5, 12, 9, 1, 4, 10, 3, 8, 6];

// ---- M04 ----------------------------------------------------------------------------------------------------------
test('M04 multiplicative-ma user weights: the sandwich SE is the same under z, t, knha and adhoc', () => {
  for (const method of ['DL', 'REML', 'PM', 'ML', 'SJ', 'HE', 'HS', 'FE']) for (const scheme of ['iv', 'equal']) {
    let fits;
    try { fits = ['z', 't', 'knha', 'adhoc'].map(t => UW.fit(yi, vi, { method, test: t, scheme })); } catch (e) { if (scheme === 'equal') continue; throw e; }
    const base = fits[0].robust;
    for (const f of fits) {
      assert.equal(f.robust.se, base.se, `${method} ${scheme} ${f.test}: sandwich SE changed with the test`);
      assert.equal(f.robust.p, base.p); assert.equal(f.robust.ciLo, base.ciLo);
    }
    // the model-based SE does change with knha (otherwise the check above proves nothing)
    if (method === 'REML' && scheme === 'iv') assert.notEqual(fits[2].se, fits[0].se);
    // independent sandwich: sqrt(k/(k-1) * sum a^2 e^2) / sum a
    const f0 = fits[0], a = f0.studies.map(s => s.a), sa = a.reduce((s, x) => s + x, 0);
    const meat = a.reduce((s, x, i) => s + x * x * (yi[i] - f0.mu) ** 2, 0);
    const d = rel(base.se, Math.sqrt(k / (k - 1) * meat) / sa); bump('M04 userweights sandwich vs formula', d);
    assert.ok(d < 1e-12);
  }
});

test('M04 user weights: sandwich SE scales with the data and ignores row order', () => {
  const f = UW.fit(yi, vi, { method: 'REML', test: 'knha' });
  for (const c of SCALES) {
    const g = UW.fit(yi.map(y => y * c), vi.map(v => v * c * c), { method: 'REML', test: 'knha' });
    const d = Math.max(rel(g.robust.se / c, f.robust.se), rel(g.se / c, f.se), rel(g.mu / c, f.mu)); bump('M04 userweights scale', d);
    assert.ok(d < 1e-6, `scale ${c}: ${d}`);
  }
  const g = UW.fit(perm.map(i => yi[i]), perm.map(i => vi[i]), { method: 'REML', test: 'knha' });
  const d = Math.max(rel(g.robust.se, f.robust.se), rel(g.se, f.se)); bump('M04 userweights reorder', d);
  assert.ok(d < 1e-10);
});

const kon = REF.yi.map((y, i) => ({ y, v: REF.vi[i], cluster: String(REF.district[i]) }));
test('M04 multilevel-ma CHE: CR2 and CR1 SEs do not depend on the level; scale, row order and label form leave them unchanged', () => {
  const f = CHE.fit(kon, { rho: 0.6 });
  for (const level of [0.8, 0.9, 0.99]) {
    const g = CHE.fit(kon, { rho: 0.6, level });
    assert.ok(rel(g.cr2.se, f.cr2.se) < 1e-12 && rel(g.cr1.se, f.cr1.se) < 1e-12 && rel(g.modelBased.se, f.modelBased.se) < 1e-12);
    assert.ok(g.cr2.upper - g.cr2.lower !== f.cr2.upper - f.cr2.lower, 'the level is applied to the interval');
  }
  for (const c of [1e-3, 1e-2, 100, 1e3]) {
    const g = CHE.fit(kon.map(r => ({ y: r.y * c, v: r.v * c * c, cluster: r.cluster })), { rho: 0.6 });
    const d = Math.max(rel(g.cr2.se / c, f.cr2.se), rel(g.cr1.se / c, f.cr1.se), rel(g.mu / c, f.mu), rel(g.cr2.df, f.cr2.df)); bump('M04 CHE scale', d);
    assert.ok(d < 1e-5, `scale ${c}: ${d}`);
  }
  // rows reversed, and labels that sort differently as text ("z644", "11 ", ...)
  const rev = kon.slice().reverse().map(r => ({ y: r.y, v: r.v, cluster: 'z' + r.cluster + ' x' }));
  const g = CHE.fit(rev, { rho: 0.6 });
  const d = Math.max(rel(g.cr2.se, f.cr2.se), rel(g.cr1.se, f.cr1.se), rel(g.mu, f.mu), rel(g.cr2.df, f.cr2.df)); bump('M04 CHE reorder+relabel', d);
  assert.ok(d < 1e-6, String(d));
});

// ---- M06 / M68 ----------------------------------------------------------------------------------------------------
test('M06 pubbias-tests trim-and-fill: the filled data are refitted with the model\'s own tau^2 estimator', () => {
  const seen = new Set();
  for (const method of TF.METHODS) for (const estimator of ['L0', 'R0']) {
    const r = TF.trimfill(yi, vi, { method, estimator });
    assert.equal(r.method, method);
    const Y = yi.concat(r.filled.map(f => f.yi)), V = vi.concat(r.filled.map(f => f.vi));
    const again = TF.rma(Y, V, method);
    assert.equal(r.fit.tau2, again.tau2); assert.equal(r.fit.est, again.est); assert.equal(r.fit.se, again.se);
    assert.equal(r.fit.method, method, 'the filled fit says which estimator it used');
    if (estimator === 'L0') seen.add(r.fit.tau2.toPrecision(8));
  }
  assert.ok(seen.size >= 7, 'different estimators give different filled tau^2 (so the choice is not being dropped)');
});

test('M06 trim-and-fill: scale, row order (pubbias-tests panel and the shared engine of funnel-plot / limit-ma)', () => {
  for (const method of ['REML', 'DL', 'PM', 'ML', 'FE']) {
    const r = TF.trimfill(yi, vi, { method });
    // 1e-6 is left out here: the REML/ML/EB iteration of this panel stops on an absolute 1e-12 change, which bites
    // once tau^2 itself is near 1e-12 (see the lane report and its draft PR).
    for (const c of SCALES.filter(x => x >= 1e-4)) {
      const g = TF.trimfill(yi.map(y => y * c), vi.map(v => v * c * c), { method });
      assert.equal(g.k0, r.k0); assert.equal(g.side, r.side);
      const d = Math.max(rel(g.fit.est / c, r.fit.est), rel(g.fit.se / c, r.fit.se), r.fit.tau2 ? rel(g.fit.tau2 / c / c, r.fit.tau2) : 0); bump('M06 pubbias trimfill scale', d);
      assert.ok(d < 1e-5, `${method} scale ${c}: ${d}`);
    }
    const g = TF.trimfill(perm.map(i => yi[i]), perm.map(i => vi[i]), { method });
    assert.equal(g.k0, r.k0); assert.equal(g.side, r.side);
    const d = Math.max(rel(g.fit.est, r.fit.est), rel(g.fit.se, r.fit.se)); bump('M06 pubbias trimfill reorder', d);
    assert.ok(d < 1e-9);
  }
  for (const method of ['FE', 'DL']) {
    const r = STF.trimAndFill(yi, vi, { method });
    for (const c of SCALES) {
      const g = STF.trimAndFill(yi.map(y => y * c), vi.map(v => v * c * c), { method });
      assert.equal(g.k0, r.k0); assert.equal(g.side, r.side);
      const d = Math.max(rel(g.mu / c, r.mu), rel(g.se / c, r.se)); bump('M06 shared trimfill scale', d);
      assert.ok(d < 1e-9, `${method} scale ${c}: ${d}`);
    }
    const g = STF.trimAndFill(perm.map(i => yi[i]), perm.map(i => vi[i]), { method });
    assert.equal(g.k0, r.k0);
    assert.ok(rel(g.mu, r.mu) < 1e-9);
  }
});

test('M68 trim-and-fill: identical estimates give k0 = 0 (or a plain refusal), never an internal error', () => {
  const y = [0.5, 0.5, 0.5, 0.5], v = [0.1, 0.2, 0.3, 0.4];
  for (const method of TF.METHODS) {
    let r; try { r = TF.trimfill(y, v, { method }); } catch (e) { assert.match(e.message, /[a-z]{4}/); assert.doesNotMatch(e.message, /undefined|NaN|TRUE\/FALSE|not a function/); continue; }
    assert.equal(r.k0, 0); assert.ok(Math.abs(r.fit.est - 0.5) < 1e-12);
  }
  const s = STF.trimAndFill(y, v, { method: 'FE' });
  assert.equal(s.k0, 0); assert.ok(Math.abs(s.mu - 0.5) < 1e-12);
  const m = TF.metaTrimfill(y, v, { left: true });
  assert.equal(m.k0, 0);
});

// ---- M07 / M12 / M13 ----------------------------------------------------------------------------------------------
test('M13 multilevel-ma likelihood panel: logLik, AIC, BIC, AICc = metafor fit.stats (3 parameters counted)', () => {
  for (const m of ['ML', 'REML']) {
    const f = LP.fit(kon, { method: m }), R = REF[m];
    assert.equal(f.fitStats.parms, 3);
    for (const [key, ref] of [['logLik', R.ll[0]], ['AIC', R.AIC[0]], ['BIC', R.BIC[0]], ['AICc', R.AICc[0]]]) {
      const d = rel(f.fitStats[key], ref); bump('M13 multilevel ' + key + ' vs metafor', d);
      assert.ok(d < 1e-8, `${m} ${key}: ${f.fitStats[key]} vs ${ref}`);
    }
    assert.ok(Math.abs(f.fitStats.AIC - (-2 * f.fitStats.logLik + 2 * 3)) < 1e-12);
  }
});

test('M13 crossed-ma: the penalty counts the coefficients and every variance component', () => {
  const school = REF.yi.map((_, i) => 's' + i);
  for (const method of ['ML', 'REML']) {
    const f = CX.fit({ yi: REF.yi, vi: REF.vi, columns: { district: REF.district.map(String), school }, terms: ['district/school'], method });
    const parms = (f.AIC + 2 * f.logLik) / 2;
    assert.ok(Math.abs(parms - 3) < 1e-9, `${method}: ${parms} parameters in AIC`);
    const R = REF[method];
    for (const [key, ref] of [['logLik', R.ll[0]], ['AIC', R.AIC[0]], ['BIC', R.BIC[0]], ['AICc', R.AICc[0]]]) {
      const d = rel(f[key], ref); bump('M13 crossed ' + key + ' vs metafor', d);
      assert.ok(d < 1e-6, `${method} ${key}: ${f[key]} vs ${ref}`);
    }
  }
});

test('M13 meta-regression multimodel panel: logLik, AIC, BIC, AICc of every candidate model = metafor fitstats()', () => {
  // metafor 4.8-0: rma(y, v, mods = f, method = m, control = list(threshold = 1e-12, maxiter = 10000)); fitstats()
  const MM = require('../../../../meta-regression/multimodel.js');
  const y = [-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.0120, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173];
  const v = [0.3256, 0.1946, 0.4154, 0.0200, 0.0512, 0.0069, 0.2230, 0.0040, 0.0564, 0.0732, 0.0124, 0.5325, 0.0714];
  const ablat = [44, 55, 42, 52, 13, 44, 19, 13, 27, 42, 18, 33, 33], year = [48, 49, 60, 77, 73, 53, 73, 80, 68, 61, 74, 69, 76];
  const R = { // [logLik, AIC, BIC, AICc]
    ML: { '': [-12.6651699873827, 29.3303399747654, 30.4602386896884, 30.5303399747654], ablat: [-7.68587351421858, 21.37174702843716, 23.06659510082176, 24.03841369510382],
      year: [-11.2365103575284, 28.4730207150569, 30.1678687874415, 31.1396873817235], 'ablat+year': [-7.64604163690082, 23.29208327380163, 25.55188070364778, 28.29208327380163] },
    REML: { '': [-12.2024729340714, 28.4049458681427, 29.3747591677187, 29.7382792014760], ablat: [-8.08752821868913, 22.17505643737825, 23.36874225577336, 25.60362786594968],
      year: [-10.4713152119433, 26.9426304238865, 28.1363162422816, 30.3712018524580], 'ablat+year': [-8.10716749680547, 24.21433499361093, 25.42467536558712, 32.21433499361093] } };
  for (const method of ['ML', 'REML']) {
    const r = MM.allSubsets({ y, v, names: ['ablat', 'year'], cols: [ablat, year] }, { method, crit: 'AIC' });
    assert.equal(r.models.length, 4);
    for (const m of r.models) {
      const ref = R[method][m.terms.join('+')];
      assert.equal(m.df, m.terms.length + 2, 'intercept + moderators + tau^2 are all counted');
      [m.ll, m.AIC, m.BIC, m.AICc].forEach((x, i) => { const d = rel(x, ref[i]); bump('M13 multimodel fit statistics vs metafor', d); assert.ok(d < 1e-9, `${method} ${m.terms.join('+')} [${i}]: ${x} vs ${ref[i]}`); });
    }
  }
});

// ---- M14 / M15 / M53 ----------------------------------------------------------------------------------------------
test('M14/M53 cumulative-subgroup: each cumulative step is a refit with its own tau^2 (= metafor cumul, order = year)', () => {
  const st = yi.map((y, i) => ({ yi: y, vi: vi[i], year: REF.bcg.year[i], label: 'S' + (k - i) }));   // labels sort the other way
  const a = CE.analyze(st, { method: 'REML', order: 'year' });
  a.steps.forEach((s, i) => {
    const d = Math.max(rel(s.est, REF.bcg.cum.est[i]), rel(s.se, REF.bcg.cum.se[i]), i ? Math.abs(s.tau2 - REF.bcg.cum.tau2[i]) : 0); bump('M14 cumulative vs metafor cumul', d);
    assert.ok(d < 1e-8, `step ${i + 1}: ${d}`);
  });
  const t2 = new Set(a.steps.slice(1).map(s => s.tau2));
  assert.ok(t2.size >= 10, 'tau^2 differs from step to step: no step borrows the final model\'s value');
  // scale
  for (const c of [1e-4, 1e-2, 100, 1e5]) {
    const b = CE.analyze(st.map(s => ({ ...s, yi: s.yi * c, vi: s.vi * c * c })), { method: 'REML', order: 'year' });
    b.steps.forEach((s, i) => { if (i < 2) return; const d = Math.max(rel(s.est / c, a.steps[i].est), a.steps[i].tau2 > 1e-8 ? rel(s.tau2 / c / c, a.steps[i].tau2) : 0); bump('M14 cumulative scale', d); assert.ok(d < 1e-6, `scale ${c} step ${i + 1}: ${d}`); });
  }
});

test('M15 influence: every leave-one-out row is a refit with its own tau^2 (= metafor leave1out)', () => {
  const rows = yi.map((y, i) => ({ te: y, se: Math.sqrt(vi[i]), label: 'S' + i }));
  const f = INF.fit(rows, { method: 'REML' });
  f.studies.forEach((s, i) => {
    const d = Math.max(rel(s.l1o.estimate, REF.bcg.loo.est[i]), rel(s.tau2_del, REF.bcg.loo.tau2[i])); bump('M15 leave-one-out vs metafor', d);
    assert.ok(d < 1e-7, `study ${i + 1}: ${d}`);
  });
});

test('largest differences (printed for the record)', () => { console.log('rbug-mf-models-secondary max differences:', JSON.stringify(stats)); });
