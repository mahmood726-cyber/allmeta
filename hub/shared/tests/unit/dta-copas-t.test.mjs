// dta-glmm/copas-t.js: publication-bias sensitivity analysis for the bivariate binomial model with the
// Copas t-statistic selection function (Hu et al. 2026, doi:10.1002/sim.70465).
// Reference values: validation/dta-copas-t/reference.R (base R, plain double sums over all tables).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const enginePath = require.resolve('../../../../dta-glmm/copas-t.js');
const C = require(enginePath), G = require('../../../../shared/dta-glmm.js'), T = C._test;
const ref = JSON.parse(readFileSync(new URL('../../../../validation/dta-copas-t/reference.json', import.meta.url), 'utf8'));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} versus ${b} (tolerance ${tol})`);
const DOR = { c0: 1, c1: 1 }, SENS = { c0: 0, c1: 1 }, SPEC = { c0: 1, c1: 0 };
const flip = d => ({ tp: d.tn, fn: d.fp, fp: d.fn, tn: d.tp });
let cdDor; const cd = () => (cdDor ||= C.fit(ref.cd64, { ...DOR, ps: [1, 0.2] }));

// The engine with one line changed, to show that the checks below notice it.
function mutant(from, to) {
  const src = readFileSync(enginePath, 'utf8'); assert.ok(src.includes(from), 'planted defect: source line not found');
  const m = { exports: {} }; new Function('module', 'require', src.replace(from, to))(m, () => G); return m.exports;
}
function worstPoint(E) {
  return Math.max(...ref.points.map(q => {
    const pb = E._test.problem(ref.cd64, q, { nAGQ: 15 }), v = pb.evaluate(q.th, q.g1, q.p), ll = G.logLikAt(ref.cd64, { muA: q.th[0], muB: q.th[1], l11: q.th[2], l21: q.th[3], l22: q.th[4] }, 15);
    return Math.abs((v.value - ll) - (q.value - q.logf));
  }));
}

test('likelihood (13), P(select | n1, n0) (14) and g0 (12) equal the plain double sum in R', () => {
  for (const q of ref.points) {
    const pb = T.problem(ref.cd64, q, { nAGQ: 15 }), v = pb.evaluate(q.th, q.g1, q.p), what = JSON.stringify([q.c0, q.c1, q.p]);
    near(v.g0, q.g0, 1e-4, 'g0 ' + what); near(v.value, q.value, 1e-3, 'log-likelihood ' + what);
    ref.cd64.forEach((s, i) => near(v.P[pb.groups[`${s.tp + s.fn}/${s.fp + s.tn}`]], q.P[i], q.g1 > 1.8 ? 5e-4 : 5e-6, `P study ${i + 1} ${what}`));
  }
  assert.ok(worstPoint(C) < 5e-4);
});

test('planted defects are noticed: c0 given to sensitivity, no 0.5 correction, wrong constraint', () => {
  assert.ok(worstPoint(mutant('return { c0: c0 / s, c1: c1 / s };', 'return { c0: c1 / s, c1: c0 / s };')) > 0.1);
  assert.ok(worstPoint(mutant('tp += 0.5; fn += 0.5; fp += 0.5; tn += 0.5; }', 'tp += 0.1; fn += 0.1; fp += 0.1; tn += 0.1; }')) > 1e-3);
  assert.ok(worstPoint(mutant('s += cnt[i] / r[0]; ds -=', 's += cnt[i] / Math.sqrt(r[0]); ds -=')) > 0.1);
});

test('maximum of the exact likelihood equals optim in R (12 smallest CD64 studies)', () => {
  for (const o of ref.exactOptima) {
    const r = C.fit(ref.small, { c0: o.c0, c1: o.c1, ps: [o.p], nAGQ: 15, se: false }).rows[0];
    assert.ok(r.value > o.value - 1e-3, `page ${r.value} below R ${o.value}`);
    near(r.value, o.value, 2e-3, 'maximum p=' + o.p); near(r.th[0], o.par[0], 5e-3, 'logit sens'); near(r.th[1], o.par[1], 5e-3, 'logit spec'); near(r.summary.sauc, o.sauc, 2e-3, 'SAUC');
  }
});

test('selection on sensitivity with a wide spread at low p: equals a brute-force sum and optim in R', () => {
  // the between-study SD of logit sensitivity rises from 0.74 at p = 1 to 2.1 at p = 0.3, so the quadrature must stay fine enough there
  const d = [[18, 2, 3, 27], [11, 4, 0, 22], [25, 0, 5, 31], [9, 6, 4, 19], [14, 3, 6, 35], [22, 8, 2, 18], [7, 1, 1, 24], [30, 5, 9, 28], [12, 9, 3, 40], [16, 1, 0, 15]].map(([tp, fn, fp, tn]) => ({ tp, fn, fp, tn }));
  const r = C.fit(d, { ...SENS, ps: [0.3], nAGQ: 15, se: false }).rows[0];
  near(r.value, -43.02509, 2e-3, 'maximum'); near(r.summary.sens, 0.2946, 1e-3, 'sensitivity'); near(r.summary.spec, 0.9140, 1e-3, 'specificity'); near(r.summary.sauc, 0.8936, 1e-3, 'SAUC');
});

test('p = 1 is exactly the fit of the page', () => {
  for (const nAGQ of [1, 5]) {
    const f = G.fit(ref.cd64, { nAGQ, level: 0.9 }), r = C.fit(ref.cd64, { ...SPEC, ps: [1], nAGQ, level: 0.9 }).rows[0];
    assert.equal(r.summary.sens, f.sens.estimate); assert.equal(r.summary.spec, f.spec.estimate); assert.equal(r.value, f.logLik);
    near(r.ci.sens.lower, f.sens.lower, 1e-9, 'sens lower'); near(r.ci.spec.upper, f.spec.upper, 1e-9, 'spec upper');
    near(r.summary.beta, f.sroc.beta, 1e-12, 'beta'); near(r.summary.alpha, f.sroc.lambda, 1e-10, 'alpha');
  }
  // no selection (slope 0) leaves the likelihood unchanged at any p
  const pb = T.problem(ref.cd64, DOR, {}), th = [1.4, 2, 1.1, -0.2, 1];
  near(pb.evaluate(th, 0, 0.3).value, G.logLikAt(ref.cd64, { muA: 1.4, muB: 2, l11: 1.1, l21: -0.2, l22: 1 }, 1), 1e-5, 'slope 0');
});

test('CD64 example against the numbers printed in the paper', () => {
  const [one, low] = cd().rows;
  near(one.summary.sens, 0.819, 6e-4, 'sens, p = 1'); near(one.summary.spec, 0.895, 6e-4, 'spec, p = 1'); near(one.summary.sauc, 0.925, 6e-4, 'SAUC, p = 1');
  near(low.summary.sauc, 0.827, 4e-3, 'SAUC, p = 0.2 (the paper approximates P(select))');
  near(C.fitNormal(ref.cd64, { ...DOR, ps: [0.2], se: false }).rows[0].summary.sauc, 0.771, 1.5e-3, 'SAUC, normal model, p = 0.2');
  assert.ok(low.converged && low.ci.sauc.lower < low.summary.sauc && low.summary.sauc < low.ci.sauc.upper);
  assert.equal(low.unpublished, 108);
});

test('normal model (Zhou et al. 2023) equals mixmeta at p = 1 and optim in R below it', () => {
  for (const o of ref.normal) {
    const r = C.fitNormal(ref.cd64, { c0: o.c0, c1: o.c1, ps: [o.p], se: false }).rows[0];
    near(r.value, o.value, 1e-4, 'maximum'); near(r.th[0], o.par[0], 2e-3, 'logit sens'); near(r.th[1], o.par[1], 2e-3, 'logit spec'); near(r.summary.sauc, o.sauc, 5e-4, 'SAUC');
  }
});

test('constraint (12) holds and the gradient equals differences of the likelihood', () => {
  const low = cd().rows[1]; let s = 0; const pb = T.problem(ref.cd64, DOR, {});
  ref.cd64.forEach(d => { s += 1 / low.P[pb.groups[`${d.tp + d.fn}/${d.fp + d.tn}`]]; }); near(s / 27, 5, 1e-9, 'mean 1/P');
  for (const th of [[1.4, 2, 1.1, -0.2, 1], [1.4, 2, 1.1, 0.99, 0.1]]) {       // shared grid; own nodes
    const x = th.concat(0.8), g = pb.gradient(th, 0.8, 0.4).g, f = v => pb.evaluate(v.slice(0, 5), v[5], 0.4).value;
    x.forEach((v, k) => { const a = x.slice(), b = x.slice(); a[k] += 1e-4; b[k] -= 1e-4; near(g[k], (f(a) - f(b)) / 2e-4, 2e-3, 'gradient ' + k); });
  }
});

test('large studies: thinned counts equal the plain sum over every table', () => {
  const n1 = 320, n0 = 900, th = [1.6, 2.4, 0.7, 0.2, 0.8], c = T.weights({ c0: 1, c1: 2 }), x = Array.from({ length: 161 }, (_, i) => -6 + 12 * i / 160), w = x.map(z => Math.exp(-z * z / 2)), W = w.reduce((a, b) => a + b);
  const ex = v => 1 / (1 + Math.exp(-v)), row = (n, eta) => { const p = ex(eta), o = new Float64Array(n + 1); let l = n * Math.log(1 - p); for (let m = 0; m <= n; m++) { o[m] = Math.exp(l); l += Math.log((n - m) / (m + 1) * p / (1 - p)); } return o; };
  const A = []; for (let i = 0; i <= n1; i++) { A.push(new Float64Array(n0 + 1)); for (let j = 0; j <= n0; j++) A[i][j] = T.Phi(-3 + 0.6 * T.tStat(i, n1 - i, n0 - j, j, c)); }
  let P = 0;
  for (let i = 0; i < x.length; i += 2) {                                       // step 0.15 in x and y
    const u = row(n1, th[0] + th[2] * x[i]), v = new Float64Array(n0 + 1);
    for (let j = 0; j < x.length; j += 2) row(n0, th[1] + th[3] * x[i] + th[4] * x[j]).forEach((p, m) => { v[m] += 4 * p * w[j] / W / W * w[i]; });
    for (let a = 0; a <= n1; a++) if (u[a] > 1e-15) { let s = 0; for (let b = 0; b <= n0; b++) s += v[b] * A[a][b]; P += u[a] * s; }
  }
  const S = T.prepare(n1, n0, c, {}); assert.ok(S.thinned && S.t.length < 0.15 * 321 * 901);
  near(T.selectProb(T.tDistribution(S, th, 1), -3, 0.6), P, 1e-5, 'P(select)');
});

test('study order does not matter; swapping the two groups swaps sensitivity and specificity', () => {
  const S = ref.small, o = { ps: [0.5], se: false }, a = C.fit(S, { ...SENS, ...o }).rows[0], b = C.fit(S.slice().reverse(), { ...SENS, ...o }).rows[0], c = C.fit(S.map(flip), { ...SPEC, ...o }).rows[0];
  near(a.value, b.value, 1e-6, 'order'); near(a.summary.sauc, b.summary.sauc, 1e-4, 'order, SAUC');
  near(a.value, c.value, 1e-4, 'swap'); near(a.summary.sens, c.summary.spec, 5e-4, 'swap, sens'); near(a.summary.spec, c.summary.sens, 5e-4, 'swap, spec');
  assert.ok(ref.small.some(d => d.fp === 0));                                   // zero cells are in this set
});

test('t-statistic: c0 weighs specificity; 0.5 is added only to a study with a zero cell', () => {
  const lg = (a, b) => Math.log(a / b);
  near(T.tStat(20, 5, 4, 30, T.weights(SPEC)), lg(30, 4) / Math.sqrt(1 / 30 + 1 / 4), 1e-12, 'specificity');
  near(T.tStat(20, 5, 4, 30, T.weights(SENS)), lg(20, 5) / Math.sqrt(1 / 20 + 1 / 5), 1e-12, 'sensitivity');
  near(T.tStat(20, 5, 0, 30, T.weights(DOR)), (lg(30.5, 0.5) + lg(20.5, 5.5)) / Math.sqrt(1 / 30.5 + 2 + 1 / 20.5 + 1 / 5.5), 1e-12, 'zero cell');
});

test('SAUC and the normal distribution function', () => {
  near(C.sauc(0, 1), 0.5, 1e-12, 'chance line'); const a = 1.7; near(C.sauc(a, 1), (Math.exp(a) * (Math.exp(a) - 1 - a)) / Math.pow(Math.exp(a) - 1, 2), 1e-12, 'closed form at slope 1');
  for (const o of ref.exactOptima) near(C.summary(o.par).sauc, o.sauc, 1e-9, 'integrate in R');
  near(T.Phi(-1.959963984540054), 0.025, 1e-15, 'Phi'); near(T.logPhi(-40), -804.608442013754, 1e-9, 'log Phi(-40)');
  for (let z = -8.9; z < 9; z += 0.0713) near(T.fastPhi(z), T.Phi(z), 1e-10, 'table');
});

test('unusable input is refused with a reason', () => {
  const S = ref.small, bad = (d, o, re) => assert.throws(() => C.fit(d, { ...DOR, ...o }), re);
  bad([], {}, /No studies/); bad(S.slice(0, 4), {}, /At least 5 studies/);
  bad([{ label: 'One group', tp: 4, fn: 1, fp: 0, tn: 0 }, ...S], {}, /needs both groups.*One group/);
  bad([{ tp: 1.5, fn: 1, fp: 0, tn: 3 }, ...S], {}, /whole number/); bad([{ tp: NaN, fn: 1, fp: 0, tn: 3 }, ...S], {}, /whole number/);
  bad(S, { ps: [0] }, /between 0.05 and 1/); bad(S, { ps: [NaN] }, /between 0.05 and 1/); bad(S, { ps: [] }, /at least one/);
  bad(S, { c0: 0, c1: 0 }, /not both 0/); bad(S, { c0: -1, c1: 1 }, /0 or more/);
});
