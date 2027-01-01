# Personalised TE

Empirical Bayes subgroup shrinkage.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/personalised-te/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** subgroup-level effect sizes — one row per (study, subgroup): `study, subgroup, yi, vi` (comma-separated; `yi` = effect on an additive scale such as log-OR or SMD, `vi` = its sampling variance, > 0). Lines starting with `#` are ignored. At least 2 valid rows are needed.
- **Purpose:** Empirical Bayes subgroup shrinkage.
- **Method:** Paule-Mandel random-effects pool within each subgroup, a second Paule-Mandel model across the subgroup pools, and BLUP shrinkage of each subgroup toward the overall mean (weight w = σ²_between / (σ²_between + SE²)); estimates, SEs and intervals equal `metafor::blup`. For a subgroup label that was not observed, the page returns the overall mean with a 95% prediction interval for a new subgroup, μ̂ ± t_{k−1} · √(σ²_between + SE(μ̂)²), k = number of subgroups (`metafor` `predict()` of `rma(method="PM", test="t")`).

## Method papers

- Kent DM, Paulus JK, van Klaveren D, D'Agostino R, Goodman S, Hayward R, et al. The Predictive Approaches to Treatment effect Heterogeneity (PATH) Statement. Ann Intern Med. 2020;172(1):35-45. doi:10.7326/M18-3667

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->
