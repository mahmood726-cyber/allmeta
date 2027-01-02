// brms bench, lane D, class C006 (a fixed sum or quadrature rule that is not accurate for large counts).
// The copula mixed model for diagnostic accuracy uses the 15 x 15 Gauss-Legendre rule of R CopulaREMADA.
// With studies of thousands of participants the binomial terms are narrower than the spacing of 15 nodes:
// the reported log-likelihood is then off by several units (more than the AIC differences between copulas),
// and can exceed the true maximum of the model. R has the same rule, so the page keeps R's numbers and must
// say when a 120-point rule disagrees at the reported estimates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const C = require('../../../../dta-glmm/copula.js');
const G = require('../../../../shared/dta-glmm.js');

const cols = (d) => ({ TP: d.map((r) => r[0]), FN: d.map((r) => r[1]), FP: d.map((r) => r[2]), TN: d.map((r) => r[3]) });
const SMALL = [[20, 5, 8, 60], [35, 10, 12, 90], [15, 3, 20, 70], [50, 12, 9, 120], [28, 9, 15, 80], [12, 6, 4, 40], [30, 2, 30, 50]];
const BIG = [[2000, 500, 800, 6000], [3500, 1000, 1200, 9000], [1500, 300, 2000, 7000], [5000, 1200, 900, 12000], [2800, 900, 1500, 8000], [1200, 600, 400, 4000]];

test('the 120-point rule is a valid reference: it equals the adaptive binomial-normal likelihood (same model) to 1e-3', () => {
  for (const d of [SMALL, BIG]) {
    const st = d.map((r) => ({ tp: r[0], fn: r[1], fp: r[2], tn: r[3] }));
    const par = [0.78, 0.87, 0.3, 0.4, -0.25], rho = Math.sin(Math.PI / 2 * par[4]);
    const adaptive = G.logLikAt(st, { muA: Math.log(par[0] / (1 - par[0])), muB: Math.log(par[1] / (1 - par[1])), l11: par[2], l21: rho * par[3], l22: par[3] * Math.sqrt(1 - rho * rho) }, 31);
    const fine = -C.negLogLik('norm', 'bvn', par, cols(d), C.legendre01(120));
    assert.ok(Math.abs(fine - adaptive) < 1e-3, `120 points ${fine}, adaptive ${adaptive}`);
  }
});

test('large studies: the fit reports the 120-point log-likelihood at its estimates and flags the disagreement', () => {
  for (const [margin, family] of [['norm', 'bvn'], ['beta', 'frk']]) {
    const fit = C.fit(cols(BIG), margin, family);
    assert.ok(fit.quadratureCheck, 'fit.quadratureCheck is missing');
    assert.equal(fit.quadratureCheck.nodes, 120);
    const direct = -C.negLogLik(margin, family, fit.par, cols(BIG), C.legendre01(120));
    assert.ok(Math.abs(fit.quadratureCheck.logLik - direct) < 1e-9);
    assert.ok(Math.abs(fit.quadratureCheck.difference - (fit.logLik - direct)) < 1e-9);
    assert.ok(Math.abs(fit.quadratureCheck.difference) > 1, `${margin} ${family}: difference ${fit.quadratureCheck.difference}`);
    assert.equal(fit.quadratureCheck.flagged, true);
    // R's numbers are kept as they are
    assert.equal(fit.AIC, 2 * fit.negLogLik + 10);
  }
});

test('small studies: the same check is reported and not flagged', () => {
  const fit = C.fit(cols(SMALL), 'norm', 'bvn');
  assert.ok(fit.quadratureCheck, 'fit.quadratureCheck is missing');
  assert.ok(Math.abs(fit.quadratureCheck.difference) < 0.05, String(fit.quadratureCheck.difference));
  assert.equal(fit.quadratureCheck.flagged, false);
});

test('the panel shows the warning with both log-likelihoods when the check is flagged', () => {
  const src = readFileSync(new URL('../../../../dta-glmm/copula-panel.js', import.meta.url), 'utf8');
  assert.match(src, /id="cop-quad"/);
  assert.match(src, /quadratureCheck\.flagged/);
});
