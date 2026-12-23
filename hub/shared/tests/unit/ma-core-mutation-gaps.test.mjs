// Gaps found by mutation-testing shared/ma-core.js: each test fails on at least one mutant that
// the existing tests let through. Reference values are from R 4.6.0, metafor 5.2.1:
//   yi <- c(-0.30, 0.12, -0.55, 0.05, -0.20, 0.40, -0.10)
//   vi <- c(0.040, 0.090, 0.060, 0.020, 0.110, 0.150, 0.030)
//   rma(yi, vi, method = m, control = list(tol = 1e-13, threshold = 1e-13, maxiter = 10000))
// (tight tolerances: with metafor's defaults PM stops 2.4e-5 and REML 6e-7 short of the root),
// and qnorm()/qt() for the quantiles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/ma-core.js');

const yi = [-0.30, 0.12, -0.55, 0.05, -0.20, 0.40, -0.10];
const vi = [0.040, 0.090, 0.060, 0.020, 0.110, 0.150, 0.030];
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// method: [tau2, mu, se, ci.lb, ci.ub, I2]; QE = 7.7952399956 for all
const REF = {
  DL:   [0.0148986753, -0.1096539346, 0.0970840245, -0.2999351261, 0.0806272570, 23.0299515677],
  PM:   [0.0164499753, -0.1100336411, 0.0985000330, -0.3030901582, 0.0830228761, 24.8324365640],
  REML: [0.0116093436, -0.1086277354, 0.0939629282, -0.2927916905, 0.0755362197, 18.9067182166],
  ML:   [0.0010391628, -0.1019699027, 0.0824481657, -0.2635653381, 0.0596255327, 2.0442644950],
  HE:   [0.0237952381, -0.1111744030, 0.1048012727, -0.3165811231, 0.0942323171, 32.3352461773],
  HS:   [0.0052363658, -0.1054345842, 0.0873504353, -0.2766382914, 0.0657691229, 9.5154239615],
  SJ:   [0.0461162037, -0.1112857161, 0.1211345425, -0.3487050568, 0.1261336245, 48.0827236759],
  EB:   [0.0164499753, -0.1100336411, 0.0985000330, -0.3030901582, 0.0830228761, 24.8324365640],
  FE:   [0, -0.1008646492, 0.0811457691, -0.2599074342, 0.0581781359, 23.0299515677],
};

test('pool: every tau2 estimator, its mean, SE, CI, Q and I2 match metafor', () => {
  for (const [m, [t2, mu, se, lo, hi, I2]] of Object.entries(REF)) {
    const r = M.pool(yi, vi, { method: m });
    assert.equal(r.method, m); assert.equal(r.k, 7); assert.equal(r.knha, false);
    close(r.tau2, t2, 1e-8, m + ' tau2'); close(r.mu, mu, 1e-8, m + ' mu'); close(r.se, se, 1e-8, m + ' se');
    // the engine's normal quantile is Acklam's (~1.6e-9 off qnorm(0.975)), hence 1e-8 on the limits
    close(r.ciLo, lo, 1e-8, m + ' ci.lb'); close(r.ciHi, hi, 1e-8, m + ' ci.ub');
    close(r.Q, 7.7952399956, 1e-8, m + ' Q'); close(r.I2, I2, 1e-6, m + ' I2');
  }
  // the default estimator is PM, and an unknown name falls back to it
  close(M.pool(yi, vi).tau2, REF.PM[0], 1e-8, 'default');
  close(M.pool(yi, vi, { method: 'XX' }).tau2, REF.PM[0], 1e-8, 'unknown');
});

test('pool: Knapp-Hartung at 90% matches rma(test = "knha", level = 90)', () => {
  const r = M.pool(yi, vi, { method: 'REML', knha: true, level: 0.9 });
  assert.equal(r.knha, true);
  close(r.se, 0.0971338065, 1e-8, 'se'); close(r.ciLo, -0.2973762328, 1e-8, 'lb'); close(r.ciHi, 0.0801207620, 1e-8, 'ub');
  // the opt-in floor: q = Q_gen/df is about 1.07 here, so max(1, q) leaves the SE unchanged
  close(M.pool(yi, vi, { method: 'REML', knha: true, knhaFloor: true, level: 0.9 }).se, 0.0971338065, 1e-8, 'floor inactive');
  // with homogeneous data q < 1 and the floor raises the SE to sqrt(1/sum w)
  const h = M.pool([0.1, 0.11, 0.09], [0.04, 0.04, 0.04], { method: 'DL', knha: true, knhaFloor: true });
  close(h.se, Math.sqrt(0.04 / 3), 1e-12, 'floor active');
  // FE never uses Knapp-Hartung
  assert.equal(M.pool(yi, vi, { method: 'FE', knha: true }).knha, false);
});

test('pool: tau2 override, FE ignoring it, and the prediction interval', () => {
  const o = M.pool(yi, vi, { method: 'DL', tau2: 0.05 });
  assert.equal(o.tau2, 0.05);
  const w = vi.map(v => 1 / (v + 0.05)), sw = w.reduce((a, b) => a + b, 0);
  close(o.mu, w.reduce((a, x, i) => a + x * yi[i], 0) / sw, 1e-15, 'override mu'); close(o.se, Math.sqrt(1 / sw), 1e-15, 'override se');
  assert.equal(M.pool(yi, vi, { method: 'FE', tau2: 0.05 }).tau2, 0);
  close(M.pool(yi, vi, { method: 'DL', tau2: -1 }).tau2, REF.DL[0], 1e-8, 'negative override ignored');
  // DL PI: mu +/- qt(0.975, 6) * sqrt(tau2 + se^2) = (-0.4912779270, 0.2719700578)
  const p = M.pool(yi, vi, { method: 'DL', pi: true });
  close(p.piLo, -0.4912779270, 1e-9, 'pi lo'); close(p.piHi, 0.2719700578, 1e-9, 'pi hi');
  assert.equal('piLo' in M.pool(yi, vi, { method: 'FE', pi: true }), false);
  const pi = M.predictionInterval({ mu: 0, se: 0.3, tau2: 0.16, k: 4 }, 0.9);  // t = qt(0.95, 3) = 2.3533634348, sePred = 0.5
  close(pi.t, 2.3533634348, 1e-8, 't'); assert.equal(pi.sePred, 0.5); close(pi.hi, 0.5 * 2.3533634348, 1e-8, 'hi');
  assert.equal(M.predictionInterval({ mu: 0, se: 1, tau2: 0, k: 1 }), null);
  close(M.predictionInterval({ mu: 0, se: 0.3, tau2: 0.16, k: 40, df: 5 }).t, 2.5705818356, 1e-8, 'explicit df (qt(0.975, 5))');
});

test('quantiles match qnorm() and qt()', () => {
  [[0.975, 1.959963984540], [0.95, 1.644853626951], [0.995, 2.575829303549], [0.6, 0.253347103136], [0.01, -2.326347874041], [1e-5, -4.264890793923]]
    .forEach(([p, q]) => close(M._qnorm(p), q, 1e-8, 'qnorm ' + p));
  [[0.975, 1, 12.7062047362], [0.975, 2, 4.3026527297], [0.95, 5, 2.0150483733], [0.995, 30, 2.7499956536], [0.9, 3, 1.6377443537]]
    .forEach(([p, df, q]) => close(M._qt(p, df), q, 1e-8, `qt ${p} ${df}`));
});

test('ML and REML on two studies and on eleven studies match metafor', () => {
  // rma(yi, vi, method = m, control = list(threshold = 1e-13, maxiter = 10000)): tau2, mu, se
  const cases = [
    [[-1.287, 0.037], [0.294, 0.224],
      { ML: [0.1764122773, -0.5717860664, 0.4650800210], REML: [0.6174880000, -0.5985649547, 0.6614719861] }],
    [[0.236, 0.361, 0.424, -0.738, -0.385, 0.534, -1.124, 0.476, 0.374, 0.107, 0.819],
      [0.171, 0.151, 0.033, 0.292, 0.283, 0.295, 0.247, 0.075, 0.264, 0.298, 0.280],
      { ML: [0.0297428535, 0.2177336767, 0.1305413114], REML: [0.0743596010, 0.1863241778, 0.1501887960] }],
  ];
  for (const [y, v, ref] of cases) for (const m of ['ML', 'REML']) {
    const r = M.pool(y, v, { method: m });
    close(r.tau2, ref[m][0], 1e-9, `k=${y.length} ${m} tau2`); close(r.mu, ref[m][1], 1e-9, `k=${y.length} ${m} mu`); close(r.se, ref[m][2], 1e-9, `k=${y.length} ${m} se`);
  }
});

test('edge cases: identical effects give REML tau2 = 0; FE I2 is the Q-based (Q - df)/Q, floored at 0', () => {
  // rma(c(.3,.3,.3,.3), c(.01,.04,.09,.02), method = "REML")$tau2 = 0
  assert.equal(M.pool([0.3, 0.3, 0.3, 0.3], [0.01, 0.04, 0.09, 0.02], { method: 'REML' }).tau2, 0);
  assert.equal(M.pool([0.2, 0.2, 0.2], [0.01, 0.02, 0.03], { method: 'REML' }).tau2, 0);
  // Guards the `upper === 0` shortcut: distinct effects whose REML search bracket is not 0.
  // rma(c(0,1,0,1), c(.01,.04,.09,.02), method = "REML") (metafor 5.2.1, threshold 1e-12)
  const het = M.pool([0, 1, 0, 1], [0.01, 0.04, 0.09, 0.02], { method: 'REML' });
  close(het.tau2, 0.298761334513, 1e-8, 'het tau2'); close(het.mu, 0.511682862831, 1e-8, 'het mu'); close(het.se, 0.289884374553, 1e-8, 'het se');
  // two studies: Q = 0.7^2 / (0.04 + 0.09) = 3.7692307692, I2 = 100 (Q - 1) / Q = 73.4693877551 (= rma(method = "FE")$I2)
  const two = M.pool([-0.2, 0.5], [0.04, 0.09], { method: 'FE' });
  close(two.Q, 3.7692307692, 1e-9, 'Q'); close(two.I2, 73.4693877551, 1e-9, 'I2');
  // Q below df: I2 = 0, not negative
  assert.equal(M.pool([0.1, 0.11, 0.09], [0.04, 0.04, 0.04], { method: 'FE' }).I2, 0);
});
