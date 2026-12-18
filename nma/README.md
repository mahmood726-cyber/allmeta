# NMA (frequentist)

Contrast-based GLS pooling.

JSON imports with no recognised fields leave inputs, results and the saved session unchanged.
Unsupported option values are ignored and named in a notice. Reference validation uses the resulting
dataset. If an imported reference is invalid, the current reference is retained when it still belongs
to that dataset; otherwise the first treatment is selected. Recognised legacy states without a tau setting restore DL.
Loading any example resets the direction of benefit, including the generic example's smaller-is-better default.

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/nma/

## Displays panel

Forest against the reference, rank probabilities, contribution matrix and comparison-adjusted funnel (`displays-panel.js`), for the analysis on the page: `forest()`, `rankogram()` (with SUCRA, mean and median rank), `netcontrib()` (shortest path and random walk methods, from the aggregate hat matrix) and `funnel(order = )` with the Egger, Begg-Mazumdar and Thompson-Sharp tests of `metabias()`. Checked against netmeta 3.4 and meta 8.3 on the page's 12 example networks, common and random effects (`validate/displays-reference.R`, `hub/shared/tests/unit/b4-nma-displays-r.test.mjs`); deterministic values agree to 1e-9 or better. Where the page goes beyond R: (1) rank probabilities of netmeta's model are computed exactly, not simulated (R's simulation agrees within its error); a second mode ranks draws from the multivariate normal distribution with the covariances, which netmeta's model ignores; (2) the random walk contributions are computed without listing every path, so they also run on the 22-treatment network where R needs hours; (3) under the common effect model R's Begg statistic depends on the sign of a rounding error whenever a comparison has a single study; the page uses the exact centre 0.

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Network MA
- **Data shape:** multi-arm trials in NMA shape — multiple rows per study, one per arm.
- **Purpose:** Contrast-based GLS pooling.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the allmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->
