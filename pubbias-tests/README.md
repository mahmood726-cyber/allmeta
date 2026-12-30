# Publication Bias Tests

Suite of publication-bias and small-study-effect tests: Egger, Peters, Begg, Harbord, trim-and-fill, PET-PEESE, and Copas.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/pubbias-tests/

## Extras: PET-PEESE and leave-one-out sensitivity

The **PET-PEESE and leave-one-out sensitivity** section gives PET and PEESE limit estimates with 95% t intervals, the
conditional PET-PEESE choice (PEESE when PET's intercept test rejects at two-sided 5%, otherwise PET), and a one-click
leave-one-out table of Egger, Begg, trim-and-fill, PET/PEESE, Thompson-Sharp and, for 2x2 data, Peters and Harbord, flagging omissions
that move a p-value across 0.05, change trim-and-fill k0 or change the PET-PEESE branch. It has its own
"Validate the extras in R" panel; see [validate/README-plus.md](validate/README-plus.md).

The Thompson-Sharp row of the main results table is now the REML random-effects meta-regression test of
`metafor::regtest(rma(yi, vi, method="REML"), model="rma", predictor="sei")`; the previous build tested a different
quantity and agreed with R in none of the 152 paper configurations. It now agrees in 151 (largest difference 6e-13) and
refuses together with R in the remaining one; the comparison is part of the extras replay.

## Selection model when studies contribute several effects

A separate panel with its own data box (study, effect, variance) fits the one-step selection model of Pustejovsky and
colleagues 2026 (doi:10.1017/rsm.2026.10117), with intervals that allow for effects from the same study. Engine
`clustered-selection.js`, panel `clustered-selection-ui.js`. In simulations it is better than metafor and weightr, which
treat all effects as independent, and level with the R package metaselection: `../validation/clustered-selection/RESULTS.md`.

## More tests for two-by-two data (meta::metabias)

In two-by-two mode a separate panel runs the `meta::metabias` tests for odds-ratio data that the main table does not:
Rücker's arcsine test (Egger's test on `metabin(sm = "ASD")`), Schwarzer's rank correlation (non-central
hypergeometric), and the Macaskill, Deeks and Pustejovsky regressions. Engine `metabias-binary.js`, panel
`metabias-binary-ui.js`; same study set as the main table (when that leaves out double-zero or all-event studies, the
arcsine test is also shown on all input studies, as R keeps them for the arcsine difference). R check: `validate/b3-metabias-binary.R` (meta 8.3-0, webR)
on the 114 two-by-two corpus configurations plus 2 refusal cases, fixture `validate/b3-metabias-binary.json`,
test `tests/metabias-binary.test.cjs` (max difference 2.6e-14; tolerance 1e-9 relative, p 1e-10 absolute).
Macaskill uses its published (FPV) weights, checked against R `lm` in `validate/b3-macaskill-fpv.R`; meta 8.3-0 used
inverse-variance weights there, which the meta development NEWS lists as a bug.
The main table is unchanged.

## Two-by-two input: one study set for every test

In two-by-two (events, n) mode a study with no events in either group, or with events in every participant of both
groups, is excluded before **every** test (Egger, Begg, trim-and-fill, Peters, Harbord, Thompson-Sharp, the selection
model, the funnel plot, the PET-PEESE / leave-one-out extras, "Verify in R" and the shared bus). The page states how many
and which input lines were excluded above the results table. This is `meta::metabin`'s default (`allstudies = FALSE`) and
`metafor::escalc(drop00 = TRUE)`. Earlier builds kept such studies (as log OR 0 after the 0.5 correction) for Egger, Begg,
trim-and-fill and Thompson-Sharp while Peters and Harbord dropped them, so the tests analysed different data. R check:
[validate/b3-double-zero.R](validate/b3-double-zero.R) (fixture `validate/b3-double-zero.json`, spec
`hub/shared/tests/pubbias-double-zero.spec.mjs`). The archived 152-configuration replay still feeds the archive's own
inputs to the engine functions and is unchanged by this rule.

## Sensitivity analysis for publication bias (PublicationBias)

The **Sensitivity analysis for publication bias** panel (`sensitivity.js`, `sensitivity-ui.js`) is the method of Mathur
and VanderWeele (2020) as in the R package `PublicationBias` 2.4.0. A study is affirmative when it is significant in the
favoured direction; if affirmative results are eta times more likely to be published, the other studies are weighted eta
times as heavily. The panel gives the estimate corrected for a chosen eta (`pubbias_meta`: fixed model, or the robust
model with optional clusters, which is `robumeta::robu` with user weights), the worst case (a meta-analysis of the
non-affirmative studies only), the S-values (`pubbias_svalue`: the eta needed to move the estimate or its confidence
limit to a value q), a table over selection ratios, the significance funnel, the R code and a CSV.

R check: `validate/sensitivity-reference.R` runs the three packages (PublicationBias, robumeta, metabias) from their CRAN
source and writes `validate/sensitivity-reference.json` (built by `validate/sensitivity-reference-build.mjs`); the test is
`hub/shared/tests/unit/b3-pubbias-sens-r.test.mjs`, the browser test `hub/shared/tests/pubbias-sensitivity-panel.spec.mjs`.
The corrected and worst-case results equal R once metafor's REML iteration is run to convergence; with metafor's default
stopping rule R's robust results differ by up to 5e-5 (1,150 fits on 30 data sets; with converged tau^2 the largest
difference is 1e-10). The panel departs from R on purpose in
these places, each checked in the test:

- S-values in the robust model are solved exactly (closed form for the estimate, a root search for the confidence
  limit). R minimises |corrected value - q| with `optimize()` on [1, 200] and returns the minimiser even when it is not a
  root, so it can print a number, or "> 200", where the true answer is different.
- R's robust S-values ignore `alpha_select` (the corrected fits inside `pubbias_svalue` always use 0.05); the panel uses
  the chosen threshold throughout.
- R's robust worst-case confidence interval is always 95%; the panel uses the chosen level and prints R's as well.
- In the fixed model R stops with "missing value where TRUE/FALSE needed" when its quadratic has no real root; the panel
  reports the answer (usually that the uncorrected interval already contains q).
- With variances near 1e-12 (effects in very small units) R's tau^2 is off by tens of percent, because metafor stops on
  an absolute change in tau^2, and robumeta's fixed 1e-10 eigenvalue cut-off sets the standard error to 0. The panel's
  tau^2 does not depend on the unit; it repeats robumeta's standard error and flags it.
- When all studies, or all non-affirmative studies, form one cluster, R prints a robust standard error of about 1e-17
  (or NaN); the panel says it cannot be estimated.

## Regression and rank tests with every metafor option

The **Regression and rank tests with every metafor option** panel (`regtest-variants.js`, `regtest-variants-ui.js`)
runs `metafor::regtest()` with any model (`"rma"` or `"lm"`), predictor (`sei`, `vi`, `ni`, `ninv`, `sqrtni`,
`sqrtninv`), tau^2 estimator of the meta-regression (REML, FE, DL, HE, HS, HSk, SJ, ML, EB, PM) and test (`z`, `t`,
`knha`, `adhoc`), and reports the limit estimate with its 95% CI where regtest() defines one. It also gives
`ranktest()` with the exact or the normal-approximation p-value. Sample-size predictors use n1 + n2 for 2x2 input;
for effect/SE input the sample sizes are typed into the panel. The main results table is unchanged: the panel's
default (`model = "rma"`, `sei`, REML, `z`) equals its Thompson-Sharp row, and `model = "lm"` with `sei` equals its
Egger row. R check: `hub/shared/tests/_regtest_variants_gen.mjs`, fixture
`hub/shared/tests/fixtures/regtest-variants-reference.json`, test `hub/shared/tests/unit/b3-regtest-variants.test.mjs`.

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** Egger, Begg, Harbord, Thompson-Sharp, Peters.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->

The main Thompson–Sharp and trim-and-fill rows use REML Fisher scoring with tolerance 1e-10 * max(vi) and at most 100 iterations. This replaces the absolute 1e-5 stopping tolerance. The R dashboard script uses matching control. A standardised refit checks remaining numerical discrepancies.
