// Pin for candidate C-cop-5 of the DTA package audit (24 Dec 2026), confirmed in R on CopulaREMADA 1.8.1:
// with 3 studies whose sample Kendall tau is -1, R's nlm starts on the flat penalty (1e10) and returns the start
// values as estimates with "minimum" 1e10. The dta-glmm copula panel must return a finite likelihood and say that
// the dependence parameter sits at its limit. Wording: the page does not show this specific fault on the tested input.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../../../../dta-glmm/copula.js');

const DATA = { TP: [20, 28, 35], FN: [10, 6, 3], FP: [5, 10, 18], TN: [45, 40, 30] };   // sensitivity rises as specificity falls

test('C-cop-5: three studies with Kendall tau -1 give a finite fit flagged as a boundary estimate, not the penalty value', () => {
  assert.equal(C.startValues('norm', DATA)[4], -1);   // the start R would use lies outside the likelihood's range
  assert.equal(C.negLogLik('norm', 'bvn', C.startValues('norm', DATA), DATA), 1e10);
  for (const family of ['bvn', 'frk', 'cln90']) {
    const r = C.fit(DATA, 'norm', family, {});
    assert.ok(Number.isFinite(r.negLogLik) && r.negLogLik < 100, family + ' negLogLik ' + r.negLogLik);
    assert.equal(r.atLimit, true, family);
    assert.ok(r.par[4] > -0.95 - 1e-9 && r.par[4] < -0.9, family + ' tau ' + r.par[4]);
    // binomial log-likelihood bound: no model can beat the saturated fit of the six observed proportions
    let sat = 0; const lc = (n, k) => { let s = 0; for (let i = 1; i <= k; i++) s += Math.log((n - k + i) / i); return s; };
    DATA.TP.forEach((tp, i) => { const n1 = tp + DATA.FN[i], n0 = DATA.TN[i] + DATA.FP[i], tn = DATA.TN[i];
      sat += lc(n1, tp) + tp * Math.log(tp / n1) + (n1 - tp) * Math.log(1 - tp / n1) + lc(n0, tn) + tn * Math.log(tn / n0) + (n0 - tn) * Math.log(1 - tn / n0); });
    assert.ok(-r.negLogLik <= sat + 1e-9, family + ' logLik above the saturated bound');
  }
});
