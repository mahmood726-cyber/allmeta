// DTA package audit register (24 Dec 2026), mada row M1 and its neighbour on allmeta.
// M1: madauni(method = "MH") mixes corrected ratios with uncorrected weights (AuditC: DOR 17.9; "the true
// Mantel-Haenszel value is 29.5"). The univariate panel of dta-sroc does not mix (pinned by the earlier lane), but it
// applies the continuity correction BEFORE the Mantel-Haenszel pooling: with the default rule its DOR for AuditC is
// 28.47, with "single" 29.26, and with "none" it refuses, so the 29.5 of the register cannot be obtained. The
// Mantel-Haenszel estimator needs no correction (zero cells enter the sums as they are). The panel's numbers are kept
// (they are documented and pinned against metafor on the corrected tables); the test asks for the uncorrected
// Mantel-Haenszel estimate beside them.
// Expected values: the Mantel-Haenszel sums and the Robins-Breslow-Greenland / Greenland-Robins variances written here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { examples } from './helpers/dta-sroc-app.mjs';
import { runPanel } from './helpers/dta-sroc-panel.mjs';

const require = createRequire(import.meta.url);
const U = require('../../../../dta-sroc/uni-panel.js');
const Z = 1.959963984540054, near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const AUDITC = examples().AuditC.rows, sum = (a) => a.reduce((x, y) => x + y, 0);

// a, b = positive / negative count in the diseased; c, d = in the non-diseased (for LR-: swap test result)
function mhOR(t) {
  const N = t.map((s) => s.a + s.b + s.c + s.d), R = t.map((s, i) => s.a * s.d / N[i]), S = t.map((s, i) => s.b * s.c / N[i]);
  const P = t.map((s, i) => (s.a + s.d) / N[i]), Q = t.map((s, i) => (s.b + s.c) / N[i]), sR = sum(R), sS = sum(S);
  const v = sum(P.map((p, i) => p * R[i])) / (2 * sR * sR) + sum(P.map((p, i) => p * S[i] + Q[i] * R[i])) / (2 * sR * sS) + sum(Q.map((q, i) => q * S[i])) / (2 * sS * sS);
  return { est: sR / sS, se: Math.sqrt(v) };
}
function mhRR(t) {
  const N = t.map((s) => s.a + s.b + s.c + s.d), n1 = t.map((s) => s.a + s.b), n2 = t.map((s) => s.c + s.d);
  const R = sum(t.map((s, i) => s.a * n2[i] / N[i])), S = sum(t.map((s, i) => s.c * n1[i] / N[i]));
  const v = sum(t.map((s, i) => (n1[i] * n2[i] * (s.a + s.c) - s.a * s.c * N[i]) / (N[i] * N[i]))) / (R * S);
  return { est: R / S, se: Math.sqrt(v) };
}
const posTab = (d) => d.map((s) => ({ a: s.TP, b: s.FN, c: s.FP, d: s.TN })), negTab = (d) => d.map((s) => ({ a: s.FN, b: s.TP, c: s.TN, d: s.FP }));

test('M1 neighbour: the Mantel-Haenszel estimate on the counts as entered is given beside the one on the corrected tables', () => {
  const want = { DOR: mhOR(posTab(AUDITC)), posLR: mhRR(posTab(AUDITC)), negLR: mhRR(negTab(AUDITC)) };
  assert.equal(want.DOR.est.toFixed(1), '29.5');                                        // the register's "true Mantel-Haenszel value"
  for (const type of ['DOR', 'posLR', 'negLR']) {
    const r = U.pool(AUDITC, { type, method: 'MH' }), w = want[type];
    assert.ok(r.uncorrected, type + ': uncorrected estimate present');
    assert.ok(near(r.uncorrected.ratio, w.est, 1e-12) && near(r.uncorrected.se, w.se, 1e-12), `${type}: ${r.uncorrected.ratio} vs ${w.est}`);
    assert.ok(near(r.uncorrected.ratio_lower, w.est * Math.exp(-Z * w.se), 1e-9) && near(r.uncorrected.ratio_upper, w.est * Math.exp(Z * w.se), 1e-9));
  }
  // the panel's own numbers do not move: corrected tables (0.5 to every cell of every study, the default rule)
  const c = AUDITC.map((s) => ({ TP: s.TP + 0.5, FN: s.FN + 0.5, FP: s.FP + 0.5, TN: s.TN + 0.5 }));
  const d = U.pool(AUDITC, { type: 'DOR', method: 'MH' });
  assert.ok(near(d.ratio, mhOR(posTab(c)).est, 1e-12) && near(d.se, mhOR(posTab(c)).se, 1e-12));
  assert.equal(d.ratio.toFixed(2), '28.47');
  assert.equal(U.pool(AUDITC, { type: 'DOR', method: 'MH', control: 'single' }).ratio.toFixed(2), '29.26');
});

test('M1 neighbour: no uncorrected value where none applies', () => {
  const S7 = [[80, 40, 20, 160], [95, 5, 5, 95], [60, 30, 40, 170], [88, 12, 12, 88]].map((a) => ({ TP: a[0], FP: a[1], FN: a[2], TN: a[3] }));
  assert.equal(U.pool(S7, { type: 'DOR', method: 'MH' }).uncorrected, null, 'nothing was corrected: the table already is the uncorrected estimate');
  assert.equal(U.pool(AUDITC, { type: 'DOR', method: 'DSL' }).uncorrected, undefined, 'inverse-variance pooling needs finite study values');
  // every study without false negatives: the Mantel-Haenszel odds ratio divides by 0 without a correction
  const noFN = S7.map((s) => ({ ...s, TP: s.TP + s.FN, FN: 0 }));
  const r = U.pool(noFN, { type: 'DOR', method: 'MH' });
  assert.equal(r.uncorrected, null); assert.ok(Number.isFinite(r.ratio));
});

test('M1 neighbour: the panel prints the uncorrected Mantel-Haenszel values under the table when a correction was applied', () => {
  const rows = AUDITC.map((s) => ({ study: s.label, TP: s.TP, FP: s.FP, FN: s.FN, TN: s.TN }));
  const r = runPanel('dta-sroc/uni-panel.js', 'alm-unipanel', 'dtauni-run', rows, { 'dtauni-method': 'MH' });
  assert.match(r.text, /Diagnostic odds ratio 28\.473 /);                                 // the table as before
  assert.match(r.html, /id="dtauni-mhraw"/);
  const w = mhOR(posTab(AUDITC)), p = mhRR(posTab(AUDITC)), n = mhRR(negTab(AUDITC)), f = (x) => x.toFixed(3);
  assert.ok(r.text.includes(`DOR ${f(w.est)} (${f(w.est * Math.exp(-Z * w.se))} to ${f(w.est * Math.exp(Z * w.se))})`), r.text.slice(0, 1500));
  assert.ok(r.text.includes(`LR+ ${f(p.est)} (`) && r.text.includes(`LR− ${f(n.est)} (`));
  assert.match(r.text, /does not need a continuity correction/);
  const dsl = runPanel('dta-sroc/uni-panel.js', 'alm-unipanel', 'dtauni-run', rows, { 'dtauni-method': 'DSL' });
  assert.doesNotMatch(dsl.html, /dtauni-mhraw/);
});
