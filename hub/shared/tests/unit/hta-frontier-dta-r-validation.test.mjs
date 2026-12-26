// HTA frontierMeta.js DTAMetaAnalysis (bivariate, hsroc, networkDTA) against mada::reitsma.
// Reference: hta-frontier-dta-r-validation.R. Four mada data sets and eight simulated ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'hta-frontier-dta-r-validation.json'), 'utf8'));
const dataOf = c => c.tp.map((tp, i) => ({ id: `s${i + 1}`, test: 'A', tp, fn: c.fn[i], fp: c.fp[i], tn: c.tn[i] }));
const TOL = 2e-4; // the optimiser's stopping rule (mada / mvmeta use reltol = sqrt(machine epsilon))

test('bivariate: pooled sensitivity, specificity, intervals, between-study covariance and AUC match mada::reitsma', () => {
  const W = {}; const rec = (k, v) => { W[k] = Math.max(W[k] ?? 0, v); };
  for (const c of fx.cases) {
    const r = new F.DTAMetaAnalysis().bivariate(dataOf(c));
    const pe = r.pooledEstimates;
    rec('sens', Math.abs(pe.sensitivity.estimate - c.sens)); rec('spec', Math.abs(pe.specificity.estimate - (1 - c.fpr)));
    rec('sens_ci', Math.max(...pe.sensitivity.ci95.map((v, j) => Math.abs(v - c.sens_ci[j]))));
    rec('spec_ci', Math.max(Math.abs(pe.specificity.ci95[0] - (1 - c.fpr_ci[1])), Math.abs(pe.specificity.ci95[1] - (1 - c.fpr_ci[0]))));
    const scale = Math.max(c.psi[0], c.psi[1], 1e-3);
    rec('psi', Math.max(Math.abs(r.betweenStudyVariance.tau2_Se - c.psi[0]), Math.abs(r.betweenStudyVariance.tau2_Sp - c.psi[1]),
      Math.abs(-r.betweenStudyVariance.covariance - c.psi[2])) / scale);
    rec('auc', Math.abs(r.sroc.auc - c.auc)); rec('pauc', Math.abs(r.sroc.partialAuc - c.pauc));
  }
  for (const [k, v] of Object.entries(W)) assert.ok(v < TOL, `${k}: ${JSON.stringify(W)}`);
});

test('hsroc: summary point, AUC and Rutter-Gatsonis parameters match mada', () => {
  const W = {}; const rec = (k, v) => { W[k] = Math.max(W[k] ?? 0, v); };
  for (const c of fx.cases) {
    const r = new F.DTAMetaAnalysis().hsroc(dataOf(c));
    rec('sens', Math.abs(r.summaryPoint.sensitivity - c.sens)); rec('spec', Math.abs(r.summaryPoint.specificity - (1 - c.fpr)));
    rec('auc', Math.abs(r.srocCurve.auc - c.auc));
    const names = c.hsroc_names.split(' '); const R = Object.fromEntries(names.map((n, i) => [n, c.hsroc[i]]));
    const p = r.parameters;
    for (const [mine, theirs] of [[p.Theta, R.Theta], [p.Lambda, R.Lambda], [p.beta, R.beta], [p.sigma2_theta, R.sigma2theta], [p.sigma2_alpha, R.sigma2alpha]]) {
      rec('hsroc', Math.abs(mine - theirs) / Math.max(1, Math.abs(theirs)));
    }
  }
  for (const [k, v] of Object.entries(W)) assert.ok(v < 5 * TOL, `${k}: ${JSON.stringify(W)}`);
});

test('networkDTA ranks tests on the same REML fits', () => {
  const a = fx.cases.find(c => c.id === 'AuditC'), b = fx.cases.find(c => c.id === 'SAQ');
  const rows = [...dataOf(a).map(r => ({ ...r, test: 'A' })), ...dataOf(b).map(r => ({ ...r, test: 'B' }))];
  const r = new F.DTAMetaAnalysis().networkDTA(rows);
  const rows2 = [];
  JSON.stringify(r, (k, v) => { if (v && typeof v === 'object' && !Array.isArray(v) && 'auc' in v && 'sensitivity' in v && typeof v.sensitivity === 'number') rows2.push(v); return v; });
  assert.ok(rows2.length >= 2, 'ranking rows found');
  const sens = rows2.map(x => x.sensitivity), aucs = rows2.map(x => x.auc);
  for (const c of [a, b]) {
    assert.ok(sens.some(v => Math.abs(v - c.sens) < TOL), `sensitivity ${c.sens} of ${c.id} not in ${sens}`);
    assert.ok(aucs.some(v => Math.abs(v - c.auc) < TOL), `AUC ${c.auc} of ${c.id} not in ${aucs}`);
  }
});

test('fewer than four studies falls back to the moment calculation (no estimator label)', () => {
  const c = fx.cases[0];
  const r = new F.DTAMetaAnalysis().bivariate(dataOf(c).slice(0, 3));
  assert.equal(r.estimator, undefined);
  assert.ok(r.pooledEstimates.sensitivity.estimate > 0 && r.pooledEstimates.sensitivity.estimate < 1);
});
