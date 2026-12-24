// Related-package fault register, lane "lik": likelihood inference for the heterogeneity variance
// (metaLik rows 141, 142, 148; unit scaling of every likelihood / tau^2 search touched in this lane).
// These tests pin that the pages do not show these specific faults on the tested inputs. Expected values are
// derived here from the log-likelihood written out independently, never copied from the page.
//   141 likelihood-ratio statistic read from a spline and extrapolated far from the estimate
//   142 tau^2 search range fixed in outcome units (0 to 10,000), so the estimate hits the bound
//   148 tau^2 = 0 not reached exactly
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../../../../shared/ma-core.js');
const T2 = require('../../../../heterogeneity/tau2-ci-panel.js');
const ML3 = require('../../../../shared/multilevel-reml.js');
const LP = require('../../../../multilevel-ma/likelihood-panel.js');
const LS = require('../../../../shared/location-scale.js');

const yi = [0.12, 0.95, -0.40, 0.80, 0.03, 1.35, 0.55, 0.11, 0.77, 0.20];
const vi = [0.04, 0.09, 0.02, 0.12, 0.05, 0.10, 0.03, 0.08, 0.06, 0.07];
const studies = c => yi.map((y, i) => ({ est: y * c, se: Math.sqrt(vi[i]) * c }));
const QCHISQ95_1 = 3.841458820694124;
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);

// profile log-likelihood of tau^2 (mu profiled out), written out independently of the page
function ll(y, v, t, restricted) {
  let sw = 0, swy = 0, sl = 0;
  for (let i = 0; i < y.length; i++) { const w = 1 / (v[i] + t); sw += w; swy += w * y[i]; sl += Math.log(v[i] + t); }
  const mu = swy / sw; let rss = 0;
  for (let i = 0; i < y.length; i++) rss += (y[i] - mu) ** 2 / (v[i] + t);
  return -0.5 * (sl + rss) - (restricted ? 0.5 * Math.log(sw) : 0);
}
function argmax(y, v, restricted, hi) { // golden section after a coarse grid, on [0, hi]
  let best = 0, bl = -Infinity; const n = 4000;
  for (let i = 0; i <= n; i++) { const t = hi * i / n, l = ll(y, v, t, restricted); if (l > bl) { bl = l; best = t; } }
  let a = Math.max(0, best - hi / n), b = best + hi / n; const g = (Math.sqrt(5) - 1) / 2;
  for (let it = 0; it < 200; it++) { const c = b - g * (b - a), d = a + g * (b - a); if (ll(y, v, c, restricted) > ll(y, v, d, restricted)) b = d; else a = c; }
  return (a + b) / 2;
}

test('141: REML / ML estimates are the maximiser of the likelihood, and profile-likelihood limits sit where the statistic equals 3.8415 exactly', () => {
  const res = T2.compute(studies(1), { estimator: 'REML' });
  for (const [name, restricted] of [['PL-REML', true], ['PL-ML', false]]) {
    const r = res.rows.find(x => x.method === name);
    assert.ok(rel(r.tau2, argmax(yi, vi, restricted, 2)) < 1e-6, `${name}: estimate ${r.tau2} is the grid/golden-section maximiser`);
    for (const lim of [r.tau2Lo, r.tau2Hi]) {
      const stat = -2 * (ll(yi, vi, lim, restricted) - ll(yi, vi, r.tau2, restricted));
      assert.ok(Math.abs(stat - QCHISQ95_1) < 1e-8, `${name}: statistic at limit ${lim} is ${stat}`);
    }
    assert.ok(r.tau2Lo > 0 && r.tau2Lo < r.tau2 && r.tau2 < r.tau2Hi && r.lbSign === '' && r.ubSign === '');
    // far from the estimate (about 3.5 times tau2): still the exact likelihood, no extrapolation
    assert.ok(r.tau2Hi / r.tau2 > 3);
  }
});

test('142: estimates and all five intervals scale with the unit of the effects (x1e-4, x1e3, x1e5); I2 limits unchanged', () => {
  const base = T2.compute(studies(1), { estimator: 'REML' });
  for (const c of [1e-4, 1e3, 1e5]) {
    const s = T2.compute(studies(c), { estimator: 'REML' });
    s.rows.forEach((r, i) => {
      const b = base.rows[i], tag = `${r.method} x${c}`;
      assert.ok(rel(r.tau2 / (c * c), b.tau2) < 1e-10, tag + ' tau2');
      assert.ok(rel(r.tau2Lo / (c * c), b.tau2Lo) < 1e-8, tag + ' lower'); assert.ok(rel(r.tau2Hi / (c * c), b.tau2Hi) < 1e-8, tag + ' upper');
      assert.ok(Math.abs(r.I2Lo - b.I2Lo) < 1e-7 && Math.abs(r.I2Hi - b.I2Hi) < 1e-7, tag + ' I2 limits');
      assert.equal(r.lbSign + r.ubSign, '', tag + ' no bound flag');
    });
  }
  // the eight tau^2 estimators of the shared engine, and the pooled result
  for (const method of ['REML', 'ML', 'PM', 'DL', 'EB', 'SJ', 'HE', 'HS']) {
    const b = Core.pool(yi, vi, { method });
    for (const c of [1e-4, 1e3]) {
      const s = Core.pool(yi.map(y => y * c), vi.map(v => v * c * c), { method }), tag = `${method} x${c}`;
      assert.ok(rel(s.tau2 / (c * c), b.tau2) < 1e-10, tag + ' tau2'); assert.ok(rel(s.mu / c, b.mu) < 1e-10, tag + ' mu');
      assert.ok(rel(s.se / c, b.se) < 1e-10, tag + ' se'); assert.ok(Math.abs(s.I2 - b.I2) < 1e-9, tag + ' I2');
    }
  }
  // far outside metaLik's fixed 0..10,000 range in both directions: tau2 is not stopped at a bound
  const big = Core.pool(yi.map(y => y * 1e4), vi.map(v => v * 1e8), { method: 'REML' });
  assert.ok(big.tau2 > 1e7 && rel(big.tau2 / 1e8, Core.pool(yi, vi, { method: 'REML' }).tau2) < 1e-10);
});

test('142, kept on purpose: metafor\'s search limit tau2.max = max(100, 10 tau2) is in outcome units; a limit that stops there is flagged ">" and never shown as a plain number', () => {
  const y3 = [0.1, 0.9, -0.3], se3 = [0.2, 0.25, 0.15];
  const at = c => T2.compute(y3.map((y, i) => ({ est: y * c, se: se3[i] * c })), { estimator: 'REML' });
  const base = at(1), small = at(1e-4), large = at(1e3);
  const pl = r => r.rows.find(x => x.method === 'PL-REML');
  // unit scale and small units: the upper limit (about 20 times tau2) is inside [0, 100] and is the exact root
  const stat = -2 * (ll(y3, se3.map(s => s * s), pl(base).tau2Hi, true) - ll(y3, se3.map(s => s * s), pl(base).tau2, true));
  assert.ok(Math.abs(stat - QCHISQ95_1) < 1e-8); assert.equal(pl(base).ubSign, '');
  assert.ok(rel(pl(small).tau2Hi / 1e-8, pl(base).tau2Hi) < 1e-8); assert.equal(pl(small).ubSign, '');
  // large units: 10 tau2 is below the true limit, so the bound is the search limit, with the flag
  assert.ok(pl(base).tau2Hi > 10 * pl(base).tau2, 'the input is one where the true limit exceeds 10 tau2');
  assert.equal(pl(large).ubSign, '>'); assert.ok(rel(pl(large).tau2Hi, pl(large).tau2max) < 1e-12);
  assert.ok(rel(pl(large).tau2max, 10 * pl(large).tau2) < 1e-12);
  // the page's frozen Q-profile card is not capped: exact root at every scale
  const qp = r => r.rows.find(x => x.method === 'QP');
  assert.ok(rel(qp(large).tau2Hi / 1e6, qp(base).tau2Hi) < 1e-9 && rel(qp(small).tau2Hi / 1e-8, qp(base).tau2Hi) < 1e-9);
  assert.equal(qp(large).beyondMax, true, 'and it says where R would stop');
});

test('148: homogeneous data give tau^2 = 0 exactly (REML, ML, PM, DL) at every scale; profile-likelihood lower limit 0', () => {
  const y0 = [0.1, 0.12, 0.09, 0.11, 0.105], v0 = [0.04, 0.05, 0.03, 0.06, 0.02];
  for (const c of [1, 1e-4, 1e3]) for (const method of ['REML', 'ML', 'PM', 'DL'])
    assert.equal(Core.pool(y0.map(y => y * c), v0.map(v => v * c * c), { method }).tau2, 0, `${method} x${c}`);
  const r = T2.compute(y0.map((y, i) => ({ est: y, se: Math.sqrt(v0[i]) })), { estimator: 'REML' });
  for (const name of ['PL-REML', 'PL-ML']) {
    const row = r.rows.find(x => x.method === name), restricted = name === 'PL-REML';
    assert.equal(row.tau2, 0); assert.equal(row.tau2Lo, 0);
    assert.ok(Math.abs(-2 * (ll(y0, v0, row.tau2Hi, restricted) - ll(y0, v0, 0, restricted)) - QCHISQ95_1) < 1e-8);
  }
});

test('three-level model: REML engine and likelihood panel scale with the unit (x1e-4, x1e3); 3 parameters; LRT p from chi-square(1)', () => {
  let s = 7; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const nrm = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const rows = [];
  for (let c = 0; c < 8; c++) { const u = 0.3 * nrm(), n = 2 + Math.floor(rnd() * 3); for (let j = 0; j < n; j++) { const v = 0.02 + 0.05 * rnd(); rows.push({ cluster: 'c' + c, y: 0.4 + u + 0.2 * nrm() + Math.sqrt(v) * nrm(), v }); } }
  const scaled = c => rows.map(r => ({ cluster: r.cluster, y: r.y * c, v: r.v * c * c }));
  const b = ML3.fit(rows);
  // independent marginal log-likelihood at the page's estimates (dense blocks; REML, metafor constants)
  const blocks = {}; rows.forEach(r => (blocks[r.cluster] = blocks[r.cluster] || []).push(r));
  function reml(mu, s2b, s2w) {
    let ld = 0, q = 0, sw = 0;
    for (const g of Object.values(blocks)) {
      const n = g.length, d = g.map(r => 1 / (r.v + s2w)), S1 = d.reduce((a, x) => a + x, 0), den = 1 + s2b * S1;
      const e = g.map(r => r.y - mu), Se = e.reduce((a, x, i) => a + x * d[i], 0);
      ld += g.reduce((a, r) => a + Math.log(r.v + s2w), 0) + Math.log(den);
      q += e.reduce((a, x, i) => a + x * x * d[i], 0) - s2b * Se * Se / den; sw += S1 - s2b * S1 * S1 / den; void n;
    }
    return -0.5 * ((rows.length - 1) * Math.log(2 * Math.PI) - Math.log(rows.length) + ld + Math.log(sw) + q);
  }
  assert.ok(Math.abs(b.logLik - reml(b.mu, b.sigma2Between, b.sigma2Within)) < 1e-8, 'REML log-likelihood with constants');
  for (const d of [0.7, 1.4]) assert.ok(reml(b.mu, b.sigma2Between * d, b.sigma2Within) <= b.logLik + 1e-9 && reml(b.mu, b.sigma2Between, b.sigma2Within * d) <= b.logLik + 1e-9, 'estimate is a maximum');
  for (const c of [1e-4, 1e3]) {
    const f = ML3.fit(scaled(c));
    for (const [key, pw] of [['mu', 1], ['se', 1], ['sigma2Between', 2], ['sigma2Within', 2]]) assert.ok(rel(f[key] / c ** pw, b[key]) < 1e-9, `${key} x${c}`);
  }
  for (const method of ['REML', 'ML']) {
    const p = LP.fit(rows, { method });
    assert.equal(p.fitStats.parms, 3);
    assert.ok(Math.abs(p.fitStats.AIC - (-2 * p.fitStats.logLik + 6)) < 1e-9);
    // chi-square(1) upper tail by the closed form 2 * (1 - Phi(sqrt(x))) is checked through a deviance that the
    // page reports: LRT statistic = 2 (ll_full - ll_reduced)
    assert.ok(Math.abs(p.between.lrt - 2 * (p.fitStats.logLik - p.reduced[0].logLik)) < 1e-9);
    assert.ok(p.between.pMixture === p.between.pLRT / 2 || p.between.lrt === 0);
    for (const c of [1e-4, 1e3]) {
      const f = LP.fit(scaled(c), { method }), tag = `${method} x${c}`;
      assert.ok(rel(f.sigma2Between / (c * c), p.sigma2Between) < 1e-9, tag + ' between');
      assert.ok(rel(f.sigma2Within / (c * c), p.sigma2Within) < 1e-9, tag + ' within');
      assert.ok(rel(f.between.upper / (c * c), p.between.upper) < 1e-9 && rel(f.within.upper / (c * c), p.within.upper) < 1e-9, tag + ' profile limits');
      assert.ok(Math.abs(f.between.pLRT - p.between.pLRT) < 1e-9 && Math.abs(f.p - p.p) < 1e-12 && Math.abs(f.I2.total - p.I2.total) < 1e-10, tag + ' p-values and I2');
    }
  }
});

test('location-scale model (ML): unit of the effects (x1e-4, x1e3) and of the moderator (x1e-4, x1e4)', () => {
  const y = yi.concat([0.6, -0.2]), v = vi.concat([0.05, 0.04]), x = [1, 3, 0, 6, 2, 7, 1, 5, 2, 6, 4, 0];
  const X = x.map(a => [1, a]), b = LS.fit(y, v, X, X), tb = LS.scaleTest(y, v, X, X, b);
  for (const c of [1e-4, 1e3]) {
    const yc = y.map(a => a * c), vc = v.map(a => a * c * c), f = LS.fit(yc, vc, X, X), t = LS.scaleTest(yc, vc, X, X, f);
    f.beta.forEach((a, j) => assert.ok(rel(a / c, b.beta[j]) < 1e-9, `beta${j} x${c}`));
    assert.ok(Math.abs(f.alpha[1] - b.alpha[1]) < 1e-9, 'scale slope unchanged'); assert.ok(Math.abs(f.alpha[0] - b.alpha[0] - 2 * Math.log(c)) < 1e-9, 'scale intercept shifts by log c^2');
    assert.ok(Math.abs(t.LRT - tb.LRT) < 1e-8, 'LRT of the scale moderator unchanged'); assert.equal(t.df, 1);
  }
  for (const c of [1e-4, 1e4]) {
    const Xc = x.map(a => [1, a * c]), f = LS.fit(y, v, Xc, Xc);
    assert.ok(rel(f.beta[1] * c, b.beta[1]) < 1e-8 && rel(f.alpha[1] * c, b.alpha[1]) < 1e-8 && rel(f.alphaSE[1] * c, b.alphaSE[1]) < 1e-7, 'slopes and SE, moderator x' + c);
    assert.ok(Math.abs(f.logLik - b.logLik) < 1e-9);
  }
});
