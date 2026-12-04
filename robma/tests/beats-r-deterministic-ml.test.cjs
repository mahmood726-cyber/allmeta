// Beats-R claim (registered): marginal likelihoods are deterministic (identical bits on a repeat run, no MCMC or
// bridge-sampling error) and every model carries an error estimate that covers its actual error against the exact
// R cubature reference, on the whole corpus. No comparison with RoBMA is made: RoBMA was not run (needs JAGS).
"use strict";
const { test } = require("node:test"), assert = require("node:assert/strict");
const E = require("../../shared/robma-psma.js");
const C = require("./psma-compare.cjs");
const fx = C.loadFixture();

test("repeat runs give bit-identical marginal likelihoods, probabilities and Bayes factors", () => {
  for (const name of ["S6-k3", "S2-selection"]) {
    const D = fx.datasets.find(d => d.name === name);
    const a = E.psma(D.yi, D.sei), b = E.psma(D.yi, D.sei);
    a.models.forEach((m, j) => {
      assert.ok(Object.is(m.logML, b.models[j].logML), `${name} model ${j} logML`);
      assert.ok(Object.is(m.postProb, b.models[j].postProb), `${name} model ${j} postProb`);
      assert.ok(Object.is(m.err, b.models[j].err), `${name} model ${j} err`);
    });
    for (const x of ["effect", "hetero", "bias"]) assert.ok(Object.is(a.inclusion[x].logBf, b.inclusion[x].logBf));
  }
});

test("each model's reported error estimate covers its actual error against the exact reference (all 396 models)", () => {
  const all = [];
  for (const D of fx.datasets) all.push(...C.bayesChecks(E, D).coverage);
  assert.equal(all.length, 396);
  const uncovered = all.filter(c => !c.covered);
  assert.deepEqual(uncovered.map(c => `${c.dataset} ${c.model}: |diff| ${c.diff} > est ${c.appErr} (ref cubature rel. err ${c.refErr})`), []);
});
