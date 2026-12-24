// bayesian-mcmc: a chain that never moved must not pass the convergence check.
//
// Class: convergence summaries of constant or broken chains (the "Summaries" class of the 24 Dec audit of brms;
// brms was not run here). On main rhat() of chains that are each constant is Infinity (different constants) or
// NaN (the same constant), the page's gate asked only "is R-hat a finite number above 1.01", and ess() of a
// constant chain is its length, so tau = 0.5 in every draw of every chain read "R-hat --, ESS 40000" with no
// warning. Today a stuck chain is flagged only because the mean of 40,000 copies of 0.1 is not exactly 0.1,
// which leaves a variance of 1e-34 and an ESS of 50.
// The gate is now one function, convergenceGate(), read out of the page (not copied).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, '../../../../bayesian-mcmc/index.html'), 'utf8');
const a = html.indexOf('function mulberry32'), b = html.indexOf('function fmt(');
assert.ok(a > 0 && b > a);
const ctx = { Math, Date, Number, Array };
vm.createContext(ctx);
vm.runInContext(html.slice(a, b) + '\nthis.gibbs=gibbs;this.summary=summary;this.ess=ess;this.rhat=rhat;this.gate=typeof convergenceGate==="function"?convergenceGate:null;', ctx);
const gate = (mu, tau) => {
  assert.ok(ctx.gate, 'convergenceGate() not found in bayesian-mcmc/index.html');
  const all = (c) => c.flat();
  return ctx.gate({ chains: mu.length, rMu: mu.length > 1 ? ctx.rhat(mu) : NaN, rTau: tau.length > 1 ? ctx.rhat(tau) : NaN,
    essMu: ctx.ess(all(mu)), essTau: ctx.ess(all(tau)), sdMu: ctx.summary(all(mu)).sd, sdTau: ctx.summary(all(tau)).sd,
    meanMu: ctx.summary(all(mu)).mean, meanTau: ctx.summary(all(tau)).mean });
};
const noise = (n, seed) => { let s = seed; return Array.from({ length: n }, () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }); };
const N = 2000, good = [noise(N, 1), noise(N, 2)];

test('well-mixed chains pass', () => {
  const g = gate(good, [noise(N, 3), noise(N, 4)]);
  assert.equal(g.converged, true, g.message);
  assert.equal(g.message, '');
});
test('tau constant and equal in every chain (0.5 exactly): not converged, and the message says the chain did not move', () => {
  const g = gate(good, [Array(N).fill(0.5), Array(N).fill(0.5)]);
  assert.equal(g.converged, false);
  assert.match(g.message, /did not move/);
});
test('tau = 0.1 in every draw (its mean is not exactly 0.1, so the SD is 1e-17, not 0): the message still says the chain did not move', () => {
  const tau = [Array(20000).fill(0.1), Array(20000).fill(0.1)];
  assert.ok(ctx.summary(tau.flat()).sd > 0, 'this case needs a rounding-level SD');
  const g = gate([noise(20000, 5), noise(20000, 6)], tau);
  assert.equal(g.converged, false);
  assert.match(g.message, /did not move/);
});
test('the page run itself (uniform(0, 0.03) prior on the default example, where main leaves tau at its start value 0.1): never a pass', () => {
  const rows = [[0.25, 0.08], [0.18, 0.10], [0.40, 0.15], [0.30, 0.09], [0.12, 0.07], [0.22, 0.08], [0.32, 0.12], [0.45, 0.17], [0.28, 0.10]].map(([te, se]) => ({ te, se }));
  const chains = [0, 1].map((c) => ctx.gibbs(rows, 4000, 1000, 0.03, (7 + c * 0x9E3779B1) >>> 0, 'uniform'));
  const g = gate(chains.map((c) => c.mu), chains.map((c) => c.tau));
  const inside = chains.every((c) => c.tau.every((t) => t <= 0.03));
  // either the sampler works inside the prior (after draft PR #1522) or the gate must refuse the result
  assert.ok(inside || !g.converged, 'tau draws lie above the uniform limit and the gate passed them');
  if (!inside) assert.match(g.message, /did not move|Not converged/);
});
test('tau constant at a different value in each chain (R-hat is infinite): not converged', () => {
  const g = gate(good, [Array(N).fill(0.5), Array(N).fill(0.25)]);
  assert.equal(g.converged, false);
});
test('a non-finite R-hat with two or more chains is never a pass', () => {
  assert.equal(ctx.gate({ chains: 2, rMu: NaN, rTau: 1.0, essMu: 5000, essTau: 5000, sdMu: 1, sdTau: 1 }).converged, false);
  assert.equal(ctx.gate({ chains: 2, rMu: 1.0, rTau: Infinity, essMu: 5000, essTau: 5000, sdMu: 1, sdTau: 1 }).converged, false);
});
test('one chain: not converged, asks for two chains (as before)', () => {
  const g = gate([good[0]], [noise(N, 3)]);
  assert.equal(g.converged, false);
  assert.match(g.message, /R-hat needs/);
});
test('R-hat above 1.01 or ESS below 400: not converged (as before)', () => {
  assert.equal(ctx.gate({ chains: 2, rMu: 1.02, rTau: 1.0, essMu: 5000, essTau: 5000, sdMu: 1, sdTau: 1 }).converged, false);
  assert.equal(ctx.gate({ chains: 2, rMu: 1.0, rTau: 1.0, essMu: 5000, essTau: 399, sdMu: 1, sdTau: 1 }).converged, false);
  assert.equal(ctx.gate({ chains: 2, rMu: 1.0, rTau: 1.0, essMu: 5000, essTau: 400, sdMu: 1, sdTau: 1 }).converged, true);
});
