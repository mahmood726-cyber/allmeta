// nma-meta-reg: a multi-arm study entered as CONTRAST rows (no arm variances).
// The engine keeps only the contrasts against the study baseline and, as netmeta::netmetareg, treats them as
// independent. Which contrasts are kept depends on the reference treatment, so the same data gave other estimates
// and SEs with another reference (B vs A at covariate 45: -0.207 / -0.186 / -0.194 with reference A / B / C), and
// the page said nothing about it.
// Class: multi-arm contrast data after a change of baseline (reported for gemtc node-splitting, row G01 of the
// 23 Dec 2026 audit of the NMA packages; that R claim is not re-tested here).
// After this change (1) the default fit is numerically unchanged but reports multiArmContrast.referenceDependent, and
// the page shows it; (2) multiArmCovariance: "derived" takes cov(y_bi, y_bj) = (v_bi + v_bj - v_ij) / 2 from the
// study's own contrast SEs, and the fit no longer depends on the reference; (3) it then equals the arm-level fit,
// which already carried that covariance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../../', import.meta.url);
const NMR = createRequire(import.meta.url)(fileURLToPath(new URL('shared/nma-meta-regression.js', root)));
const TWO = [['S01', 'A', 'B', -0.30, 0.10, 50], ['S02', 'A', 'B', -0.35, 0.12, 60], ['S03', 'A', 'B', -0.10, 0.11, 40],
  ['S04', 'A', 'C', -0.50, 0.15, 55], ['S05', 'A', 'C', -0.70, 0.14, 65], ['S06', 'A', 'C', -0.20, 0.16, 42],
  ['S07', 'B', 'C', -0.20, 0.13, 52], ['S08', 'B', 'C', -0.31, 0.12, 61], ['S09', 'B', 'C', -0.05, 0.15, 45]];
// one three-arm study with arm variances vA, vB, vC: its three contrast SEs are sqrt of the pairwise sums
const V = { A: 0.0098, B: 0.0098, C: 0.0127 };
const M1 = [['M1', 'A', 'B', -0.25], ['M1', 'A', 'C', -0.55], ['M1', 'B', 'C', -0.30]].map(r => [...r, Math.sqrt(V[r[1]] + V[r[2]]), 48]);
const rows = (withArmVar) => [...TWO, ...M1].map(([studyId, trtA, trtB, yi, sei, covariate]) =>
  ({ studyId, trtA, trtB, yi, sei, covariate, ...(withArmVar && studyId === 'M1' ? { armVar: V } : {}) }));
const REFS = [['A', 'B', 'C'], ['B', 'A', 'C'], ['C', 'A', 'B']];
// B vs A at covariate 45 and its SE, whatever the reference
function bVsA(data, treatments, opts) {
  const f = NMR.fit(data, treatments, { predictAt: [45], ...opts });
  const p = f.predictions[0].perTreatment, ref = treatments[0];
  const est = ref === 'A' ? p.B.estimate : ref === 'B' ? -p.A.estimate : p.B.estimate - p.A.estimate;
  return { est, se: ref === 'A' ? p.B.se : ref === 'B' ? p.A.se : null, fit: f };
}

for (const method of ['FE', 'REML', 'ML']) {
  test(`${method}: default fit is unchanged, and now says that it depends on the reference`, () => {
    const got = REFS.map(t => bVsA(rows(false), t, { method }));
    // the dependence is real (netmetareg's treatment of contrast-level multi-arm rows)
    assert.ok(Math.abs(got[0].est - got[1].est) > 0.01 && Math.abs(got[0].est - got[2].est) > 0.01);
    assert.ok(Math.abs(got[0].est - (-0.20741570648239233)) < 1e-12, `default estimate moved: ${got[0].est}`);
    for (const g of got) assert.deepEqual(g.fit.multiArmContrast, { studies: ['M1'], covariance: 'none', referenceDependent: true });
  });

  test(`${method}: derived covariance - the same B vs A estimate and SE with reference A, B or C`, () => {
    const got = REFS.map(t => bVsA(rows(false), t, { method, multiArmCovariance: 'derived' }));
    for (const g of got) {
      assert.ok(Math.abs(g.est - got[0].est) < 1e-10, `B vs A ${g.est} vs ${got[0].est}`);
      assert.deepEqual(g.fit.multiArmContrast, { studies: ['M1'], covariance: 'derived', referenceDependent: false });
    }
    assert.ok(Math.abs(got[1].se - got[0].se) < 1e-10, `SE ${got[1].se} vs ${got[0].se}`);
  });

  test(`${method}: derived covariance equals the fit that is given the arm variances`, () => {
    for (const t of REFS) {
      const d = NMR.fit(rows(false), t, { method, predictAt: [45], multiArmCovariance: 'derived' }), a = NMR.fit(rows(true), t, { method, predictAt: [45] });
      assert.ok(Math.abs(d.tau2 - a.tau2) < 1e-12);
      for (const k of Object.keys(a.gamma)) {
        assert.ok(Math.abs(d.gamma[k].estimate - a.gamma[k].estimate) < 1e-12, `slope ${k}`);
        assert.ok(Math.abs(d.gamma[k].se - a.gamma[k].se) < 1e-12, `slope SE ${k}`);
      }
      assert.equal(a.multiArmContrast, undefined);   // arm-level rows are not flagged
    }
  });
}

test('UMIE and common-slope fits take the option too; unknown value refused', () => {
  for (const o of [{ model: 'umie' }, { model: 'umie', assumption: 'common' }, { assumption: 'common' }]) {
    const n = NMR.fit(rows(false), REFS[0], { method: 'FE', ...o }), d = NMR.fit(rows(false), REFS[0], { method: 'FE', ...o, multiArmCovariance: 'derived' });
    assert.equal(n.multiArmContrast.referenceDependent, true);
    assert.equal(d.multiArmContrast.covariance, 'derived');
    assert.ok(Object.keys(d.gamma).some(k => Math.abs(d.gamma[k].se - n.gamma[k].se) > 1e-9), 'covariance not used');
  }
  assert.throws(() => NMR.fit(rows(false), REFS[0], { multiArmCovariance: 'yes' }), /multiArmCovariance must be none or derived/);
});

test('a network of two-arm studies carries no note and is the same fit with either setting', () => {
  const two = TWO.map(([studyId, trtA, trtB, yi, sei, covariate]) => ({ studyId, trtA, trtB, yi, sei, covariate }));
  const a = NMR.fit(two, REFS[0], { method: 'REML' }), b = NMR.fit(two, REFS[0], { method: 'REML', multiArmCovariance: 'derived' });
  assert.equal(a.multiArmContrast, undefined); assert.equal(b.multiArmContrast, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});

test('derived: contrast SEs that cannot come from one multi-arm study are refused by name', () => {
  const bad = rows(false).map(r => (r.studyId === 'M1' && r.trtA === 'B' ? { ...r, sei: 0.5 } : r));   // v_BC > v_AB + v_AC
  assert.throws(() => NMR.fit(bad, REFS[0], { method: 'FE', multiArmCovariance: 'derived' }), /Study 'M1': its contrast standard errors are not those of one multi-arm study/);
  assert.doesNotThrow(() => NMR.fit(bad, REFS[0], { method: 'FE' }));   // default reading unchanged
});

test('page: offers the setting, passes it to the engine, shows the note and withdraws the R check for a derived fit', () => {
  const html = readFileSync(new URL('nma-meta-reg/index.html', root), 'utf8');
  assert.match(html, /<select id="f-macov">[\s\S]*?<option value="none" selected>[\s\S]*?<option value="derived">/);
  assert.match(html, /fopts\.multiArmCovariance = "derived"/);
  assert.match(html, /id="multiarm-note"/);
  assert.match(html, /change with the reference treatment/);
  assert.match(html, /AlmRCheck\.set\(fit\.multiArmContrast && fit\.multiArmContrast\.covariance === "derived" \? null : rstate\)/);
  assert.match(html, /"f-assumption", "f-macov"\]/);   // editing it withdraws the displayed fit
});
