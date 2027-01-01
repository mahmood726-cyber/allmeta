// Third review, 26 Dec 2026: residual tau2 of a meta-regression when the likelihood has two maxima. With standard errors 0.01 (four
// studies) and 0.2 (four studies) the restricted likelihood falls at tau2 = 0 and still has its highest point at 0.889. The HTA
// MetaRegression class (behind the HTA meta-regression since #1717) and Pairwise Pro's metaRegression() returned 0 as soon as the
// score at 0 was not positive: slope 0.0037, p 0.45 where metafor has 0.7335, p 0.030.
// R 4.5.1, metafor 4.8-0: rma(y, v, mods = ~ x, method = m)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..'), require = createRequire(import.meta.url);
const { MetaRegression } = require(join(root, 'HTA/src/engine/advancedStatistics.js'));
const y = [0, 0, 0, 0, -1, 1, -2, 2], v = [0.01, 0.01, 0.01, 0.01, 0.2, 0.2, 0.2, 0.2].map((s) => s * s), x = [-1, 1, -1, 1, -1, 1, -1, 1];
const R = {
  REML: { tau2: 0.889245202299084, b: 0.733544947820941, se: 0.337056652862527, p: 0.0295309391339783, null: 1.36808181301484 },
  ML: { tau2: 0.659839046736816, b: 0.727992732679231, se: 0.291398278440797, p: 0.0124799702555789, null: 1.18938102942481 },
};
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a}, R ${b}`);

for (const m of ['REML', 'ML']) test(`HTA MetaRegression, ${m}: the higher maximum away from 0, as metafor`, () => {
  const f = new MetaRegression({ method: m }).fit(y, v, x.map((q) => [q]));
  near(f.tau2, R[m].tau2, 1e-7, 'tau2'); near(f.coefficients[1], R[m].b, 1e-7, 'slope'); near(f.se[1], R[m].se, 1e-7, 'SE'); near(f.pQM, R[m].p, 1e-6, 'p');
  near(new MetaRegression({ method: m }).fit(y, v, null).tau2, R[m].null, 1e-6, 'tau2 without the moderator');
  // the unit of the outcome does not matter
  for (const c of [1e-6, 1e5]) near(new MetaRegression({ method: m }).fit(y.map((q) => q * c), v.map((q) => q * c * c), x.map((q) => [q])).tau2, R[m].tau2 * c * c, 1e-7, 'unit x ' + c);
});

function pairwise(file) {
  const src = readFileSync(join(root, 'Pairwiseai', file), 'utf8'); assert.ok(src.includes('function metaRegression('), file);
  // the helpers metaRegression() calls, in the copies that have them
  const cut = (name) => { const at = src.indexOf(`function ${name}(`); if (at < 0) return '';
    let i = src.indexOf('{', src.indexOf(')', at)), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) break; }
    return src.slice(at, i + 1); };
  const code = ['residualTau2MetaReg', 'pwMixedReg', 'metaRegression'].map(cut).join('\n');
  const ctx = { Math, isNaN, isFinite, sum: (a) => a.reduce((p, q) => p + q, 0), estimateTau2: () => ({ tau2: 0 }), qt: () => 2.446912, pt: () => 0.98, tcdf: () => 0.98, qnorm: () => 1.96 }; vm.createContext(ctx);
  vm.runInContext(readFileSync(join(root, 'shared/upper-tail.js'), 'utf8') + ';' + code, ctx);
  return (yy, vv, xx, m) => { ctx.a = [yy, vv, xx, m]; return vm.runInContext('metaRegression(a[0], a[1], a[2], "x", a[3])', ctx); };
}
for (const file of ['app.js', 'app.min.js', 'TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html', 'TruthCert-PairwisePro-v1.0-min.html', 'TruthCert-PairwisePro-v1.0-optimized.html'])
  test(`Pairwiseai/${file} metaRegression(): the higher maximum, as metafor`, () => {
    const fit = pairwise(file);
    for (const m of ['REML', 'ML']) { const f = fit(y, v, x, m); near(f.tau2_residual, R[m].tau2, 1e-7, m + ' tau2'); near(f.slope, R[m].b, 1e-7, m + ' slope'); }
  });

test('both codes give the same tau2 on 400 random data sets with standard errors from 0.01 to 1, and it is the highest point of the likelihood', () => {
  let s = 5; const u = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296, n = () => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u());
  for (const file of ['app.js', 'TruthCert-PairwisePro-v1.0-bundle.html']) { const fit = pairwise(file);
  for (let t = 0; t < 400; t++) {
    const m = t % 2 ? 'REML' : 'ML', k = 6 + (t % 9), vv = [], yy = [], xx = [], tau = [0, 0.05, 0.2, 0.5][t % 4];
    for (let i = 0; i < k; i++) { const se = 10 ** (-2 + 2 * u()); vv.push(se * se); xx.push(n()); yy.push(0.3 * xx[i] + tau * n() + se * n()); }
    const a = new MetaRegression({ method: m }).fit(yy, vv, xx.map((q) => [q])).tau2, b = fit(yy, vv, xx, m).tau2_residual;
    assert.ok(Math.abs(a - b) <= 1e-6 * (a + 1e-4), `set ${t}: ${a} and ${b}`);
    const ll = (c) => { const w = vv.map((q) => 1 / (q + c)), S = w.reduce((p, q) => p + q), mx = w.reduce((p, q, i) => p + q * xx[i], 0) / S, my = w.reduce((p, q, i) => p + q * yy[i], 0) / S, sxx = w.reduce((p, q, i) => p + q * (xx[i] - mx) ** 2, 0), b1 = w.reduce((p, q, i) => p + q * (xx[i] - mx) * (yy[i] - my), 0) / sxx;
      return -0.5 * (w.reduce((p, q) => p - Math.log(q), 0) + w.reduce((p, q, i) => p + q * (yy[i] - my - b1 * (xx[i] - mx)) ** 2, 0) + (m === 'REML' ? Math.log(S * sxx) : 0)); };
    const top = ll(a); for (let j = -60; j <= 30; j++) assert.ok(ll(10 ** (j / 10)) <= top + 1e-9, `set ${t}: higher at ${10 ** (j / 10)}`);
  } }
});
