// Lane E (big apps), Mathur-VanderWeele sensitivity analysis: shared/pubbias-sensitivity.js (AlmPubBiasSens) and its
// only caller, HTA/src/engine/frontierMeta.js AdvancedPublicationBias.mathurVanderWeele (HTA page, "Publication bias
// sensitivity" panel). Pinning tests: the page does not show these specific faults on the tested inputs.
//
// Fault classes and the R package faults they mirror (R package PublicationBias 2.4.0, register rows 1-5):
//   P1  unit invariance (robumeta's absolute eigenvalue cut-off, metafor's absolute REML threshold)
//   P6  direction: mirrored data with the other favoured direction; q returned sign-flipped (row 5);
//       "naive interval already contains q" decided from the estimate's sign with a flipped q (row 4)
//   P9  extreme inputs
//   P10 alpha_select ignored in the robust S-value search (row 2); robust worst-case interval always 95% (row 3);
//       fixed-model output reports the critical value as k (row 1)
//   P14 state between runs
//   P15 S-value by brute force; worst case = nonaffirmative studies only; one nonaffirmative study
// Reference: rbug-pb-e-mathur-vanderweele.R (the CRAN sources of PublicationBias 2.4.0, metabias 0.1.1 and robumeta 2.1
// sourced into webR, R 4.5.1, metafor 4.8-0). Its printed values are quoted below as R_*; everything else is exact
// mathematics (scaling, mirroring) or the page's own corrected-estimate function scanned over the selection ratio.
// The larger R comparison of this engine is hta-mathur-vanderweele-r.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const P = require(path.join(root, 'shared/pubbias-sensitivity.js'));
const F = require(path.join(root, 'HTA/src/engine/frontierMeta.js'));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);

// nine studies (five affirmative at 0.05), the same with a tenth significant negative study, and a set with one nonaffirmative study
const Y = [0.4901, 0.4422, 0.326, 0.6992, 0.2398, 0.909, 0.5307, -0.1723, 0.397];
const V = [0.03515, 0.073059, 0.009921, 0.011075, 0.006636, 0.026769, 0.090368, 0.149239, 0.104705];
const Y2 = [...Y, -0.6], V2 = [...V, 0.04];
const Y3 = [0.5, 0.6, 0.7, 0.02], V3 = [0.01, 0.01, 0.01, 0.04];
const MODELS = ['fixed', 'robust'];
const KEYS = ['estimate', 'se', 'ciLower', 'ciUpper'];

test('P1: corrected estimate, worst case and S-values do not depend on the unit of the effects (c = 1e-6 ... 1e6)', () => {
  let worst = 0;
  for (const modelType of MODELS) {
    const base = { yi: Y, vi: V, modelType, selectionRatio: 4, returnWorstMeta: true };
    const a = P.meta(base), sa = P.svalue({ ...base, q: 0.1 });
    for (const c of [1e-6, 1e-4, 1e-2, 10, 1e3, 1e6]) {
      const scaled = { ...base, yi: Y.map((y) => y * c), vi: V.map((v) => v * c * c) };
      const b = P.meta(scaled), sb = P.svalue({ ...scaled, q: 0.1 * c });
      for (const k of KEYS) worst = Math.max(worst, rel(a.stats[k], b.stats[k] / c), rel(a.worst[k], b.worst[k] / c));
      worst = Math.max(worst, rel(a.stats.pValue, b.stats.pValue), rel(sa.ci.value, sb.ci.value));
      assert.equal(b.kAffirmative, a.kAffirmative);
      assert.equal(sb.estimate.status, sa.estimate.status);
      assert.equal(sb.ci.status, 'ok');
      if (modelType === 'robust') worst = Math.max(worst, rel(a.stats.df, b.stats.df), rel(a.tau2Naive, b.tau2Naive / (c * c)));
    }
  }
  assert.ok(worst < 1e-9, `largest relative difference ${worst}`);   // observed 2e-14
});

test('P6: mirrored data with the other favoured direction give the mirrored results, and q comes back as it was given (R row 5 returns it sign-flipped)', () => {
  for (const modelType of MODELS) for (const small of [true, false]) {
    const o = { yi: Y, vi: V, modelType, small, favorPositive: true };
    const m = { ...o, yi: Y.map((y) => -y), favorPositive: false };
    const a = P.meta({ ...o, selectionRatio: 3, returnWorstMeta: true }), b = P.meta({ ...m, selectionRatio: 3, returnWorstMeta: true });
    for (const s of ['stats', 'worst']) {
      assert.ok(rel(a[s].estimate, -b[s].estimate) < 1e-12 && rel(a[s].ciLower, -b[s].ciUpper) < 1e-12 && rel(a[s].ciUpper, -b[s].ciLower) < 1e-12);
      assert.ok(rel(a[s].se, b[s].se) < 1e-12 && rel(a[s].pValue, b[s].pValue) < 1e-12);
    }
    assert.equal(a.kAffirmative, b.kAffirmative);
    for (const q of [0, 0.1, 0.3]) {
      const sa = P.svalue({ ...o, q }), sb = P.svalue({ ...m, q: -q });
      assert.equal(sa.q, q); assert.equal(sb.q, -q);
      for (const part of ['estimate', 'ci']) {
        assert.equal(sa[part].status, sb[part].status, `${modelType} q ${q} ${part}`);
        if (sa[part].value !== null) assert.ok(rel(sa[part].value, sb[part].value) < 1e-10);
      }
      assert.ok(rel(sa.worst.estimate, -sb.worst.estimate) < 1e-12 && rel(sa.worst.ciLower, -sb.worst.ciUpper) < 1e-12);
    }
  }
  // R: pubbias_svalue(yi = -y, q = -0.1, favor_positive = FALSE) gives the same S-values and returns values$q = 0.1
  const R_SVAL_CI_FIXED = 31.8195005025487, R_SVAL_CI_ROBUST = 8.20850330849635;
  assert.ok(rel(P.svalue({ yi: Y.map((y) => -y), vi: V, modelType: 'fixed', favorPositive: false, q: -0.1 }).ci.value, R_SVAL_CI_FIXED) < 1e-10);
  // robust: R's optimize() is right to 4-5 digits; the page's own tau2 differs from metafor's in the 5th digit
  assert.ok(rel(P.svalue({ yi: Y.map((y) => -y), vi: V, modelType: 'robust', favorPositive: false, q: -0.1 }).ci.value, R_SVAL_CI_ROBUST) < 1e-3);
});

test('P6 (R row 4): favoured direction opposite to the pooled estimate, q not 0', () => {
  // Pooled estimate 0.379 (95% interval 0.275 to 0.483), favoured direction negative: selection of this kind moves
  // the estimate away from 0 (R: 0.428 at a ratio of 10). R answers, for q = 0, 0.1 and 0.3 alike: fixed "Not possible"
  // for both; robust sval_est = 1.00006610529211 and sval_ci = 2.2812943699629 (not roots of anything), and it does
  // not flag q = 0.3, which the uncorrected interval contains. The page:
  for (const modelType of MODELS) {
    const up = P.meta({ yi: Y2, vi: V2, modelType, favorPositive: false, selectionRatio: 10 }).stats.estimate;
    const at1 = P.meta({ yi: Y2, vi: V2, modelType, favorPositive: false, selectionRatio: 1 }).stats;
    assert.ok(up > at1.estimate && at1.estimate > 0);
    if (modelType === 'fixed') { assert.ok(rel(at1.estimate, 0.379210332889572) < 1e-12); assert.ok(rel(up, 0.428052129849511) < 1e-12); }
    for (const q of [0, 0.1]) {
      const s = P.svalue({ yi: Y2, vi: V2, modelType, favorPositive: false, q });
      assert.equal(s.estimate.status, 'not-possible'); assert.equal(s.estimate.value, null);
      // the interval limit: "already" if the uncorrected interval contains q, otherwise "not possible"; never a number
      assert.equal(s.ci.status, at1.ciLower < q ? 'already' : 'not-possible'); assert.equal(s.ci.value, null);
      if (modelType === 'fixed') assert.equal(s.ci.status, 'not-possible');   // interval 0.275 to 0.483
      assert.equal(s.q, q);
      assert.ok(s.warnings.some((w) => /opposite/.test(w)));
    }
    const s3 = P.svalue({ yi: Y2, vi: V2, modelType, favorPositive: false, q: 0.3 });   // inside the uncorrected interval
    assert.ok(at1.ciLower < 0.3);
    assert.equal(s3.ci.status, 'already');
    assert.equal(s3.estimate.status, 'not-possible');
    // q beyond the estimate is refused with the reason, as in R
    assert.throws(() => P.svalue({ yi: Y2, vi: V2, modelType, favorPositive: false, q: 0.5 }), (e) => e.code === 'q-side' && /closer to zero/.test(e.userMessage));
  }
});

test('P10: the selection cut-off and the confidence level reach every number (R rows 1-3)', () => {
  for (const modelType of MODELS) {
    const base = { yi: Y, vi: V, modelType, favorPositive: true, selectionRatio: 4, returnWorstMeta: true };
    const a = P.meta(base), b = P.meta({ ...base, alphaSelect: 0.10, ciLevel: 0.90 }), c = P.meta({ ...base, alphaSelect: 0.10 });
    assert.equal(a.kAffirmative, 5); assert.equal(b.kAffirmative, 6); assert.equal(b.kNonaffirmative, 3);   // R: k_affirmative 5 and 6
    assert.notEqual(a.stats.estimate, b.stats.estimate);
    assert.notEqual(a.worst.estimate, b.worst.estimate);
    // the level changes the interval of the corrected estimate and of the worst case, not the estimates
    assert.equal(b.stats.estimate, c.stats.estimate); assert.equal(b.worst.estimate, c.worst.estimate);
    assert.ok(b.stats.ciUpper - b.stats.ciLower < c.stats.ciUpper - c.stats.ciLower);
    assert.ok(b.worst.ciUpper - b.worst.ciLower < c.worst.ciUpper - c.worst.ciLower, `${modelType}: worst-case interval follows the level`);
    // S-values: both follow the cut-off; the interval S-value follows the level
    const s05 = P.svalue({ yi: Y, vi: V, modelType, favorPositive: true, q: 0.1 });
    const s10 = P.svalue({ yi: Y, vi: V, modelType, favorPositive: true, q: 0.1, alphaSelect: 0.10 });
    const s10l = P.svalue({ yi: Y, vi: V, modelType, favorPositive: true, q: 0.1, alphaSelect: 0.10, ciLevel: 0.90 });
    assert.equal(s10.kAffirmative, 6);
    assert.ok(rel(s05.ci.value, s10.ci.value) > 0.05, `${modelType}: S-value changes with the cut-off (${s05.ci.value} and ${s10.ci.value})`);
    assert.ok(s10l.ci.value > s10.ci.value, 'a narrower interval needs more selection to reach q');
    assert.equal(s10.k, 9);   // the number of studies (R, fixed model: 2.30600413520417, the critical value)
  }
  // against R where R is right: fixed model at alpha_select 0.10, ci_level 0.90 (corrected and worst case)
  const f = P.meta({ yi: Y, vi: V, modelType: 'fixed', favorPositive: true, selectionRatio: 4, returnWorstMeta: true, alphaSelect: 0.10, ciLevel: 0.90 });
  const R6 = [0.409837601155833, 0.0556476152784642, 0.30635818737149, 0.513317014940175], R6W = [0.290248865946609, 0.18276047954019, -0.0103653716884632, 0.590863103581681];
  KEYS.forEach((k, i) => { assert.ok(rel(f.stats[k], R6[i]) < 1e-11, k); assert.ok(rel(f.worst[k], R6W[i]) < 1e-11, 'worst ' + k); });
  // robust model: R's worst-case interval is -0.527081877123544 to 1.07109956518678 at ci_level 0.90 and at 0.95 (row 3);
  // its S-value at alpha_select 0.10 is 8.20850330849635, the value at 0.05 (row 2). The page's differ:
  const r90 = P.meta({ yi: Y, vi: V, modelType: 'robust', favorPositive: true, selectionRatio: 4, returnWorstMeta: true, alphaSelect: 0.10, ciLevel: 0.90 });
  const r95 = P.meta({ yi: Y, vi: V, modelType: 'robust', favorPositive: true, selectionRatio: 4, returnWorstMeta: true, alphaSelect: 0.10, ciLevel: 0.95 });
  assert.ok(Math.abs(r95.worst.ciLower - -0.527081877123544) < 1e-4 && Math.abs(r95.worst.ciUpper - 1.07109956518678) < 1e-4, 'the 95% worst-case interval is R\'s');
  assert.ok(r90.worst.ciLower > r95.worst.ciLower + 0.1 && r90.worst.ciUpper < r95.worst.ciUpper - 0.1, 'the 90% one is narrower');
  const rs = P.svalue({ yi: Y, vi: V, modelType: 'robust', favorPositive: true, q: 0.1, alphaSelect: 0.10 });
  assert.ok(Math.abs(rs.ci.value - 8.20850330849635) > 1, `robust S-value at a cut-off of 0.10 is ${rs.ci.value}, not the 0.05 value 8.2085`);
});

test('P15: the S-value is where the page\'s own corrected estimate (or interval limit) reaches q, and not before', () => {
  for (const modelType of MODELS) for (const [q0, part, key] of [[0.4, 'estimate', 'estimate'], [0.1, 'ci', 'ciLower'], [null, 'ci', 'ciLower']]) {
    // null: a q just inside the uncorrected lower limit
    const q = q0 === null ? 0.9 * P.meta({ yi: Y, vi: V, modelType, favorPositive: true, selectionRatio: 1 }).stats.ciLower : q0;
    const s = P.svalue({ yi: Y, vi: V, modelType, favorPositive: true, q });
    assert.equal(s[part].status, 'ok', `${modelType} q ${q} ${part}`);
    const f = (eta) => P.meta({ yi: Y, vi: V, modelType, favorPositive: true, selectionRatio: eta }).stats[key] - q;
    assert.ok(Math.abs(f(s[part].value)) < 1e-10);
    for (let i = 0; i < 300; i++) { const eta = 1 + (s[part].value - 1) * i / 300; assert.ok(f(eta) > 0, `already at q at ratio ${eta}`); }
  }
});

test('P15: worst case = meta-analysis of the nonaffirmative studies only; "not possible" when it is still beyond q', () => {
  const m = P.meta({ yi: Y, vi: V, modelType: 'fixed', favorPositive: true, selectionRatio: 4, returnWorstMeta: true });
  let sw = 0, swy = 0;
  m.affirmative.forEach((a, i) => { if (!a) { sw += 1 / V[i]; swy += Y[i] / V[i]; } });
  assert.ok(rel(m.worst.estimate, swy / sw) < 1e-14 && rel(m.worst.se, Math.sqrt(1 / sw)) < 1e-14);
  assert.ok(rel(m.worst.estimate, 0.355138921641192) < 1e-12 && rel(m.worst.ciLower, 0.0490616474948959) < 1e-11);   // R
  // the corrected estimate tends to it and never passes it
  let prev = Infinity;
  for (const eta of [1, 2, 5, 20, 100, 1e3, 1e6, 1e9]) { const e = P.meta({ yi: Y, vi: V, modelType: 'fixed', favorPositive: true, selectionRatio: eta }).stats.estimate; assert.ok(e < prev && e > m.worst.estimate); prev = e; }
  assert.ok(prev - m.worst.estimate < 1e-8);
  assert.equal(P.svalue({ yi: Y, vi: V, modelType: 'fixed', favorPositive: true, q: 0.3 }).estimate.status, 'not-possible');   // 0.3 < 0.355
  assert.equal(P.svalue({ yi: Y, vi: V, modelType: 'fixed', favorPositive: true, q: 0.36 }).estimate.status, 'ok');
});

test('P15: one nonaffirmative study: the worst case is that study with a normal interval, with or without the small-sample correction (the rule R uses)', () => {
  for (const modelType of MODELS) for (const small of [true, false]) {
    const m = P.meta({ yi: Y3, vi: V3, modelType, small, favorPositive: true, selectionRatio: 4, returnWorstMeta: true });
    assert.equal(m.kNonaffirmative, 1);
    assert.equal(m.worst.estimate, 0.02); assert.equal(m.worst.se, 0.2); assert.equal(m.worst.df, null);
    assert.ok(Math.abs(m.worst.ciLower - -0.371992796908011) < 1e-12 && Math.abs(m.worst.ciUpper - 0.411992796908011) < 1e-12);   // R, small = TRUE
  }
  const f = P.meta({ yi: Y3, vi: V3, modelType: 'fixed', favorPositive: true, selectionRatio: 4 }).stats;
  assert.ok(rel(f.estimate, 0.455) < 1e-12 && rel(f.ciLower, 0.244500962885074) < 1e-11);   // R
});

test('P9: extreme inputs are refused with a reason or give finite numbers', () => {
  const refused = (o, re) => assert.throws(() => P.meta({ selectionRatio: 4, ...o }), (e) => typeof e.userMessage === 'string' && re.test(e.userMessage));
  for (const modelType of MODELS) {
    refused({ yi: [0.5], vi: [0.01], modelType }, /At least 2 studies/);
    refused({ yi: [0.5, 0.6, 0.7], vi: [0.01, 0.01, 0.01], modelType }, /no nonaffirmative studies/);
    refused({ yi: [0.05, 0.06, -0.07], vi: [0.01, 0.01, 0.01], modelType }, /no affirmative studies/);
    refused({ yi: [0, 0, 0], vi: [0.01, 0.04, 0.02], modelType }, /no affirmative studies/);
    refused({ yi: [0.5, 0.1, 0.2], vi: [0, 0.04, 0.02], modelType }, /variance must be above 0/);
    refused({ yi: [0.5, 0.1, 0.2], vi: [-0.1, 0.04, 0.02], modelType }, /variance must be above 0/);
    refused({ yi: [0.5, NaN, 0.2], vi: [0.01, 0.04, 0.02], modelType }, /not a number/);
    refused({ yi: Y, vi: V, modelType, selectionRatio: 0.5 }, /1 or above/);
    refused({ yi: Y, vi: V, modelType, alphaSelect: 0 }, /between 0 and 1/);
    refused({ yi: Y, vi: V, modelType, ciLevel: 1 }, /between 0 and 1/);
    refused({ yi: Y, vi: V, modelType, selectionTails: 3 }, /1- or 2-tailed/);
    // tiny SE, |z| = 50 (two-sided p underflows towards 0), an effect of exactly 0, two studies
    for (const [yi, vi] of [[[0.5, 0.1, 0.2, 0.3], [1e-12, 0.04, 0.02, 0.03]], [[50, 0.1, 0.2, 0.3], [1, 0.04, 0.02, 0.03]], [[0.5, 0, 0.2, 0.6], [0.01, 0.04, 0.02, 0.01]], [[0.5, 0.1], [0.01, 0.04]]]) {
      const m = P.meta({ yi, vi, modelType, selectionRatio: 4, returnWorstMeta: true });
      for (const k of [...KEYS, 'pValue']) { assert.ok(Number.isFinite(m.stats[k]), `${modelType} ${k}`); assert.ok(Number.isFinite(m.worst[k])); }
      const s = P.svalue({ yi, vi, modelType });
      for (const part of ['estimate', 'ci']) assert.ok(['ok', 'not-possible', 'already', 'above-max'].includes(s[part].status) && (s[part].value === null || Number.isFinite(s[part].value)));
    }
    // a study exactly at the cut-off is not affirmative (p < alpha, as in R)
    const zc = P.qnormUpper(0.025);
    const edge = P.meta({ yi: [zc * 0.1, 0.5, 0.02, 0.1], vi: [0.01, 0.01, 0.02, 0.04], modelType, selectionRatio: 2, alphaSelect: 2 * require(path.join(root, 'shared/upper-tail.js')).pnormUpper(zc) });
    assert.equal(edge.affirmative[0], false);
  }
});

test('P14 and the HTA engine: options reach the engine, and a run does not depend on the run before it', () => {
  const eng = new F.AdvancedPublicationBias();
  const data = Y.map((y, i) => ({ effect: y, se: Math.sqrt(V[i]) })), other = Y3.map((y, i) => ({ effect: y, se: Math.sqrt(V3[i]) }));
  const pick = (r) => JSON.stringify([r.publicationBias.corrected, r.publicationBias.worstCase, r.publicationBias.sValue, r.publicationBias.kAffirmative, r.publicationBias.curve]);
  const first = pick(eng.mathurVanderWeele(data, { selectionRatio: 4, q: 0.1 }));
  eng.mathurVanderWeele(other, { selectionRatio: 9, q: 0, modelType: 'fixed', alphaSelect: 0.10, ciLevel: 0.90 });
  assert.equal(pick(eng.mathurVanderWeele(data, { selectionRatio: 4, q: 0.1 })), first);
  const r = eng.mathurVanderWeele(data, { selectionRatio: 4, q: 0.1, modelType: 'fixed', alphaSelect: 0.10, ciLevel: 0.90 }).publicationBias;
  assert.equal(r.kAffirmative, 6);
  assert.ok(rel(r.corrected.ciLower, 0.30635818737149) < 1e-9 && rel(r.worstCase.ciLower, -0.0103653716884632) < 1e-9);   // R, as above
  assert.equal(r.sValue.ci.status, 'ok');
  // a failed correction leaves no number of an earlier run in the result
  const none = eng.mathurVanderWeele([{ effect: 0.05, se: 0.1 }, { effect: 0.06, se: 0.1 }, { effect: -0.07, se: 0.1 }], { selectionRatio: 4 });
  assert.equal(none.publicationBias.corrected, null); assert.match(none.publicationBias.error, /no affirmative studies/);
  assert.ok(Number.isNaN(none.sensitivityAnalysis.adjustedForSelection));
});
