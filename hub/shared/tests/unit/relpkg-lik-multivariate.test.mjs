// Related-package fault register, lane "lik": multivariate meta-analysis (metavcov rows 167, 168; mvmeta row 172;
// the joint-test df of metansue row 174; unit scaling of the multivariate likelihood searches).
// These tests pin that the pages do not show these specific faults on the tested inputs. Expected values are
// derived here by formula, never copied from the page.
//   167 degrees of freedom ignore missing outcomes
//   168, 172 multivariate I^2 can never be below 1%
//   174 joint test of several coefficients on the wrong df
// The pages build a within-study covariance only as r * sqrt(v1 * v2) for two effects of the same kind; no page
// derives the covariance between different effect measures (metavcov rows 156-160), so those rows are n.a.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MV = require('../../../../shared/multivariate-ma.js');
const INF = require('../../../../multivariate-ma/inference.js');
const MR = require('../../../../multivariate-ma/metareg.js');
const MO = require('../../../../shared/multivariate-outcomes.js');
const MOMA = require('../../../../shared/multi-outcome-ma.js');

const y = [[0.3, 0.1], [0.8, 0.5], [-0.1, 0.2], [0.6, 0.9], [0.2, -0.3], [1.0, 0.7], [0.4, 0.3], [0.5, 0.1], [0.1, 0.4]];
const v = [[0.04, 0.05], [0.06, 0.04], [0.03, 0.06], [0.08, 0.07], [0.05, 0.03], [0.07, 0.09], [0.04, 0.04], [0.05, 0.05], [0.06, 0.03]];
const r = [0.5, 0.4, 0.6, 0.3, 0.5, 0.45, 0.55, 0.4, 0.5], x = [1, 4, 0, 5, 2, 7, 3, 2, 1];
const k = y.length;
const studies = (c1, c2, yy = y) => yy.map((a, i) => { const c = r[i] * Math.sqrt(v[i][0] * v[i][1]) * c1 * c2; return { y: [a[0] * c1, a[1] * c2], S: [[v[i][0] * c1 * c1, c], [c, v[i][1] * c2 * c2]] }; });
const rowsOf = st => st.map(s => ({ y: s.y, v: [s.S[0][0], s.S[1][1]], cov: s.S[0][1] }));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
// upper tail of chi-square, even df
function chisqUpperEven(q, df) { let s = 0, term = 1; for (let j = 0; j < df / 2; j++) { if (j) term *= q / 2 / j; s += term; } return Math.exp(-q / 2) * s; }
// multivariate fixed-effect Q and per-outcome Q, independently (2 x 2 algebra written out)
function fixedQ(st) {
  let A = [[0, 0], [0, 0]], b = [0, 0]; const W = [];
  for (const s of st) { const d = s.S[0][0] * s.S[1][1] - s.S[0][1] ** 2, w = [[s.S[1][1] / d, -s.S[0][1] / d], [-s.S[0][1] / d, s.S[0][0] / d]]; W.push(w);
    for (let a = 0; a < 2; a++) { b[a] += w[a][0] * s.y[0] + w[a][1] * s.y[1]; for (let c = 0; c < 2; c++) A[a][c] += w[a][c]; } }
  const d = A[0][0] * A[1][1] - A[0][1] ** 2, mu = [(A[1][1] * b[0] - A[0][1] * b[1]) / d, (A[0][0] * b[1] - A[0][1] * b[0]) / d];
  let Q = 0, Q1 = 0, Q2 = 0;
  st.forEach((s, i) => { const e = [s.y[0] - mu[0], s.y[1] - mu[1]]; Q += e[0] * (W[i][0][0] * e[0] + W[i][0][1] * e[1]) + e[1] * (W[i][1][0] * e[0] + W[i][1][1] * e[1]); Q1 += e[0] ** 2 / s.S[0][0]; Q2 += e[1] ** 2 / s.S[1][1]; });
  return { mu, Q: [Q, Q1, Q2] };
}

test('168, 172: I2 = max(0, (Q - df)/Q), so homogeneous data give 0, not 1%; Q, df and p by hand', () => {
  const st = studies(1, 1), fit = MV.fit(st), inf = INF.compute(rowsOf(st), fit, 95), h = fixedQ(st);
  assert.equal(inf.status, 'ok'); assert.deepEqual(inf.het.df, [2 * k - 2, k - 1, k - 1]);
  h.Q.forEach((q, j) => {
    assert.ok(rel(inf.het.Q[j], q) < 1e-9, 'Q ' + j);
    assert.ok(Math.abs(inf.het.I2[j] - Math.max(0, (q - inf.het.df[j]) / q) * 100) < 1e-8, 'I2 ' + j);
    assert.ok(Math.abs(inf.het.p[j] - chisqUpperEven(q, inf.het.df[j])) < 1e-9, 'p ' + j);
  });
  const flat = y.map((_, i) => [0.3 + 0.01 * (i % 2), 0.2 - 0.01 * (i % 3)]), sh = studies(1, 1, flat), ih = INF.compute(rowsOf(sh), MV.fit(sh), 95);
  assert.ok(fixedQ(sh).Q.every((q, j) => q < ih.het.df[j]), 'homogeneous input: Q below its df');
  assert.deepEqual(ih.het.I2, [0, 0, 0]);
  // the meta-regression panel (mvmeta formula interface)
  const S3 = sh.map(s => [s.S[0][0], s.S[0][1], s.S[1][1]]);
  const mr = MR.fit({ y: flat, S: S3, X: x.map(a => [a]), names: ['x'] }, { method: 'REML' });
  assert.equal(mr.status, 'ok'); assert.ok(mr.het.Q < mr.het.df); assert.equal(mr.het.I2, 0);
});

test('174: bivariate meta-regression Wald tests use the number of coefficients tested as df; residual Q on n - p', () => {
  const st = studies(1, 1), S3 = st.map(s => [s.S[0][0], s.S[0][1], s.S[1][1]]);
  for (const method of ['REML', 'ML', 'FIXED']) {
    const f = MR.fit({ y, S: S3, X: x.map(a => [a]), names: ['x'] }, { method });
    assert.equal(f.status, 'ok');
    assert.equal(f.wald.all.df, 2); assert.equal(f.wald.outcome1.df, 1); assert.equal(f.wald.outcome2.df, 1);
    // both slopes (coefficients 2 and 4) from the reported estimates and covariance
    const b = [f.beta[1], f.beta[3]], V = [[f.vcov[1][1], f.vcov[1][3]], [f.vcov[3][1], f.vcov[3][3]]], d = V[0][0] * V[1][1] - V[0][1] ** 2;
    const chi2 = (b[0] * b[0] * V[1][1] - 2 * b[0] * b[1] * V[0][1] + b[1] * b[1] * V[0][0]) / d;
    assert.ok(rel(f.wald.all.chi2, chi2) < 1e-9, method + ' joint Wald');
    assert.ok(Math.abs(f.wald.all.p - Math.exp(-chi2 / 2)) < 1e-10, method + ' joint p on 2 df (closed form)');
    assert.ok(rel(f.wald.outcome1.chi2, (f.beta[1] / f.coef[1].se) ** 2) < 1e-9);
    assert.equal(f.het.df, 2 * k - 4); assert.ok(Math.abs(f.het.p - chisqUpperEven(f.het.Q, f.het.df)) < 1e-9);
    assert.equal(f.npar, method === 'FIXED' ? 4 : 7, 'coefficients plus 3 covariance parameters, each once');
  }
});

test('167: a study that reports one outcome counts once (k per outcome, observations, prediction-interval df)', () => {
  const st = studies(1, 1);
  const data = { outcomes: ['a', 'b'], studies: st.map((s, i) => i === 2 ? { label: 's' + i, y: [s.y[0], null], S: [[s.S[0][0], null], [null, null]] } : { label: 's' + i, y: s.y, S: s.S }) };
  const f = MO.fit(data);
  assert.equal(f.ok, true); assert.equal(f.k, k); assert.equal(f.N, 2 * k - 1);
  assert.deepEqual(f.outcomes.map(o => o.k), [k, k - 1]); assert.deepEqual(f.outcomes.map(o => o.pi_df), [k - 1, k - 2]);
  // REML log-likelihood with metafor's constants on N - p observed effects, evaluated independently at the
  // reported Sigma: -1/2 [(N - p) log 2pi - log|sum A'A| + sum log|V_i| + log|sum A' W A| + sum r' W r]
  const Sg = f.Sigma; let ld = 0, q = 0; const A = [[0, 0], [0, 0]], bb = [0, 0], cnt = [0, 0], parts = [];
  for (const s of data.studies) {
    if (s.y[1] === null) { const vv = s.S[0][0] + Sg[0][0]; parts.push({ one: true, w: 1 / vv, y: s.y[0] }); ld += Math.log(vv); A[0][0] += 1 / vv; bb[0] += s.y[0] / vv; cnt[0]++; continue; }
    const V = [[s.S[0][0] + Sg[0][0], s.S[0][1] + Sg[0][1]], [s.S[0][1] + Sg[0][1], s.S[1][1] + Sg[1][1]]], d = V[0][0] * V[1][1] - V[0][1] ** 2;
    const w = [[V[1][1] / d, -V[0][1] / d], [-V[0][1] / d, V[0][0] / d]]; parts.push({ w, y: s.y }); ld += Math.log(d); cnt[0]++; cnt[1]++;
    for (let a = 0; a < 2; a++) { bb[a] += w[a][0] * s.y[0] + w[a][1] * s.y[1]; for (let c = 0; c < 2; c++) A[a][c] += w[a][c]; }
  }
  const dA = A[0][0] * A[1][1] - A[0][1] ** 2, mu = [(A[1][1] * bb[0] - A[0][1] * bb[1]) / dA, (A[0][0] * bb[1] - A[0][1] * bb[0]) / dA];
  for (const pt of parts) { if (pt.one) { q += pt.w * (pt.y - mu[0]) ** 2; continue; } const e = [pt.y[0] - mu[0], pt.y[1] - mu[1]]; q += e[0] * (pt.w[0][0] * e[0] + pt.w[0][1] * e[1]) + e[1] * (pt.w[1][0] * e[0] + pt.w[1][1] * e[1]); }
  const N = 2 * k - 1, llHand = -0.5 * ((N - 2) * Math.log(2 * Math.PI) - Math.log(cnt[0] * cnt[1]) + ld + Math.log(dA) + q);
  assert.ok(Math.abs(f.logLik - llHand) < 1e-7, `REML logLik ${f.logLik} vs ${llHand} (N - p = ${N - 2} observed effects)`);
  f.outcomes.forEach((o, j) => assert.ok(rel(o.mu, mu[j]) < 1e-8, 'GLS mean ' + j));
});

test('within-study covariance from a correlation is r * sqrt(v1 * v2) (the only builder on these pages)', () => {
  assert.ok(rel(MV.covFromR(0.04, 0.09, 0.5), 0.03) < 1e-14); assert.ok(rel(MV.rFromCov(0.04, 0.09, 0.03), 0.5) < 1e-14);
  assert.ok(rel(MV.covFromR(4e-10, 9e6, -0.5), -0.03) < 1e-14, 'mixed units');
  const V = MOMA.buildV([0.2, 0.3], [[1, 0.5], [0.5, 1]]);
  assert.ok(rel(V[0][1], 0.03) < 1e-14 && rel(V[1][0], 0.03) < 1e-14 && rel(V[0][0], 0.04) < 1e-14 && rel(V[1][1], 0.09) < 1e-14);
});

test('unit scaling (both outcomes x1e-4, x1e3, and mixed): means, between-study covariance scale; p-values, I2, correlation unchanged', () => {
  const st = studies(1, 1), b = MV.fit(st), ib = INF.compute(rowsOf(st), b, 95);
  for (const [c1, c2] of [[1e-4, 1e-4], [1e3, 1e3], [1e-4, 1e3]]) {
    const sc = studies(c1, c2), f = MV.fit(sc), i2 = INF.compute(rowsOf(sc), f, 95), tag = `x${c1}/x${c2}`;
    assert.equal(i2.status, 'ok');
    assert.ok(rel(f.mu[0] / c1, b.mu[0]) < 1e-8 && rel(f.mu[1] / c2, b.mu[1]) < 1e-8, tag + ' means');
    assert.ok(rel(f.G[0][0] / (c1 * c1), b.G[0][0]) < 1e-7 && rel(f.G[1][1] / (c2 * c2), b.G[1][1]) < 1e-7 && rel(f.G[0][1] / (c1 * c2), b.G[0][1]) < 1e-7, tag + ' G');
    assert.ok(Math.abs(f.rho - b.rho) < 1e-7, tag + ' rho');
    i2.het.I2.forEach((a, j) => assert.ok(Math.abs(a - ib.het.I2[j]) < 1e-8, tag + ' I2'));
    i2.het.p.forEach((a, j) => assert.ok(Math.abs(a - ib.het.p[j]) < 1e-10, tag + ' Q p'));
    assert.ok(Math.abs(i2.omnibus.p - ib.omnibus.p) < 1e-9, tag + " omnibus p");
    if (c1 === c2) assert.ok(Math.abs(i2.contrast.p - ib.contrast.p) < 1e-9, tag + " contrast p (same unit for both outcomes)");
    assert.ok(Math.abs(f.logLik + (k - 1) * Math.log(c1 * c2) - b.logLik) < 1e-7, tag + ' logLik shifts by the Jacobian only');
  }
  // p outcomes with a missing entry
  const mk = c => ({ outcomes: ['a', 'b'], studies: studies(c, c).map((s, i) => i === 2 ? { label: 's' + i, y: [s.y[0], null], S: [[s.S[0][0], null], [null, null]] } : { label: 's' + i, y: s.y, S: s.S }) });
  const m0 = MO.fit(mk(1));
  for (const c of [1e-4, 1e3]) {
    const m = MO.fit(mk(c));
    m.outcomes.forEach((o, j) => {
      assert.ok(rel(o.mu / c, m0.outcomes[j].mu) < 1e-7 && rel(o.se / c, m0.outcomes[j].se) < 1e-6 && rel(o.tau2 / (c * c), m0.outcomes[j].tau2) < 1e-6, `multivariate-outcomes x${c} outcome ${j}`);
      assert.ok(Math.abs(o.pval - m0.outcomes[j].pval) < 1e-8 && Math.abs(o.bos - m0.outcomes[j].bos) < 1e-6);
    });
  }
});
