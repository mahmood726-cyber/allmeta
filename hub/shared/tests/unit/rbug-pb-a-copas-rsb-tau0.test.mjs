// Copas page / HTA Copas: on the pinned case sim01 the residual-selection-bias fit stops short of the
// likelihood maximum at three points of the line, and with the maximum the adjusted estimate is a different point.
//
// TEST ONLY. It fails on main on purpose; a fix changes a number that agrees with metasens (see the pull request).
//
// Fault class: optimiser start dependence (found while checking the page against fault classes seen in
// publication-bias R packages). The four-parameter fit (mu, rho, tau, beta) of metasens::copas is started once,
// at the random-effects estimate; the page adds a second start at the three-parameter maximum. On sim01
// (hub/shared/tests/unit/hta-copas-r-validation.json, 19 studies, one of the 21 R-validation cases) both starts
// end at a local point with tau about 0.12 at points 3, 4 and 5 of the orthogonal line. The likelihood has a
// second, higher mode on the boundary tau = 0:
//
//   point   metasens and page (negative log-lik.)   at tau = 0      p, residual bias: page / at the maximum
//     3              -9.136102                       -9.757033            0.1376 / 0.0634
//     4              -7.052257                       -8.034745            0.3074 / 0.0829
//     5              -4.949677                       -6.037309            0.5696 / 0.1140
//
// The tau = 0 values were found by 300 L-BFGS-B starts per point with the page's own likelihood and checked in
// R with metasens's own function: metasens:::copas.loglik.with.beta(c(-0.08158493669483745, 0.9999, 0,
// 1.2209044944206568), gamma = point 3, TE, seTE) = -9.757033 (R 4.5.1, metasens 1.5-3, webR).
// With sign.rsb = 0.1, points 3 and 4 are then still significant and metasens's rule takes point 5:
// adjusted estimate 0.1003 instead of 0.2001.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const CC = createRequire(import.meta.url)(path.join(here, '../../../../shared/copas-core.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'hta-copas-r-validation.json'), 'utf8'));
const c = fx.cases.find(x => x.data === 'sim01');
const start = CC.metaforREML(c.y, c.se);
const fit = CC.copas({ TE: c.y, seTE: c.se, TE_random: start.TE_random, seTE_random: start.seTE_random, tau: start.tau, ngrid: 20 });

test('sim01 as pinned: the page equals metasens (adjusted estimate 0.2001 at point 3)', () => {
  assert.equal(fit.sel_adj, 3);
  assert.ok(Math.abs(fit.TE_adjust - c.copas.TE_adjust) < 1e-9);
  assert.ok(Math.abs(fit.TE_adjust - 0.2001479748340722) < 1e-9);
});

test('a feasible point with a better likelihood exists at point 3 (tau = 0)', () => {
  const g = [fit.gamma0_slope[2], fit.gamma1_slope[2]];
  const better = CC.loglikWithBeta([-0.08158493669483745, 0.9999, 0, 1.2209044944206568], g, c.y, c.se);
  assert.ok(Math.abs(better - (-9.757033)) < 1e-5, String(better));      // the value R gives at the same point
  assert.ok(better < -9.136102 - 0.5, 'more than 0.5 below what metasens reports');
});

test('the residual-bias fit reaches it', () => {
  const g = [fit.gamma0_slope[2], fit.gamma1_slope[2]];
  const better = CC.loglikWithBeta([-0.08158493669483745, 0.9999, 0, 1.2209044944206568], g, c.y, c.se);
  assert.ok(fit.loglik2[2] <= better + 1e-6,
    `point 3: the fit stops at ${fit.loglik2[2]}, a feasible point gives ${better}`);
});

test('with the maximum, points 3 and 4 still show residual selection bias at 0.1', () => {
  assert.ok(fit.pval_rsb[2] <= 0.1, `p at point 3 is ${fit.pval_rsb[2]}; at the likelihood maximum it is 0.0634`);
  assert.ok(fit.pval_rsb[3] <= 0.1, `p at point 4 is ${fit.pval_rsb[3]}; at the likelihood maximum it is 0.0829`);
});
