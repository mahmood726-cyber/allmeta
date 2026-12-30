# More tau² estimators panel (metafor `rma()`: HSk, PMM, DLIT, SJIT, GENQ, GENQM)

The heterogeneity page reports tau² by PM, REML, ML, EB, SJ, HE, HS and DL. The panel "More τ² estimators" below the
leave-one-out table adds the six further estimators of `metafor::rma()`, for the studies of the last analysis run. The
page's existing output is not changed.

Files: `../tau2-more-panel.js` (engine `AlmTau2More` and the panel; it reuses Farebrother's algorithm and the root
finder of `../tau2-ci-panel.js`), `tau2-more-reference.R`, `tau2-more-reference-build.mjs`, `tau2-more-reference.json`,
`hub/shared/tests/unit/b1-heterogeneity-tau2-more-r.test.mjs`, `hub/shared/tests/heterogeneity-tau2-more.spec.mjs`.

## What is computed

| Row | Estimator | R |
|---|---|---|
| HSk | Hunter-Schmidt with the small-sample factor k/(k-1) | `rma(yi, vi, method = "HSk")` |
| PMM | median-unbiased Paule-Mandel: generalised Q equal to the median of chi²(k-1) | `rma(yi, vi, method = "PMM")` |
| DLIT | iterated DerSimonian-Laird | `rma(yi, vi, method = "DLIT", control = list(threshold = 1e-10 * max(vi)))` |
| SJIT | iterated Sidik-Jonkman | `rma(yi, vi, method = "SJIT", control = list(threshold = 1e-10 * max(vi)))` |
| GENQ | generalised-Q moment estimator with weights 1/SE, 1 or 1/variance | `rma(yi, vi, weights = a, method = "GENQ")` |
| GENQM | median-unbiased GENQ (distribution of Q by Farebrother's algorithm) | `rma(yi, vi, weights = a, method = "GENQM")` |

Each row gives tau² (truncated at 0), metafor's standard error of tau², tau, I², H² and the pooled estimate with its
95% z interval. For GENQ and GENQM the pooled estimate is weighted by the same weights, because `rma(weights = )` does
both; the row says so. GENQ with equal weights is HE and with 1/variance is DL (unit test).

## How it was checked against R

`tau2-more-reference.R` runs 48 data sets (12 from metafor's 11 datasets, normand1999 on two scales, edge cases, 24 simulated sets with 4 to 200 studies), each
estimator twice: with metafor 4.8-0's default control and with tight control (threshold 1e-13, tol 1e-13, a search
range that covers the data): 960 fits of the six estimators plus HE, DL and PM for cross-checks.

- HSk and GENQ (closed form): tau², SE, I², H², pooled estimate and interval equal R within 1e-11 (384 fits).
- PMM and GENQM against R with tight tolerance (192 fits): within 2e-7 (limited by R's absolute tolerance and by the
  1e-10 accuracy of Farebrother's series); on this corpus the PMM equation residual is below 1e-9 times its target.
- DLIT and SJIT use threshold `1e-10 * max(vi)` with the original 100-iteration limit.
  Comparisons use the archived tight-control R fits. The PM solution remains separate;
  a failed iteration reports no estimate. Nine SJIT inputs in the archived corpus exceed
  100 iterations with this tolerance; R 4.6.0/metafor 5.2.1 also refuses those inputs
  with the same control. See [numerical changes](../../validation/decision-fixes/fxF01.md).

The separate `hub/shared/tests/unit/b1-heterogeneity-pmm-large-k.test.mjs` regression uses synthetic alternating
effects -1 and 1 with unit variances at k = 20,000 and 50,000. Here Q(tau²) = k/(1 + tau²), so the exact PMM solution
is `k / qchisq(0.5, k-1) - 1`. Quantiles were generated offline with R 4.6.0 `stats::qchisq`; the tests require
tau² within 1e-6 relative error and the shared 2.5%, 50%, and 97.5% chi-square quantiles within 1e-7 absolute error.
These are numerical tolerance checks, not a guarantee of full precision for arbitrary dataset sizes.

## Where `rma()` falls short by default (pinned in the unit test)

- **PMM and GENQM stop at an absolute tolerance of 1.2e-4** (`.Machine$double.eps^0.25`). The printed tau² differs from
  the solution by up to 9.5e-5 here, more than 0.1% in 21 of 188 fits. Because the tolerance is absolute it depends on
  the unit: with the BCG effects in thousandths the PMM solution is 3.4e-7 and R prints 8.8e-5 (257 times too large);
  for GENQM it prints 0 in two fits where the solution is positive. `control = list(tol = 1e-12)` cures it, and the
  R code offered by the page passes it.
- **PMM and GENQM search only up to `max(100, 10 * mad(yi)^2)`** and stop with "Value of 'tau2.max' too low" beyond
  (4 fits, a data set with one far outlier). The page solves the equation and says that R stops.
- **DLIT and SJIT stop when tau² changes by less than 1e-5** (absolute). The printed value is not the limit: it differs
  from it by more than 1e-6 (relative) in 58 of 96 fits, and SJIT prints a small positive tau² in 11 fits where the
  limit is 0. The page now shows the result with variance-scaled tolerance and the separate PM solution.
- **DLIT need not converge.** For `yi = [-0.8, -0.6, -0.7, -0.5]` and `vi = [0.1, 0.1, 0.001, 0.0001]`, its updates
  alternate between 0 and approximately 0.01845109. The page reports "Not computed" when an iteration exceeds
  `rma()`'s iteration limit, and exports the refusal without numeric estimates. It does not substitute PM or
  claim that increasing the iteration limit guarantees convergence. This case is covered by
  `hub/shared/tests/unit/b1-heterogeneity-dlit-nonconvergence.test.mjs` and the panel's browser test.

## Limits

The shared incomplete-gamma calculation requires convergence at a relative term/update tolerance of 1e-14,
with a cap of 100,000 iterations. Exhausting either the series or continued fraction raises an error instead of
returning an unconverged chi-square probability. The panel clears its output and reports the computation error.

GENQM needs Farebrother's series, which becomes slow when the weights are very unequal or the number of studies is large
(R can take minutes there). The page caps one evaluation at 5e8 series terms (about half a second) and past that the row
says "Not computed" at once instead of freezing the page. In the reference corpus this affects one fit, sim14 (120 studies)
with unit weights, which needs 5e9 terms (6.4 s); it was checked against R with the cap lifted. All
intervals for the pooled estimate are z intervals; the Knapp-Hartung interval of the main analysis is unchanged above.
