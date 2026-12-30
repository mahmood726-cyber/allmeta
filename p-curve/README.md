# p-curve + p-uniform

A browser-only tool implementing Simonsohn's p-curve (2014) and van Assen's p-uniform (2015) for publication-bias-robust effect-size estimation from sets of statistically significant p-values. The app accepts p-values via paste or CSV upload (`study`, `p` columns), filters to those strictly significant (0 &lt; p &lt; 0.05), and runs the p-curve tests: right skew by Fisher's combined method (−2·Σ ln(p/0.05) ~ χ²(2k)) and by Stouffer's method on the full and half (p < .025) curves, and flatness against 33% power by Stouffer's method on the full and half curves (z, or non-central t with a common df; p-curve app 4.x). A p-uniform effect estimate (method P, δ in z-units) with its 95% CI and test of no effect is also computed by root-finding. The exported results still carry three legacy fields (`prop_low`, `z_flat`, `p_flat`) from an older binomial screen; they are not the displayed flatness tests. All computation is inline JavaScript; no server required. Results can be exported as JSON, CSV, or Markdown via the shared export module.

## Combining p-values (metap, poolr)

A separate panel below the p-curve, with its own data box: one overall p-value from the p-values of several tests of the same hypothesis. It does not use or change the p-curve input.

- **Independent tests, as the R package `metap` 1.14:** Fisher (`sumlog`), Stouffer with optional weights (`sumz`), logit (`logitp`), mean of p (`meanp`), mean of z (`meanz`), Edgington (`sump`), Tippett, maximum and Wilkinson (`minimump`, `maximump`, `wilkinsonp`), vote counting (`votep`), truncated product (`truncated`), Lancaster (`invchisq`) and inverse t (`invt`), plus the two-sided to one-sided conversion (`two2one`). Each uses the p-values R would use and reports how many.
- **Correlated tests, as the R package `poolr` 1.2-0:** `fisher`, `stouffer`, `invchisq`, `binomtest`, `bonferroni`, `tippett` with the effective number of tests (`nyholt`, `liji`, `gao`, `galwey`) or the generalized methods (Brown for Fisher, Strube for Stouffer).
- **Input:** one test per line: the p-value, then optionally a weight and the degrees of freedom; or name the columns in a first line (`p`, `weight`, `df`, `sign`). The correlation matrix is optional.
- **Output:** one row per method (statistic, degrees of freedom, combined p, number of p-values used, R's warnings), the R code for the same analysis and a CSV download.

Checked against R 4.5.1 (`validate/combine-p-reference.R`, results in `validate/combine-p-reference.json`; test `hub/shared/tests/unit/b3-combine-p-r.test.mjs`): 46 sets of p-values and 14 correlation matrices. The `metap` methods agree to 1e-10 or better (976 results), the unadjusted and effective-number `poolr` results to 2e-14 (420 results).

Where the page differs from R on purpose:

- **Edgington's sum of p** is summed exactly. R's floating-point series cancels for a large sum (for 60 large p-values it printed a "probability" of -185889920; R itself warns "Likely to be unreliable") and loses digits for a very small one.
- **Truncated product:** the far tail is kept; R returns 0 or rounding noise below about 1e-16.
- **Generalized methods:** `poolr` reads the covariance of the transformed statistics from a table with 4 decimals at correlations rounded to 3 decimals, and that table is off by up to 4e-3. The page computes the covariance at the correlation given (checked against nested numerical integration in R to 1e-12). With `poolr`'s own covariance sum the page reproduces it to 6e-15; with the exact covariances the combined p differs from `poolr` by up to 1%.
- **Mean of z with identical p-values:** no answer (R divides by zero and prints p = 0).

Not included: `adjust = "empirical"` (simulation), the rank-truncated product, and the plots of `metap`.

