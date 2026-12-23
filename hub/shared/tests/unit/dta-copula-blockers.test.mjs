import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../../../../dta-glmm/copula.js');
const ref = require('../../../../dta-glmm/validate/copula-reference.json');

// Independent base R 4.6.0: eigen-derived 15-node Gauss-Legendre rule,
// qbeta/qnorm/plogis/dbinom, Debye integral via integrate + uniroot, and
// q = (log(exp(l)+1) - log(exp(l)+exp(-theta))) / theta,
// l = -theta*u + log1p(-p) - log(p), using log-sum-exp for both sums.
// Fits use optim (Nelder-Mead then BFGS); SEs use optimHess + solve.
const ogt = {
  beta: {
    oldPar: [.699443676157855, .8460373847059937, .0735257790298549, .051448392117467746, .8978301543682996],
    oldNll: 51.332171691918, nll: 51.322605108753, tau: .841409233960, seTau: .509519761521,
  },
  norm: {
    oldPar: [.7161086129928451, .8651242233838082, .6223548520410653, .692272756549297, .8978301543683394],
    oldNll: 51.263192855672, nll: 51.252070984067, tau: .943585140375, seTau: .281453444735,
  },
};

test('Frank conditional quantiles retain precision at strong dependence and independence', () => {
  for (const [theta, expected] of [[40, .8995462518020547], [78, .8999947480633267],
    [-40, .1004537481979453], [-78, .1000052519366733], [0, .5]]) {
    const actual = C.FAMILIES.frk.q(.5, .9, theta);
    assert.ok(Math.abs(actual - expected) < 1e-14, `theta ${theta}: ${actual} vs ${expected}`);
  }
  for (const theta of [-1e-8, 1e-8]) {
    assert.ok(Math.abs(C.FAMILIES.frk.q(.3, .7, theta) - .3) < 1e-8);
  }
});

for (const margin of ['beta', 'norm']) {
  const expected = ogt[margin];
  test(`OGT ${margin}/Frank likelihood at the old fit agrees with stable base R`, () => {
    const actual = C.negLogLik(margin, 'frk', expected.oldPar, ref.data.OGT);
    assert.ok(Math.abs(actual - expected.oldNll) < 1e-8, `${actual} vs ${expected.oldNll}`);
  });
  test(`OGT ${margin}/Frank fit and Hessian uncertainty agree with stable base R`, () => {
    const fit = C.fit(ref.data.OGT, margin, 'frk');
    assert.ok(Math.abs(fit.negLogLik - expected.nll) < 1e-6, `NLL ${fit.negLogLik} vs ${expected.nll}`);
    assert.ok(Math.abs(fit.par[4] - expected.tau) < 1e-4, `tau ${fit.par[4]}`);
    // SEs of the package's own 15-node rule (withheld from the page when the rule has not converged: fit.se is null then)
    const se15 = fit.se || fit.seRule15;
    assert.ok(se15 && Math.abs(se15[4] - expected.seTau) < .001, `tau SE ${se15?.[4]}`);
    // The 15-node rule has not converged for this data set (30 nodes move the log-likelihood by more than 1e-3), so the
    // information criteria are withheld; the package's own values are 2 * nll + 10 and 2 * nll + 5 * log(k).
    if (fit.quadrature.converged) {
      assert.ok(Math.abs(fit.AIC - (2 * expected.nll + 10)) < 2e-6);
      assert.ok(Math.abs(fit.BIC - (2 * expected.nll + 5 * Math.log(ref.data.OGT.TP.length))) < 2e-6);
    } else {
      assert.equal(fit.AIC, null); assert.equal(fit.BIC, null); assert.equal(fit.se, null);
      assert.match(fit.warning, /quadrature/i);
    }
  });
  test(`${margin} copula fits reject dependence when no study observes both margins`, () => {
    // Synthetic review input; each study supplies just one binomial margin.
    const d = { TP: [90, 30, 70, 0, 0, 0], FN: [10, 70, 30, 0, 0, 0],
      FP: [0, 0, 0, 20, 60, 10], TN: [0, 0, 0, 80, 40, 90] };
    for (const family of Object.keys(C.FAMILIES)) {
      assert.throws(() => C.fit(d, margin, family), /dependence.*not identifiable.*no study.*both/i, family);
    }
  });
  test(`${margin} constant proportions error does not recommend an equally failing margin`, () => {
    const d = { TP: [8, 16, 24, 32], FN: [2, 4, 6, 8], FP: [1, 4, 1, 5], TN: [9, 6, 9, 5] };
    assert.throws(() => C.fit(d, margin, 'bvn'), err => {
      assert.match(err.message, /no variation between studies/);
      assert.doesNotMatch(err.message, /Use logit-normal margins/);
      return true;
    });
  });
}
