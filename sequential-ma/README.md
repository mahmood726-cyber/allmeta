# Sequential MA (α-spending)

Adaptive boundaries across information looks.

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/sequential-ma/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Trial Sequential Analysis
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** Adaptive boundaries across information looks.

## Method papers

- Lan KKG, DeMets DL. Discrete sequential boundaries for clinical trials. Biometrika. 1983;70(3):659-663. doi:10.2307/2336502
- Wetterslev J, Thorlund K, Brok J, Gluud C. Trial sequential analysis may establish when firm evidence is reached in cumulative meta-analysis. J Clin Epidemiol. 2008;61(1):64-75. doi:10.1016/j.jclinepi.2007.03.013

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the allmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->

## Anytime-valid view
For rows given as `y_cum, se_cum, n_cum` the page also shows a confidence sequence that stays valid when you look after every trial and stop for any reason (`shared/anytime-valid.js`; method, assumptions, simulation and the R check in `benchmark/beyond-r/anytime-valid/`). It assumes a common effect with known trial variances; it is wider than TSA's boundary when a TSA plan is fixed in advance and valid where such a plan is exceeded. The guarantee needs the RIS fixed before the first look, because the RIS sets the mixture width; re-estimating the RIS from the data and re-running voids it. Rows given as `t, z` have no SE, so the view is not shown.
