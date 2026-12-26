// HTA frontierMeta.js FederatedMetaAnalysis against R.
// Reference: hta-frontier-federated-r-validation.R (metafor DerSimonian-Laird; closed form and
// simulation for the standard error under Laplace noise). 40 sets of site summaries.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'hta-frontier-federated-r-validation.json'), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const sitesOf = c => c.n.map((n, i) => ({ siteId: `S${i + 1}`, n, mean: c.mean[i], variance: c.variance[i] }));

test('distributedMA agrees with metafor rma(method = "DL") on 40 cases', () => {
  const W = {}; const rec = (k, v) => { W[k] = Math.max(W[k] ?? 0, v); };
  for (const c of fx.cases) {
    const r = new F.FederatedMetaAnalysis().distributedMA(sitesOf(c));
    rec('b', Math.abs(r.pooledEstimate.effect - c.dl.b) / c.dl.se);
    rec('se', rel(r.pooledEstimate.se, c.dl.se));
    rec('ci', Math.max(...r.pooledEstimate.ci95.map((v, j) => Math.abs(v - c.dl.ci[j]) / c.dl.se)));
    rec('tau2', Math.abs(r.heterogeneity.tau2 - c.dl.tau2) / Math.max(c.dl.tau2, c.dl.se ** 2));
    rec('I2', Math.abs(r.heterogeneity.I2 - c.dl.I2));
    r.siteContributions.forEach((s, j) => rec('weight', Math.abs(s.weight - c.dl.weights[j])));
  }
  for (const [k, v] of Object.entries(W)) assert.ok(v < 1e-7, `${k}: ${JSON.stringify(W)}`);
});

test('differentiallyPrivateMA standard error allows for unequal site weights', () => {
  let worstClosed = 0, worstSim = 0;
  for (const c of fx.cases) {
    const r = new F.FederatedMetaAnalysis().differentiallyPrivateMA(sitesOf(c), { epsilon: c.dp.epsilon });
    worstClosed = Math.max(worstClosed, rel(r.pooledEstimate.se, c.dp.se_closed));
    worstSim = Math.max(worstSim, rel(r.pooledEstimate.se, c.dp.se_sim));
    const half = (r.pooledEstimate.ci95[1] - r.pooledEstimate.ci95[0]) / 2;
    assert.ok(rel(half, 1.959963984540054 * r.pooledEstimate.se) < 1e-8);
  }
  assert.ok(worstClosed < 1e-10, `SE against the closed form: ${worstClosed}`);
  assert.ok(worstSim < 0.01, `SE against the simulation: ${worstSim}`);
});
