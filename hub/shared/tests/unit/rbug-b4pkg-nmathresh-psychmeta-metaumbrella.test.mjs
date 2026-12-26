// Pins against the faults found in nmathresh 0.1.6, psychmeta 2.7.0 and metaumbrella 1.1.0 (audit of 24 Dec 2026;
// register: mbnmadose_nmathresh_psychmeta_metaumbrella_register.md, rows T1-T5, P1-P6, U1-U6). Each fault was
// reproduced in R first (the R numbers quoted below are from those runs). These tests state what the allmeta pages
// do on the same inputs. They claim nothing beyond the inputs tested.
//   T2, T3 (smallest-difference rule of the threshold analysis): the HTA page shared them; fixed and pinned in
//   hta-nma-threshold-mcid-exact.test.mjs (separate change).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* ------------------------------------------------------------------ nmathresh */
const F = require(path.join(root, 'HTA/src/engine/frontierMeta.js'));
const TA = new F.ThresholdAnalysis();

// T1. recon_vcov() returns the likelihood variances in the order 1v2, 1v3, 1v4, 2v3 whatever the row order of X:
// rows 1v4, 1v2, 2v3, 1v3 with variances 0.4, 0.1, 0.3, 0.2 came back as 0.1, 0.2, 0.4, 0.3, and nma_thresh then
// reported -0.0583 / 1.16 / 0.933 / 0.525 where the thresholds are -0.2333 / 0.58 / 0.70 / 0.35.
// The HTA page never reconstructs the covariance: it is built from the study rows together with the design.
const T1 = [
  { study: 's14', t1: 'T4', t2: 'T1', te: 1.0, se: Math.sqrt(0.4) },
  { study: 's12', t1: 'T2', t2: 'T1', te: 0.5, se: Math.sqrt(0.1) },
  { study: 's23', t1: 'T3', t2: 'T2', te: 0.2, se: Math.sqrt(0.3) },
  { study: 's13', t1: 'T3', t2: 'T1', te: 0.8, se: Math.sqrt(0.2) },
];
const T1_TRUE = { s14: [-0.7 / 3, Infinity, ['T3'], null], s12: [-Infinity, 0.58, null, ['T2']], s23: [-2.9, 0.70, ['T2'], ['T3']], s13: [-Infinity, 0.35, null, ['T3']] };

test('T1: thresholds follow each study row, in any row order (R true values: -0.2333, 0.58, -2.9 / 0.70, 0.35)', () => {
  const perms = [[0, 1, 2, 3], [1, 3, 0, 2], [3, 2, 1, 0], [2, 0, 3, 1]];
  for (const p of perms) {
    const r = TA.phillippoThreshold(p.map((i) => T1[i]), { higherIsBetter: true, reference: 'T1' });
    assert.deepEqual(r.currentBest, ['T4']);
    assert.ok(near(r.treatments.find((t) => t.treatment === 'T2').effect, 0.5166666666666667, 1e-12));
    assert.equal(r.thresholds.length, 4);
    for (const t of r.thresholds) {
      const [lo, hi, nlo, nhi] = T1_TRUE[t.study];
      // the page writes a data point as the later-named arm against the earlier one or the reverse: compare in the row's own direction
      const row = T1.find((x) => x.study === t.study), same = t.treatment === row.t1;
      const L = same ? t.thresholdLower : -t.thresholdUpper, H = same ? t.thresholdUpper : -t.thresholdLower;
      const NL = same ? t.newBestLower : t.newBestUpper, NH = same ? t.newBestUpper : t.newBestLower;
      assert.ok(lo === L || near(lo, L, 1e-12), `${t.study} lower ${L} (order ${p})`);
      assert.ok(hi === H || near(hi, H, 1e-12), `${t.study} upper ${H} (order ${p})`);
      assert.deepEqual(NL, nlo); assert.deepEqual(NH, nhi);
    }
  }
});

// T5. thresh_2d() labels the boundaries with the internal treatment number when trt.code is used (codes 10..60:
// labels 1, 2, 3, 5 where nma_thresh itself names 10, 20, 30, 60). The page has no two-dimensional plot (not
// applicable); what it does print is the name of the new choice, pinned here with numeric-looking names.
test('T5 (analogue): treatments named 10..60 are reported by name, never by position', () => {
  const ed = [[1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [2, 5], [4, 5], [1, 6], [5, 6], [3, 6]];
  const v = [0.05, 0.08, 0.06, 0.09, 0.07, 0.05, 0.06, 0.08, 0.07, 0.05], y = [0.5, 0.9, 0.3, 0.7, -0.1, 0.6, 0.5, 1.0, -0.2, 0.2];
  const rows = (name) => ed.map((e, i) => ({ study: 's' + (i + 1), t1: name(e[1]), t2: name(e[0]), te: y[i], se: Math.sqrt(v[i]) }));
  const num = TA.phillippoThreshold(rows((k) => String(k * 10)), { higherIsBetter: true, reference: '10' });
  const abc = TA.phillippoThreshold(rows((k) => 'ABCDEF'[k - 1]), { higherIsBetter: true, reference: 'A' });
  assert.deepEqual(num.currentBest, ['50']);                      // R: k* = 50, d = 0.5369 0.8321 0.7021 1.1779 1.007
  assert.ok(near(num.treatments.find((t) => t.treatment === '50').effect, 1.1779, 5e-5));
  const code = (s) => (s === null ? null : s.map((x) => String(('ABCDEF'.indexOf(x) + 1) * 10)));
  num.thresholds.forEach((t, i) => {
    assert.deepEqual(t.newBestLower, code(abc.thresholds[i].newBestLower));
    assert.deepEqual(t.newBestUpper, code(abc.thresholds[i].newBestUpper));
    for (const s of [t.newBestLower, t.newBestUpper]) if (s) s.forEach((x) => assert.ok(['10', '20', '30', '40', '60'].includes(x), 'named ' + x));
    assert.ok(t.thresholdLower === abc.thresholds[i].thresholdLower && t.thresholdUpper === abc.thresholds[i].thresholdUpper);
  });
  // R (nma_thresh, same network, lower / upper new choice): data point 1: 60 / 20, 2: 10 / 30, 3: 20 / 30, 5: 60 / 40
  const pick = (i) => [num.thresholds[i].newBestLower, num.thresholds[i].newBestUpper].map((s) => (s ? s.join('+') : 'NA')).join(' ');
  assert.equal(pick(0), '60 20'); assert.equal(pick(1), '10 30'); assert.equal(pick(2), '20 30'); assert.equal(pick(4), '60 40');
});

/* ------------------------------------------------------------------ psychmeta */
// P1. var_error_delta(): 0.0652 for nc = ne = 50, delta 0.5 (exact 0.0445, simulation 0.0445); 0.598 for nc = 10,
// ne = 200, delta 0.8 (exact 0.192); with ne = NA 0.0181 for n = 60, delta 0.3 (exact 0.0734).
// The converter's Glass measure (SMD1, metafor's escalc formula) is pinned against the exact variance of the
// bias-corrected estimator (noncentral t): it is the usual large-sample formula, a few per cent below the exact
// value, and 18% below with only 10 controls. It shows neither psychmeta's 1.5 to 3 times too large nor its 4 times too small.
const Acc = require(path.join(root, 'shared/effect-size-accuracy.js'));
const win = { AlmEffectAccuracy: Acc };
vm.runInNewContext(fs.readFileSync(path.join(root, 'effect-size-converter/es-plus.js'), 'utf8'),
  { window: win, document: { readyState: 'loading', addEventListener() {}, getElementById() { return null; } }, Number, Math, RangeError, Error, console });
const Es = win.AlmEsPlus;
function lgamma(x) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 1.208650973866179e-3, -5.395239384953e-6]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (let j = 0; j < 6; j++) { y++; s += c[j] / y; } return -t + Math.log(2.5066282746310005 * s / x); }
function glassExact(nTreat, nCtrl, delta) {   // exact variance of J * (difference / control SD) at true effect delta
  const m = nCtrl - 1, J = Math.exp(lgamma(m / 2) - Math.log(Math.sqrt(m / 2)) - lgamma((m - 1) / 2)), nt = nTreat * nCtrl / (nTreat + nCtrl);
  return J * J * (m / ((m - 2) * nt) * (1 + nt * delta * delta) - delta * delta / (J * J));
}
test('P1: Glass delta variance in the converter (SMD1) is close to the exact variance on the audit\'s cases', () => {
  // [n treated, n control, observed delta, page vi, exact, psychmeta 2.7.0 value from the R run]
  const cases = [[50, 50, 0.5, 0.04242, 0.04310, 0.0652], [80, 20, 0.5, 0.06826, 0.07182, 0.1246], [20, 80, 0.5, 0.06403, 0.06454, 0.1246],
    [200, 10, 0.8, 0.13173, 0.15997, 0.5981], [10, 200, 0.8, 0.10659, 0.10689, 0.5981], [30, 30, 0, 0.06667, 0.06791, 0.0963]];
  for (const [n1, n2, d, vi, ex, psy] of cases) {
    const r = Es.compute('SMD1', { m1i: d, m2i: 0, sd1i: 1, sd2i: 1, n1i: n1, n2i: n2 });   // group 2 is the control (its SD standardises)
    assert.ok(near(r.vi, vi, 6e-6), `vi ${r.vi}`);
    assert.ok(near(glassExact(n1, n2, d), ex, 6e-6), `exact ${glassExact(n1, n2, d)}`);
    const ratio = r.vi / ex;
    assert.ok(ratio > 0.82 && ratio <= 1.0, `${n1}/${n2}: page / exact = ${ratio}`);
    assert.ok(psy / ex > 1.4, 'psychmeta value is the faulty one');
    assert.ok(near(r.yi, Acc.hedgesJ(n2 - 1) * d, 1e-12));           // exact correction with the control group's df
  }
});

// P2, P4, P5, P6. convert_es(): n_effective 65.3 for a Glass delta from 50 + 50 participants; AUC to r stops
// ("argument sd1 is missing"); delta to AUC stops ("object 'd' not found"); g to d uses 4(n-3) (0.5231 for n = 20;
// exact 0.5221); a short n2 is recycled silently (n1 = 50,50,50,50 with n2 = 50,10 gave rows 3 and 4 the sizes 25, 25).
// The correlation page's converter takes t, F and d only, one study per line with its own sizes; it has no
// effective-n step. Pinned: the d route equals psychmeta's (which is right), every other statistic is refused by name.
const Conv = require(path.join(root, 'correlation-ma/conv-core.js'));
test('P2/P4/P5/P6: the correlation converter takes d, t and F only; each line uses its own group sizes', () => {
  const a = Conv.convert('s1, d, 0.5, 50, 50'), b = Conv.convert('s2, d, 0.5, 50, 10');
  assert.ok(near(a.r, 0.2425356, 1e-7) && a.n === 100);              // psychmeta: r 0.2425356, n 100
  assert.ok(near(b.r, 0.1831858, 1e-7) && b.n === 60);               // psychmeta: r 0.1831858, n 60
  const all = Conv.convertAll('a, d, 0.5, 50, 50\nb, d, 0.5, 50, 10\nc, d, 0.5, 50, 50\nd, d, 0.5, 50, 10');
  assert.deepEqual(all.map((x) => x.n), [100, 60, 100, 60]);         // psychmeta with the short n2: 100, 60, 100, 60 but n1/n2 shown as 25/25 on rows 3-4
  for (const stat of ['delta', 'g', 'auc', 'A', 'cles', 'or']) {
    const x = Conv.convert(`s, ${stat}, 0.5, 50, 50`);
    assert.ok(x.error && /t, F or d/.test(x.error), stat + ' is refused, not converted');
    assert.equal(x.r, undefined);
  }
  assert.ok(Conv.convert('s, d, 0.5, 100').assumed === true);          // total N only: equal groups assumed, and said
});

// P5 (analogue): Hedges' J used by the converters is the exact gamma form, not 1 - 3/(4(n-3)).
test('P5 (analogue): g to d by the exact correction: n = 20 gives 0.52211 (psychmeta 0.52308)', () => {
  const J = Acc.hedgesJ(18);
  assert.ok(near(0.5 / J, 0.522113, 5e-7), String(0.5 / J));
  assert.ok(Math.abs(0.5 / J - 0.5230769) > 9e-4);
  assert.ok(near(0.5 / Acc.hedgesJ(8), 0.553892, 5e-7));              // n = 10: psychmeta 0.56
});

/* ------------------------------------------------------------------ metaumbrella */
// U4. umbrella(true_effect = "pooled") stops ("argument is of length zero"). The excess-significance test of the
// pubbias-tests page takes the pooled random-effects estimate as its true effect (tes(rma_fit)); pinned that it runs.
const Tes = require(path.join(root, 'pubbias-tests/tes.js'));
const Ma = require(path.join(root, 'shared/ma-core.js'));
const YI = [0.42, 0.31, 0.55, 0.18, 0.61, 0.27, 0.49, 0.36], VI = [0.031, 0.045, 0.060, 0.022, 0.085, 0.040, 0.052, 0.028];
test('U4 (analogue): excess-significance test with the pooled random-effects estimate as the true effect runs', () => {
  const re = Ma.pool(YI, VI, { method: 'REML' });
  const r = Tes.tes(YI, VI, { theta: re.mu, tau2: re.tau2 });
  assert.equal(r.k, 8);
  assert.ok(Number.isFinite(r.pval) && r.pval > 0 && r.pval <= 1);
  assert.ok(Number.isFinite(r.E) && r.E > 0 && r.E < 8 && Number.isInteger(r.O));
  assert.ok(near(r.theta, re.mu, 0));
});

// U5. umbrella(method.var = "hksj") reports the Wald z (4.47) beside the t-based p-value (5e-4) and leaves the
// prediction interval unadjusted. The shared pooling engine returns no z at all; with the Hartung-Knapp option the
// interval is t-based with the adjusted SE and the prediction interval is built from that same SE.
test('U5: Hartung-Knapp in the shared engine: CI and prediction interval both use the adjusted SE and t(k-1)', () => {
  const dl = Ma.pool(YI, VI, { method: 'DL', pi: true }), hk = Ma.pool(YI, VI, { method: 'DL', knha: true, pi: true });
  assert.equal(hk.z, undefined); assert.equal(hk.zval, undefined);
  assert.ok(near(hk.mu, dl.mu, 0) && hk.se !== dl.se);
  const t = Ma._qt(0.975, 7);
  assert.ok(near(hk.ciHi - hk.mu, t * hk.se, 1e-12));
  assert.ok(near(dl.ciHi - dl.mu, 1.959963984540054 * dl.se, 1e-9));
  assert.ok(near(hk.piHi - hk.mu, t * Math.sqrt(hk.tau2 + hk.se * hk.se), 1e-12));
  assert.ok(Math.abs((hk.piHi - hk.piLo) - (dl.piHi - dl.piLo)) > 1e-6, 'prediction interval follows the adjustment');
});
