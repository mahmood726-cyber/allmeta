import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const C = require('../../../../dta-glmm/copula.js');
const ref = JSON.parse(readFileSync(new URL('../../../../dta-glmm/validate/dta-glmm-reference.json', import.meta.url), 'utf8'));

test('AuditC quadrature instability suppresses Hessian uncertainty and flags the approximate fit', () => {
  const data = ref.sets.AuditC;
  const fit = C.fit(data, 'beta', 'bvn');
  const refined = [120, 240].map(n => C.negLogLik('beta', 'bvn', fit.par, data, C.legendre01(n)));
  // Reproduce the review using the page's saved source counts, not copied clinical data.
  assert.ok(Math.abs(refined[1] - refined[0]) < 0.001);
  assert.ok(Math.abs(refined[1] - fit.negLogLik) > 0.4);
  assert.equal(fit.se, null, 'the inaccurate 15-node Hessian must not produce reported SEs');
  assert.equal(fit.hessian, null, 'do not expose unvalidated curvature as usable uncertainty');
  assert.equal(fit.AIC, null);
  assert.equal(fit.BIC, null);
  assert.equal(fit.quadrature.converged, false);
  assert.equal(fit.quadrature.nodes, 15);
  assert.ok(fit.quadrature.checkedNodes > fit.quadrature.nodes);
  assert.ok(fit.quadrature.nllDifference > 0.4);
  assert.match(fit.warning, /quadrature/i);
  assert.match(fit.warning, /approximate/i);
});

test('agreement in likelihood alone does not validate copula curvature', () => {
  // Synthetic numerical case: the 3 x 3 cross-product of counts 0, 1, 2 out of 2.
  // At the uniform-margin optimum, likelihood integration is accurate even at 15 nodes,
  // but the derivatives with respect to the margin and dependence parameters are not.
  const TP = [], TN = [];
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { TP.push(a); TN.push(b); }
  const data = { TP, TN, FN: TP.map(x => 2 - x), FP: TN.map(x => 2 - x) };
  const fit = C.fit(data, 'beta', 'bvn');
  const refined = C.negLogLik('beta', 'bvn', fit.par, data, C.legendre01(30));
  assert.ok(Math.abs(refined - fit.negLogLik) < 1e-5);
  assert.equal(fit.atLimit, false);
  assert.equal(fit.se, null, 'a likelihood-only accuracy check would wrongly retain SEs');
  assert.equal(fit.quadrature.converged, false);
});

const base = { TP: [20, 15, 30], FN: [3, 6, 2], FP: [4, 5, 8], TN: [70, 80, 60] };

test('copula rejects the review example with trailing FN, FP and TN counts', () => {
  const data = { ...base, FN: [...base.FN, 999], FP: [...base.FP, 999], TN: [...base.TN, 999] };
  assert.throws(() => C.fit(data, 'norm', 'bvn'), /same length|equal length/i);
});

for (const column of Object.keys(base)) {
  test(`copula rejects longer and shorter ${column} arrays before fitting`, () => {
    for (const counts of [[...base[column], 999], base[column].slice(0, -1)]) {
      for (const margin of ['beta', 'norm']) {
        assert.throws(() => C.fit({ ...base, [column]: counts }, margin, 'bvn'), /same length|equal length/i);
      }
    }
  });
}
