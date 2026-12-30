# BMA across τ² priors

Posterior averaged over prior choice.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/bma-tau-priors/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** Posterior averaged over prior choice.

## Method papers

- Friede T, Röver C, Wandel S, Neuenschwander B. Meta-analysis of two studies in the presence of heterogeneity with applications in rare diseases. Biom J. 2017;59(4):658-671. doi:10.1002/bimj.201500236

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->

## Independent R validation

`validate/bma-r-validation.R` generates references for 13 datasets and six tau
priors: nine synthetic numerical checks (including exactly identical effects)
and four published datasets from `metadat`. It requires both `metadat` and
`metafor` and stops explicitly if either package is missing. The numerical
engine is unchanged; these fixtures extend validation coverage.

Run `node --test hub/shared/tests/unit/bma-tau-priors-r-validation.test.mjs`
from the repository root to compare the engine with the committed references.

## Live prior sensitivity
A panel under the results (`prior-panel.js`, engine `shared/prior-sensitivity.js`) lets you change the tau prior (half-Cauchy, half-normal, uniform) and its scale, and the effect prior (flat or normal), and shows the posterior mean, SD and 95% CrI instantly (no MCMC; exact quadrature), a sensitivity curve, and the prior scales at which the CrI starts or stops excluding 0. Verified against independent base-R integration in real WebR to 6e-10 (`benchmark/beyond-r/prior-sensitivity/`). bayesmeta itself was not run (not in the WebR bundle).
