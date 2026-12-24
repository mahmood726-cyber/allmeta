# masem: two-stage SEM meta-analysis (fixed effects), DRAFT

Single-file offline page (`index.html`; `engine.js` is the same engine as a separate file, kept identical by `tests/page.test.js`).

* Stage 1: ML pooled correlation matrix with common R and study-specific free SDs, the model `metaSEM::tssem1(method="FEM")` fits (found by reading its source: each study has `Sigma_i = SD_i R SD_i`).
* Stage 2: WLS fit of a one-factor-per-variable CFA, weight = inverse stage-1 acov, residual variance = 1 - loading^2, factor variances 1, factor correlations free.
* Missing variables: a variable a study did not measure is NA on its row and column (`tests/missing.test.js`, vs metaSEM with 3 studies masked: stage-1 df 112 = metaSEM, pooled r within 2.4e-4, loadings within 2e-3, chi-square 62.24 vs 62.61).
* Random-effects stage 1 (`stage1RE`, checkbox on the page): `tssem1(method="REM", RE.type="Diag", acov="weighted")`. Pooled correlations match metaSEM to 7e-9, tau-squared to 4e-9, stage-2 chi-square 7.823 vs 7.820; with the masked data too (`tests/rem.test.js`). metaSEM maximises ML here, not REML (found because REML tau-squared was 8% too large).
* Refused with a message instead of results (`tests/refuse.test.js`): a factor with one indicator, more parameters than correlations, a stage-1 or stage-2 fit that did not reach a minimum, and any loading or factor correlation whose standard error is missing or 1 or more (these are standardised, so the data then say nothing about it; typical case: two indicators per factor and a factor correlation near 0). **Departure from metaSEM:** refusing on a standard error of 1 or more is a stricter rule than metaSEM, which prints the estimate and its SE anyway; this is deliberate, and the refusal message says so. Estimates beyond 1 (negative residual variance) are shown with an "Improper solution" warning.
* Not implemented: general path models, full (non-diagonal) between-study covariance, fit indices other than chi-square.

## Validation against metaSEM 2.0 / OpenMx 2.23.3 on Digman97 (k = 14, N = 4496), `tests/engine.test.js`
| Quantity | page | metaSEM |
|---|---|---|
| pooled r, largest difference of 10 | 2.2e-4 | reference |
| loadings A, C, ES, E, I | 0.5626, 0.6051, 0.7191, 0.7820, 0.5509 | 0.5628, 0.6052, 0.7192, 0.7814, 0.5514 |
| factor correlation | 0.3627 (within 1e-3) | 0.3627 |
| stage-2 chi-square (df 4) | 65.06 | 65.45 (0.6% apart) |
R's own `optim` on the same likelihood lands at the page's values, so the 2e-4 gap in stage 1 is OpenMx stopping short of the exact optimum, and it carries into the chi-square through the stage-1 acov. Tolerances in the test are set to that gap (pooled r 5e-4, chi-square 1%), so the test is looser than machine precision by design.
Fit time in the browser: about 2 seconds for this example.
