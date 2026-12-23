import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../../../../dta-glmm/copula.js');
// Synthetic adversarial-review input, not research data.
const missing = { TP: [0, 0, 0, 0], FN: [0, 0, 0, 0],
  FP: [900, 700, 300, 50], TN: [100, 300, 700, 950] };

// Independent beta-binomial PMF using finite products, without engine helpers.
function betaBinomialNll(x, n, p, gamma) {
  const a = p * (1 / gamma - 1), b = (1 - p) * (1 / gamma - 1);
  let logP = 0;
  for (let i = 0; i < x; i++) logP += Math.log(n - i) - Math.log(i + 1) + Math.log(a + i);
  for (let i = 0; i < n - x; i++) logP += Math.log(b + i);
  for (let i = 0; i < n; i++) logP -= Math.log(a + b + i);
  return -logP;
}

for (const sensitivityOnly of [false, true]) {
  const d = sensitivityOnly ? { TP: missing.TN, FN: missing.FP, TN: missing.TP, FP: missing.FN } : missing;
  for (const margin of ['beta', 'norm']) test(`${margin} ${sensitivityOnly ? 'sensitivity' : 'specificity'}-only rows use their marginal likelihood for every copula`, () => {
    const dispersion = margin === 'beta' ? [.2, .3333333333333333] : [.8, 1.1];
    const par = sensitivityOnly ? [.75, .65, dispersion[1], dispersion[0]] : [.65, .75, ...dispersion];
    // Base R 4.6: eigen-derived 15-node rule, sum(w * dbinom(x,1000,
    // plogis(qlogis(.75) + 1.1*qnorm(u)))); beta uses lchoose + lbeta.
    const expected = margin === 'beta'
      ? missing.TN.reduce((sum, x) => sum + betaBinomialNll(x, 1000, .75, 1 / 3), 0)
      : 42.70436268329555;
    for (const [family, f] of Object.entries(C.FAMILIES)) {
      for (const tau of [0, ...(f.tau[0] < 0 ? [-.5] : []), ...(f.tau[1] > 0 ? [.5] : [])]) {
        const actual = C.negLogLik(margin, family, [...par, tau], d);
        assert.ok(Math.abs(actual - expected) < 1e-8, `${family}, tau ${tau}: ${actual} vs ${expected}`);
      }
    }
  });
}

test('mixed paired and specificity-only beta/Gaussian fit and Hessian agree with independent R', () => {
  const d = { TP: [20,35,70,80,25,50,65,90,...missing.TP], FN: [80,65,30,20,75,50,35,10,...missing.FN],
    FP: [35,20,80,10,30,70,15,50,...missing.FP], TN: [65,80,20,90,70,30,85,50,...missing.TN] };
  // Base R 4.6: paired 15x15 qbeta/pnorm/qnorm/dbinom quadrature plus
  // exact lchoose + lbeta for missing outcomes; optim NM/BFGS, optimHess/solve.
  const fit = C.fit(d, 'beta', 'bvn');
  assert.ok(Math.abs(fit.negLogLik - 99.94835485766518) < 1e-6, `NLL ${fit.negLogLik}`);
  assert.ok(Math.abs(fit.par[4] - (-.09075103620413949)) < 1e-4, `tau ${fit.par[4]}`);
  const se15 = fit.se || fit.seRule15;   // the package's 15-node SEs; fit.se is null when that rule has not converged
  assert.ok(se15 && Math.abs(se15[4] - .18914914087851933) < .001, `tau SE ${se15?.[4]}`);
  assert.equal(fit.atLimit, false);
});
