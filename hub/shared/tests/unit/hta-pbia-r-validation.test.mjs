// HTA probabilisticBIA.js against base R (hta-pbia-r-validation.R):
// the base case uses the mean of each distribution, and the Monte Carlo
// draws follow the distribution R describes (mean and seven quantiles,
// each within 4 standard errors at 40,000 draws, fixed seed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE, readFixture, relDiff } from './_hta_load.mjs';

const H = loadHTA([...CORE, 'engine/budgetImpact.js', 'engine/probabilisticBIA.js'],
  ['BudgetImpactEngine', 'ProbabilisticBIAEngine']);
const fx = readFixture('hta-pbia-r-validation.json');
const cfg = { population: 1000000, prevalence: 0.01, timeHorizon: 3, uptake: [0.1, 0.2, 0.3],
  newTx: { drugCost: 5000, adminCost: 200 }, currentTx: { drugCost: 1500 }, discountRate: 0 };
const PATH = 'newTx.drugCost';
const bia = new H.BudgetImpactEngine();
const net = x => { const c = JSON.parse(JSON.stringify(cfg)); c.newTx.drugCost = x; return bia.run(c).netBudgetImpact; };
// Net budget impact is linear in the drug cost, so results map back to the sampled value.
const A = net(0), B = net(1) - net(0);
const N = 40000;
const clean = d => { const o = { ...d.dist }; delete o.times; return o; };
const runs = fx.dists.map(d => ({ d, dist: clean(d),
  r: new H.ProbabilisticBIAEngine({ seed: 99, nIterations: N }).run(cfg, { [PATH]: clean(d) }) }));

test('net budget impact is linear in the drug cost', () => {
  assert.ok(Math.abs(net(7777) - (A + B * 7777)) < 1e-6);
  assert.ok(B > 0);
});

test('deterministic base case uses the mean of every distribution', () => {
  for (const { d, dist, r } of runs) {
    const det = (r.deterministic.netBudgetImpact - A) / B;
    assert.ok(relDiff(det, d.mean) < 1e-9, `${dist.type}: base case value ${det}, R mean ${d.mean}`);
  }
});

test('Monte Carlo mean and quantiles follow the R distribution', () => {
  for (const { d, dist, r } of runs) {
    const v = Array.from(r.iterations, it => (it.netBudgetImpact - A) / B).sort((x, y) => x - y);
    assert.equal(v.length, N);
    const m = v.reduce((s, x) => s + x, 0) / N;
    const sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (N - 1));
    const zm = (m - d.mean) / (sd / Math.sqrt(N));
    assert.ok(Math.abs(zm) < 4, `${dist.type}: mean z ${zm}`);
    fx.p.forEach((p, i) => {
      const z = (v[Math.round(p * (N - 1))] - d.q[i]) / (Math.sqrt(p * (1 - p) / N) / d.dens[i]);
      assert.ok(Math.abs(z) < 4, `${dist.type}: quantile ${p} z ${z}`);
    });
    assert.ok(relDiff((r.summary.mean - A) / B, m) < 1e-9, `${dist.type}: summary mean`);
  }
});

test('summary percentiles and budget exceedance agree with the draws', () => {
  for (const { d, dist, r } of runs) {
    const v = Array.from(r.iterations, it => it.netBudgetImpact).sort((x, y) => x - y);
    const tol = 0.02 * (d.q[5] - d.q[1]) * B;
    assert.ok(Math.abs(r.summary.median - (A + B * d.q[3])) < tol, `${dist.type}: median`);
    assert.ok(Math.abs(r.summary.ci95[0] - (A + B * d.q[0])) < 3 * tol, `${dist.type}: lower 95%`);
    assert.ok(Math.abs(r.summary.ci95[1] - (A + B * d.q[6])) < 3 * tol, `${dist.type}: upper 95%`);
    const budgets = [d.q[1], d.q[3], d.q[5]].map(q => A + B * q);
    const curve = new H.ProbabilisticBIAEngine({ seed: 99, nIterations: N }).budgetExceedanceCurve(cfg, { [PATH]: dist }, budgets);
    const pts = Array.from(curve.curve ?? curve);
    [0.95, 0.5, 0.05].forEach((want, i) => {
      const got = pts[i].probExceeds ?? pts[i].probability ?? pts[i].probExceed;
      assert.equal(got, v.filter(x => x > budgets[i]).length / N, `${dist.type}: exceedance equals the share of draws`);
      assert.ok(Math.abs(got - want) < 4 * Math.sqrt(want * (1 - want) / N), `${dist.type}: P(exceeds) ${got} vs ${want}`);
    });
  }
});

test('tornado bars use the 5th and 95th percentile (estimated from 2,000 draws)', () => {
  let worst = 0;
  for (const { d, dist } of runs) {
    const bar = Array.from(new H.ProbabilisticBIAEngine({ seed: 99 }).tornadoBIA(cfg, { [PATH]: dist }))[0];
    assert.ok(relDiff(bar.baseValue, A + B * d.mean) < 1e-9, `${dist.type}: tornado base value`);
    [[bar.lowInput, 1, 0.05], [bar.highInput, 5, 0.95]].forEach(([got, i, p]) => {
      const z = (got - d.q[i]) / (Math.sqrt(p * (1 - p) / 2000) / d.dens[i]);
      worst = Math.max(worst, Math.abs(z));
      assert.ok(Math.abs(z) < 4, `${dist.type}: tornado input at ${p} is ${got}, R ${d.q[i]} (z ${z})`);
    });
    assert.ok(relDiff(bar.width, B * (bar.highInput - bar.lowInput)) < 1e-9);
  }
});
