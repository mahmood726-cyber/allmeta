// bayesmeta bench, lane C (24 Dec 2026): pins for faults of bayesmeta 3.5 that the mapriors engine does not show
// on the tested inputs.
//   findings 5, 6  ess(): effective sample size is not shift invariant (78.9 becomes 2.6e-7 after adding 30 to every
//                  estimate, 1,316,100 with method "pr"; reproduced on CRAN bayesmeta 3.5, R 4.6.0).
//   findings 64-66 normalmixture()$quantile and convolve()$quantile: NA at p = 0 and p = 1, crash on NA.
// (The SD-based moment ESS at shifts of 1e4 and more is covered by the fix branch
//  claude/project-thread-ddyjzq-fix-mapriors-sd-far-from-zero, not here.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const h = fs.readFileSync(path.resolve(here, '../../../../mapriors/index.html'), 'utf8');
const s = h.slice(h.indexOf('/* ==== RBesT-model engine (MAPEngine) ==== */'), h.indexOf('/* ==== End RBesT-model engine ==== */'));
const ctx = vm.createContext({ console, Math });
vm.runInContext('var normalCDF,normalQuantile;' + s, ctx);
const E = ctx.MAPEngine;
const mix = (sh) => ({ family: 'normal', sigma: 2, comps: [{ w: 0.6, m: 0.3 + sh, s: 0.25 }, { w: 0.3, m: 0.1 + sh, s: 0.6 }, { w: 0.1, m: sh, s: 2 }] });
const rel = (a, b) => Math.abs(a / b - 1);

test('ESS of a normal mixture prior is the same after adding 20, 30, 200, 1e4 or 1e6 to every mean (ELIR, Morita)', () => {
  const e0 = E.ess(mix(0), 'elir'), m0 = E.ess(mix(0), 'morita');
  assert.ok(rel(e0, 28.7323231099) < 1e-10, String(e0)); assert.ok(rel(m0, 54.1095813099) < 1e-10, String(m0));
  for (const sh of [20, 30, 200, 1e4, 1e6, -1e6]) {
    assert.ok(rel(E.ess(mix(sh), 'elir'), e0) < 1e-9, `ELIR at ${sh}: ${E.ess(mix(sh), 'elir')}`);
    assert.ok(rel(E.ess(mix(sh), 'morita'), m0) < 1e-9, `Morita at ${sh}: ${E.ess(mix(sh), 'morita')}`);
  }
});

test('moment ESS and SD of the mixture are the same after adding 20, 30 or 200 to every mean', () => {
  const e0 = E.ess(mix(0), 'moment');
  assert.ok(rel(e0, 7.16332378223) < 1e-10, String(e0));
  for (const sh of [20, 30, 200, -200]) assert.ok(rel(E.ess(mix(sh), 'moment'), e0) < 1e-9, `moment at ${sh}: ${E.ess(mix(sh), 'moment')}`);
});

test('mixture quantiles: shift invariant; p = 0 and p = 1 give -Infinity and Infinity; an invalid probability is refused, not NA', () => {
  const q0 = [0.025, 0.5, 0.975].map((p) => E.qmix(mix(0), p));
  [-1.445130821, 0.2612288584, 1.522050872].forEach((x, i) => assert.ok(Math.abs(q0[i] - x) < 1e-8));
  for (const sh of [20, 200, 1e4, 1e6]) [0.025, 0.5, 0.975].forEach((p, i) => assert.ok(Math.abs(E.qmix(mix(sh), p) - sh - q0[i]) < 1e-8 * Math.max(1, sh * 1e-6), `q${p} at ${sh}`));
  assert.equal(E.qmix(mix(0), 0), -Infinity); assert.equal(E.qmix(mix(0), 1), Infinity);
  for (const p of [NaN, -0.1, 1.1]) assert.throws(() => E.qmix(mix(0), p), /Invalid probability/);
  assert.equal(E.pmix(mix(0), -Infinity), 0); assert.ok(Math.abs(E.pmix(mix(0), Infinity) - 1) < 1e-15);
  assert.ok(Number.isNaN(E.pmix(mix(0), NaN)) && Number.isNaN(E.dmix(mix(0), NaN)), 'a missing value stays missing (bayesmeta dinvchi(NA) is 0)');
});

test('gMAP, normal data: the MAP prior moves with the data when 20, 30 or 200 is added to every estimate and to the prior mean', () => {
  const y = [0.1, 0.35, -0.2, 0.8, 0.4], se = [0.2, 0.15, 0.3, 0.25, 0.1];
  const fit = (sh) => E.gMAP({ family: 'normal', data: y.map((v, i) => ({ y: v + sh, se: se[i] })), sigma: 2, tauScale: 0.5, betaMean: sh, betaSD: 10 });
  const b = fit(0);
  assert.ok(Math.abs(b.predictive.mean - 0.3206936777) < 1e-9 && Math.abs(b.predictive.sd - 0.3479749553) < 1e-9 && Math.abs(b.tau.mean - 0.2478609542) < 1e-9);
  for (const sh of [20, 30, 200]) {
    const r = fit(sh);
    assert.ok(r.convergence.converged, `converged at ${sh}`);
    assert.ok(Math.abs(r.predictive.mean - sh - b.predictive.mean) < 1e-8, `mean at ${sh}`); assert.ok(rel(r.predictive.sd, b.predictive.sd) < 1e-8, `SD at ${sh}`);
    assert.ok(Math.abs(r.predictive.q2_5 - sh - b.predictive.q2_5) < 1e-7 && Math.abs(r.predictive.q97_5 - sh - b.predictive.q97_5) < 1e-7, `limits at ${sh}`);
    assert.ok(rel(r.tau.mean, b.tau.mean) < 1e-8, `tau at ${sh}`);
  }
});

test('the 4 bayesmeta-derived rows of the mapriors R reference agree with the independent R quadrature (no fault regime)', () => {
  const R = JSON.parse(fs.readFileSync(path.resolve(here, 'mapriors-r-validation.json'), 'utf8'));
  const ids = Object.keys(R.gmap_bayesmeta); assert.equal(ids.length, 4);
  for (const id of ids) {
    const b = R.gmap_bayesmeta[id], c = R.gmap.find((x) => x.id === id), sd = c.pred.sd;
    assert.ok(Math.abs(b.pred.mean - c.pred.mean) / sd < 1e-4, id + ' mean');          // observed 1.4e-5 to 7.6e-5
    assert.ok(rel(b.pred.sd, c.pred.sd) < 2e-3, id + ' SD');                           // observed 5.7e-4 to 1.5e-3 (bayesmeta grid)
    b.pred.q.forEach((q, i) => assert.ok(Math.abs(q - c.pred.q[i]) / sd < 5e-3, id + ' quantile'));   // observed up to 4.1e-3
    assert.ok(rel(b.tau.mean, c.tau.mean) < 1e-12 && rel(b.tau.median, c.tau.median) < 1e-10, id + ' tau');
  }
});
