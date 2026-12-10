// Codex #871 re-review, cumulative-subgroup "Tests of subgroup differences" panel.
// (1) Hartung-Knapp with identical effects within every subgroup: the within-subgroup HK SE is 0 in exact arithmetic,
//     but the weighted mean of identical values can be off by one ulp, so the page's SE was rounding noise (1e-17,
//     not 0) and the zero-SE test missed it: the knha F p was 3.8e-49 / 4.8e-33 where metafor gives NA.
//     R (webR, R 4.5.1, meta 8.3, metafor 4.8), ctl <- list(threshold = 1e-12, tol = 1e-12, maxiter = 10000):
//   a: yi = c(.1,.1,.3,.3),  sei = c(.1,.2,.15,.1),  g = c("A","A","B","B")
//   b: yi = c(1.1,1.1,1.3,1.3), sei = c(.1,.2,.15,.3), g = c("A","A","B","B")
//   c: yi = c(.1,.1,.1,.3,.3), sei = c(.1,.2,.3,.15,.1), g = c("A","A","A","B","B")
//   e: yi = c(.1,.1,.3,.3),  sei = c(.1,.1,.1,.1),  g = c("A","A","B","B")
//   rma(yi, vi, mods = ~ factor(g), method = "REML" | "DL" | "HS" | "EE", test = "knha", control = ctl):
//     QM NA, QMp NA, s2w 0, se 0 0 for a, b, c and e (page before: c F 3.2079e32 p 3.84e-49; e F 2.08e32 p 4.81e-33).
//   metagen(yi, sqrt(vi), subgroup = g, method.tau = "REML" | "DL" | "HS", tau.common = TRUE | FALSE,
//           method.random.ci = "HK", control = ctl) and metagen(..., tau.preset = 0, tau.common = TRUE, HK):
//     a, b: Q.b.random NA, pval NA, seTE.random.w 0 0 ("Zero values in seTE replaced by NAs").
//     c, e: meta's own seTE.random.w is A 9.8130778667735948e-18 (c) / 1.3877787807814457e-17 (e), B 0, so meta keeps
//     the noise subgroup alone and reports Q.b.random 0, p 1 (a Q of one subgroup). The page now treats the zero spread
//     exactly (SE 0 in every subgroup, as meta does for a and b) and gives NA; meta's Q 0 / p 1 there is rounding.
//   h: yi = c(-.7,-.7,2.3,2.3,2.3), sei = c(.3,.25,.1,.2,.4), g = c("A","A","B","B","B"): metafor QM NA, QMp NA;
//     meta Q.b.random 8.1129638414606682e+31, p 0 for every estimator (its noise SEs kept as weights): rounding, NA here.
//   f: yi = c(.1,.1,.1,-.2,.05,.4), sei = c(.1,.2,.3,.1,.3,.12), g = A x3, B x3 (only A identical): metafor knha F agrees
//     with the page (REML QM 0.0080621497393312137, QMp 0.9327707640117373); meta drops A where its SE is exactly 0
//     (REML and HS with tau.common = TRUE: Q.b.random 0, p 1, the page's answer for every estimator) but keeps A's 1e-17
//     SE for the others (e.g. DL tau.common = FALSE Q 0.0072257415867146516), so meta's Q there depends on rounding.
// (2) The R export for estimators meta has no method.tau for (EE, HSk) with separate tau^2 ended with
//     rma(sapply(fits, coef), sei = sapply(fits, function(x) x$se), ..., method = "EE")$QM, which halts
//     ("Division by zero when computing the inverse variance weights") when a subgroup's HK SE is 0 (a, b, c, e, EE
//     and HSk; meta estimators DL/REML/ML/HS ran). The export now computes Q from the fits the way meta does (zero-SE
//     subgroups dropped, df = G - 1, NA when none is left); run verbatim in webR it no longer halts and prints NA NA
//     for a/b/c/e and, for data without zero SEs, the panel's Q (see the commit message).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const S = require('../../../../cumulative-subgroup/subgroup-tests.js');
const mk = (yi, se, g) => yi.map((y, i) => ({ yi: y, vi: se[i] * se[i], group: g[i] }));
const G4 = ['A', 'A', 'B', 'B'];
const cases = {
  a: mk([0.1, 0.1, 0.3, 0.3], [0.1, 0.2, 0.15, 0.1], G4),
  b: mk([1.1, 1.1, 1.3, 1.3], [0.1, 0.2, 0.15, 0.3], G4),
  c: mk([0.1, 0.1, 0.1, 0.3, 0.3], [0.1, 0.2, 0.3, 0.15, 0.1], ['A', 'A', 'A', 'B', 'B']),
  e: mk([0.1, 0.1, 0.3, 0.3], [0.1, 0.1, 0.1, 0.1], G4),
  h: mk([-0.7, -0.7, 2.3, 2.3, 2.3], [0.3, 0.25, 0.1, 0.2, 0.4], ['A', 'A', 'B', 'B', 'B']),
};
const f = mk([0.1, 0.1, 0.1, -0.2, 0.05, 0.4], [0.1, 0.2, 0.3, 0.1, 0.3, 0.12], ['A', 'A', 'A', 'B', 'B', 'B']);

test('(1) HK, identical effects within every subgroup: SE exactly 0, Q/F/p NaN (R NA) for every estimator', () => {
  for (const [n, d] of Object.entries(cases)) for (const method of S.METHODS) for (const tau of ['common', 'separate']) {
    const r = S.analyze(d, { method, tau, ci: 'HK' }), what = `${n} ${method} ${tau}`;
    r.groups.forEach((g) => assert.equal(g.se, 0, what + ' SE ' + g.name));
    assert.ok(Number.isNaN(r.between.Q) && Number.isNaN(r.between.p), `${what} Q ${r.between.Q} p ${r.between.p}`);
    if (tau === 'common') {
      assert.equal(r.moderator.s2, 0, what + ' s2');
      assert.ok(Number.isNaN(r.moderator.F) && Number.isNaN(r.moderator.p), `${what} F ${r.moderator.F} p ${r.moderator.p}`);
      r.moderator.coef.forEach((c) => assert.equal(c.se, 0));
    }
  }
});

test('(1) the subgroup estimate of identical effects is that effect exactly', () => {
  const r = S.analyze(cases.c, { method: 'REML', tau: 'common', ci: 'HK' });
  assert.equal(r.groups[0].est, 0.1); assert.equal(r.groups[1].est, 0.3);
});

test('(1) identical effects in one subgroup only: that subgroup leaves Q (Q 0, p 1), the knha F is metafor\'s', () => {
  for (const method of S.METHODS) for (const tau of ['common', 'separate']) {
    const r = S.analyze(f, { method, tau, ci: 'HK' });
    assert.equal(r.groups[0].se, 0); assert.equal(r.between.Q, 0); assert.equal(r.between.p, 1);
  }
  const m = S.analyze(f, { method: 'REML', tau: 'common', ci: 'HK' }).moderator;
  assert.ok(Math.abs(m.F - 0.0080621497393312137) < 1e-9 && Math.abs(m.p - 0.9327707640117373) < 1e-9, `${m.F} ${m.p}`);
});

test('(2) separate tau^2, estimators without a meta method.tau: the export does not call rma(sei = 0)', () => {
  for (const method of S.METHODS.filter((m) => S.META_METHODS.indexOf(m) < 0)) for (const ci of ['HK', 'classic']) {
    const code = S.rCode(cases.a, { method, tau: 'separate', ci });
    assert.doesNotMatch(code, /rma\(sapply\(fits, coef\), sei =/, method + ' ' + ci);
    assert.match(code, /ok <- se > 0/, method + ' ' + ci);
    assert.match(code, /pchisq\(Q, length\(fits\) - 1, lower\.tail = FALSE\)/, method + ' ' + ci);
  }
});
