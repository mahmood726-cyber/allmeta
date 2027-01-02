// Benefit-risk page engine (shared/benefit-risk-v1.js) against the independent R reference
// (benefit-risk-smaa-r-validation.R -> .json). No R package covers it (CRAN 'smaa' has no value
// functions, normal measurements or EVPI), so the reference is written out in base R:
//   exact  - the infinite-draw answer by numerical integration; the page's Monte Carlo (100,000
//            draws, fixed seeds) must reach it within 4.5 standard errors;
//   replay - the page's own random numbers regenerated in R; every output equal to rounding;
//   det    - analyses with no SE: scores, ranks, ranges, weights.
// Every simulated case enters its endpoints, so the check holds before and after PR #922 (which
// changes only the default scale used when no endpoints are entered and an SE is present).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const BR = createRequire(import.meta.url)('../../../../shared/benefit-risk-v1.js');
const fx = JSON.parse(fs.readFileSync(new URL('./benefit-risk-smaa-r-validation.json', import.meta.url)));

function input(c, extra) {
  const criteria = c.type.map((t, j) => {
    const o = { id: 'c' + j, name: 'c' + j, type: t, weight: c.w[j] };
    if (c.worst[j] !== null) { o.worst = c.worst[j]; o.best = c.best[j]; }
    return o;
  });
  const treatments = c.mean.map((row, k) => ({ id: 't' + k, name: 't' + k,
    perf: Object.fromEntries(row.map((m, j) => ['c' + j, c.se[k][j] > 0 ? { mean: m, se: c.se[k][j] } : { mean: m }])) }));
  return { criteria, treatments, ...extra };
}
const byId = (list, k) => list.find(x => x.id === 't' + k);
function detCheck(c, r, tol = 1e-12) {
  let max = 0;
  c.det.forEach((v, k) => {
    const d = byId(r.deterministic, k);
    max = Math.max(max, Math.abs(d.value - v));
    assert.ok(Math.abs(d.value - v) <= tol, `${c.id} score of t${k}: page ${d.value} R ${v}`);
    assert.equal(d.rank, c.rank[k], `${c.id} rank of t${k}`);
  });
  return max;
}

test('fixture: 100 exact, 40 replay and 60 no-SE cases', () => {
  assert.equal(fx.exact.length, 100); assert.equal(fx.replay.length, 40); assert.equal(fx.det.length, 60);
});

test('scores, ranks, ranges and weights with no SE equal R', () => {
  let max = 0;
  for (const c of fx.det) {
    const r = BR.analyze(input(c, { iterations: 1000, seed: 1 }));
    assert.ok(r.ok, c.id);
    max = Math.max(max, detCheck(c, r));
    // + 0 turns -0 into 0: R 4.6 writes a zero range end as -0, 4.5 as 0; the value is the same (strictEqual tells them apart)
    r.ranges.forEach((g, j) => { assert.equal(g.worst + 0, c.range_worst[j] + 0, `${c.id} worst ${j}`); assert.equal(g.best + 0, c.range_best[j] + 0, `${c.id} best ${j}`); });
    r.weightsNorm.forEach((g, j) => assert.ok(Math.abs(g.weight - c.wn[j]) <= 1e-15, `${c.id} weight ${j}`));
    c.pbest.forEach((p, k) => assert.equal(byId(r.smaa, k).pBest, p, `${c.id} P(best) of t${k} with no uncertainty`));
    assert.equal(r.evpi, 0, `${c.id} EVPI with no uncertainty`);
  }
  console.log('no-SE cases', fx.det.length, 'max abs score diff', max);
});

test('with R regenerating the page\'s random numbers, every SMAA output equals R', () => {
  let max = 0;
  const near = (a, b, what) => { const d = Math.abs(a - b); max = Math.max(max, d); assert.ok(d <= 1e-11, `${what}: page ${a} R ${b}`); };
  for (const c of fx.replay) {
    const r = BR.analyze(input(c, { iterations: c.iters, seed: c.seed }));
    assert.ok(r.ok, c.id);
    detCheck(c, r);
    c.pbest.forEach((p, k) => {
      const s = byId(r.smaa, k);
      assert.equal(s.pBest, p, `${c.id} P(best) t${k}`);
      s.rankAcceptability.forEach((q, i) => assert.equal(q, c.racc[k][i], `${c.id} rank ${i + 1} of t${k}`));
      near(s.meanValue, c.mv[k], `${c.id} mean value t${k}`);
      near(s.valueSE, c.sdv[k], `${c.id} value SD t${k}`);
    });
    near(r.evpi, c.evpi, `${c.id} EVPI`);
  }
  console.log('replay cases', fx.replay.length, 'max abs diff (mean, SD, EVPI)', max, '; P(best) and rank probabilities identical');
});

test('the page\'s Monte Carlo reaches the exact answer within its sampling error', () => {
  const N = fx.n_mc, Z = 4.5;
  let worst = 0, n = 0, maxP = 0, maxE = 0;
  const z = (d, se, what) => { const v = Math.abs(d) / se; n++; worst = Math.max(worst, v); assert.ok(v <= Z, `${what}: ${v.toFixed(2)} standard errors from exact`); };
  for (const c of fx.exact) {
    const r = BR.analyze(input(c, { iterations: N, seed: c.seed }));
    assert.ok(r.ok, c.id);
    detCheck(c, r);
    c.pbest.forEach((p, k) => {
      const s = byId(r.smaa, k);
      const pse = q => Math.sqrt(Math.max(q * (1 - q), 1 / N) / N);
      z(s.pBest - p, pse(p), `${c.id} P(best) t${k} page ${s.pBest} exact ${p}`); maxP = Math.max(maxP, Math.abs(s.pBest - p));
      z(s.meanValue - c.mu[k], Math.max(c.sd[k], 1e-12) / Math.sqrt(N), `${c.id} mean value t${k} page ${s.meanValue} exact ${c.mu[k]}`);
      if (c.sd[k] > 0) z(s.valueSE - c.sd[k], c.sd_mc[k], `${c.id} value SD t${k} page ${s.valueSE} exact ${c.sd[k]}`);
      if (c.racc) s.rankAcceptability.forEach((q, i) => z(q - c.racc[k][i], pse(c.racc[k][i]), `${c.id} rank ${i + 1} of t${k} page ${q} exact ${c.racc[k][i]}`));
    });
    z(r.evpi - c.evpi, Math.max(c.evpi_mc, 1e-12), `${c.id} EVPI page ${r.evpi} exact ${c.evpi}`); maxE = Math.max(maxE, Math.abs(r.evpi - c.evpi));
  }
  console.log('exact cases', fx.exact.length, 'comparisons', n, 'worst z', worst.toFixed(2), 'max |P(best) diff|', maxP, 'max |EVPI diff|', maxE);
});
