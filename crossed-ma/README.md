# Crossed and multilevel random effects (crossed-ma)

Meta-analysis with several random-intercept terms, each with its own variance: three-level and
four-level (nested) models, crossed (cross-classified) models, and mixtures of the two, with
optional numeric moderators. This is `metafor::rma.mv(yi, vi, random = list(~ 1 | a/b, ~ 1 | c))`.

- Engine: `shared/crossed-ma.js` (`AlmCrossedMa`): REML or ML, Newton and Fisher-scoring steps on
  the exact matrix-form gradient, active set for variances on the zero boundary, profile-likelihood
  intervals for every variance component.
- Input: a table with a header; `yi` and `vi` (or `sei`), any grouping and moderator columns.
  Random effects are named as `district/school, year` (nested terms with `/`, crossed terms
  separated by commas, `a:b` for a combination).
- Output: coefficients with tests and intervals, prediction interval, Q test, moderator test,
  variance components with profile intervals, share of variance by grouping (multilevel I2), fit
  statistics; CSV, R script and JSON downloads.

## Checked against R

`validate/crossed-ma-reference.R` (metafor 4.8-0, R 4.5.1) saves 35 fits on six data sets in
`validate/crossed-ma-reference.json`: `dat.konstantopoulos2011`, `dat.assink2016`,
`dat.crede2010`, `dat.white2020` (all from metadat) and two test sets (fully crossed raters and
sites; one with variances estimated as zero). Models: one, two and three terms, nested, crossed,
with an interaction term, with a moderator, REML and ML, z and t tests.

For every fit the script also finds the optimum independently in R from the matrix-form gradient
(Fisher scoring until the gradient is below 1e-12), and saves the log-likelihood and gradient at
metafor's own estimates.

`hub/shared/tests/unit/crossed-ma-metafor.test.mjs` (11 tests):

- against the exact optimum: variance components, coefficients, standard errors within 1e-10,
  log-likelihood within 1e-11;
- against metafor as printed: 1e-6 (variances, coefficients), 1e-7 (log-likelihood, AIC, BIC,
  AICc), Q test 1e-12; metafor stops with a gradient above 1e-8 in most fits, the page never;
- profile intervals: within 1e-4 of `confint()` (R's uniroot tolerance), and the profile deviance
  at each limit equals the chi-square quantile to 1e-7.

Browser checks: `hub/shared/tests/crossed-ma.spec.mjs` (9 tests) and `crossed-ma-a11y.spec.mjs`.

No fault was found in metafor. Where a variance is estimated as zero metafor prints a value near
1e-11; the page gives exactly 0 and says the estimate is on the boundary.

## Not covered

Correlated sampling errors (a full V matrix), random slopes, correlated or structured random
effects (`struct=`, phylogeny), cluster-robust standard errors. Dense matrices: slow above
about 500 rows, refused above 2,000.

Series plan: bundle B2 (dependent effects).

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** standalone (no `ma-studies` bus integration).
- **Purpose:** Several variance components: three-level, four-level and crossed models (metafor rma.mv).

## Reproducibility

- The R script and the saved R results this page is checked against are in `validate/`; the tests that compare the page with them are listed above.
- **Download R script** on the page writes an R script that fits the same model to the data currently entered.
- This section was edited by hand: the page has no "Cite as" or "Verify in R" button.

<!-- ALM-AUTO-README-END -->
