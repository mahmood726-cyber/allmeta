# RVE meta-regression

Cluster-robust SEs for dependent effects.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/rve-meta/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** one row per effect size: `cluster, yi, vi`, then numeric predictors (comma-, semicolon- or tab-separated; optional header row; an `se` column is squared to give `vi`). Several rows may share a cluster.
- **Purpose:** Meta-regression with cluster-robust (CR2) standard errors and Satterthwaite degrees of freedom for dependent effects (robumeta CORR model).

## Method papers

- Hedges LV, Tipton E, Johnson MC. Robust variance estimation in meta-regression with dependent effect size estimates. Res Synth Methods. 2010;1(1):39-65. doi:10.1002/jrsm.5
- Tipton E. Small sample adjustments for robust variance estimation with meta-regression. Psychol Methods. 2015;20(3):375-393. doi:10.1037/met0000011

## Outputs

- Coefficient table (estimate, CR2 SE, t, Satterthwaite df, 95% CI, p), k, m, τ², ρ and the condition number κ₂(XᵀWX), with a warning and a one-click "centre predictors" refit when κ > 9.0×10⁶.
- ρ sensitivity: one click refits at ρ = 0, 0.2, …, 1 (robumeta's `sensitivity()` grid) and adds df, confidence intervals and p-values, flagging coefficients whose sign or 5% significance changes; downloadable as CSV.
- Exports: Markdown report (methods, results, warnings, input data), coefficient CSV, input-data CSV, JSON (inputs, coefficients, full fit), and an **R script** that refits the model with `robumeta::robu()` and `clubSandwich::coef_test()` and prints `sessionInfo()`.

## Reproducibility

- JSON exports include the Ahmadmeta version and build SHA from `shared/build-info.js`.
- To check a result in R, use the **R script (.R)** export and run it with robumeta and clubSandwich installed.

<!-- ALM-AUTO-README-END -->

## Live rho slider and tipping points
Under the results table: a slider that refits the CORR model at the ρ you drop it on (about 10 ms per refit on the 172-effect example), and "Find tipping points", which scans ρ = 0 to 1 in steps of 0.01 and bisects (to 1e-10) every place where a coefficient's p < 0.05 status or sign changes (`AlmRVEExtras.rhoTipping`, same engine as the fit). Output: tipping ρ with the side that is significant, a p-versus-ρ plot per coefficient with the current ρ marked, and a downloadable R script (`toRhoTippingRScript`) that finds the same points with `uniroot` over robumeta + clubSandwich.
What was checked: at every one of the six robumeta grid values the fine-grid refits equal the frozen robumeta/clubSandwich numbers to 1e-6 (estimate, p, CI) on `ds2-rho-grid`; the tipping point (ρ = 0.7144, intercept) lies between the frozen R p-values at ρ = 0.6 (0.0502) and 0.8 (0.0498) and the engine's p at it equals 0.05 to 1e-9. What was NOT checked: the tipping ρ itself against R's `uniroot`, because R with robumeta and clubSandwich was not available where this was built (run the downloaded script on a machine with R to compare). HIER has no ρ, so the slider and search are off there.
