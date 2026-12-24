// Pins for the faults found by the pc2 test batteries on mada 0.5.12 and diagmeta 0.5-1
// (24 Dec 2026; rows N-1, N-4 to N-7 and N-11 of AUDIT_DTA_PACKAGES.csv).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const B = require(path.join(root, 'shared/dta-bivariate.js'));
const U = require(path.join(root, 'dta-sroc/uni-panel.js'));
const C = require(path.join(root, 'dta-sroc/cutoffs.js'));

// N-1. SHARED WITH mada (a port). Four studies, one with TP = 0 and FP = 0. mada::reitsma(method = "ml")
// reports converged with logLik 2.55457459321047 and pooled sensitivity 0.788; the page returns the
// same fit. Direct maximisation from 20 starts (pc2, refs_for_allmeta.json, set sim01) reaches
// logLik 11.1391015350921 at mu = (-0.1349, -2.2776), sd = (2.7577, 2.1321), rho = 1.
// This test records the fact; it does not say the page's answer is the maximum.
test('N-1: the page returns mada\'s fit on sim01, and a higher likelihood exists (shared, recorded)', () => {
  const TP = [33, 83, 55, 0], FN = [5, 21, 14, 116], FP = [17, 85, 31, 0], TN = [59, 274, 73, 392];
  const rows = TP.map((_, i) => ({ tp: TP[i], fn: FN[i], fp: FP[i], tn: TN[i] }));
  const f = B.fit(rows, { method: 'ml' });
  assert.ok(Math.abs(f.logLik - 2.55457459321047) < 1e-8, 'page logLik equals mada');
  assert.ok(Math.abs(f.sens - 0.7882624508) < 1e-6);
  // the same likelihood, written out independently, at the page's point and at the direct maximum
  const st = rows.map((r) => {
    const tp = r.tp + 0.5, fn = r.fn + 0.5, fp = r.fp + 0.5, tn = r.tn + 0.5, s = tp / (tp + fn), q = fp / (fp + tn);
    return { y: [Math.log(s / (1 - s)), Math.log(q / (1 - q))], v: [1 / tp + 1 / fn, 1 / fp + 1 / tn], J: Math.log(1 / s + 1 / (1 - s)) + Math.log(1 / q + 1 / (1 - q)) };
  });
  const ll = (mu, sd, rho) => st.reduce((L, s) => {
    const a = s.v[0] + sd[0] ** 2, b = s.v[1] + sd[1] ** 2, c = rho * sd[0] * sd[1], det = a * b - c * c, r0 = s.y[0] - mu[0], r1 = s.y[1] - mu[1];
    return L - Math.log(2 * Math.PI) - 0.5 * Math.log(det) - 0.5 * (b * r0 * r0 - 2 * c * r0 * r1 + a * r1 * r1) / det + s.J;
  }, 0);
  assert.ok(Math.abs(ll(f.coef, [Math.sqrt(f.Psi[0][0]), Math.sqrt(f.Psi[1][1])], f.corRandom) - f.logLik) < 1e-9);
  const direct = ll([-0.134890007132174, -2.27763636046795], [2.7577280003077, 2.13206956879127], 0.999999999999966);
  assert.ok(Math.abs(direct - 11.1391015350921) < 1e-6);
  assert.ok(direct - f.logLik > 8.5, 'known gap: the page (like mada) stops at a lower maximum on this set');
});

// N-4. diagmeta's optimal cutoff and AUC move by up to 0.0023 when the data rows are shuffled.
test('N-4: the cutoffs panel does not depend on the order of the rows', () => {
  const ex = C.EXAMPLES['schneider.log'];
  const rows = ex.rows.map((r) => ({ study: r[0], cutoff: r[1], TP: r[2], FP: r[3], FN: r[4], TN: r[5] }));
  const pick = (a) => [a.optcut.value, a.aucExact];
  const a0 = pick(C.analyse(rows, { logCutoff: true }));
  let s = 7; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let t = 0; t < 5; t++) {
    const r = rows.slice();
    for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
    const b = pick(C.analyse(r, { logCutoff: true }));
    assert.ok(Math.abs(b[0] - a0[0]) < 1e-7 && Math.abs(b[1] - a0[1]) < 1e-9);
  }
});

// N-5 to N-7, N-11. mada and diagmeta stop with unrelated messages; the pages say what is wrong.
test('N-5..N-7, N-11: bad input is refused with a message that names the problem', () => {
  const ok = { tp: 30, fn: 5, fp: 10, tn: 60 };
  assert.throws(() => B.fit([{ tp: 0, fn: 5, fp: 10, tn: 60 }, ok, ok, ok], { correctionControl: 'none' }), /zero cell/);
  assert.throws(() => B.fit([{ tp: NaN, fn: 5, fp: 10, tn: 60 }, ok, ok, ok]), /cell counts must be non-negative numbers/);
  const u = { TP: 30, FN: 5, FP: 10, TN: 60 };
  assert.throws(() => U.pool([u], { type: 'DOR', method: 'DSL' }), /at least 2 studies/);
  assert.throws(() => U.pool([u, u, u], { type: 'dor', method: 'DSL' }), /Unknown measure dor/);
  assert.throws(() => U.pool([{ TP: NaN, FN: 5, FP: 10, TN: 60 }, u, u], { type: 'DOR', method: 'DSL' }), /must be a count/);
  assert.throws(() => C.analyse([{ study: 'A', cutoff: 1, TP: 5, FP: 5, FN: 5, TN: 5 }, { study: 'A', cutoff: 2, TP: 4, FP: 3, FN: 6, TN: 7 }], {}), /At least two studies/);
});
