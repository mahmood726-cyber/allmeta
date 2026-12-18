// HTA frontierMeta.js HistoricalBorrowing (powerPrior with fixed a0, commensuratePrior) against R.
// Reference: hta-frontier-historical-r-validation.R (numerical integration and optimisation in base R).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'hta-frontier-historical-r-validation.json'), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const Z = 1.959963984540054;

test('power prior with a fixed a0: posterior mean, SD, interval and borrowed sample size (40 cases)', () => {
  const W = {}; const rec = (k, v) => { W[k] = Math.max(W[k] ?? 0, v); };
  for (const c of fx.cases) {
    const r = new F.HistoricalBorrowing().powerPrior(c.current, c.historical, { a0: c.a0 });
    rec('mean', Math.abs(r.posteriorEstimate.mean - c.power.mean) / c.power.sd);
    rec('sd', rel(r.posteriorEstimate.sd, c.power.sd));
    rec('ci', Math.max(Math.abs(r.posteriorEstimate.ci95[0] - (c.power.mean - Z * c.power.sd)), Math.abs(r.posteriorEstimate.ci95[1] - (c.power.mean + Z * c.power.sd))) / c.power.sd);
    rec('effN', Math.abs(r.effectiveBorrowing - c.a0 * c.historical.n));
  }
  for (const [k, v] of Object.entries(W)) assert.ok(v < 1e-7, `${k}: ${JSON.stringify(W)}`);
});

test('commensurate prior: empirical-Bayes variance, posterior, conflict test and effective sample size (40 cases)', () => {
  const W = {}; const rec = (k, v) => { W[k] = Math.max(W[k] ?? 0, v); };
  for (const c of fx.cases) {
    const r = new F.HistoricalBorrowing().commensuratePrior(c.current, c.historical);
    const v1 = c.current.sd ** 2 / c.current.n, v0 = c.historical.sd ** 2 / c.historical.n;
    rec('tau2', Math.abs(r.commensurateParameter - c.commensurate.tau2) / (v0 + v1 + c.commensurate.tau2));
    rec('mean', Math.abs(r.posteriorEstimate.mean - c.commensurate.mean) / c.commensurate.sd);
    rec('sd', rel(r.posteriorEstimate.sd, c.commensurate.sd));
    rec('z', rel(r.conflict.zScore, c.commensurate.z)); rec('p', rel(r.conflict.pValue, c.commensurate.p));
    assert.ok(Number.isFinite(r.borrowingMetrics.effectiveSampleSize), 'the page prints borrowingMetrics.effectiveSampleSize');
    rec('ess', rel(r.borrowingMetrics.effectiveSampleSize, c.commensurate.ess));
  }
  for (const [k, v] of Object.entries(W)) assert.ok(v < 1e-5, `${k}: ${JSON.stringify(W)}`);
});
