// bayesmeta bench, lane C (24 Dec 2026). Fault class of bayesmeta 3.5 findings 3, 5, 6 (summary.bmr, ess): a summary
// that is right near zero and wrong, with no message, when every estimate is moved far from zero.
// mapriors MAPEngine: summary() and the gMAP describe() step took SD^2 = E[x^2] - E[x]^2, which cancels when
// |mean| / SD is large. Before the fix, for the same mixture moved by 1e9: SD 0 and moment ESS Infinity;
// moved by 1e6: moment ESS 7.16240 where it is 7.16332; gMAP predictive SD 0.34711 where it is 0.34797.
// The ELIR and Morita ESS and the quantiles did not move (pinned below as well).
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
const SHIFTS = [20, 30, 200, 1e4, 1e6, -1e6, 1e9];

test('normal mixture: SD and moment ESS do not change when every component mean is moved (up to 1e9)', () => {
  const base = E.summary(mix(0)), ess0 = E.ess(mix(0), 'moment');
  assert.ok(rel(base.sd, 0.747261667691) < 1e-11);
  for (const sh of SHIFTS) {
    const m = mix(sh), sm = E.summary(m);
    // the component means themselves carry a rounding error of about |shift| * 1e-16, hence the scaled tolerance
    const tol = Math.max(1e-11, Math.abs(sh) * 1e-15);
    assert.ok(rel(sm.sd, base.sd) < tol, `shift ${sh}: SD ${sm.sd} against ${base.sd}`);
    assert.ok(rel(E.ess(m, 'moment'), ess0) < 2 * tol, `shift ${sh}: moment ESS ${E.ess(m, 'moment')} against ${ess0}`);
  }
});

test('normal mixture: ELIR and Morita ESS and the quantiles are shift invariant (bayesmeta ess() is not: 78.9 becomes 2.6e-7 at +30)', () => {
  const e0 = E.ess(mix(0), 'elir'), m0 = E.ess(mix(0), 'morita'), q0 = [0.025, 0.5, 0.975].map((p) => E.qmix(mix(0), p));
  assert.ok(rel(e0, 28.7323231099) < 1e-10); assert.ok(rel(m0, 54.1095813099) < 1e-10);
  for (const sh of [20, 30, 200, 1e4, 1e6, -1e6]) {
    const m = mix(sh);
    assert.ok(rel(E.ess(m, 'elir'), e0) < 1e-9, `ELIR at ${sh}`); assert.ok(rel(E.ess(m, 'morita'), m0) < 1e-9, `Morita at ${sh}`);
    [0.025, 0.5, 0.975].forEach((p, i) => assert.ok(Math.abs(E.qmix(m, p) - sh - q0[i]) < 1e-8 * Math.max(1, Math.abs(sh) * 1e-6), `quantile ${p} at ${sh}`));
  }
});

test('gMAP, normal data: predictive SD, beta SD and tau do not change when every estimate and the prior mean are moved', () => {
  const y = [0.1, 0.35, -0.2, 0.8, 0.4], se = [0.2, 0.15, 0.3, 0.25, 0.1];
  const fit = (sh) => E.gMAP({ family: 'normal', data: y.map((v, i) => ({ y: v + sh, se: se[i] })), sigma: 2, tauScale: 0.5, betaMean: sh, betaSD: 10 });
  const b = fit(0);
  assert.ok(rel(b.predictive.sd, 0.3479749553) < 1e-9); assert.ok(b.convergence.converged);
  for (const sh of [20, 200, 1e4, 1e6]) {
    const r = fit(sh), tol = Math.max(1e-8, Math.abs(sh) * 1e-13);
    assert.ok(rel(r.predictive.sd, b.predictive.sd) < tol, `shift ${sh}: predictive SD ${r.predictive.sd} against ${b.predictive.sd}`);
    assert.ok(rel(r.beta.sd, b.beta.sd) < tol, `shift ${sh}: beta SD ${r.beta.sd} against ${b.beta.sd}`);
    assert.ok(rel(r.tau.mean, b.tau.mean) < tol, `shift ${sh}: tau mean`);
    assert.ok(Math.abs(r.predictive.mean - sh - b.predictive.mean) < tol * Math.max(1, Math.abs(sh)), `shift ${sh}: predictive mean`);
  }
});

test('gMAP, normal data: one very imprecise study does not switch the centring off', () => {
  // Codex review of #1661: with a standard error of 2000 beside 0.002 the estimates near 1e6 were not centred
  // (predictive SD 0.00106, "NOT converged"). The same model about zero, by R quadrature: 0.004604967, 0.002284513, 0.003353384.
  const y = [0.001, 0.0035, -0.002, 0.008, 0.004], se = [0.002, 0.0015, 0.003, 0.0025, 2000];
  for (const sh of [0, 1e6, -1e6]) {
    const r = E.gMAP({ family: 'normal', data: y.map((v, i) => ({ y: v + sh, se: se[i] })), sigma: 0.02, tauScale: 0.005, betaMean: sh, betaSD: 1 });
    assert.ok(r.convergence.converged, `shift ${sh}`);
    [[r.predictive.sd, 0.004604967], [r.beta.sd, 0.002284513], [r.tau.mean, 0.003353384]].forEach(([a, b]) => assert.ok(rel(a, b) < 1e-6, `shift ${sh}: ${a} against ${b}`));
  }
});
