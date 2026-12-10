// Codex review of PR #872 (proportion-ma GLMM fitted in the browser): data with large studies (~10,000+
// participants) were refused as "The optimiser did not reach a stationary point" because the final check was an
// absolute gradient bound, |dD| < 1e-6. With n ~ 1e4-1e5 the curvature of the deviance in mu is ~ 2 sum n p(1 - p)
// (1e4-1e5), so a mu within rounding of the optimum, and the finite-difference rounding of a deviance built from
// terms of size ~n, already exceed 1e-6. The check is now scale-aware (glmm-browser.js stationary()): also accepted
// when the Newton decrement g' H^-1 g at a positive-definite Hessian is < 1e-12, or < 1e-6 with the full Newton step
// not lowering the deviance.
//
// R 4.5.1, meta 8.3-0, metafor 4.8-0, lme4 2.0-1 (webR). events / total:
//  (a) homogeneous large studies. rma.glmm(measure = "PLO", ..., control = list(glmerCtrl = list(optimizer = "bobyqa",
//      tolPwrss = tp, optCtrl = list(maxfun = 1e5, rhoend = 1e-10)))) stops for every tp in 1e-12 ... 1e-7 ("Cannot fit
//      ML model"), and metaprop(event, n, method = "GLMM") warns and uses the common-effect model (tau^2 = 0):
//        1000/10000, 1000/10000:                   TE.random -2.1972245773362165  seTE.random 0.02357022529516754
//        72893/118417, 72893/118417:               TE.random  0.47075295303669318 seTE.random 0.0042240486332238113
//        72893/118417, 72900/118400, 72880/118420: TE.random  0.47078409405990279 seTE.random 0.0034490016296816208
//      The page fits them: tau^2 = 0 (the boundary; the saturated deviance is reached) and the same mu and SE.
//  (b) large studies with a small tau^2 > 0, rma.glmm(nAGQ = 7) with the tight control above (tolPwrss as given):
//        50942/94279, 12189/22566, 17477/32444, 46222/84871, 35633/65469, 58931/109525 (tolPwrss 1e-7):
//          mu 0.16501206765103077, tau2 6.2403261663513684e-05, se 0.0046487428162088644
//        118456/177057, 54612/81081, 2386/3629 (tolPwrss 1e-8):
//          mu 0.71021954351032579, tau2 6.8408757086066229e-05, se 0.00723216906031125
//      both refused before; now within the PR's tolerances (mu 1e-6, tau2 1e-5, SE 1e-4).
//  (c) 72893/118417 and 334/426 (fitted before and after; tolPwrss 1e-10):
//          mu 0.86511164711749677, tau2 0.16176229439755452, se 0.29059260785363134
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
const G = require('../../../../proportion-ma/glmm-browser.js');
const rows = (a) => a.map(([x, n]) => ({ x, n }));
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));

const HOMOGENEOUS = [
  [[[1000, 10000], [1000, 10000]], -2.1972245773362165, 0.02357022529516754],
  [[[72893, 118417], [72893, 118417]], 0.47075295303669318, 0.0042240486332238113],
  [[[72893, 118417], [72900, 118400], [72880, 118420]], 0.47078409405990279, 0.0034490016296816208]
];
for (const [data, mu, se] of HOMOGENEOUS) {
  test(`homogeneous large studies are fitted (tau^2 = 0) and equal metaprop's result: ${JSON.stringify(data)}`, () => {
    for (const nAGQ of [7, 1]) {
      const r = G.fit(rows(data), { nAGQ });
      assert.equal(r.status, 'ok', `nAGQ ${nAGQ}: ${r.message}`);
      assert.equal(r.tau2, 0);
      assert.ok(rel(r.mu, mu) < 1e-8, `mu ${r.mu} vs R ${mu}`);
      assert.ok(rel(r.se, se) < 1e-8, `se ${r.se} vs R ${se}`);
    }
  });
}

const SMALL_TAU = [
  [[[50942, 94279], [12189, 22566], [17477, 32444], [46222, 84871], [35633, 65469], [58931, 109525]], 0.16501206765103077, 6.2403261663513684e-05, 0.0046487428162088644],
  [[[118456, 177057], [54612, 81081], [2386, 3629]], 0.71021954351032579, 6.8408757086066229e-05, 0.00723216906031125],
  [[[72893, 118417], [334, 426]], 0.86511164711749677, 0.16176229439755452, 0.29059260785363134]
];
for (const [data, mu, tau2, se] of SMALL_TAU) {
  test(`large studies with tau^2 > 0 are fitted and equal rma.glmm (tight control): ${JSON.stringify(data)}`, () => {
    const r = G.fit(rows(data), { nAGQ: 7 });
    assert.equal(r.status, 'ok', r.message);
    assert.ok(rel(r.mu, mu) < 1e-6, `mu ${r.mu} vs R ${mu}`);
    assert.ok(rel(r.tau2, tau2) < 1e-5, `tau2 ${r.tau2} vs R ${tau2}`);
    assert.ok(Math.abs(r.se - se) / se < 1e-4, `se ${r.se} vs R ${se}`);
  });
}

// Windows checkouts (core.autocrlf) give the corpus CRLF line ends; its provenance hash must not depend on that.
test('corpus provenance hash is independent of CRLF line ends', async () => {
  const { corpusMd5 } = await import('../_proportion_glmm_gen.mjs');
  const fixture = JSON.parse(readFileSync(new URL('../fixtures/proportion-glmm-reference.json', import.meta.url), 'utf8'));
  const text = readFileSync(new URL('../../../../proportion-ma/validate/corpus/corpus.json', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(typeof corpusMd5, 'function');
  assert.equal(corpusMd5(text), fixture.provenance.corpus_md5);
  assert.equal(corpusMd5(text.replace(/\n/g, '\r\n')), fixture.provenance.corpus_md5);
});

// Codex re-review (edge case): 0/100, 100/100, 1/100. The common-effect model is the intercept-only binomial glm,
// whose MLE is closed form: logit(101/300) = log(101/199) = -0.678184, SE sqrt(1/101 + 1/199) = 0.122172.
// R 4.5.1 / meta 8.3 metaprop(method = "GLMM") and metafor rma.glmm(measure = "PLO", method = "EE") report
// -1.471176e15 (SE 3874532): glm's IRLS diverges from its per-study start. The panel replicated that; it now reports
// the exact MLE whenever IRLS does not converge or the closed form fits better (the random-effects fit is unchanged).
test('common effect is the exact intercept-only MLE where glm diverges', () => {
  const r = G.fit(rows([[0, 100], [100, 100], [1, 100]]), { nAGQ: 1 });
  assert.ok(Math.abs(r.common.mu - Math.log(101 / 199)) < 1e-12, 'mu ' + r.common.mu);
  assert.ok(Math.abs(r.common.se - Math.sqrt(1 / 101 + 1 / 199)) < 1e-12, 'se ' + r.common.se);
  assert.ok(Math.abs(r.common.estimate - 101 / 300) < 1e-12);
});
