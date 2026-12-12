'use strict';
// node --test IPD-Meta-Pro/tests/B5_A6_risk_prediction.test.cjs
// KNOWN_BUGS A6 (B5 blocker). The "Individual Patient Risk Prediction" module
//   - built its own interval with z (getConfZ) around sqrt(se^2 + tau^2 + invented variance) and printed it as the
//     "95% Prediction Interval", although the page's validated prediction interval (APP.results.pi,
//     MetaAnalysis.predictionInterval) uses t with k - 1 degrees of freedom (P60);
//   - shifted the "personalised" effect by an invented age interaction (coefficient 0.005 per year from age 60,
//     variance 0.001) that no analysis estimated ("Simplified - would use actual meta-regression coefficients");
//   - collected sex and stage and silently ignored them.
// Requirements:
//   1. The interval shown is the page's own prediction interval (APP.results.pi), back-transformed, labelled
//      with its level, and absent when the analysis has none (fixed effect).
//   2. The predicted effect is the pooled effect whatever age, sex or stage is entered (no invented modifier),
//      and the panel says that patient characteristics are not used.
//   3. Probability of benefit comes from the same predictive t distribution (k - 1 df).
//   4. R comparison: the interval equals metafor's predict(rma(..., test = "t")) prediction interval on the
//      page's own per-study estimates (skipped, with the reason, only when Rscript/metafor is unavailable).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { page, rows } = require('./lane-harness.cjs');

const near = (a, b, tol = 1e-12) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

// Heterogeneous binary IPD: 5 studies whose odds ratios differ, so tau^2 > 0 under REML.
// flip = true swaps the arms, so every per-study log OR (and the pooled one) changes sign: pooled OR > 1 (harm).
function hetRows(flip) {
  const spec = { A: [0.15, 0.45], B: [0.30, 0.30], C: [0.10, 0.50], D: [0.40, 0.25], E: [0.20, 0.40] };
  const out = [];
  for (const [study, [p1, p0]] of Object.entries(spec)) {
    for (let i = 0; i < 40; i++) {
      const treatment = i % 2, j = Math.floor(i / 2), prob = treatment ? p1 : p0;
      out.push({ study, treatment: flip ? 1 - treatment : treatment, event: j < Math.round(prob * 20) ? 1 : 0, time: 1 + i, cov: i / 10 });
    }
  }
  return out;
}
function analysed(method, het, flip) {
  const p = page();
  p.analyse(het ? hetRows(flip) : rows());
  if (method) { p.document.getElementById('reMethod').value = method; p.run('runAnalysis()'); }
  return p;
}
function predict(p, age) {
  p.sandbox.__pd = { age, sex: 1, baselineRisk: 0.2, stage: 'II' };
  return p.run('IndividualRiskPredictor.predict(__pd, APP.results, APP.config)');
}
function rendered(p, age) {
  p.run(`(function(){var g=document.getElementById;var m={predAge:{value:'${age}'},predSex:{value:'1'},
    predBaseline:{value:'20'},predStage:{value:'II'},predictionResults:{innerHTML:''}};
    document.getElementById=function(id){return m[id]||g(id);};window.__m=m;})()`);
  p.run('runRiskPrediction()');
  return String(p.run('__m.predictionResults.innerHTML'));
}

test('A6: the interval is the page\'s own t(k-1) prediction interval, back-transformed', () => {
  const p = analysed();
  const pi = p.run('APP.results.pi');
  assert.ok(pi && Number.isFinite(pi.lower), 'random-effects analysis has a prediction interval');
  const r = predict(p, 60);
  assert.ok(near(r.predictionInterval.lower, Math.exp(pi.lower)), `lower ${r.predictionInterval.lower} vs ${Math.exp(pi.lower)}`);
  assert.ok(near(r.predictionInterval.upper, Math.exp(pi.upper)), `upper ${r.predictionInterval.upper} vs ${Math.exp(pi.upper)}`);
});

test('A6: no invented age effect: the predicted effect is the pooled effect at any age', () => {
  const p = analysed();
  const pooled = Math.exp(p.run('APP.results.pooled.pooled'));
  for (const age of [40, 60, 80]) {
    const r = predict(p, age);
    assert.ok(near(r.predictedEffect, pooled), `age ${age}: ${r.predictedEffect} vs pooled ${pooled}`);
  }
});

test('A6: probability of benefit uses the predictive t distribution with k - 1 df', () => {
  const p = analysed();
  const o = p.run('({mu: APP.results.pooled.pooled, v: APP.results.pooled.variance, t2: APP.results.pooled.tau2, df: APP.results.pooled.df})');
  const want = p.run(`MathUtils.tCDF(${-o.mu} / Math.sqrt(${o.v} + ${o.t2}), ${o.df})`);
  assert.ok(near(predict(p, 60).probabilityOfBenefit, want), 'P(benefit)');
});

// The test above uses data whose pooled log OR is 0, where P(benefit) = 0.5 under any symmetric distribution, any
// df and either sign. These two cases have a nonzero pooled effect (benefit, and its mirror: harm) with tau2 > 0.
// Expected values from R 4.6.0 / metafor 5.2.1 on the page's own per-study log ORs and SEs (hetRows(false)):
//   fit <- rma(yi, sei = sei, method = "REML", test = "t", control = list(REMLf = TRUE, threshold = 1e-12))
//   predSE <- sqrt(fit$tau2 + fit$se^2); pt(-fit$beta / predSE, df = fit$k - 1)
//   benefit set: mu = -0.733248594082563, tau2 = 0.747593462182687, predSE = 1.0041999044274, P = 0.747128229063922
//   mirror (yi -> -yi):  mu = 0.733248594082563, P = 0.252871770936078
//   (pnorm(-mu / predSE) would give 0.767360497599689 and 0.23263950240031)
// The live-R test further down recomputes these from the page's estimates when Rscript/metafor is available.
const R_PBEN = { benefit: 0.747128229063922, harm: 0.252871770936078 };
for (const [label, flip] of [['benefit', false], ['harm', true]]) test('A6: probability of benefit with a nonzero pooled effect (' + label + ', tau2 > 0) equals R pt(-mu/predSE, k - 1)', () => {
  const p = analysed(null, true, flip);
  const o = p.run('({mu: APP.results.pooled.pooled, se: APP.results.pooled.se, t2: APP.results.pooled.tau2, k: APP.results.studies.length})');
  assert.ok(o.t2 > 0, 'tau2 > 0');
  assert.ok(flip ? o.mu > 0.5 : o.mu < -0.5, 'pooled log OR is clearly nonzero in the ' + label + ' direction: ' + o.mu);
  const got = predict(p, 60).probabilityOfBenefit, want = R_PBEN[label];
  // REML is iterative on both sides: 1e-6 relative, the P60 tolerance tier for iterative quantities
  assert.ok(near(got, want, 1e-6), `P(benefit) page ${got} R ${want}`);
  // The tolerance must exclude the plausible wrong implementations, or the comparison proves nothing.
  const z = -o.mu / Math.sqrt(o.se * o.se + o.t2);
  const wrong = {
    'normal CDF': p.run(`1 - AlmTail.pnormUpper(${z})`),
    'reversed sign': p.run(`MathUtils.tCDF(${-z}, ${o.k - 1})`),
    'df = k - 2': p.run(`MathUtils.tCDF(${z}, ${o.k - 2})`),
    'df = k': p.run(`MathUtils.tCDF(${z}, ${o.k})`),
    'without tau2': p.run(`MathUtils.tCDF(${-o.mu / o.se}, ${o.k - 1})`),
    'constant 0.5': 0.5
  };
  for (const [name, v] of Object.entries(wrong)) assert.ok(Math.abs(v - want) > 1e-3, `${name} (${v}) is not distinguishable from R ${want}`);
});

test('A6: the panel labels the interval by its level and says patient characteristics are not used', () => {
  const p = analysed();
  const html = rendered(p, 80);
  const pi = p.run('APP.results.pi');
  assert.match(html, /95% prediction interval/i);
  assert.match(html, new RegExp(Math.exp(pi.lower).toFixed(2).replace('.', '\\.') + ' to ' + Math.exp(pi.upper).toFixed(2).replace('.', '\\.')));
  assert.match(html, /not used/i);
});

test('A6: fixed effect has no prediction interval, and the panel says so', () => {
  const p = analysed('FE');
  assert.equal(p.run('APP.results.pi'), null);
  const r = predict(p, 60);
  assert.equal(r.predictionInterval, null);
  assert.match(rendered(p, 60), /no prediction interval/i);
});

const RSCRIPT = process.env.RSCRIPT || 'Rscript';
const probe = spawnSync(RSCRIPT, ['-e', 'cat(requireNamespace("metafor", quietly = TRUE))'], { encoding: 'utf8', timeout: 300000 });
const R_SKIP = probe.status === 0 && /TRUE/.test(probe.stdout || '') ? false : 'Rscript with metafor not available';

for (const het of [false, true]) test('A6 R comparison (' + (het ? 'heterogeneous, tau2 > 0' : 'homogeneous') + '): page interval equals metafor predict(rma(test = "t"))', { skip: R_SKIP }, () => {
  const p = analysed(null, het);
  if (het) assert.ok(p.run('APP.results.pooled.tau2') > 0, 'heterogeneous data must give tau2 > 0');
  const st = p.run('APP.results.studies.map(function(s){return [s.effect, s.se];})');
  const r = predict(p, 60);
  const yi = st.map(s => s[0]).join(', '), sei = st.map(s => s[1]).join(', ');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'a6-')), 'pi.R');
  fs.writeFileSync(f, `suppressPackageStartupMessages(library(metafor))
fit <- rma(yi = c(${yi}), sei = c(${sei}), method = "REML", test = "t", control = list(REMLf = TRUE, threshold = 1e-12, maxiter = 1000))
pr <- predict(fit)
cat(sprintf("%.15g %.15g %s\\n", exp(pr$pi.lb), exp(pr$pi.ub), as.character(packageVersion("metafor"))))
`);
  const out = spawnSync(RSCRIPT, ['--vanilla', f], { encoding: 'utf8', timeout: 300000 });
  const [lb, ub] = (out.stdout || '').trim().split(/\s+/).map(Number);
  assert.ok(Number.isFinite(lb), 'R failed: ' + out.stderr);
  // REML is iterative on both sides: 1e-6 relative, the P60 tolerance tier for iterative quantities
  assert.ok(near(r.predictionInterval.lower, lb, 1e-6), `lower page ${r.predictionInterval.lower} R ${lb}`);
  assert.ok(near(r.predictionInterval.upper, ub, 1e-6), `upper page ${r.predictionInterval.upper} R ${ub}`);
});

for (const [label, flip] of [['benefit', false], ['harm', true]]) test('A6 R comparison (' + label + ', tau2 > 0): P(benefit) equals live R pt(-mu/predSE, k - 1), and the hardcoded value', { skip: R_SKIP }, () => {
  const p = analysed(null, true, flip);
  const st = p.run('APP.results.studies.map(function(s){return [s.effect, s.se];})');
  const got = predict(p, 60).probabilityOfBenefit;
  const yi = st.map(s => s[0]).join(', '), sei = st.map(s => s[1]).join(', ');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'a6p-')), 'pben.R');
  fs.writeFileSync(f, `suppressPackageStartupMessages(library(metafor))
fit <- rma(yi = c(${yi}), sei = c(${sei}), method = "REML", test = "t", control = list(REMLf = TRUE, threshold = 1e-12, maxiter = 1000))
predSE <- sqrt(fit$tau2 + fit$se^2)
cat(sprintf("%.15g\\n", pt(-as.numeric(fit$beta) / predSE, df = fit$k - 1)))
`);
  const out = spawnSync(RSCRIPT, ['--vanilla', f], { encoding: 'utf8', timeout: 300000 });
  const want = Number((out.stdout || '').trim());
  assert.ok(Number.isFinite(want), 'R failed: ' + out.stderr);
  assert.ok(near(got, want, 1e-6), `P(benefit) page ${got} live R ${want}`);
  assert.ok(near(want, R_PBEN[label], 1e-9), `live R ${want} vs hardcoded ${R_PBEN[label]}`);
});

test('Codex #770: the baseline-risk field reads whole-string exponent notation ("2e1" is 20%, as main read it)', () => {
  const p = analysed();
  for (const [v, want] of [['2e1', 20], ['2E1', 20], ['2.5e1', 25], ['1e-1', 0.1], ['12,5', 12.5], ['20', 20]])
    assert.equal(p.run(`ipdRiskReadPercent(${JSON.stringify(v)})`), want, v);
  for (const v of ['2e', 'e1', '2e1%', '20abc', ''])
    assert.ok(Number.isNaN(p.run(`ipdRiskReadPercent(${JSON.stringify(v)})`)), v);
});

test('A6: after a refused rerun the panel keeps the confidence level its interval was computed at (Codex #826)', () => {
  const p = analysed('REML', true);
  const before = rendered(p, 60);
  assert.match(before, /95% prediction interval/);
  p.run('APP.config.confLevel = 0.99; APP.lastRunRefused = true;');   // what runAnalysis leaves when a gate refuses the rerun
  assert.equal(rendered(p, 60), before);
});
