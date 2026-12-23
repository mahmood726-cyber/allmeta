// beta-binomial-ma: profile-likelihood CI, which aod::betabin does not provide and glmmTMB gets wrong on one
// real dataset.
//   node --test beta-binomial-ma/tests/beats-r-profile-ci.test.cjs
//
// (1) aod 1.3.3 has no profile method for betabin fits (class glimML) and its confint() is the Wald interval;
//     both facts are recorded by tests/oracle.R in the fixture (meta.aod_profile_method,
//     meta.aod_confint_equals_wald). The app reports a profile-likelihood CI, which agrees with the independent
//     reference (IND: uniroot on the profile deviance with b0 and rho re-maximised) to 1e-4 on all 15 corpus fits.
// (2) glmmTMB 1.1.15.2 confint(method = "profile") on dat.gurusamy2011 (aprotinin vs control, death; rho at 0)
//     returns a lower bound of -1.750 with "NaNs produced" warnings, while the profile deviance actually reaches
//     qchisq(.95, 1) at -2.054 (IND); the app gives -2.054. The Wald lower bound there is -1.700, so glmmTMB's
//     "profile" interval is close to Wald and misses the skewness the profile is for.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const E = require("../../shared/beta-binomial-ma.js");
const L = require("./compare-lib.cjs");

test("aod::betabin offers no profile CI (fixture records it); the app's profile CI matches IND on every fit", () => {
  assert.strictEqual(L.ORACLE.meta.aod_profile_method, false);
  assert.strictEqual(L.ORACLE.meta.aod_confint_equals_wald, true);
  let n = 0;
  for (const [name, o] of Object.entries(L.ORACLE.fits)) {
    const f = E.fit(L.rows(L.ORACLE.cases[name]));
    assert.ok(Math.abs(f.profile.lo - o.ind.prof_lo) <= 1e-4, `${name} lo ${f.profile.lo} vs ${o.ind.prof_lo}`);
    assert.ok(Math.abs(f.profile.hi - o.ind.prof_hi) <= 1e-4, `${name} hi ${f.profile.hi} vs ${o.ind.prof_hi}`);
    n++;
  }
  assert.strictEqual(n, 15);
});

test("glmmTMB's profile CI misses the profile bound on dat.gurusamy2011; the app finds it", () => {
  const o = L.ORACLE.fits.gurusamy2011;
  assert.ok(o.tmb.profile.warnings.some((w) => /NaN/.test(w)), "glmmTMB profile warned of NaNs");
  assert.ok(Math.abs(o.tmb.profile.lo - o.ind.prof_lo) > 0.25, `glmmTMB lo ${o.tmb.profile.lo} vs IND ${o.ind.prof_lo}`);
  const f = E.fit(L.rows(L.ORACLE.cases.gurusamy2011));
  assert.ok(Math.abs(f.profile.lo - o.ind.prof_lo) <= 1e-4, `app lo ${f.profile.lo}`);
  // the bound is a genuine crossing: the profile deviance there equals qchisq(.95, 1)
  const P = E.prepare(L.rows(L.ORACLE.cases.gurusamy2011));
  const r = E.profileAt(P.arms, f.profile.lo, [f.b0, f.profile.lo, f.gamma]);
  assert.ok(Math.abs(2 * (f.loglik - r.e.ll) - E.CHI1_95) < 1e-6);
  // and glmmTMB's bound is inside the 95% region (deviance well below 3.84)
  const r2 = E.profileAt(P.arms, o.tmb.profile.lo, [f.b0, o.tmb.profile.lo, f.gamma]);
  assert.ok(2 * (f.loglik - r2.e.ll) < 3.0);
});
