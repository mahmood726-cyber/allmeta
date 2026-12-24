// Bug-bench against the metaSEM 2.0 register, lane D, classes M6 / M7 (row 35: a printed SE that is not the SE of
// the pooled quantity; "SE of ab"). IPD-Meta-Pro > Analysis > MASEM Mediation. RED ON PURPOSE: no fix on this branch,
// because the right repair is a design decision (see LANE_D.md): the dialog is headed "TSSEM (Cheung, 2015)" but its
// standard errors are neither TSSEM's nor ordinary regression's.
//
// What the page does:   SE(a) = sqrt((1 - a^2)/(N - 2)),  SE(b) = sqrt((1 - b^2)/(N - 3)),  SE(c') = sqrt((1 - c'^2)/(N - 3)),
//                       N = all participants; Sobel SE(ab) = sqrt(a^2 SE(b)^2 + b^2 SE(a)^2).
//   Fault 1: b and c' are partial regression coefficients, not correlations; (1 - b^2)/(N - 3) is not their variance.
//   Fault 2: stage 1 is a random-effects pool, yet the between-study variance never reaches any SE: only total N does.
//
// Two independent references (node, no page code), both given so that either repair passes:
//   OLS   pooled R treated as the covariance matrix of N cases: SE(b) = SE(c') = sqrt((1 - R2)/((1 - r_xm^2)(N - 3))),
//         R2 = b r_my + c' r_xy.
//   TSSEM Becker / Cheung stage 1 by GLS with the large-sample covariance of correlations
//         cov(r_ij, r_kl) = [r_ij r_kl (r_ik^2 + r_il^2 + r_jk^2 + r_jl^2)/2 + r_ik r_jl + r_il r_jk
//                            - (r_ij r_ik r_il + r_ji r_jk r_jl + r_ki r_kj r_kl + r_li r_lj r_lk)] / n,
//         then the delta method for a, b, c', ab (the mediation model is saturated, so stage 2 is a transformation).
//
//   4 studies of 100, r_xm=.5, r_xy=.3, r_my=.4 (a=.5, b=.3333, c'=.1333, ab=.1667):
//       SE(b):  page .04732   OLS .05269   TSSEM .05030
//       SE(c'): page .04974   OLS .05269   TSSEM .05218
//       SE(ab): page .02773   OLS .03006   TSSEM .02872
//   4 studies of 100, r_xm=.5, r_xy=0, r_my=.5 (b=.6667, c'=-.3333):
//       SE(b):  page .03741   OLS .04732   TSSEM .03967
//   20 studies of 100, r_xm = .05, .08, ..., .62 (r_xy = r_my = .3): Fisher z has mean .362243 and SD .206961, so the
//       SE of the mean z is .206961/sqrt(20) = .046278 (DerSimonian-Laird gives the same: tau2 = .032523,
//       sqrt((1/97 + tau2)/20) = .046278) and SE(pooled r_xm) = (1 - .347189^2) x .046278 = .04070.
//       The page prints SE(a) = sqrt((1 - a^2)/1998) = .02098: half, as if the 20 studies were one sample of 2000.
import { test, expect } from '@playwright/test';
import { csv, openPage, runDialog, engine, num } from './_rbug_msem_d_ipd.mjs';

const four = (r) => csv([1, 2, 3, 4].map((i) => ({ id: 'S' + i, n: 100, r })));

test('SE of b, c\' and ab lie between the regression and the TSSEM reference', async ({ page }) => {
  await openPage(page);
  let out = await runDialog(page, four([0.5, 0.3, 0.4])), e = await engine(page);
  expect(Math.abs(e.paths.b.estimate - 1 / 3)).toBeLessThan(1e-9);
  expect(e.paths.b.se, 'SE(b)').toBeGreaterThan(0.0495); expect(e.paths.b.se).toBeLessThan(0.0535);
  expect(e.paths.cPrime.se, "SE(c')").toBeGreaterThan(0.0513); expect(e.paths.cPrime.se).toBeLessThan(0.0535);
  expect(e.effects.indirect.se, 'SE(ab)').toBeGreaterThan(0.0282); expect(e.effects.indirect.se).toBeLessThan(0.0306);
  expect(num(out.cells['M → Y'][1]), 'printed SE(b)').toBeGreaterThan(0.0495);
  out = await runDialog(page, four([0.5, 0, 0.5])); e = await engine(page);
  expect(Math.abs(e.paths.b.estimate - 2 / 3)).toBeLessThan(1e-9);
  expect(e.paths.b.se, 'SE(b), r_xy = 0').toBeGreaterThan(0.039); expect(e.paths.b.se).toBeLessThan(0.048);
});

test('between-study variance of a pooled correlation reaches the SE of path a', async ({ page }) => {
  await openPage(page);
  const out = await runDialog(page, csv(Array.from({ length: 20 }, (_, i) => ({ id: 'T' + i, n: 100, r: [0.05 + 0.03 * i, 0.3, 0.3] }))));
  const e = await engine(page);
  expect(Math.abs(e.paths.a.estimate - 0.3471885)).toBeLessThan(1e-6);         // tanh(mean z): equal weights
  expect(out.cells['X ↔ M'][1]).toBe('75.9%');                               // I2 = (78.94 - 19)/78.94: the page knows
  expect(e.paths.a.se, 'SE(a); reference .0407').toBeGreaterThan(0.035);
  expect(e.paths.a.se).toBeLessThan(0.047);
  expect(num(out.cells['X → M'][1]), 'printed SE(a)').toBeGreaterThan(0.035);
});
