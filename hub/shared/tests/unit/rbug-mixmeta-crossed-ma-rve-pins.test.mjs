// Pins for the mixmeta 1.2.2 fault register on crossed-ma and rve-meta (lane "ml"). These checks passed on
// main: the engines do not show these specific faults on the tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const X = require('../../../../shared/crossed-ma.js');
const S = require('../../../../crossed-ma/struct.js');
const K = require('../../../../crossed-ma/page-kit.js');
require('../../../../shared/stats-qt.js');
const RVE = require('../../../../shared/rve.js');
const E = require('../../../../shared/rve-extras.js');

const SCHOOL = [[11,-0.18,0.118,1976],[11,-0.22,0.118,1976],[11,0.23,0.144,1976],[11,-0.3,0.144,1976],[12,0.13,0.014,1989],[12,-0.26,0.014,1989],[12,0.19,0.015,1989],[12,0.32,0.024,1989],[18,0.45,0.023,1994],[18,0.38,0.043,1994],[18,0.29,0.012,1994],[27,0.16,0.02,1976],[27,0.65,0.004,1976],[27,0.36,0.004,1976],[27,0.6,0.007,1976],[56,0.08,0.019,1997],[56,0.04,0.007,1997],[56,0.19,0.005,1997],[56,-0.06,0.004,1997],[58,-0.18,0.02,1976],[58,0,0.018,1976],[58,0,0.019,1976],[58,-0.28,0.022,1976],[58,-0.04,0.02,1976],[58,-0.3,0.021,1976],[58,0.07,0.006,1976],[58,0,0.007,1976],[58,0.05,0.007,1976],[58,-0.08,0.007,1976],[58,-0.09,0.007,1976],[71,0.3,0.015,1997],[71,0.98,0.011,1997],[71,1.19,0.01,1997],[86,-0.07,0.001,1997],[86,-0.05,0.001,1997],[86,-0.01,0.001,1997],[86,0.02,0.001,1997],[86,-0.03,0.001,1997],[86,0,0.001,1997],[86,0.01,0.001,1997],[86,-0.1,0.001,1997],[91,0.5,0.01,2000],[91,0.66,0.011,2000],[91,0.2,0.01,2000],[91,0,0.009,2000],[91,0.05,0.013,2000],[91,0.07,0.013,2000],[108,-0.52,0.031,2000],[108,0.7,0.031,2000],[108,-0.03,0.03,2000],[108,0.27,0.03,2000],[108,-0.34,0.03,2000],[644,0.12,0.087,1995],[644,0.61,0.082,1995],[644,0.04,0.067,1994],[644,-0.05,0.067,1994]];
const near = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, `${what}: ${a} vs ${b}`);
const school = (method, withYear) => X.fit({ yi: SCHOOL.map((r) => r[1]), vi: SCHOOL.map((r) => r[2]),
  columns: { district: SCHOOL.map((r) => String(r[0])), school: SCHOOL.map((_, i) => 's' + i) }, terms: ['district/school'],
  mods: withYear ? { year: SCHOOL.map((r) => r[3] - 1976) } : null, method, profile: false });

test('crossed-ma, class A: three-level REML and ML on the school data equal metafor and the multilevel-ma optimum', () => {
  const r = school('REML'), m = school('ML');
  assert.equal(r.converged, true); assert.equal(m.converged, true);
  near(r.logLik, -7.95872403371, 1e-9, 'REML logLik'); near(r.sigma2[0], 0.0650619483536, 2e-8, 'sigma2 district'); near(r.sigma2[1], 0.0327365170256, 2e-8, 'sigma2 school');
  near(m.logLik, -8.39493557126, 1e-9, 'ML logLik'); near(m.sigma2[0], 0.0577383632758, 2e-8, 'ML sigma2');
});

test('crossed-ma, classes E and G: with a moderator, I2 by term, AIC, BIC, AICc, QE and QM equal metafor 4.8-0', () => {
  // rma.mv(effect, var, mods = ~ I(year - 1976), random = ~ 1 | district/study, method = "REML")
  const f = school('REML', true);
  near(f.logLik, -7.240466777, 1e-8, 'logLik'); near(f.AIC, 22.480933554, 1e-8, 'AIC'); near(f.BIC, 30.436869740, 1e-8, 'BIC'); near(f.AICc, 23.297260084, 1e-8, 'AICc');
  near(f.terms[0].I2, 65.7663805, 1e-5, 'I2 district'); near(f.terms[1].I2, 29.7137986, 1e-5, 'I2 school');
  near(f.QE.statistic, 550.2597, 1e-4, 'QE'); assert.equal(f.QE.df, 54); near(f.QM.statistic, 0.3169053, 1e-6, 'QM');
  near(f.beta[1], 0.00531181826, 1e-9, 'slope'); near(f.se[1], 0.00943579392, 1e-9, 'SE slope');
  // 4 parameters (2 coefficients, 2 variances); REML BIC uses log(k - p)
  near(f.AIC, -2 * f.logLik + 2 * 4, 1e-10, 'AIC count'); near(f.BIC, -2 * f.logLik + 4 * Math.log(56 - 2), 1e-10, 'BIC log(k - p)');
  // I2 by direct algebra: 100 * sigma2_j / (sum sigma2 + (k - p) / tr(P)), P = W - W X (X'W X)^-1 X'W, W = diag(1 / v)
  const w = SCHOOL.map((r) => 1 / r[2]), x = SCHOOL.map((r) => r[3] - 1976);
  let a = 0, b = 0, c = 0; w.forEach((wi, i) => { a += wi; b += wi * x[i]; c += wi * x[i] * x[i]; });
  const det = a * c - b * b; let trP = 0;
  w.forEach((wi, i) => { trP += wi - wi * wi * (c - 2 * b * x[i] + a * x[i] * x[i]) / det; });
  const typical = (56 - 2) / trP, sum = f.sigma2[0] + f.sigma2[1];
  near(f.terms[0].I2, 100 * f.sigma2[0] / (sum + typical), 1e-9, 'I2 direct'); near(f.terms[1].I2, 100 * f.sigma2[1] / (sum + typical), 1e-9, 'I2 direct 2');
});

test('crossed-ma, class H: one level, identical groupings, too few rows and collinear moderators are refused', () => {
  const y = [0.1, 0.4, 0.2, 0.9, 0.3, 0.5, 0.7, 0.15], v = [0.01, 0.01, 0.012, 0.01, 0.02, 0.02, 0.015, 0.011];
  const fit = (o) => X.fit({ yi: y.slice(0, o.n || 8), vi: v.slice(0, o.n || 8), method: 'REML', profile: false, ...o });
  assert.throws(() => fit({ columns: { s: y.map(() => 'a') }, terms: ['s'] }), /one level only/);
  assert.throws(() => fit({ columns: { s: 'abcdefgh'.split(''), e: '12345678'.split('') }, terms: ['s/e'] }), /cannot be told apart/);
  assert.throws(() => fit({ n: 3, columns: { s: ['a', 'b', 'c'] }, terms: ['s'], mods: { x: [1, 2, 3], z: [1, 4, 9] } }), /Too few rows \(3\) for 3 coefficients/);
  assert.throws(() => fit({ columns: { s: 'aabbccdd'.split('') }, terms: ['s'], mods: { x: [1, 2, 3, 4, 5, 6, 7, 8], z: [2, 4, 6, 8, 10, 12, 14, 16] } }), /collinear/);
});

test('crossed-ma covariance structures, class A: ID equals a brute-force one-parameter maximum of a dense likelihood', () => {
  // 6 studies x 3 levels; G = tau2 I, so each row has variance v + tau2 and rows are independent
  let seed = 4242; const u = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const d = { yi: [], vi: [], inner: [], outer: [] };
  for (let o = 0; o < 6; o++) for (let a = 0; a < 3; a++) { d.yi.push(0.3 * a + (u() - 0.5)); d.vi.push(0.01 + 0.05 * u()); d.inner.push(String(a + 1)); d.outer.push('s' + o); }
  for (const method of ['REML', 'ML']) {
    const f = S.fit({ ...d, struct: 'ID', method, fixed: 'intercept' });
    const ll = (t) => { let sw = 0, swy = 0, ld = 0; d.vi.forEach((v, i) => { const w = 1 / (v + t); sw += w; swy += w * d.yi[i]; ld += Math.log(v + t); });
      const mu = swy / sw; let rss = 0; d.vi.forEach((v, i) => { rss += (d.yi[i] - mu) ** 2 / (v + t); });
      return method === 'ML' ? -0.5 * (18 * Math.log(2 * Math.PI) + ld + rss) : -0.5 * (17 * Math.log(2 * Math.PI) + ld + rss + Math.log(sw)) + 0.5 * Math.log(18); };
    let best = -Infinity; for (let t = 0; t <= 2; t += 1e-4) best = Math.max(best, ll(t));
    assert.equal(f.converged, true);
    near(f.logLik, ll(f.tau2[0]), 1e-10, method + ' value at the estimate');
    assert.ok(f.logLik >= best - 1e-12 && f.logLik <= best + 1e-6, `${method}: page ${f.logLik}, grid ${best}`);
  }
});

test('crossed-ma, class J: p-values are never printed as 0', () => {
  assert.equal(K.fmtP(9.8e-198), '< 0.0001'); assert.equal(K.fmtP(0), '< 0.0001'); assert.equal(K.fmtP(0.03456), '0.0346'); assert.equal(K.fmtP(NaN), 'not available');
  const f = X.fit({ yi: [3, 3.1, 2.9, 3, 3.05, 2.95], vi: [0.01, 0.01, 0.01, 0.01, 0.01, 0.01], columns: { s: 'aabbcc'.split('') }, terms: ['s'], method: 'REML', profile: false });
  assert.ok(f.statistic[0] > 30 && f.pval[0] >= 0 && f.pval[0] < 1e-100);
});

test('crossed-ma, class I (rows 21, 26): an asymmetric or impossible known correlation matrix is refused', () => {
  const y = [0.1, 0.4, 0.2, 0.9, 0.3, 0.5, 0.7, 0.15, 0.2, 0.6, 0.35, 0.45], v = y.map((_, i) => 0.01 + 0.002 * (i % 4));
  const fit = (matrix) => X.fit({ yi: y, vi: v, columns: { s: 'abcabcabcabc'.split(''), e: y.map((_, i) => 'e' + i) }, terms: ['s', 'e'],
    R: { s: { labels: ['a', 'b', 'c'], matrix } }, method: 'REML', profile: false });
  assert.equal(fit([[1, 0.5, 0.2], [0.5, 1, 0.3], [0.2, 0.3, 1]]).converged, true);
  assert.throws(() => fit([[1, 0.5, 0.2], [0.9, 1, 0.3], [0.2, 0.3, 1]]), /not symmetric/);                 // a different value above and below the diagonal
  assert.throws(() => fit([[1, 0.9, 0.9], [0.9, 1, -0.9], [0.9, -0.9, 1]]), /not positive definite/);      // correlations .9, .9, -.9
  assert.throws(() => fit([[1, 1.5, 0.2], [1.5, 1, 0.3], [0.2, 0.3, 1]]), /not positive definite/);
});

// ---- rve-meta ----
const y8 = [0.1, 0.4, 0.2, 0.9, 0.3, 0.5, 0.7, 0.15];
const text = (labels) => labels.map((c, i) => c + ',' + y8[i] + ',0.02').join('\n');
const rve = (labels, model) => { const p = E.parseStudies(text(labels)); const f = model === 'HIER' ? RVE.fitHIER(p.rows) : RVE.fitCORR(p.rows, { rho: 0.8 }); return { f, s: RVE.summary(f)[0] }; };

test('rve-meta, class I: cluster labels constructor, toString, __proto__, hasOwnProperty, valueOf are five ordinary clusters', () => {
  for (const model of ['CORR', 'HIER']) {
    const plain = rve(['c1', 'c1', 'c2', 'c2', 'c3', 'c3', 'c4', 'c5'], model);
    const reserved = rve(['constructor', 'constructor', 'toString', 'toString', '__proto__', '__proto__', 'hasOwnProperty', 'valueOf'], model);
    assert.equal(plain.f.m_clusters, 5); assert.equal(reserved.f.m_clusters, 5);
    for (const key of ['estimate', 'se', 'df', 'p']) near(reserved.s[key], plain.s[key], 1e-12, model + ' ' + key);
    near(reserved.f.tau2, plain.f.tau2, 1e-12, model + ' tau2');
  }
  // direct algebra for the CORR intercept: cluster means 0.25, 0.55, 0.4, 0.7, 0.15 with equal weights per cluster size
  near(rve(['c1', 'c1', 'c2', 'c2', 'c3', 'c3', 'c4', 'c5'], 'CORR').s.estimate, 0.41, 1e-12, 'estimate');
});

test('rve-meta, class I: labels that differ only by a separator (a-b, "a b", a_b, a.b, a:b) stay five clusters', () => {
  const sep = rve(['a-b', 'a-b', 'a b', 'a b', 'a_b', 'a_b', 'a.b', 'a:b'], 'CORR'), plain = rve(['c1', 'c1', 'c2', 'c2', 'c3', 'c3', 'c4', 'c5'], 'CORR');
  assert.equal(sep.f.m_clusters, 5);
  near(sep.s.estimate, plain.s.estimate, 1e-12, 'estimate'); near(sep.s.se, plain.s.se, 1e-12, 'se');
});

test('rve-meta, class H: one cluster, as many coefficients as clusters, collinear predictors and non-positive variances are refused', () => {
  assert.throws(() => rve(['a', 'a', 'a', 'a', 'a', 'a', 'a', 'a'], 'CORR'), /m<=p/);
  assert.throws(() => rve(['a', 'a', 'a', 'a', 'a', 'a', 'a', 'a'], 'HIER'), /not estimable|m<=p/);
  const sat = E.parseStudies(['a,.1,.02,1,0', 'a,.4,.02,1,0', 'b,.2,.02,0,1', 'b,.9,.02,0,1', 'c,.3,.02,0,0', 'c,.5,.02,0,0'].join('\n'));
  assert.throws(() => RVE.fitCORR(sat.rows, { rho: 0.8 }), /m<=p/);
  const col = E.parseStudies(['a,.1,.02,1,2', 'a,.4,.02,2,4', 'b,.2,.02,3,6', 'b,.9,.02,4,8', 'c,.3,.02,5,10', 'c,.5,.02,6,12', 'd,.7,.02,7,14', 'e,.6,.02,8,16'].join('\n'));
  assert.throws(() => RVE.fitCORR(col.rows, { rho: 0.8 }), /singular/i);
  assert.throws(() => E.parseStudies('a,.1,0\na,.4,.02\nb,.2,.02'), /positive sampling variance/);
  assert.throws(() => E.parseStudies('a,.1,-0.02\na,.4,.02\nb,.2,.02'), /positive sampling variance/);
  // every cluster of size 1: CORR is an ordinary robust fit; HIER cannot split the two variances and says so
  const single = rve('abcdefgh'.split(''), 'CORR');
  assert.equal(single.f.m_clusters, 8); near(single.s.df, 7, 1e-9, 'df');
  assert.throws(() => rve('abcdefgh'.split(''), 'HIER'), /not estimable/);
});

test('rve-meta, classes H and J: few clusters give df below 4 (the page warns on that), and a huge t gives a small p that is not negative', () => {
  const three = rve(['a', 'a', 'a', 'b', 'b', 'c', 'c', 'c'], 'CORR');
  assert.equal(three.f.m_clusters, 3); near(three.s.df, 2, 1e-9, 'df');
  const p = E.parseStudies(['a', 'a', 'b', 'b', 'c', 'c', 'd', 'd', 'e', 'e', 'f', 'f'].map((c, i) => c + ',' + [3, 3.01, 2.99, 3, 3.02, 2.98, 3, 3.01, 2.99, 3, 3.01, 3][i] + ',0.0001').join('\n'));
  const s = RVE.summary(RVE.fitCORR(p.rows, { rho: 0.8 }))[0];
  assert.ok(s.t > 1000 && s.p >= 0 && s.p < 1e-10, `t ${s.t}, p ${s.p}`);
});
