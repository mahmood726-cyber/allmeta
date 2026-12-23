# Copas Selection Model

Publication-bias sensitivity analysis using the Copas selection model. Sweeps across publication probability parameters and reports corrected pooled estimates.

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/copas/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** Selection-bias-adjusted pooling.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the allmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->

## Residual-bias p values: why the page can differ from `metasens::copas` (diagnosed 23 Dec 2026)

For the beta-free stage-5 fit metasens makes one L-BFGS-B start (from the random-effects estimate) and can stop at a point with a lower log-likelihood. The page also starts from the stage-4 maximum and keeps the better fit, so its p value for residual selection bias can be smaller. Example, `dat.hackshaw1998`, REML, ngrid 20, orthogonal-line row with publication probability 0.9296: page 0.05607, metasens 0.06414; the other 55 numbers of the seven rows agree. `copas({ rsb_single_start: true })` runs metasens' single start only and reproduces its p values at every row (`copas/tests/copas-rsb-second-start.test.mjs`). The default is unchanged.
