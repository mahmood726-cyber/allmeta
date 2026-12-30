# Design of a replication study: check against R

Panel "Design of a replication study" on the reverse-Bayes page (`reverse-bayes/replication-design.js`). It gives the
relative sample size c = n of the replication / n of the original that reaches a chosen power, the power at a planned
size, the threshold for the sceptical p-value and the smallest replication estimate that still succeeds, for two
definitions of success: a significant replication, and replication success by the sceptical p-value.

It is the page's version of these functions of the R package ReplicationSuccess (1.3.3):
`sampleSizeSignificance()`, `sampleSizeReplicationSuccess()`, `powerSignificance()`, `powerReplicationSuccess()`,
`levelSceptical()`, `effectSizeSignificance()`, `effectSizeReplicationSuccess()`, with the options `level`,
`alternative` (one-sided, two-sided), `designPrior` (conditional, predictive, EB), `shrinkage`, `h` and `type`
(golden, nominal, controlled).

## How it was checked

`replication-design-reference.R` runs the package (from the CRAN source, in R 4.5.1) and, next to every sample size R
returns, records (a) the power R's own power function gives at that size and (b) an independent answer: the smallest c
at which the power, written out from the model in the script, reaches the target (scan from 1e-6 to 1e6, then
`uniroot` at tolerance 1e-15). For the controlled threshold the independent answer integrates the type I error rate at
relative tolerance 1e-13 and solves for the threshold at 1e-15. `replication-design-reference-build.mjs` turns the
output into `replication-design-reference.json`. The run takes about three minutes.

    REPLICATIONSUCCESS_SRC=/path/to/ReplicationSuccess/R Rscript replication-design-reference.R > out.txt
    node replication-design-reference-build.mjs out.txt

Tests: `hub/shared/tests/unit/b6-replication-design-r.test.mjs` (10 tests) and
`hub/shared/tests/reverse-bayes-replication-design.spec.mjs` (5 browser tests).

## Result

| What | Calls | Largest difference, page against R reference |
|---|---|---|
| Sample size for significance | 1,280 (1,175 with a size) | 2e-13 relative; R itself agrees to 5e-13 |
| Sample size for replication success, golden and nominal threshold | 2,560 (1,230 with a size within 1e-6 to 1e6) | 2e-11 relative, against the independent root |
| Sample size for replication success, controlled threshold | 144 | 5e-14 relative, against the independent root |
| Power, threshold, smallest relative effect at a given c | 1,600 | 1e-15 (power), 6e-15 (threshold), 5e-15 (effect) |
| Controlled threshold | 112 | 5e-15 relative; type I error rate equals level squared to 1e-12 |

The power at every sample size the page reports equals the target to 1e-13.

## Where the page differs from the package, on purpose

1. **Power of exactly 0.5 (golden and nominal threshold).** The closed form in `sampleSizeReplicationSuccess()` takes
   the square root of a quantity that is exactly zero at power 0.5. Rounding decides its sign. Of the 361 calls at
   power 0.5 where a size exists, R returned `NaN` ("NaNs produced") in 49, a value about 2e-7 (relative) off in 136
   and the right value in 176. Example: `sampleSizeReplicationSuccess(zo = 2.5, power = 0.5, level = 0.025)` gives
   `NaN`; the size is 0.4951. The page solves for the size directly. At the other powers R's closed form is right
   (1e-10).
2. **Controlled threshold with heterogeneity.** For `type = "controlled"` the function hands the request to a
   numerical routine that has no argument `h`, so the size returned is the size for h = 0. In the 144 calls checked, 54
   had h = 0.5 with a predictive or EB design prior; in 42 of them R's own `powerReplicationSuccess()` at the returned
   size is more than half a percentage point below the target. Largest case: z = 2.5, power 0.9, one-sided level
   0.025, predictive prior, shrinkage 0.25, h = 0.5: R returns c = 12.5, where the power is 82.2%; 90% needs c = 978.
   The page uses h, and says what R returns.
3. **Controlled threshold itself.** `levelSceptical(type = "controlled")` uses `uniroot()` at its default tolerance
   (0.00012 on the p scale) and `integrate()` at its default tolerance. Against the exact threshold R is up to 1.6%
   off (level 0.001, c = 0.01), and the type I error rate at R's threshold is up to 3.5% away from level squared. For
   the usual level of 0.025 the difference is at most 0.04%. Powers that use it differ by up to 4e-4 and sample sizes
   by up to 3e-4 (relative). The page integrates to 1e-13 and solves exactly.
4. **Message "power cannot be larger than ...".** For the predictive and EB priors this bound is the power for an
   unlimited replication (c to infinity). The power can rise above it at a finite c and fall again, so a target above
   the bound can be reachable; R returns `NaN` for it (19 constructed calls, all at powers below 7%, so of little
   practical weight). The page reports the size, and when a target is not reachable it gives the largest power and
   where it is reached.

The page looks for sizes between 1e-6 and 1e6 times the original. Four calls in the grid have a size above that range
in R (z = 1.96, golden threshold, c = 4e7 and 1.6e8); the page reports them as not reachable within its range and shows
the value R returns.

## Not covered

`sampleSizeEdgington()` / `powerEdgington()`, interim power (`powerSignificanceInterim()`), `PPpSceptical()`, the
alternatives "less" and "greater" (the design functions of the package take one-sided and two-sided only), and
`strict = TRUE` in the panel (the engine has it and it is checked against R in the 1,600 power calls).
