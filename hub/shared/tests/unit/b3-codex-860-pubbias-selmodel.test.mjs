// Codex review of #860 (pubbias-tests selection-model panel), finding 1: the beta selection model accepted a false optimum.
// On dat.hannum2020 (limit-ma corpus id dat.hannum2020::001, k = 35) one of the panel's extra starting points ran to
// mu = -581.46, tau^2 = 228.4, delta = (1e-5, 100), where every selection probability A_i is ~1e-319 (subnormal, its mass at
// the edge of the integration window). The panel reported logLik 14.6460, LRT chi^2(2) = 28.64, p = 6.05e-7 there.
// R 4.5.1, metafor 4.8-0:
//   res <- rma(yi, vi, method = "ML"); s <- selmodel(res, type = "beta", skiphet = TRUE)
//     logLik 2.119318735, LRTp 0.1667712267, mu 0.4070773284, tau2 0.08516959779, delta 0.9159990833 6.401062709
//   restarted there with control = list(reltol = 1e-10, ndeps = rep(1e-5, 4), maxit = 1000, intCtrl = list(rel.tol = 1e-9)):
//     logLik 2.119256219, LRTp 0.1667816528, mu 0.4070695669, tau2 0.08517176357, delta 0.9159957966 6.401109288
//   metafor:::.selmodel.ll.cont at the panel's old point (mu -581.457, tau2 228.417, delta 1.0000000000848526e-05, 100),
//   rel.tol 1e-11: logLik -11.18245819 (not 14.646): the panel's maximum was an artefact of underflowed integrals.
//   metafor:::.selmodel.ll.cont, rel.tol 1e-11, at R's own default optimum: 2.119256216; at the panel's new optimum
//   (mu 0.4070695, tau2 0.0851718, delta 0.9159958 6.401138): 2.119256219, i.e. the panel's maximum is not below R's.
// Same artefact on dat.mccurdy2020::001 (k = 1653): the old panel reported logLik 3543.44, LRT p 0 at mu = -1934.49,
// tau^2 = 2525.29, delta = (1e-5, 100); metafor's likelihood there is not finite (llAt = Inf, log A_i underflows to -Inf).
// Fixed panel: logLik 109.32274 at mu 0.534523, tau2 0.0642191, delta 0.783602 6.419460; R ll.cont there 109.3227309
// (ML model without selection: panel and R 72.02389116).
// The panel's example data (pubbias-tests/index.html default studies), same call: R logLik 14.10817 (def) / 14.10909 (tight),
//   LRTp 0.002748781 / 0.00274626; delta 0.48877 63.187 / 0.48950 63.308 (unchanged by the fix).
// Second Codex re-review of #860: stepfun SEs with tiny tau^2, and beta starts under rescaling: see the block below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const S = require('../../../../pubbias-tests/selmodel-panel.js');
const corpus = JSON.parse(readFileSync(new URL('../../../../limit-ma/validate/corpus/corpus.json', import.meta.url), 'utf8'));
const data = (id) => { const d = corpus.find((x) => x.id === id); return { yi: d.te, vi: d.se.map((s) => s * s) }; };

test('dat.hannum2020 beta: the reported maximum is metafor\'s (logLik 2.1193, LRT p 0.1668), not the underflow artefact', () => {
  const { yi, vi } = data('dat.hannum2020::001');
  const r = S.fit(yi, vi, { type: 'beta' });
  assert.ok(Math.abs(r.ll - 2.119318735) < 2e-4, 'logLik ' + r.ll);
  assert.ok(Math.abs(r.LRTp - 0.1667712267) < 1e-4, 'LRT p ' + r.LRTp);
  assert.ok(Math.abs(r.mu - 0.4070773284) < 1e-3, 'mu ' + r.mu);
  assert.ok(Math.abs(r.tau2 - 0.08516959779) < 1e-3, 'tau2 ' + r.tau2);
  assert.ok(Math.abs(r.delta[0].estimate - 0.9159990833) < 1e-3 && Math.abs(r.delta[1].estimate - 6.401062709) < 1e-2, 'delta ' + r.delta.map((d) => d.estimate));
  // no start is reported as a "higher" or "lower local maximum" from below the model without selection
  for (const v of r.optima) assert.ok(!(v > r.ll + 1e-6), 'a start ended above the reported maximum: ' + v);
});

test('the false point is not evaluable: every A_i underflows there, so the optimiser cannot settle on it', () => {
  const { yi, vi } = data('dat.hannum2020::001');
  const M = S._prepare(yi, vi, S._spec('beta'));
  M.relTol = 1e-12;
  const f = S._nll(M, -581.4574340977146, 228.4165029283751, [1.0000000000848526e-05, 100], false).f;
  assert.equal(f, Infinity);
});

test('dat.mccurdy2020: the old spurious point (logLik 3543 at mu -1934) is not evaluable either', () => {
  const { yi, vi } = data('dat.mccurdy2020::001');
  const M = S._prepare(yi, vi, S._spec('beta'));
  M.relTol = 1e-12;
  assert.equal(S._nll(M, -1934.4932986310703, 2525.288878301042, [0.000010000000000608957, 100], false).f, Infinity);
  // the fixed optimum is evaluable and equals R's likelihood there (109.3227309)
  const f = S._nll(M, 0.5345231403600692, 0.06421906979951685, [0.7836022844467865, 6.419460096549712], false).f;
  assert.ok(Math.abs(-f - 109.3227309) < 1e-4, 'logLik ' + -f);
});

test('the page example (R: LRT p 0.00275, logLik 14.109) is unchanged', () => {
  const ex = [[0.25, 0.08], [0.18, 0.10], [0.40, 0.15], [0.30, 0.09], [0.12, 0.07], [0.55, 0.20], [0.22, 0.08], [0.32, 0.12], [0.45, 0.17], [0.28, 0.10]];
  const r = S.fit(ex.map((x) => x[0]), ex.map((x) => x[1] * x[1]), { type: 'beta' });
  assert.ok(Math.abs(r.ll - 14.10909007) < 1e-4, 'logLik ' + r.ll);
  assert.ok(Math.abs(r.LRTp - 0.00274626037) < 2e-5, 'LRT p ' + r.LRTp);
});

// ---- Second Codex re-review of #860 ----
// Finding 1: step-function SEs when tau^2 is tiny. The Hessian step was 1e-4 absolute where |x| < 1.8e-5, i.e. larger
// than tau^2 itself: the minus step crossed tau^2 = 0 and SE(tau^2) was wrong (also SE(mu), SE(delta)). Rescaling the
// data (yi / c, vi / c^2) must scale SE(mu) by 1/c and SE(tau^2) by 1/c^2. R 4.5.1, metafor 4.8-0:
//   res <- rma(yi, vi, method = "ML"); s <- selmodel(res, type = "stepfun", steps = 0.025)
//   dat.begg1989::001     unscaled: tau2 0.007291746147 se 0.02758399827 se.tau2 0.004761510011
//                         yi/100, vi/1e4: tau2 7.265014762e-07 se 0.0002767211563 se.tau2 9.187245766e-07 (default: numDeriv
//                           step 0.1 x + 1e-4 crosses tau2 = 0); control = list(hessianCtrl = list(r = 6, zero.tol = 0)):
//                           se 0.0002765452141 se.tau2 4.781212596e-07
//   dat.debruin2009::001  unscaled: tau2 0.02336765962 se 0.04916806792 se.tau2 0.01220902744; yi/100: Hessian not invertible
//   dat.anand1999::001    unscaled: tau2 0.02128978163 se 0.06117928974 se.tau2 0.01995421798
//                         yi/100: se 0.0006229639766 se.tau2 2.034416666e-06 (default); zero.tol = 0: 0.0006123168651 1.999958532e-06
//   dat.hart1999::002 (as is, tau2 1.59e-5 < 1.8e-5): se 0.008429810282 se.tau2 0.0002623139779 (R's optimum, logLik 14.86235;
//                         the panel's is higher, 14.86290, tau2 1.69e-5)
// Panel before the fix, yi/100: begg se.tau2 1.328e-6 (x2.79), debruin 4.105e-7 (x0.336, 66% too small), anand 1.656e-5 (x8.3);
// hart1999 0.000366 (+39%). After: begg 4.7617e-7, debruin 1.22176e-6, anand 1.99542e-6, i.e. R's unscaled SEs / 100^2.
// Finding 2: beta starts did not scale with the data. On some data the unscaled fit missed the higher maximum that the
// fit on yi/2, vi/4 found, and vice versa; the logLik must agree up to the Jacobian k log c. R (beta, default):
//   dat.anker2025::004   logLik 4.87933466 (yi/2: 4.87924584 + k log 2); restarted at the panel's optimum
//     (control = list(beta.init, tau2.init, delta.init, reltol = 1e-10, intCtrl = list(rel.tol = 1e-10))): 4.956314881,
//     mu -1.16617 tau2 0.138067 delta 18.7766 2.12279 (= the panel's point; R ll.cont there, rel.tol 1e-11: 4.9563148837)
//   dat.roever2022::001  logLik -54.94189066 (yi/2: -54.94122922 + k log 2); restarted: -54.3568648808 (ll.cont -54.3568648815)
//   panel before the fix (logLik - k log c): anker c=1 4.87958, c=2 4.95631; roever c=1 -54.94065, c=2 -54.35686;
//   page example c=100 13.55840 (c=1: 14.10911; R restarted from the panel's optimum: 14.10911427).
//   dat.collins1985b::003: panel before c=1 -4.96263, c=2 -4.05243; R default -4.96270222. There R's integrate() is
//     unreliable (ll.cont at the panel's optimum -4.03968 at rel.tol 1e-11 and 1e-13; a 2e6-point trapezoid gives -4.0524256,
//     the panel's value), so only scale agreement is tested.
const scaled = (id, c) => { const { yi, vi } = data(id); return { yi: yi.map((y) => y / c), vi: vi.map((v) => v / c / c), k: yi.length }; };
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

test('stepfun, tiny tau^2 (data / 100): SEs are R\'s unscaled SEs rescaled, not distorted by a step across tau^2 = 0', () => {
  const R = { 'dat.begg1989::001': [0.02758399827, 0.004761510011], 'dat.debruin2009::001': [0.04916806792, 0.01220902744], 'dat.anand1999::001': [0.06117928974, 0.01995421798] };
  for (const [id, [se, seT]] of Object.entries(R)) {
    const d = scaled(id, 100), r = S.fit(d.yi, d.vi, { type: 'stepfun', steps: [0.025] });
    assert.ok(r.tau2 < 1e-5, id + ' tau2 ' + r.tau2);
    assert.ok(rel(r.seTau2 * 1e4, seT) < 2e-3, `${id} SE(tau2) x 1e4 ${r.seTau2 * 1e4} vs R ${seT}`);
    assert.ok(rel(r.se * 100, se) < 2e-3, `${id} SE(mu) x 100 ${r.se * 100} vs R ${se}`);
    assert.ok(r.notes.some((n) => /steps across tau² = 0/.test(n)), id + ': note on metafor\'s Hessian at the boundary');
    // identical to the unscaled fit
    const u = data(id), r1 = S.fit(u.yi, u.vi, { type: 'stepfun', steps: [0.025] });
    assert.ok(rel(r.seTau2 * 1e4, r1.seTau2) < 1e-5 && rel(r.se * 100, r1.se) < 1e-5, id + ' scale invariance');
    assert.ok(!r1.notes.some((n) => /steps across/.test(n)), id + ': no boundary note when tau2 is not tiny');
  }
  // begg / 100 against R with a relative-step Hessian on the same data (R's optimum differs slightly: tau2 7.265e-7)
  const d = scaled('dat.begg1989::001', 100), r = S.fit(d.yi, d.vi, { type: 'stepfun', steps: [0.025] });
  assert.ok(rel(r.seTau2, 4.781212596e-07) < 1e-2 && rel(r.se, 0.0002765452141) < 1e-2, 'vs R zero.tol = 0: ' + r.seTau2 + ' ' + r.se);
});

test('stepfun, dat.hart1999::002 (tau^2 1.7e-5, unscaled): SE(tau^2) near R\'s 0.000262, not 0.000366', () => {
  const { yi, vi } = data('dat.hart1999::002'), r = S.fit(yi, vi, { type: 'stepfun', steps: [0.025] });
  assert.ok(r.tau2 > 1.5e-5 && r.tau2 < 1.8e-5, 'tau2 ' + r.tau2);
  assert.ok(rel(r.seTau2, 0.0002623139779) < 2e-2, 'SE(tau2) ' + r.seTau2);
  assert.ok(rel(r.se, 0.008429810282) < 2e-3, 'SE(mu) ' + r.se);
});

test('beta: the fit does not depend on the units (yi / c, vi / c^2); logLik - k log c is the same, at R\'s restarted optimum', () => {
  const R = { 'dat.anker2025::004': [4.956314881, 4.87933466], 'dat.roever2022::001': [-54.3568648808, -54.94189066] };
  for (const [id, [llR, llDef]] of Object.entries(R)) for (const c of [1, 2]) {
    const d = scaled(id, c), r = S.fit(d.yi, d.vi, { type: 'beta' }), ll = r.ll - d.k * Math.log(c);
    assert.ok(Math.abs(ll - llR) < 1e-5, `${id} c=${c}: logLik - k log c ${ll}, R restarted ${llR}`);
    assert.ok(ll > llDef, `${id} c=${c}: not below R's default fit`);
  }
  const lls = [1, 2].map((c) => { const d = scaled('dat.collins1985b::003', c); return S.fit(d.yi, d.vi, { type: 'beta' }).ll - d.k * Math.log(c); });
  assert.ok(Math.abs(lls[0] - lls[1]) < 1e-5 && lls[0] > -4.96270222 + 0.5, 'dat.collins1985b::003 ' + lls);
  const ex = [[0.25, 0.08], [0.18, 0.10], [0.40, 0.15], [0.30, 0.09], [0.12, 0.07], [0.55, 0.20], [0.22, 0.08], [0.32, 0.12], [0.45, 0.17], [0.28, 0.10]];
  const rx = S.fit(ex.map((x) => x[0] / 100), ex.map((x) => x[1] * x[1] / 1e4), { type: 'beta' });
  assert.ok(Math.abs(rx.ll - 10 * Math.log(100) - 14.10911427) < 1e-5, 'page example / 100: ' + (rx.ll - 10 * Math.log(100)));
});

// Codex review of d822552c: the tau^2 = 0 start cannot leave tau^2 = 0 (the log tau^2 gradient is zero there), and the
// panel reported that point (logLik 28.8973, LRT p 0.3361) although raising tau^2 to 1e-7 already increases the
// likelihood. R 4.6.0, metafor 5.2.1: selmodel(rma(yi, sei^2, method = "ML"), type = "beta", skiphet = TRUE) stops at
// logLik 28.476151 by default; restarted (beta.init -0.0074, tau2.init 1e-5, delta.init c(0.13, 1.2)) it reaches
// logLik 29.051705, mu -0.0075506, tau2 8.744e-6, LRT p 0.288019 (Codex's tighter run: 29.051861723, tau2 8.5452e-6).
test('beta, risk differences: a tau^2 = 0 point that is not a maximum is not reported', () => {
  const yi = [-.0075, .0419, .0404, .0242, .0007, .0504, .0359, .0614, .0375, .0033, -.0096, -.0056];
  const vi = [.0041, .0225, .0202, .0111, .0243, .0292, .0087, .0316, .0167, .0096, .0096, .0301].map((s) => s * s);
  const r = S.fit(yi, vi, { type: 'beta' });
  assert.ok(r.ll >= 29.051705 - 1e-6, 'logLik ' + r.ll);
  assert.ok(r.tau2 > 0, 'tau2 ' + r.tau2);
  assert.ok(Math.abs(r.LRTp - 0.287974117) < 2e-4, 'LRT p ' + r.LRTp);
  // the same fit on data x 10 (the scale on which the higher maximum was already found): logLik - k log 10
  const r10 = S.fit(yi.map((x) => 10 * x), vi.map((v) => 100 * v), { type: 'beta' });
  assert.ok(Math.abs(r10.ll + 12 * Math.log(10) - r.ll) < 1e-6, r10.ll + 12 * Math.log(10) + ' vs ' + r.ll);
});
