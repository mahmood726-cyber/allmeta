// Pinning tests: multi-outcome-nma/ (shared/multi-outcome-nma.js) against fault classes found in mixmeta 1.2.2
// (register rows in brackets). On the inputs below the page does not show these specific faults.
// (The fault this audit did find here, a between-study SD shown as 0.000 when it cannot be estimated, has its own
// test and fix: rbug-mixmeta-multi-outcome-nma-tau-not-estimable.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';
import { logLik } from './helpers/rbug-mixmeta-mo-loglik.mjs';

function run(src, ref = '') {
  const p = loadPage('multi-outcome-nma/index.html', { shared: ['shared/multi-outcome-nma.js'], pick: s => s.includes('AlmMultiOutcomeNMA.fit') });
  p.el('src').value = src; p.el('f-ref').value = ref; p.fire('btn-run');
  return { meta: text(p.el('meta').innerHTML).replace(/\s+/g, ' '), effects: text(p.el('qs:#effects tbody').innerHTML).replace(/\s+/g, ' '), fit: p.ctx.__almLastMultiOutcomeNMA() };
}

// ---- classes B, G [rows 2, 3, 19]: a missing outcome is removed from the fit, not entered as 0 with a large variance
test('B: a missing outcome is not an observed 0, also when the effects are of order 1e6 (variances near any "large" placeholder)', () => {
  const r = run('S1,A,B,5e6,1e5,NA,NA\nS2,A,B,9e6,1e5,1e6,1e5\nS3,A,B,2e6,1e5,3e6,1e5\nS4,A,B,4e6,1e5,5e6,1e5');
  const e1 = r.fit.effects[0].B, e2 = r.fit.effects[1].B;
  // equal SEs, so each pooled effect is the plain mean of the studies that report it: 5e6 (4 studies) and 3e6 (3 studies)
  assert.ok(Math.abs(e1.estimate / 5e6 - 1) < 1e-9, `outcome 1: ${e1.estimate}`);
  assert.ok(Math.abs(e2.estimate / 3e6 - 1) < 1e-6, `outcome 2: ${e2.estimate} (2.25e6 if the missing value counted as 0)`);
  // outcome 2: DerSimonian-Laird over the 3 studies that report it, tau2 = var(1, 3, 5)e6 - 1e10 = 3.99e12
  assert.ok(Math.abs(r.fit.taus[1] / Math.sqrt(3.99e12) - 1) < 1e-9);
  // the joint estimates and SEs are the GLS solution on the 7 observed values only (independent algebra, with the
  // between-outcome covariance the page reports): no placeholder row takes part
  const studies = [[5e6, null], [9e6, 1e6], [2e6, 3e6], [4e6, 5e6]].map(y => ({ y, S: [[1e10, 0], [0, 1e10]] }));
  const gls = logLik(studies, r.fit.Sigma_RE_outcomes, false);
  assert.equal(gls.N, 7);
  assert.ok(Math.abs(e1.estimate - gls.mu[0]) < 1e-3 && Math.abs(e2.estimate - gls.mu[1]) < 1e-3);
  assert.ok(Math.abs(e1.se / Math.sqrt(gls.vcov[0][0]) - 1) < 1e-9 && Math.abs(e2.se / Math.sqrt(gls.vcov[1][1]) - 1) < 1e-9, `SE ${e2.se}`);
});
test('B: an effect of NA with its SE typed in (or the reverse) is refused by line, never fitted', () => {
  for (const bad of ['S1,A,B,0.5,0.1,NA,0.1', 'S1,A,B,0.5,0.1,0.3,NA']) {
    const r = run(bad + '\nS2,A,B,0.9,0.1,0.1,0.1\nS3,A,B,0.2,0.1,0.3,0.1');
    assert.equal(r.fit, null); assert.equal(r.effects, '');
    assert.match(r.meta, /Nothing was calculated\. Line 1: outcome 2 needs a number and an SE above 0 \(or NA for both\)/);
  }
});

// ---- class I [row 16]: labels containing "-" do not merge studies or treatments
test('I: study "a" with treatment "b-x" and study "a-b" with treatment "x" stay 4 studies and 2 treatments', () => {
  const hyphen = run('a,b-x,P,0.5,0.1,0.3,0.1\na-b,x,P,0.9,0.1,0.1,0.1\nc,b-x,P,0.2,0.1,0.3,0.1\nd,x,P,0.1,0.1,0.5,0.1', 'P');
  const plain = run('s1,T1,P,0.5,0.1,0.3,0.1\ns2,T2,P,0.9,0.1,0.1,0.1\ns3,T1,P,0.2,0.1,0.3,0.1\ns4,T2,P,0.1,0.1,0.5,0.1', 'P');
  assert.match(hyphen.meta, /m = 4 studies, 4 contrast rows/);
  assert.equal(hyphen.fit.n_studies, 4);
  for (const k of [0, 1]) for (const [h, q] of [['b-x', 'T1'], ['x', 'T2']]) {
    assert.ok(Math.abs(hyphen.fit.effects[k][h].estimate - plain.fit.effects[k][q].estimate) < 1e-12);
    assert.ok(Math.abs(hyphen.fit.effects[k][h].se - plain.fit.effects[k][q].se) < 1e-12);
  }
  // each treatment has 2 studies against P; rows give P minus the treatment, so b-x vs P, outcome 1 = -(0.5 + 0.2) / 2
  assert.ok(Math.abs(hyphen.fit.effects[0]['b-x'].estimate + 0.35) < 1e-12);
});

// ---- class H [rows 33, 47]: unusable input is refused with the line, not fitted
test('H: a zero or negative SE and a treatment compared with itself are refused by line', () => {
  assert.match(run('S1,A,B,0.5,0,0.3,0.1\nS2,A,B,0.9,0.1,0.1,0.1').meta, /Line 1: outcome 1 needs a number and an SE above 0/);
  assert.match(run('S1,A,B,0.5,-0.1,0.3,0.1\nS2,A,B,0.9,0.1,0.1,0.1').meta, /Line 1: outcome 1 needs a number and an SE above 0/);
  assert.match(run('S1,A,A,0.5,0.1,0.3,0.1\nS2,A,B,0.9,0.1,0.1,0.1').meta, /Line 1: the two treatments are the same/);
});
