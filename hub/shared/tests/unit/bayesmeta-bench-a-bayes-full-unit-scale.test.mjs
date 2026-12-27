// bayesmeta bench, lane A: the full Bayesian panel of bayesian-ma (bayes-full.js) must give the same answer in
// any unit of measurement. Fault class of the 24 Dec audit of bayesmeta 3.5 (findings 27 and 28): optimize()
// runs at an absolute tolerance, so modes and intervals drift when the outcome is small (data / 1000: mode of mu
// 0.320 for 0.335), and the fit fails outright at outcomes of order 1e-4 or 1e5.
// The page had the same class of fault much further out: stopping rules with an absolute floor
// (1e-14 * max(1, |x|)) made modes drift from a scale of 1e-9 and quantiles and intervals wrong, with no
// message, from 1e-12 (mu 95% limits off by 0.2 posterior SDs at 1e-14); at a scale of 1e76 and above the
// shrinkage means overflowed and the fit stopped with "Cannot read properties of undefined".
// Truth here is the fit in the original unit: every prior of this test scales with the data, so each output
// must scale exactly (tau, locations and SDs by the factor; log Bayes factors unchanged).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const BF = require(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../../bayesian-ma/bayes-full.js'));
const Y = [0.1, 0.35, -0.2, 0.8, 0.4], SE = [0.2, 0.15, 0.3, 0.25, 0.1];
const studies = (c) => Y.map((y, i) => ({ est: y * c, se: SE[i] * c }));
const KEYS = ['mode', 'median', 'mean', 'sd', 'lower', 'upper', 'slower', 'supper'];
const PRIORS = [
  (c) => ({ type: 'halfnormal', scale: 0.5 * c }),
  (c) => ({ type: 'halfcauchy', scale: 0.5 * c }),
  (c) => ({ type: 'uniform', upper: 4 * c }),
  () => ({ type: 'dumouchel' }),
  () => ({ type: 'jeffreys' }),
];
function worst(r, r0, c) {
  let m = 0, where = '';
  const groups = [['tau', r.tau, r0.tau], ['mu', r.mu, r0.mu], ['pred', r.pred, r0.pred]].concat(r.shrink.map((s, i) => ['study ' + (i + 1), s, r0.shrink[i]]));
  for (const [name, q, q0] of groups) for (const key of KEYS) {
    if (q0[key] == null) { assert.equal(q[key], null, name + '.' + key); continue; }
    const d = Math.abs(q[key] / c - q0[key]);       // the reference outputs are of order 0.1 to 1
    if (!(d <= m)) { m = d; where = name + '.' + key; }
  }
  return { m, where };
}
for (const mkPrior of PRIORS) {
  const name = mkPrior(1).type;
  const r0 = BF.fit(studies(1), { tauPrior: mkPrior(1) });
  for (const e of [-100, -30, -14, -12, -9, -4, -3, 3, 5, 30, 76, 100]) {
    test(`${name}: data and prior scale times 1e${e} gives the same fit`, () => {
      const c = Math.pow(10, e);
      const r = BF.fit(studies(c), { tauPrior: mkPrior(c) });
      const w = worst(r, r0, c);
      assert.ok(w.m <= 1e-6, `largest difference after rescaling ${w.m.toExponential(2)} at ${w.where}`);
      if (r0.log_bf_tau0 != null) assert.ok(Math.abs(r.log_bf_tau0 - r0.log_bf_tau0) <= 1e-9, 'log BF for tau = 0 is unit-free');
      assert.equal(r.mu.multimodal, false); assert.equal(r.tau.multimodal, false);
    });
  }
}
test('normal effect prior: scale times 1e-12 and 1e80 give the same fit and Bayes factors', () => {
  const o = (c) => ({ tauPrior: { type: 'halfnormal', scale: 0.5 * c }, muPrior: { type: 'normal', mean: 0.1 * c, sd: 2 * c } });
  const r0 = BF.fit(studies(1), o(1));
  for (const c of [1e-12, 1e80]) {
    const r = BF.fit(studies(c), o(c)), w = worst(r, r0, c);
    assert.ok(w.m <= 1e-6, `x${c}: ${w.m.toExponential(2)} at ${w.where}`);
    assert.ok(Math.abs(r.log_bf_mu0 - r0.log_bf_mu0) <= 1e-9 && Math.abs(r.log_bf_tau0 - r0.log_bf_tau0) <= 1e-9);
    assert.ok(Math.abs(r.logml - (r0.logml - Y.length * Math.log(c))) <= 1e-7 * Math.abs(r.logml), 'log marginal likelihood changes by -k log(c) only');
  }
});
test('outside the supported range the fit is refused with the study named, not a TypeError', () => {
  for (const c of [1e130, 1e-170])
    assert.throws(() => BF.fit(studies(c), { tauPrior: { type: 'dumouchel' } }), /Study 1 SE = .*outside the supported numerical range.*Rescale/);
});
