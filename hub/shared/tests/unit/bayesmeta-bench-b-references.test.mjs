// Bench against the 2026-12-24 audit of bayesmeta 3.5 (lane B): are the bayesmeta numbers that allmeta tests are
// pinned to inside a regime where the audit reproduced a fault? They were re-derived by an independent base-R
// quadrature (no bayesmeta; bayesmeta-bench-b-truth.R holds the integrator, bayesmeta-bench-b-mcmc-exact.json the
// values for the 13 cases of bayesian-mcmc-r-validation.json).
// Result: tau summaries from bayesmeta are exact (1e-10 of the posterior SD); mu and predictive summaries carry
// bayesmeta's documented grid approximation, at most 0.6% of the posterior SD on these cases. None of the pinned
// values is a shrinkage mode, a joint ML estimate, an ess() value or a summary.bmr() value (the reproduced faults).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const J = (f) => JSON.parse(fs.readFileSync(path.join(here, f), 'utf8'));
const BM = J('bayesian-mcmc-r-validation.json'), EX = J('bayesmeta-bench-b-mcmc-exact.json'), RB = J('robma-r-validation.json');

test('bayesian-mcmc reference (bayesmeta 3.5 summary and qposterior, 13 cases) agrees with the independent quadrature', () => {
  assert.equal(EX.cases.length, 13);
  let worstTau = 0, worstMu = 0;
  for (const e of EX.cases) {
    const b = BM.cases.find((c) => c.id === e.id);
    assert.ok(b, e.id);
    for (const q of ['mu', 'tau', 'pred']) {
      const d = Math.max(Math.abs(b[q].mean - e[q].mean), Math.abs(b[q].sd - e[q].sd), ...b[q].q.map((x, i) => Math.abs(x - e[q].q[i]))) / e[q].sd;
      if (q === 'tau') worstTau = Math.max(worstTau, d); else worstMu = Math.max(worstMu, d);
      assert.ok(d <= (q === 'tau' ? 1e-8 : 6e-3), `${e.id} ${q}: bayesmeta differs from the quadrature by ${d.toExponential(2)} posterior SDs`);
    }
  }
  console.log(`bayesmeta vs independent quadrature: tau ${worstTau.toExponential(2)}, mu and predictive ${worstMu.toExponential(2)} posterior SDs`);
});

test('the "large-units" (effects near 120) and "small-units" (effects near 0.01) cases are among them', () => {
  // bayesmeta() itself is shift-invariant (pc2: shifts up to 1000 change nothing); its faults far from zero are in ess() and summary.bmr()
  for (const id of ['large-units', 'small-units']) assert.ok(EX.cases.some((c) => c.id === id));
});

test('robma reference: bayesmeta marginal likelihood and Bayes factors equal the base-R integrals on its six datasets', () => {
  const sub = RB.cases.filter((c) => c.bayesmeta);
  assert.equal(sub.length, 6);
  for (const c of sub) {
    for (const m of ['H1RE', 'H1FE', 'H0RE']) assert.ok(Math.abs(c.bayesmeta[m] - c.logMarginal[m]) < 1e-12, `${c.id} ${m}`);
    assert.ok(Math.abs(c.bayesmeta.muH1RE - c.muH1RE) < 2e-4, `${c.id} E[mu]`);     // grid approximation of the mu marginal
  }
});
