// shared/bias-aware-ma.js (Bias-aware meta-analysis, arXiv:2610.32183) against: the paper's printed example, an independent
// base-R reference (validation/bias-aware-ma/reference.R, run in webR; fixture reference.json), and simulation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const m = require('../../../../shared/bias-aware-ma.js');
const REF = JSON.parse(readFileSync(new URL('../../../../validation/bias-aware-ma/reference.json', import.meta.url), 'utf8'));
const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);

test('special functions agree with R (pnorm, qnorm, pchisq with ncp)', () => {
  close(m._pnorm(-5), 2.866515718791939e-7, 1e-9, 'pnorm(-5)'); close(m._pnorm(1.96), 0.9750021048517795, 1e-12, 'pnorm(1.96)');
  close(m._qnorm(0.975), 1.959963984540054, 1e-12, 'qnorm'); close(m._pchisq(15.215, 7, 0), 0.9666599193155648, 1e-12, 'pchisq'); close(m._pchisq(15.215, 7, 3.2), 0.8418224767998079, 1e-11, 'pchisq ncp');
});
test('paper Table 1: maximum bias for significance from the printed t-statistics (PAT t=-17.686 J=8; TADs t=-80.944 J=15)', () => {
  close(m.maxBiasForSignificance(-17.686, Math.sqrt(8), 0.05), 5.671, 5e-4, 'PAT exact');
  close(m.maxBiasForSignificance(-80.944, Math.sqrt(15), 0.05), 20.475, 5e-4, 'TAD exact');
  close(17.686 / Math.sqrt(8), 6.253, 5e-4, 'PAT approx'); close(80.944 / Math.sqrt(15), 20.900, 5e-4, 'TAD approx');
  close(1 - m._pchisq(15.215, 7, 0), 0.033, 1e-3, 'PAT Q p-value (paper 0.033)');
});
test('K = 2 folded normal: zero bias is the usual normal quantile, and the quantile grows with bias', () => {
  close(m.foldedQuantile(0, 0.05), 1.959963984540054, 1e-12, 'L(0)');
  let prev = 0; for (const x of [0, 0.5, 1, 2, 5, 12]) { const L = m.foldedQuantile(x, 0.05); assert.ok(L > prev); prev = L; assert.ok(Math.abs(m._pnorm(L - x) - m._pnorm(-L - x) - 0.95) < 1e-12); }
  close(m.foldedQuantile(12, 0.05), 12 + 1.6448536269514722, 1e-6, 'large x tends to x + z(1-zeta)');
});
for (const [name, r] of Object.entries(REF.pairwise)) {
  test(`pairwise equals the independent base-R reference: ${name}`, () => {
    const o = m.bamaPairwise(r.y_in, r.se_in);
    close(o.estimate, r.est, 1e-12, 'estimate'); close(o.se, r.se, 1e-12, 'se'); close(o.Q, r.Q, 1e-11, 'Q'); close(o.pQ0, r.pQ0, 1e-9, 'pQ(0)'); close(o.tau2, r.tau2, 1e-11, 'tau2');
    close(o.minSignedSumSq, r.minSq, 1e-10, 'min signed sum^2');
    close(o.maxBiasForSignificance.exact, r.bmax, 1e-9, 'max bias'); close(o.maxBiasForSignificance.approx, r.bmaxApprox, 1e-12, 'max bias approx');
    close(o.minBiasForCompatibility.exact, r.bmin, 1e-8, 'min bias'); close(o.minBiasForCompatibility.approx, r.bminApprox, 1e-10, 'min bias approx');
    close(o.optimistic.lo, r.optLo, 1e-8, 'optimistic lo'); close(o.optimistic.hi, r.optHi, 1e-8, 'optimistic hi');
    close(o.pQ(1), r.pQ1, 1e-8, 'pQ(1)'); close(o.pQ(0.5), r.pQ_half, 1e-8, 'pQ(0.5)');
    const c1 = o.ciAt(1); close(c1.lo, r.ci1, 1e-9, 'ci at b=1 lo'); close(c1.hi, r.ci1hi, 1e-9, 'ci at b=1 hi');
    assert.equal(o.nullResult, r.bmin >= r.bmax);
  });
}
for (const [name, r] of Object.entries(REF.network)) {
  test(`network equals the independent base-R reference (pseudo-inverse, full sign enumeration): ${name}`, () => {
    const rows = r.y_in.map((y, j) => ({ t1: r.t1[j] - 1, t2: r.t2[j] - 1, y, se: r.se_in[j] }));
    const o = m.bamaNetwork(rows, r.K);
    r.mu.forEach((x, i) => close(o.mu[i], x, 1e-9, 'mu' + i)); close(o.Q, r.Q, 1e-9, 'Q'); assert.equal(o.df, r.df);
    if (r.tau2 != null) close(o.tau2, r.tau2, 1e-9, 'tau2');
    if (r.bmin != null) close(o.minBiasForCompatibility.exact, r.bmin, 1e-7, 'min bias');
    close(o.global.T, r.T, 1e-8, 'global T'); close(o.global.supKappa2, r.sup2, 1e-9, 'sup kappa^2'); close(o.global.maxBiasForSignificance.exact, r.bG, 1e-7, 'global max bias');
    for (const c of r.contrasts) {
      const k = o.contrasts.find((x) => x.i === c.i && x.j === c.j);
      close(k.estimate, c.est, 1e-9, 'est'); close(k.se, c.se, 1e-9, 'se'); close(k.kappa, c.kappa, 1e-9, 'kappa');
      close(k.maxBiasForSignificance.exact, c.bmax, 1e-8, 'bmax'); close(k.maxBiasForSignificance.approx, c.bmaxApprox, 1e-9, 'bmax approx');
      const ci = k.ciAt(0.5); close(ci.lo, c.lo_b05, 1e-8, 'ci lo'); close(ci.hi, c.hi_b05, 1e-8, 'ci hi');
    }
  });
}
test('network with two treatments (K = 2) reduces to the pairwise result (kappa = 1)', () => {
  const y = [-0.3, -0.5, -0.1, -0.7, -0.4, 0.1, -0.6, -0.35], se = [0.1, 0.15, 0.2, 0.12, 0.18, 0.25, 0.14, 0.11];
  const p = m.bamaPairwise(y, se), n = m.bamaNetwork(y.map((v, j) => ({ t1: 0, t2: 1, y: v, se: se[j] })), 2);
  const c = n.contrasts[0];
  close(c.kappa, 1, 1e-12, 'kappa'); close(c.estimate, p.estimate, 1e-12, 'est'); close(c.maxBiasForSignificance.exact, p.maxBiasForSignificance.exact, 1e-9, 'bmax');
  close(n.minBiasForCompatibility.exact, p.minBiasForCompatibility.exact, 1e-7, 'bmin'); close(n.global.maxBiasForSignificance.exact, p.maxBiasForSignificance.exact, 1e-7, 'global bmax');
});
test('changing the reference treatment, or the direction of every comparison, does not change what is invariant', () => {
  const a = REF.network.n4, b = REF.network.n4rel;
  const run = (r) => m.bamaNetwork(r.y_in.map((y, j) => ({ t1: r.t1[j] - 1, t2: r.t2[j] - 1, y, se: r.se_in[j] })), r.K);
  const A = run(a), B = run(b);
  // relabel: treatment 4 of n4rel is treatment 1 of n4, 1->2, 2->3, 3->4 (same data under a permutation); global and Q results are label-free
  close(A.Q, B.Q, 1e-9, 'Q'); close(A.global.T, B.global.T, 1e-8, 'T'); close(A.global.maxBiasForSignificance.exact, B.global.maxBiasForSignificance.exact, 1e-7, 'global bmax');
  // a contrast and its reverse give the same radius requirements and bias thresholds
  const rows = a.y_in.map((y, j) => ({ t1: a.t1[j] - 1, t2: a.t2[j] - 1, y, se: a.se_in[j] }));
  const f = m.bamaNetwork(rows, a.K, { d: [-1, 1, 0, 0] }), g = m.bamaNetwork(rows, a.K, { d: [1, -1, 0, 0] });
  close(f.contrasts[0].estimate, -g.contrasts[0].estimate, 1e-12, 'sign'); close(f.contrasts[0].maxBiasForSignificance.exact, g.contrasts[0].maxBiasForSignificance.exact, 1e-12, 'bmax');
  // flipping the sign of all effects (higher is better vs lower is better) mirrors the interval
  const fl = REF.pairwise.ex8flip, o1 = m.bamaPairwise(REF.pairwise.ex8.y_in, REF.pairwise.ex8.se_in), o2 = m.bamaPairwise(fl.y_in, fl.se_in);
  close(o1.ciAt(0.7).lo, -o2.ciAt(0.7).hi, 1e-12, 'mirror'); close(o1.maxBiasForSignificance.exact, o2.maxBiasForSignificance.exact, 1e-12, 'bmax mirror');
});
test('input guards: bad inputs, multi-arm trials, disconnected network', () => {
  assert.throws(() => m.bamaPairwise([0.1], [0.1]), /two studies/);
  assert.throws(() => m.bamaPairwise([0.1, 0.2], [0.1, 0]), /positive/);
  assert.throws(() => m.bamaNetwork([{ t1: 0, t2: 1, y: 0.1, se: 0.1, study: 'a' }, { t1: 0, t2: 2, y: 0.2, se: 0.1, study: 'a' }], 3), /multi-arm/);
  assert.throws(() => m.bamaNetwork([{ t1: 0, t2: 1, y: 0.1, se: 0.1 }, { t1: 0, t2: 1, y: 0.2, se: 0.1 }, { t1: 2, t2: 3, y: 0.2, se: 0.1 }], 4), /not connected/);
  assert.throws(() => m.bamaNetwork([{ t1: 0, t2: 0, y: 0.1, se: 0.1 }, { t1: 0, t2: 1, y: 0.1, se: 0.1 }], 2), /different/);
});
// ---- simulation ------------------------------------------------------------------------------------------------
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function nrm(r) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
test('simulation: the folded-normal interval covers at exactly the nominal rate when every study carries the maximum common bias (sharpness, Theorem 1(a))', () => {
  const se = [0.1, 0.15, 0.2, 0.12, 0.18, 0.25, 0.14, 0.11], J = se.length, w = se.map((s) => 1 / (s * s)), sw = w.reduce((a, b) => a + b, 0), seFE = Math.sqrt(1 / sw), r = rng(11);
  for (const b of [0, 0.5, 1.5]) {
    const L = m.foldedQuantile(Math.sqrt(J) * b, 0.05), delta = b * Math.sqrt(J) * seFE; let cover = 0; const B = 40000;
    for (let i = 0; i < B; i++) { let est = 0; for (let j = 0; j < J; j++) est += (w[j] / sw) * (0 + delta + se[j] * nrm(r)); if (Math.abs(est - 0) <= seFE * L) cover++; }
    assert.ok(Math.abs(cover / B - 0.95) < 0.006, `b=${b}: coverage ${cover / B}`);
  }
});
test('simulation: the Q-test p-value is valid at the true bias level, using the worst-case sign pattern (Theorem 2(a): rejection rate about zeta, never above)', () => {
  const se = [0.1, 0.15, 0.2, 0.12, 0.18, 0.25, 0.14, 0.11], J = se.length, w = se.map((s) => 1 / (s * s)), sw = w.reduce((a, b) => a + b, 0), seFE = Math.sqrt(1 / sw), lam = w.map((x) => x / sw), r = rng(23);
  // find the sign pattern that minimises |sum lam s|
  let best = Infinity, bs = null; for (let k = 0; k < (1 << J); k++) { let s = 0; const sg = []; for (let j = 0; j < J; j++) { const v = (k >> j & 1) ? 1 : -1; sg.push(v); s += lam[j] * v; } if (Math.abs(s) < best) { best = Math.abs(s); bs = sg; } }
  const b = 0.8, B = 30000; let rej = 0; const o0 = m.bamaPairwise(se.map(() => 0), se); // only for pQ's df; recompute per replicate below
  for (let i = 0; i < B; i++) {
    const y = se.map((s, j) => bs[j] * b * Math.sqrt(J) * seFE + s * nrm(r)); const o = m.bamaPairwise(y, se);
    if (o.pQ(b) <= 0.05) rej++;
  }
  assert.ok(rej / B <= 0.05 + 0.006 && rej / B >= 0.05 - 0.008, `rejection rate ${rej / B}`);
  void o0;
});
test('above the enumeration limit the exact noncentrality is replaced by the conservative bound (larger p-value)', () => {
  const y = Array.from({ length: 12 }, (_, i) => -0.3 + 0.05 * Math.sin(i)), se = Array.from({ length: 12 }, (_, i) => 0.1 + 0.02 * i);
  const ex = m.bamaPairwise(y, se), cons = m.bamaPairwise(y, se, { maxEnum: 5 });
  assert.equal(cons.exactEnumeration, false); assert.ok(cons.pQ(0.6) >= ex.pQ(0.6)); assert.ok(cons.minBiasForCompatibility.exact <= ex.minBiasForCompatibility.exact + 1e-12);
});
test('meet-in-the-middle minimum equals brute force', () => {
  const r = rng(5); for (let rep = 0; rep < 20; rep++) {
    const J = 3 + Math.floor(r() * 10), a = Array.from({ length: J }, () => r()); const s = a.reduce((x, y) => x + y, 0); const lam = a.map((x) => x / s);
    let best = Infinity; for (let k = 0; k < (1 << J); k++) { let t = 0; for (let j = 0; j < J; j++) t += (k >> j & 1 ? 1 : -1) * lam[j]; best = Math.min(best, Math.abs(t)); }
    close(m._minAbsSignedSum(lam), best, 1e-12, 'min');
  }
});
test('very small Q-test p-values keep their digits, with and without a noncentrality', () => {
  // R 4.5.1 (webR): the Poisson mixture of pchisq(q, df + 2j, lower.tail = FALSE, log.p = TRUE), summed on the log scale
  // (pchisq(..., ncp, lower.tail = FALSE) itself loses these digits).
  [[228.409, 14, 0, 8.196005689138676e-41], [228.409, 14, 3.2, 4.678401159606684e-35], [228.409, 14, 20, 2.099534708448871e-23],
   [500, 14, 60, 1.023615344857244e-45], [900, 3, 400, 1.146715233751375e-23], [6552, 1, 5000, 6.999760589215072e-25], [40, 2, 0, 2.061153622438558e-09]]
    .forEach(([q, df, ncp, r]) => assert.ok(Math.abs(m._pchisqUpper(q, df, ncp) / r - 1) < 1e-10, `Q ${q}, df ${df}, ncp ${ncp}: ${m._pchisqUpper(q, df, ncp)} vs R ${r}`));
  close(m._pchisqUpper(15.215, 7, 3.2), 1 - 0.8418224767998079, 1e-9, 'moderate p unchanged');
});
test('robustness: overflow refused (no hang), scale-free connectivity, bad contrast vector, conservative flag', () => {
  assert.throws(() => m.bamaPairwise([0, 1e9], [1, 1e8]), /overflow|rescale/);
  const tri = (k, se) => m.bamaNetwork([{ t1: 0, t2: 1, y: 0.1 * k, se: se[0] * k }, { t1: 1, t2: 2, y: 0.2 * k, se: se[1] * k }, { t1: 0, t2: 2, y: 0.25 * k, se: se[2] * k }, { t1: 0, t2: 1, y: 0.15 * k, se: se[0] * k }], 3);
  const a = tri(1, [0.1, 0.1, 0.1]), b = tri(1e8, [0.1, 0.1, 0.1]); close(b.contrasts[0].maxBiasForSignificance.exact, a.contrasts[0].maxBiasForSignificance.exact, 1e-9, 'scale-free');
  assert.doesNotThrow(() => tri(1, [1, 1e5, 1e5]));
  assert.throws(() => m.bamaNetwork([{ t1: 0, t2: 1, y: 0.1, se: 0.1 }, { t1: 0, t2: 1, y: 0.2, se: 0.1 }, { t1: 0, t2: 1, y: 0.3, se: 0.1 }], 3, { d: [0, 0, 0] }), /connected|nonzero/);
  const rows = [{ t1: 0, t2: 1, y: 0.1, se: 0.1 }, { t1: 1, t2: 2, y: 0.2, se: 0.2 }, { t1: 0, t2: 2, y: 0.3, se: 0.15 }, { t1: 0, t2: 1, y: 0.2, se: 0.1 }];
  assert.throws(() => m.bamaNetwork(rows, 3, { d: [0, 0, 0] }), /nonzero/);
  assert.equal(m.bamaNetwork(rows, 3).conservativeBound, false); assert.equal(m.bamaNetwork(rows, 3, { maxEnum: 2 }).conservativeBound, true);
});
test('standard errors too far apart to compute with are refused, not answered wrongly', () => {
  // comparison 1-2 rests on two studies of SE r: estimate 0.4 r, SE r / sqrt(2), whatever the precise pair 0-1 says
  const net = (r) => m.bamaNetwork([{ t1: 0, t2: 1, y: 0.1, se: 1 }, { t1: 0, t2: 1, y: 0.3, se: 1 }, { t1: 1, t2: 2, y: 0.2 * r, se: r }, { t1: 1, t2: 2, y: 0.6 * r, se: r }], 3).contrasts.find((c) => c.i === 1 && c.j === 2);
  for (const r of [1, 1e2, 1e4, 1e5]) { const c = net(r); close(c.estimate / (0.4 * r), 1, 1e-6, 'estimate ' + r); close(c.se / (r / Math.SQRT2), 1, 1e-6, 'se ' + r); }
  for (const r of [1e6, 1e7, 1e8]) assert.throws(() => net(r), /too far apart/);
});
