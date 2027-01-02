// HTA NetworkMetaAnalysis, Bayesian method (HTA/src/engine/nma.js runBayesianNMA): the sampler must sample the model
// it documents. The HTA page itself refuses Bayesian NMA ("frequentist fixed-effect NMA only"), so this path is
// reached through the engine only; it is the class's default method.
// Classes (23 Dec audit of NMA packages) that the old sampler shared:
//   bnma N02      all studies three-arm: the multi-arm covariance was computed and never used
//   BUGSnet B01   arm order within a study changed the answer
//   multinma 20   exactly one random effect: tau stayed at its start value 0.1 (95% interval 0.1 to 0.1)
//   multinma 17   chains: nChains was ignored, one chain ran
//   gemtc G03     ranking direction ignored in SUCRA
//   and the stated prior of tau (priorHeterogeneity) was never used; under fixed effect d was a random walk under
//   its prior (three identical three-arm studies: C vs A 9.9 with SD 3.4 where the answer is 1.77 with SD 0.19).
// Expected values: the engine's own frequentist fit (checked against R in hta-synthesis-r-validation) for the fixed
// effect model, and bayesian-nma/mcmc-engine.js (checked against gemtc) for the random effects model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
const require = createRequire(import.meta.url);
globalThis.performance = globalThis.performance || performance;
const { NetworkMetaAnalysis } = require('../../../../HTA/src/engine/nma.js');
const M = require('../../../../bayesian-nma/mcmc-engine.js');

const fit = async (data, type, opt) => { const n = new NetworkMetaAnalysis({ nIterations: 22000, nBurnin: 2000, seed: 1, ...opt }); n.setData(data, type); return { n, r: await n.run() }; };
const eff = (r, t) => r.effects.find(e => e.treatment === t);
const threeArm = order => { const d = []; [[20, 22, 60], [18, 19, 55], [21, 20, 62]].forEach((e, i) => { const arms = ['A', 'B', 'C'].map((t, k) => ({ study: 's' + i, treatment: t, events: e[k], n: 100 })); order.forEach(k => d.push(arms[k])); }); return d; };
// a network with two-arm studies and one three-arm study
const MIXED = [['1', 'A', 12, 100], ['1', 'B', 20, 100], ['2', 'A', 15, 120], ['2', 'B', 31, 118], ['3', 'A', 9, 80], ['3', 'C', 24, 82], ['4', 'B', 22, 90], ['4', 'C', 30, 95],
  ['5', 'A', 14, 100], ['5', 'B', 19, 100], ['5', 'C', 33, 100], ['6', 'A', 20, 150], ['6', 'C', 41, 150], ['7', 'B', 10, 60], ['7', 'C', 12, 60]].map(([study, treatment, events, n]) => ({ study, treatment, events, n }));

test('fixed effect, every study three-arm: the posterior is the frequentist answer, whatever the order of the arms', async () => {
  const freq = (await fit(threeArm([0, 1, 2]), 'binary', { method: 'frequentist', model: 'fixed', referenceArm: 'A' })).r;
  for (const order of [[0, 1, 2], [1, 0, 2], [2, 1, 0], [1, 2, 0]]) {
    const { r } = await fit(threeArm(order), 'binary', { method: 'bayesian', model: 'fixed', referenceArm: 'A' });
    for (const t of ['B', 'C']) {
      const b = eff(r, t), f = eff(freq, t), se = f.se;
      assert.ok(Math.abs(b.mean - f.mean) < 0.03 * se, `order ${order.join('')} ${t} vs A: ${b.mean} vs ${f.mean}`);
      assert.ok(Math.abs(b.sd / se - 1) < 0.03, `order ${order.join('')} ${t} vs A: SD ${b.sd} vs SE ${se}`);
    }
  }
});

test('random effects with a three-arm study: agrees with the gemtc-checked sampler of bayesian-nma under the same priors', async () => {
  const U = 2;
  const { n, r } = await fit(MIXED, 'binary', { method: 'bayesian', model: 'random', referenceArm: 'A', nChains: 4, priorHeterogeneity: { type: 'uniform', scale: U } });
  // the same contrasts, as contrast data for the other engine (the baseline arm's SE carries the multi-arm covariance)
  const re = [], seen = new Set();
  for (const c of n.contrasts) {
    if (!seen.has(c.study)) { seen.add(c.study); re.push({ study: c.study, treatment: c.treatment1, diff: null, stdErr: c.multiArm ? Math.sqrt(c.baselineVariance) : null }); }
    re.push({ study: c.study, treatment: c.treatment2, diff: c.effect, stdErr: c.se });
  }
  const ref = M.run(M.model({ ab: [], re }, { likelihood: 'normal', linearModel: 'random', reference: 'A', rePriorSd: 100, hyUpper: U }), { nChain: 4, nAdapt: 2000, nIter: 20000, seed: 7 });
  for (const t of ['B', 'C']) {
    const b = eff(r, t), g = ref.relative.find(c => c.t1 === 'A' && c.t2 === t);
    assert.ok(Math.abs(b.mean - g.mean) < 0.06 * g.sd, `${t} vs A: ${b.mean} vs ${g.mean}`);
    assert.ok(Math.abs(b.sd / g.sd - 1) < 0.05, `${t} vs A: SD ${b.sd} vs ${g.sd}`);
    assert.ok(Math.abs(b.ci_lower - g.q025) < 0.1 * g.sd && Math.abs(b.ci_upper - g.q975) < 0.1 * g.sd, `${t} vs A: 95% interval`);
  }
  assert.ok(Math.abs(r.tau.mean / ref.sd.mean - 1) < 0.06, `tau ${r.tau.mean} vs ${ref.sd.mean}`);
  assert.ok(r.samples.tau.every(t => t > 0 && t < U), 'tau stays inside its uniform prior');
});

test('the prior of tau is the one asked for: one study leaves tau at its prior; a tighter prior gives a smaller tau', async () => {
  const one = [{ study: '1', treatment: 'A', events: 10, n: 100 }, { study: '1', treatment: 'B', events: 20, n: 100 }];
  for (const scale of [0.5, 0.1]) {
    const { r } = await fit(one, 'binary', { method: 'bayesian', model: 'random', priorHeterogeneity: { type: 'halfNormal', scale } });
    const priorMean = scale * Math.sqrt(2 / Math.PI);
    assert.ok(Math.abs(r.tau.mean / priorMean - 1) < 0.05, `half-normal(${scale}): tau mean ${r.tau.mean} vs prior mean ${priorMean}`);
    assert.ok(r.tau.ci_upper > 1.5 * r.tau.ci_lower, 'tau is not stuck at one value');
  }
  const tau = async scale => (await fit(MIXED, 'binary', { method: 'bayesian', model: 'random', priorHeterogeneity: { type: 'halfNormal', scale } })).r.tau.mean;
  const t1 = await tau(0.02), t2 = await tau(0.5);
  assert.ok(t1 < 0.02 && t2 > 3 * t1, `tau ${t1} under half-normal(0.02), ${t2} under half-normal(0.5)`);
  await assert.rejects(fit(MIXED, 'binary', { method: 'bayesian', model: 'random', priorHeterogeneity: { type: 'gamma', scale: 1 } }), /not supported/);
  await assert.rejects(fit(MIXED, 'binary', { method: 'bayesian', model: 'random', priorHeterogeneity: { type: 'halfNormal', scale: 0 } }), /above 0/);
});

test('nChains chains are run; a seed fixes the run; R-hat compares the chains', async () => {
  const opt = { method: 'bayesian', model: 'random', nIterations: 3000, nBurnin: 1000, nChains: 3 };
  const a = (await fit(MIXED, 'binary', opt)).r, b = (await fit(MIXED, 'binary', opt)).r, c = (await fit(MIXED, 'binary', { ...opt, seed: 2 })).r;
  assert.equal(a.samples.chains.tau.length, 3); assert.equal(a.nChains, 3);
  assert.equal(a.samples.tau.length, 3 * 2000); assert.equal(a.samples.d[0].length, 3 * 2000);
  assert.deepEqual(a.effects, b.effects); assert.deepEqual(a.tau, b.tau);
  assert.notEqual(a.effects[0].mean, c.effects[0].mean);
  assert.notDeepEqual(a.samples.chains.tau[0].slice(0, 5), a.samples.chains.tau[1].slice(0, 5));
  for (const d of a.mcmcDiagnostics.treatmentEffects) assert.ok(d.rhat > 0.99 && d.rhat < 1.05, `R-hat ${d.rhat}`);
  const one = (await fit(MIXED, 'binary', { ...opt, nChains: 1 })).r;
  assert.equal(one.samples.chains.tau.length, 1); assert.equal(one.samples.tau.length, 2000);
});

test('SUCRA follows rankingDirection, and an unrecognised direction is refused', async () => {
  const hi = (await fit(threeArm([0, 1, 2]), 'binary', { method: 'bayesian', model: 'fixed', referenceArm: 'A' })).r.sucra;
  const lo = (await fit(threeArm([0, 1, 2]), 'binary', { method: 'bayesian', model: 'fixed', referenceArm: 'A', rankingDirection: 'lower' })).r.sucra;
  assert.equal(hi[0].treatment, 'C'); assert.equal(lo[lo.length - 1].treatment, 'C');     // C has by far the most events
  for (const x of hi) { const y = lo.find(z => z.treatment === x.treatment); assert.ok(Math.abs(x.sucra + y.sucra - 100) < 1e-9, x.treatment); assert.deepEqual(y.rankProbabilities, x.rankProbabilities.slice().reverse()); }
  for (const s of [hi, lo]) { for (const x of s) assert.ok(Math.abs(x.rankProbabilities.reduce((a, b) => a + b, 0) - 100) < 1e-9); for (let k = 0; k < 3; k++) assert.ok(Math.abs(s.reduce((a, x) => a + x.rankProbabilities[k], 0) - 100) < 1e-9); }
  await assert.rejects(fit(threeArm([0, 1, 2]), 'binary', { method: 'bayesian', model: 'fixed', rankingDirection: 'down' }), /rankingDirection/);
});

test('standardised mean differences: the answer does not depend on the unit or origin of the outcome', async () => {
  const c = (k, sh) => [['1', 'A', 10, 2, 50], ['1', 'B', 11, 2, 50], ['2', 'A', 10.5, 2.2, 60], ['2', 'B', 11.8, 2.1, 60], ['3', 'B', 11, 2, 40], ['3', 'C', 12.5, 2, 40], ['4', 'A', 10, 2, 40], ['4', 'C', 12.2, 2.1, 40]].map(x => ({ study: x[0], treatment: x[1], mean: x[2] * k + sh, sd: x[3] * k, n: x[4] }));
  const opt = { method: 'bayesian', model: 'random', referenceArm: 'A', nIterations: 6000 };
  const a = (await fit(c(1, 0), 'continuous', opt)).r, b = (await fit(c(1000, 5000), 'continuous', opt)).r;
  a.effects.forEach((e, i) => { assert.ok(Math.abs(e.mean - b.effects[i].mean) < 1e-6 * e.sd + 1e-9, `${e.treatment}: ${e.mean} vs ${b.effects[i].mean}`); });
  assert.ok(Math.abs(a.tau.mean - b.tau.mean) < 1e-6);
});
