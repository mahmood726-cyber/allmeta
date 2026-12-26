// mixmeta 1.2.2 register rows 14 and 15 (fault class H): a between-study variance that the data cannot determine is
// printed as an estimate (mixmeta: REML returns its starting value 0.001 for one study or a saturated model, the
// method of moments returns 8.5e14 for a saturated model; no warning).
//
// Analogue on multi-outcome-nma/: with no replication (as many contrast rows as treatment effects, or fewer) the
// generalised DerSimonian-Laird tau is undefined (df = 0). On origin/main 4a5d07e the page printed
// "tau per outcome = [0.000, 0.000]" and a Sigma_RE of zeros, with no message; the effects shown are then
// common-effect results under a random-effects heading. netmeta 3.x in webR reports tau2 = NA, df 0 for the same
// networks (S1 A-B 0.5 (0.1), S2 A-C 0.9 (0.1); and S1 alone), and tau 0.2645751, B vs A 0.7 (SE 0.2) for the
// replicated pair below.
// Synthetic numbers, not clinical data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

function run(src, ref = '') {
  const p = loadPage('multi-outcome-nma/index.html', { shared: ['shared/multi-outcome-nma.js'], pick: s => s.includes('AlmMultiOutcomeNMA.fit') });
  p.el('src').value = src; p.el('f-ref').value = ref; p.fire('btn-run');
  return { meta: text(p.el('meta').innerHTML).replace(/\s+/g, ' '), effects: text(p.el('qs:#effects tbody').innerHTML).replace(/\s+/g, ' '),
    sigma: text(p.el('qs:#sigma tbody').innerHTML).replace(/\s+/g, ' '), fit: p.ctx.__almLastMultiOutcomeNMA() };
}

test('one study per comparison: tau is "not estimable", not 0.000, and the page says the results are common-effect', () => {
  const r = run('S1,A,B,0.5,0.1,0.3,0.1\nS2,A,C,0.9,0.1,0.1,0.1');
  assert.match(r.meta, /τ̂ per outcome = \[not estimable, not estimable\]/);
  assert.doesNotMatch(r.meta, /0\.000/);
  assert.match(r.meta, /Outcome 1: the between-study SD \(τ\) cannot be estimated \(2 contrast rows for 2 treatment effects leave no replication\)/);
  assert.match(r.meta, /common-effect results/);
  assert.match(r.sigma, /O1 not estimable not estimable O2 not estimable not estimable/);
  assert.deepEqual(JSON.parse(JSON.stringify(r.fit.tauEstimable)), [false, false]);
  // the effects themselves are the single-study values, as before
  assert.match(r.effects, /B vs A Outcome 1 0\.5000 0\.1000/); assert.match(r.effects, /C vs A Outcome 2 0\.1000 0\.1000/);
});

test('a single study: tau is "not estimable"', () => {
  const r = run('S1,A,B,0.5,0.1,0.3,0.1');
  assert.match(r.meta, /τ̂ per outcome = \[not estimable, not estimable\]/);
  assert.match(r.meta, /1 contrast row for 1 treatment effect leaves no replication/);
});

test('one outcome replicated, the other not: only the unreplicated one is "not estimable"', () => {
  const r = run('S1,A,B,0.5,0.1,0.3,0.1\nS2,A,B,0.9,0.1,NA,NA');
  assert.match(r.meta, /τ̂ per outcome = \[0\.265, not estimable\]/);
  assert.deepEqual(JSON.parse(JSON.stringify(r.fit.tauEstimable)), [true, false]);
  assert.match(r.sigma, /O1 0\.0700 not estimable O2 not estimable not estimable/);
  assert.doesNotMatch(r.meta, /Outcome 1: the between-study SD/);
});

test('with replication nothing changes: tau as netmeta (0.2645751), B vs A 0.7 (SE 0.2); an estimated tau of 0 stays 0.000', () => {
  const r = run('S1,A,B,0.5,0.1,0.3,0.1\nS2,A,B,0.9,0.1,0.1,0.1');
  assert.match(r.meta, /τ̂ per outcome = \[0\.265, 0\.100\]/);
  assert.ok(Math.abs(r.fit.taus[0] - 0.2645751) < 1e-7);
  assert.match(r.effects, /B vs A Outcome 1 0\.7000 0\.2000/);
  assert.deepEqual(JSON.parse(JSON.stringify(r.fit.tauEstimable)), [true, true]);
  // 2 rows report both outcomes (3 needed): the correlation is not estimated, and the page now says so
  assert.match(r.meta, /Outcomes 1 and 2: their between-study correlation was not estimated \(2 contrast rows report both; 3 are needed\) and was taken as 0/);
  assert.match(r.sigma, /O1 0\.0700 not estimated \(0 used\) O2 not estimated \(0 used\) 0\.0100/);
  const z = run('S1,A,B,0.5,0.1,0.3,0.1\nS2,A,B,0.5,0.1,0.3,0.1\nS3,A,B,0.5,0.1,0.3,0.1');
  assert.match(z.meta, /τ̂ per outcome = \[0\.000, 0\.000\]/);
  assert.doesNotMatch(z.meta, /cannot be estimated|not estimated/);
  assert.match(z.sigma, /O1 0\.0000 0\.0000 O2 0\.0000 0\.0000/);
});
