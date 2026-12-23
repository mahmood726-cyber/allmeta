# masem: two-stage SEM meta-analysis (fixed effects), DRAFT

Single-file offline page (`index.html`; `engine.js` is the same engine as a separate file, kept identical by `tests/page.test.js`).

* Stage 1: ML pooled correlation matrix with common R and study-specific free SDs, the model `metaSEM::tssem1(method="FEM")` fits (found by reading its source: each study has `Sigma_i = SD_i R SD_i`).
* Stage 2: WLS fit of a one-factor-per-variable CFA, weight = inverse stage-1 acov, residual variance = 1 - loading^2, factor variances 1, factor correlations free.
* Not implemented: random-effects stage 1, missing variables, general path models, fit indices other than chi-square.

## Validation against metaSEM 2.0 / OpenMx 2.23.3 on Digman97 (k = 14, N = 4496), `tests/engine.test.js`
| Quantity | page | metaSEM |
|---|---|---|
| pooled r, largest difference of 10 | 2.2e-4 | reference |
| loadings A, C, ES, E, I | 0.5626, 0.6051, 0.7191, 0.7820, 0.5509 | 0.5628, 0.6052, 0.7192, 0.7814, 0.5514 |
| factor correlation | 0.3627 (within 1e-3) | 0.3627 |
| stage-2 chi-square (df 4) | 65.06 | 65.45 (0.6% apart) |
R's own `optim` on the same likelihood lands at the page's values, so the 2e-4 gap in stage 1 is OpenMx stopping short of the exact optimum, and it carries into the chi-square through the stage-1 acov. Tolerances in the test are set to that gap (pooled r 5e-4, chi-square 1%), so the test is looser than machine precision by design.
Fit time in the browser: about 2 seconds for this example.
