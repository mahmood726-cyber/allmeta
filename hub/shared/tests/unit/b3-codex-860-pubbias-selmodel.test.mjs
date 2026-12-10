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
