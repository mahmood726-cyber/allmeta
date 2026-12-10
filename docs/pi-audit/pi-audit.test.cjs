'use strict';
// Prediction-interval audit regression test (docs/pi-audit/VALIDATION_PROTOCOL.md).
// Run: node --test docs/pi-audit/pi-audit.test.cjs   (PI_AUDIT_ROOT may point at an extracted tree)
// 1. the R reference is self-consistent; 2. every in-scope folder still has the class recorded
// below (a page that loses, gains or changes its PI fails here); 3. the shared-engine layer;
// 4. planted defects are each detected.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const AU = require('./audit.cjs');
const { auditFolder } = require('./run-audit.cjs');

// Recorded at the audit run on base 2161cd4b (see RESULTS.md). cls = folder class; flags as named.
// `was` = the class at 2161cd4b for folders whose PI was fixed afterwards (branch new/pi-fixes); cls is the
// class now. The classifier, fixtures and planted defects are unchanged by those fixes.
const EXPECTED = {
  // A1
  'heterogeneity': { cls: 'T_K1' }, 'workbench': { cls: 'T_K1' }, 'correlation-ma': { cls: 'T_K1' }, 'rmst-ma': { cls: 'T_K1' },
  // byDefault: the PI is displayed without the user switching anything on (was opt-in at 2161cd4b)
  'forest-plot': { cls: 'T_K1' }, 'cumulative-subgroup': { cls: 'T_K1' }, 'multiplicative-ma': { cls: 'T_K1', byDefault: true },
  'rare-events-glmm': { cls: 'T_K1', byDefault: true }, 'review-project': { cls: 'T_K1' }, 'proportion-ma': { cls: 'T_K1', k2Missing: true },
  'cross-design': { cls: 'T_K1', was: 'MISSING' }, 'cross-network': { cls: 'T_K1', was: 'MISSING' }, 'inspect-sr': { cls: 'T_K1', was: 'MISSING' },
  'living-rob-pool': { cls: 'T_K1', was: 'MISSING' }, 'personalised-te': { cls: 'T_K1', was: 'MISSING' }, 'quantile-ma': { cls: 'T_K1', was: 'MISSING' },
  'registry-pubbias': { cls: 'T_K1', was: 'MISSING' }, 'webr-validator': { cls: 'T_K1', was: 'MISSING' },
  // A2
  'copas': { cls: 'T_K1', was: 'MISSING', k2Refused: true }, 'fragility': { cls: 'T_K1', was: 'MISSING' }, 'influence': { cls: 'T_K1', was: 'MISSING', k2Refused: true },
  'limit-ma': { cls: 'T_K1', was: 'MISSING', k2Refused: true }, 'pubbias-tests': { cls: 'T_K1', was: 'MISSING', k2Refused: true }, 'spec-collapse': { cls: 'T_K1', was: 'MISSING', k2Refused: true },
  // A2 at pre-registration, moved out of scope by amendment A2 (RE fit not displayed as a pooled mean); still recorded
  'gosh': { cls: 'MISSING' }, 'mh-peto': { cls: 'MISSING' },
  // H
  'HTA': { cls: 'T_K1', k2Missing: true }, 'Pairwiseai': { cls: 'T_K1', was: 'T_K2' }, 'Truthcert1': { cls: 'T_K1' },
  'IPD-Meta-Pro': { cls: 'T_K1' }, 'living-meta': { cls: 'T_K1', was: 'MISSING' },
};

const present = (app) => fs.existsSync(path.join(AU.H.ROOT, app));

test('reference: pi_t1 equals predict(rma(test="t")) and pi_z equals default predict(rma())', () => {
  let n = 0;
  for (const f of Object.values(AU.REF.fixtures)) for (const x of Object.values(f.fits || {})) {
    assert.ok(Math.abs(x.pi_t1_lb - x.predict_test_t_pi_lb) < 1e-10 && Math.abs(x.pi_t1_ub - x.predict_test_t_pi_ub) < 1e-10);
    assert.ok(Math.abs(x.pi_z_lb - x.predict_test_z_pi_lb) < 1e-10 && Math.abs(x.pi_z_ub - x.predict_test_z_pi_ub) < 1e-10);
    n++;
  }
  assert.equal(n, 12); // 4 fixtures with k >= 2 x 3 estimators
});

test('classifier: quantiles and the tau2 = 0 tell-tale', () => {
  const ref = AU.REF.fixtures.F4_k10_hom.fits.REML; // tau2 = 0
  const mk = (q) => ({ mu: ref.mu, se: ref.se, tau2: 0, piLo: ref.mu - q * ref.se, piHi: ref.mu + q * ref.se });
  assert.equal(AU.classifyRun(10, mk(AU.qt975(9))).cls, 'T_K1');
  assert.equal(AU.classifyRun(10, mk(AU.Z975)).cls, 'Z');
  // a z-based PI with tau2 = 0 is exactly the z CI
  assert.ok(Math.abs(mk(AU.Z975).piLo - ref.ci_lb) < 1e-12);
  assert.equal(AU.classifyRun(10, mk(AU.qt975(8))).cls, 'T_K2');
  assert.equal(AU.classifyRun(10, mk(3)).cls, 'OTHER');
  assert.equal(AU.classifyRun(10, { mu: 1, se: 1, tau2: 0.1 }).cls, 'MISSING');
  assert.equal(AU.classifyRun(1, mk(12)).cls, 'SHOWN_K_LT_2');
  // right width, wrong centre (Codex #802)
  const off = mk(AU.qt975(9)); off.piLo += 100; off.piHi += 100;
  assert.equal(AU.classifyRun(10, off).cls, 'OTHER');
  assert.equal(AU.classifyRun(10, { ...mk(AU.qt975(9)), mu: NaN }).cls, 'OTHER');
});

for (const [app, exp] of Object.entries(EXPECTED)) {
  test(`folder ${app}: ${exp.cls}${exp.k2Missing ? ' (PI withheld at k = 2)' : ''}`, { skip: !present(app) && 'folder not in this checkout' }, () => {
    const r = auditFolder(app);
    assert.equal(r.cls, exp.cls, JSON.stringify(r.runs));
    assert.equal(!!r.kLt2, false, 'a PI was returned for k = 1');
    assert.equal(!!r.k2Missing, !!exp.k2Missing);
    if (exp.cls === 'T_K1') assert.equal(!!r.k2Refused, !!exp.k2Refused);
    // every k >= 3 fixture actually ran (no silent NOT_RUN shrinking the evidence)
    for (const n of ['F3_k10_het', 'F4_k10_hom', 'F5_bcg_k13']) assert.notEqual(r.runs[n].cls, 'NOT_RUN', n + ': ' + r.runs[n].note);
    // the PI is on screen in the page's default state (adapter reports how the page itself was configured)
    if (exp.byDefault) for (const n of ['F3_k10_het', 'F4_k10_hom', 'F5_bcg_k13']) assert.equal(r.raw[n].piByDefault, true, n + ': PI not shown by default');
    // where the page's estimator matches the reference, its numbers match R
    for (const [n, d] of Object.entries(r.rcheck || {})) {
      if (d == null) continue;
      assert.ok(d.fit < 1e-6, `${n}: |page - R| for mu/tau2 = ${d.fit}`);
      // Amendment A7: an adapter may state a wider PI tolerance when its fit stops short of the optimum by design
      // (copas only, 1e-5); the mu/tau2 check above stays at 1e-6.
      const piTol = (AU.A[app] && AU.A[app].rPiTol) || 1e-6;
      if (exp.cls === 'T_K1' && d.pi != null) assert.ok(d.pi < piTol, `${n}: |page PI - R t_{k-1} PI| = ${d.pi}`);
      if (exp.cls === 'T_K2' && d.pi != null && n !== 'F2_k2') assert.ok(d.pi > 1e-3, `${n}: a k-2 PI should differ from the k-1 reference`);
    }
  });
}

const ENGINE_EXPECTED = {
  'ma-core pool() default': 'MISSING', 'ma-core pool({ pi: true })': 'T_K1', 'ma-core predictionInterval()': 'T_K1',
  'cross-design fitAll().naive': 'T_K1', 'cross-network-synthesis fit()': 'T_K1',
  // MISSING at 2161cd4b; t(k-1) PI since new/pi-fixes
  'quantile-ma-v1 analyze()': 'T_K1', 'registry-pubbias-v1 assess()': 'T_K1',
};
for (const [name, cls] of Object.entries(ENGINE_EXPECTED)) {
  test(`engine ${name}: ${cls}`, () => { const r = AU.auditEngine(name); assert.equal(r.cls, cls, JSON.stringify(r.runs)); assert.equal(r.kLt2, false); });
}

// ---------- planted defects (protocol section 6) ----------
const swap = (from, to) => (name, code) => { if (!/ma-core\.js$/.test(name)) return code; assert.ok(code.includes(from), 'anchor missing: ' + from); return code.replace(from, to); };
const PLANTED = [
  { id: 'P1 qt -> qnorm in predictionInterval', expect: 'Z',
    transform: swap('var t = _qt(1 - alpha / 2, df);', 'var t = _qnorm(1 - alpha / 2);') },
  { id: 'P2 default df k-1 -> k-2', expect: 'T_K2',
    transform: swap('var df = (typeof fit.df === "number") ? fit.df : (fit.k - 1);', 'var df = (typeof fit.df === "number") ? fit.df : (fit.k - 2);') },
  { id: 'P3 k < 2 guard removed (df floored at 1)', expectFlag: 'kLt2',
    transform: swap('if (!(df >= 1)) return null;', 'df = Math.max(df, 1);') },
  { id: 'P4 tau2 dropped from the predictive variance', expect: 'OTHER',
    transform: swap('var sePred = Math.sqrt((fit.tau2 || 0) + fit.se * fit.se);', 'var sePred = Math.sqrt(fit.se * fit.se);') },
];
test('a fixture that does not run leaves the verdict incomplete (Codex #802)', () => {
  const r = AU.auditEngine('ma-core pool({ pi: true })', { transform: ((n, code) => /ma-core\.js$/.test(n)
    ? code.replace(/function predictionInterval\((\w+)[^)]*\) \{/, (m, a) => m + ` if (${a}.k === 2) throw new Error('planted');`) : code) });
  assert.equal(r.cls, 'INCOMPLETE', JSON.stringify(r.runs));
});
let detected = 0;
for (const P of PLANTED) {
  test('planted ' + P.id, () => {
    const r = AU.auditEngine('ma-core pool({ pi: true })', { transform: P.transform });
    if (P.expect) assert.equal(r.cls, P.expect, JSON.stringify(r.runs));
    if (P.expectFlag) assert.equal(r[P.expectFlag], true, JSON.stringify(r.runs));
    detected++;
  });
}
test('planted P5 heterogeneity page: t quantile replaced by 1.959964', { skip: !present('heterogeneity') && 'folder not in this checkout' }, () => {
  const from = 'const piT = tQuantile975(k-1);';
  const ad = AU.A.heterogeneity;
  const page = AU.H.loadPage('heterogeneity', { transform: (name, code) => (name === 'heterogeneity/index.html#inline' && code.includes(from) ? code.replace(from, 'const piT = 1.959963984540054;') : code) });
  const runs = {};
  for (const n of AU.FX) runs[n] = AU.classifyRun(AU.kOf(n), ad.run(n, page));
  assert.equal(AU.folderClass(runs).cls, 'Z', JSON.stringify(runs));
  detected++;
});
test('planted defects: all detected', () => { assert.equal(detected, PLANTED.length + (present('heterogeneity') ? 1 : 0)); });
