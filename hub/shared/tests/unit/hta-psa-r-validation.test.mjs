// HTA Pro PSA engine against R (hta-psa-r-validation.R -> hta-psa-r-validation.json).
// Covers what the page's PSA run uses: the PCG32 samplers behind PSAEngine.sampleDistribution,
// the summaries of the draws, the acceptability probabilities, the plane quadrants and EVPI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE, readFixture, relDiff } from './_hta_load.mjs';

const { PSAEngine, EVPICalculator } = loadHTA([...CORE, 'engine/markov.js', 'engine/psa.js'], ['PSAEngine', 'EVPICalculator']);
const fx = readFixture('hta-psa-r-validation.json');

test('PSA samplers reproduce R quantiles, means and variances within Monte Carlo error', () => {
  const N = 100000;
  let worst = 0;
  for (const s of fx.sampler) {
    const e = new PSAEngine({ seed: 20261215 });
    const xs = Float64Array.from({ length: N }, () => e.sampleDistribution(s.dist, 1));
    const mean = xs.reduce((a, b) => a + b, 0) / N;
    const zMean = Math.abs(mean - s.mean) / Math.sqrt(s.var / N);
    assert.ok(zMean < 4.5, `${JSON.stringify(s.dist)} mean ${mean} vs R ${s.mean} (z ${zMean})`);
    const sorted = xs.slice().sort();
    s.p.forEach((p, i) => {
      const q = s.q[i];
      // quantiles that round to the edge of the support cannot be told apart in double precision
      if (s.dist.type === 'beta' && (q < 1e-12 || q > 1 - 1e-12)) return;
      let lo = 0, hi = N; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] <= q) lo = m + 1; else hi = m; }
      const z = Math.abs(lo / N - p) / Math.sqrt(p * (1 - p) / N);
      worst = Math.max(worst, z);
      assert.ok(z < 4.5, `${JSON.stringify(s.dist)} P(X <= ${q}) = ${lo / N}, R says ${p} (z ${z})`);
    });
  }
  console.log('samplers:', fx.sampler.length, 'distributions, worst ecdf z', worst.toFixed(2));
});

test('summaries of PSA draws equal R (mean, sd, type-7 percentiles, P(CE), quadrants)', () => {
  const e = new PSAEngine({ seed: 1 });
  let max = 0;
  const close = (a, b, what, tol = 1e-12) => { const d = Math.abs(a - b) <= 1e-13 * Math.max(1, Math.abs(b)) ? 0 : relDiff(a, b); max = Math.max(max, d); assert.ok(d <= tol, `${what}: page ${a} R ${b}`); };
  for (const s of fx.summary) {
    const r = e.computeSummary(s.dC, s.dE, [], {});
    close(r.mean_incremental_costs, s.mean[0], s.id + ' mean dC'); close(r.mean_incremental_qalys, s.mean[1], s.id + ' mean dE', 1e-10);
    close(r.sd_incremental_costs, s.sd[0], s.id + ' sd dC'); close(r.sd_incremental_qalys, s.sd[1], s.id + ' sd dE');
    close(r.ci_lower_costs, s.qC[0], s.id + ' q2.5 dC'); close(r.ci_upper_costs, s.qC[1], s.id + ' q97.5 dC');
    close(r.ci_lower_qalys, s.qE[0], s.id + ' q2.5 dE'); close(r.ci_upper_qalys, s.qE[1], s.id + ' q97.5 dE');
    s.wtp.forEach((w, i) => assert.equal(e.computeProbCE(s.dC, s.dE, w), s.pce[i], `${s.id} P(CE) at ${w}`));
    const q = e.computeQuadrants(s.dC, s.dE);
    // R vector order: (dE>=0,dC>=0), (dE>=0,dC<0), (dE<0,dC>=0), (dE<0,dC<0). On the plane (effect east, cost north)
    // those are NE, SE (dominant), NW (dominated), SW.
    assert.deepEqual([q.NE, q.SE, q.NW, q.SW], s.quad, s.id + ' quadrants');
  }
  console.log('summary: 60 draw sets, max rel diff', max);
});

test('EVPI and probability of a wrong decision equal the BCEA/dampack formula in R', () => {
  const calc = new EVPICalculator();
  let max = 0;
  for (const s of fx.summary) {
    const scale = Math.max(...s.dC.map(Math.abs), 1);
    s.wtp.forEach((w, i) => {
      const r = calc.calculate({ scatter: { incremental_costs: s.dC, incremental_qalys: s.dE } }, w, 1, 1);
      const d = Math.abs(r.evpiPerPatient - s.evpi[i]) / scale;
      max = Math.max(max, d);
      assert.ok(d <= 1e-12, `${s.id} EVPI at ${w}: page ${r.evpiPerPatient} R ${s.evpi[i]}`);
      assert.equal(r.probWrongDecision, s.pwrong[i], `${s.id} P(wrong) at ${w}`);
    });
  }
  console.log('EVPI: 360 values, max diff relative to cost scale', max);
});
