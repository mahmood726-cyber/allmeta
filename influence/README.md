# Influence Diagnostics

A browser-only tool for per-study influence analysis in an intercept-only REML random-effects meta-analysis. For each study it reports the weight, the externally studentized residual, DFFITS, Cook's distance, the covariance ratio, the hat value, DFBETAS and the leave-one-out (LOO) pooled estimate with its SE and 95% CI, plus LOO tau-squared, I-squared, Q, p(Q), z and p (one toggle). A study is marked Influential (text and tint) when |DFFITS| > 3/sqrt(k-1), Cook's D exceeds the median of chi-square(1), hat > 3/k, or |DFBETAS| > 1, which is the rule of `metafor::influence()`. The full-model summary shows k, the pooled estimate, SE, 95% CI, z, p, tau-squared, I-squared, H-squared, Q and p(Q). Any studies can be excluded with per-row checkboxes (or "Exclude all flagged"); the model is re-fitted without them and shown before/after, and the excluded studies are dimmed in the table and all four plots (LOO forest, Cook's D x hat, Baujat, radial). "Download R script" writes a metafor script that refits the analysis and checks every displayed value. Under "Index plots and Baujat options", "Residuals and model matrices" adds, for the same fit, the deleted residual with its SE and z (metafor `rstudent`), the standardized and the conditional residuals with SE and z (`rstandard`, marginal and `type="conditional"`), the raw and Pearson residuals (`residuals`), and the full hat and weight matrices (`hatvalues`/`weights(type="matrix")`) through a 10 x 10 viewport for any k; a study with leverage of at least 0.99 is named in a warning, undefined values are shown as "undefined", and its JSON download (full matrices up to k = 200, their exact generators above) comes with an R script that refits the model and checks every exported value at 1e-6. Input is `effect, SE[, label]` rows (invalid lines are refused with their line numbers) or a CSV with columns `study, yi, vi`. All computation is in the browser; no server is required.

Ambiguous numeric fields produce warnings in the main analysis, estimator panel and radial panel. CSV imports, retained-study reruns, shared-bus loads and example loads use the same encoding to preserve commas and quotes in study labels; trailing-delimiter cleanup applies only to unquoted native input.

The influence estimator panel and `hub/shared/tests/influence-e2e.spec.mjs` cover nine methods: EE, DL, HE, HS, SJ, ML, REML, EB, PM. HSk is not offered or covered by this suite.

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** Per-study leave-one-out, Cook's D, hat values.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->
