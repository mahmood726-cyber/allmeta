# NMA meta-regression

Treatment × covariate interaction model.

The JSON export's `covariateObserved` range and the extrapolation warning use only rows retained by the
fitted model, including its study-baseline selection. `xRange` describes the prediction values instead.
Prediction curves and legend swatches share colour/dash combinations that do not cycle after 30 series;
regression coverage includes a synthetic nine-treatment UMIE fit with 36 comparisons. Distinct style
combinations do not guarantee that overlapping curves in a dense plot are visually separable.

Single-value predictions (including repeated identical values) use markers and intervals with spacing
bounded by the plot width. The synthetic 12-treatment, 66-comparison fixture has browser coverage for
rendered marker bounds. The existing fixed-height legend can still clip labels in large networks.

## PR #1015 scope

This PR changes the app and the shared engine. `shared/nma-meta-regression.js` computes the observed
covariate range from retained rows and exposes `covariateObserved` in fit results. At the reviewed head,
the six changed files were:

- `hub/shared/tests/nma-meta-reg-e2e.spec.mjs`
- `nma-meta-reg/README.md`
- `nma-meta-reg/index.html`
- `nma-meta-reg/rcheck.js`
- `nma-meta-reg/tests/review-blockers.test.mjs`
- `shared/nma-meta-regression.js`

The follow-up also adds `nma-meta-reg/tests/test_nma_meta_reg_plot_bounds.py` (run in the pytest-browsers CI job) for offline Chromium regression tests.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/nma-meta-reg/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Network MA
- **Data shape:** multi-arm trials in NMA shape — multiple rows per study, one per arm.
- **Purpose:** Treatment × covariate interaction model.

## Method papers

- Cooper NJ, Sutton AJ, Morris D, Ades AE, Welton NJ. Addressing between-study heterogeneity and inconsistency in mixed treatment comparisons: Application to stroke prevention treatments in individuals with non-rheumatic atrial fibrillation. Stat Med. 2009;28(14):1861-1881. doi:10.1002/sim.3594

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->
