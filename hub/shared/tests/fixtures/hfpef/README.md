# HFpEF pooling regression

Source: Musa & Musa, *BMC Cardiovascular Disorders* 26, 406 (2026),
[doi:10.1186/s12872-026-05808-7](https://doi.org/10.1186/s12872-026-05808-7),
[Table 2](https://link.springer.com/article/10.1186/s12872-026-05808-7#Tab2)
and the [published supplement](https://link.springer.com/article/10.1186/s12872-026-05808-7#MOESM1),
Appendices 4 and 6. Study estimates and 95% CI bounds are rounded aggregate values.
The sensitivity `weight_plot_labels` uses the individual CIs printed in Figure S4.

Use the published estimate as the point and compute SE as (upper − lower) / 3.92.
For HRs compute the interval width and pool on the natural-log scale. The R
output and browser CSV results for HRs are on that analysis scale.

The primary case uses DerSimonian–Laird with unmodified Hartung–Knapp
(`metafor` `test = "knha"`). The primary τ² is 7.523900876 for DL and
7.347351556 with REML on the same rows. The fixture also checks the optional
Hartung–Knapp SE floor, the plot-label sensitivity, and the other five outcomes.
`I2_Q` and `I2_model` are, respectively, the Q-based and τ²-based I² percentages.

From this directory, regenerate the expected results with R and an installed
`metafor` package. The stored results were generated with R 4.5.0 and
metafor 4.8-0. `hk_scale` is the raw Hartung–Knapp variance factor computed in
the independent base R reference. In the Wald models it is only diagnostic.

```sh
Rscript reference.R expected.tsv --require-metafor
```

From `hub/shared/tests`, run the regressions. CI uses the checked-in R output
so it can run offline. The browser test enters study rows through the Forest
Plot app, sets the estimator and inference in **Pooling options**, and checks
the rendered result and full-precision CSV export against the R output.

```sh
node --test unit/hfpef-r-parity.test.mjs
npx playwright test forest-hfpef-r-parity.spec.mjs
```
