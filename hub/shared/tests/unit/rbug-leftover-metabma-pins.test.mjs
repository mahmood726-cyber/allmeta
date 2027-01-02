// Pins: bayesian-mcmc, everything-model, reverse-bayes, meta-regression (all-subsets panel) and the HTA model averaging run
// on the fault inputs of metaBMA 0.6.9 (R package fault bench, 26 Dec 2026): small and large units (M1, M2, M3), a mean far
// from zero (M10), names that contain "H1" (M5), information criteria that underflow exp() (M9), items in another order (M4).
// Expected numbers: metafor 4.8-0 (webR), closed form, or a quadrature written out here; not the pages' own output.
// The pages do not show these specific faults on the tested inputs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { loadHTA, CORE } from './_hta_load.mjs';

const require = createRequire(import.meta.url);
const R = JSON.parse(readFileSync(new URL('./rbug-metabma-reference.json', import.meta.url), 'utf8'));
const near = (a, b, tol, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol, `${what}: ${a}, expected ${b}`);

// Posterior under a flat mean and a half-normal tau, with the mean integrated in closed form and tau by the trapezoid rule.
function posterior(y, s, scale) {
  const N = 20001, U = Math.min(8 * scale, 60 * Math.max(...s) + 40 * (Math.max(...y) - Math.min(...y))), g = [];
  for (let i = 0; i < N; i++) {
    const t = U * i / (N - 1); let W = 0, WY = 0, l = -0.5 * (t / scale) ** 2;
    y.forEach((q, j) => { const v = s[j] ** 2 + t * t; W += 1 / v; WY += q / v; l -= 0.5 * Math.log(v); });
    const m = WY / W; y.forEach((q, j) => { l -= 0.5 * (q - m) ** 2 / (s[j] ** 2 + t * t); });
    g.push([t, m, 1 / W, l - 0.5 * Math.log(W)]);
  }
  const top = Math.max(...g.map(q => q[3])), a = [0, 0, 0, 0, 0];
  g.forEach(([t, m, v, l], i) => { const w = Math.exp(l - top) * (i === 0 || i === N - 1 ? 0.5 : 1); [1, m, v + m * m, t, t * t].forEach((q, j) => { a[j] += w * q; }); });
  return { mu: a[1] / a[0], sd: Math.sqrt(a[2] / a[0] - (a[1] / a[0]) ** 2), tau: a[3] / a[0], tsd: Math.sqrt(a[4] / a[0] - (a[3] / a[0]) ** 2) };
}
const html = readFileSync(new URL('../../../../bayesian-mcmc/index.html', import.meta.url), 'utf8');
const mc = vm.createContext({});
vm.runInContext(html.slice(html.indexOf('function mulberry32'), html.indexOf('function fmt(')) + '\nthis.gibbs = gibbs; this.ess = ess;', mc);
for (const [name, u] of [['towels', 1], ['towels', 100], ['rd', 1], ['far', 1], ['bigz', 1]]) {
  test(`bayesian-mcmc, ${name} x ${u}: posterior mean, SD and tau agree with quadrature within Monte Carlo error`, () => {
    const y = R[name].y.map(q => q * u), s = R[name].s.map(q => q * u), q = posterior(y, s, u);
    const ch = [1, 2].map(k => mc.gibbs(y.map((te, i) => ({ te, se: s[i] })), 40000, 4000, u, k * 77777, 'halfnormal'));
    const mu = ch.flatMap(c => c.mu), tau = ch.flatMap(c => c.tau), mean = v => v.reduce((a, b) => a + b, 0) / v.length;
    near(mean(mu), q.mu, 5 * q.sd / Math.sqrt(mc.ess(mu)), 'mean');
    near(mean(tau), q.tau, 5 * q.tsd / Math.sqrt(mc.ess(tau)), 'tau');
    const meanMu = mean(mu);
    near(Math.sqrt(mean(mu.map(v => (v - meanMu) ** 2))) / q.sd, 1, 0.08, 'SD ratio');
  });
}

const EM = require('../../../../shared/everything-model.js');
test('everything-model: ML fits equal metafor in every unit, far from zero and with names containing H1', () => {
  const HET = { y: [0.1, 0.8, -0.3, 0.6, 0.2], s: [0.1, 0.15, 0.2, 0.1, 0.12] }, HI = { y: [19.8, 20.4, 20.9, 19.2], s: [0.5, 0.5, 0.5, 0.5] };
  const want = [[R.towels, 0.226289544372, 0.0788524332357, 0, -1.45928977662], [R.rd, 0.000904817473, 0.000314638838, 0, 37.1862591846],
    [R.far, 5.00625, 0.025, 0, 7.2134249614], [HI, 20.075, 0.318933770554, 0.156875, -3.8772556008], [HET, 0.2945731, 0.162669, 0.1138102, -2.196955]];
  for (const [d, b, se, t2, ll] of want) for (const u of [1, 1e-3, 1e3]) {
    const o = EM.fit(d.y.map((y, i) => ({ study: 'H1' + i, outcome: 'H1_a', time: 'H0', yi: y * u, vi: (d.s[i] * u) ** 2, rob: 'low' })));
    near(o.mu.H1_a.estimate / u, b, 1e-7 * Math.max(1, b) * (b < 0.01 ? 1e-3 : 1), 'estimate, unit ' + u);
    near(o.mu.H1_a.se / u, se, 5e-7 * (se < 0.001 ? 1e-3 : 1), 'SE, unit ' + u); near(o.tau2_delta / u / u, t2, 1e-7, 'tau2, unit ' + u);
    near(o.log_likelihood + d.y.length * Math.log(u), ll, 1e-6, 'log likelihood, unit ' + u);
  }
});

test('reverse-bayes: the critical prior moves a posterior limit to exactly 0, in every unit and for either sign', () => {
  const RB = require('../../../../shared/reverse-bayes.js'), z = 1.959963984540054;
  for (const [t, s] of [[0.3, 0.1], [3e-4, 1e-4], [-0.3, 0.1], [300, 100], [5, 0.025]]) {
    const r = RB.analyze(t, s, { alpha: 0.05 }), g = r.sceptical.priorVar, v = 1 / (1 / g + 1 / (s * s)), m = v * t / (s * s);
    near((Math.abs(m) - z * Math.sqrt(v)) / Math.sqrt(v), 0, 1e-7, 'posterior limit in SDs, ' + t);
    near(r.sceptical.priorInterval95[1] / Math.sqrt(g), z, 1e-9, 'prior limit');
  }
  assert.equal(RB.analyze(0.1, 0.1, { alpha: 0.05 }).sceptical.exists, false);
});

test('meta-regression all-subsets averaging equals metafor models averaged by BIC, whatever the names, column order or unit', () => {
  const MM = require('../../../../meta-regression/multimodel.js');
  const y = [0.1, 0.35, -0.2, 0.4, 0.62, 0.15, 0.05, 0.5, 0.3, -0.1, 0.22, 0.44], v = y.map((_, i) => 0.02 + 0.005 * (i % 4));
  const X = [y.map((_, i) => i + 1), [0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1], [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8]];
  const est = [-0.0002674249, 0.3935833, 0.006815666], se = [0.007066809, 0.09704387, 0.01537892], imp = [0.2294189, 0.9957219, 0.3254256];
  for (const names of [['a', 'b', 'g'], ['H1_a', 'H1', 'H0']]) for (const ord of [[0, 1, 2], [2, 0, 1]]) for (const u of [1, 1e-3]) {
    const o = MM.allSubsets({ y: y.map(q => q * u), v: v.map(q => q * u * u), names: ord.map(j => names[j]), cols: ord.map(j => X[j]) }, { method: 'ML', crit: 'BIC' });
    ord.forEach((j) => {
      const f = o.full.find(q => q.name === names[j]);
      near(f.est / u, est[j], 1e-7, 'estimate'); near(f.se / u, se[j], 1e-7, 'SE'); near(o.importance.find(q => q.name === names[j]).importance, imp[j], 1e-7, 'importance');
    });
  }
});

test('HTA model averaging: weights survive very large and very negative criteria, and the average does not depend on names', () => {
  const { ModelAveragingEngine } = loadHTA([...CORE, 'engine/modelAveraging.js'], ['ModelAveragingEngine']), A = new ModelAveragingEngine();
  const w = 1 / (1 + Math.exp(-10));
  for (const b of [[-1600, -1580], [1600, 1620], [0, 20]]) near(A.bicWeights(b.map((bic, i) => ({ name: 'H1_' + i, bic })))[0].weight, w, 1e-12, b.join());
  for (const [p, q] of [['H1_a', 'H1_b'], ['H0', 'H1']]) {
    const r = A.modelAverage([{ name: p, predictions: [0.2], weight: 0.25, variance: [0.01] }, { name: q, predictions: [0.6], weight: 0.75, variance: [0.04] }]);
    near(r.averaged[0], 0.5, 1e-12, 'mean'); near(r.uncertainty[0], Math.sqrt(0.0625), 1e-12, 'SD');   // .25(.01+.09) + .75(.04+.01)
  }
});
