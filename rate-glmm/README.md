# Incidence rates: Poisson-normal mixed model (rate-glmm)

Random-effects meta-analysis of incidence rates (events over person-time) with the exact Poisson
likelihood, so sparse studies need no continuity correction. One group per study gives a pooled
rate (metafor measure `IRLN`); two groups give a pooled incidence rate ratio (`IRR`) under the three
models of `metafor::rma.glmm`: `UM.FS` (fixed study effects), `UM.RS` (random study effects) and
`CM.EL` (conditional on the study totals, exact). `meta::metarate` and `meta::metainc` with
`method = "GLMM"` call the same models.

- Engine: `shared/rate-glmm.js` (`AlmRateGlmm`): adaptive Gauss-Hermite quadrature (1 = Laplace),
  Newton steps on numerical derivatives of each study's log-likelihood (Richardson-extrapolated
  central differences), study-level nuisance parameters handled by a Schur complement.
- Input: `study, events, person_time` or `study, events_1, time_1, events_2, time_2`.
- Output: pooled estimate, common-effect estimate, prediction interval, tau2, I2, H2,
  likelihood-ratio and Wald heterogeneity tests, forest plot, study table; CSV, R script and JSON.

CM.EL refuses one-event designs with a common person-time ratio (relative tolerance `1e-9`
allows decimal rounding). Every CM.EL result also requires an independent adaptive integral
at its final estimate, regardless of the selected fit quadrature or the optional 31-point
refit check. A log-likelihood discrepancy greater than `0.05`, or failure to verify the
integral, clears the result and disables exports. Accepted results retain their fitted
numbers and include `likelihoodCheck.logLik` (the accurate value), `claimedLogLik`,
`difference`, `tolerance`, and `method` in the result object and JSON export.

## Checked against R

`validate/rate-glmm-reference.R` (metafor 4.8-0, lme4 2.0-1, meta 8.3-0) saves 66 fits on six
data sets (`dat.hart1999` and `dat.nielweise2008` from metadat, and four test sets: zero counts,
sparse with a double-zero study, homogeneous, three studies) in `validate/rate-glmm-reference.json`.
Each case holds (a) metafor's printed fit, (b) the optimum of lme4's own objective after tightening
its inner tolerance and Newton refinement, (c) the same likelihood written out in plain R without
lme4 (50 cases), (d) meta's result.

`hub/shared/tests/unit/rate-glmm-metafor.test.mjs` (15 tests):

- against the independent plain-R likelihood: estimate within 6e-9, standard error 3e-7, tau2 2e-9,
  log-likelihood 1e-12;
- against the refined lme4 optimum: 1e-9 with quadrature, 7e-6 at worst with Laplace;
- against metafor as printed: about 1e-5 with quadrature and 2e-3 with Laplace, which is where
  lme4's optimiser stops (the page's optimum is never lower on lme4's own objective);
- likelihood-ratio heterogeneity test: 1e-8 (1e-5 for UM.RS).

Browser checks: `hub/shared/tests/rate-glmm.spec.mjs` (9 tests) and `rate-glmm-a11y.spec.mjs` (axe).

## Differences from metafor, by design

1. Log-likelihood: the page gives the marginal log-likelihood with all constants (equal to
   -deviance/2 of lme4 at nAGQ = 1). metafor's `ll` is the saturated log-likelihood minus half of
   lme4's conditional deviance, which is several units away when tau2 > 0.
2. Wald heterogeneity test: not given when a count is zero. R's value then comes from a glm fit
   whose coefficients are diverging, so it depends on where glm stopped.
3. UM.RS: lme4's covariance matrix is up to 2% away from the Hessian of the marginal likelihood. The page's standard
   error and Wald statistic agree with the independent R code (3e-7; Wald 3.11806 on dat.hart1999
   in both, metafor prints 3.16305). The point estimates agree.
4. UM.RS can be fitted with more than one quadrature point (lme4 cannot for two random effects).

## Not covered

Moderators; a correlation between the two random effects of UM.RS (metafor does not fit one
either); the inverse-variance and Mantel-Haenszel methods for rates, which are on other pages.

Series plan: bundle B1 (pairwise).

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** standalone (no `ma-studies` bus integration).
- **Purpose:** Poisson-normal mixed model for rates and rate ratios (metafor rma.glmm IRLN / IRR).

## Reproducibility

- The R script and the saved R results this page is checked against are in `validate/`; the tests that compare the page with them are listed above.
- **Download R script** on the page writes an R script that fits the same model to the data currently entered.
- This section was edited by hand: the page has no "Cite as" or "Verify in R" button.

<!-- ALM-AUTO-README-END -->
