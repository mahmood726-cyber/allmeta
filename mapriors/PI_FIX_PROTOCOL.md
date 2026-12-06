# MAPriors R-check panel: prediction interval fix -- validation protocol (pre-registered)

Committed before any comparison run; the commit hash is the pre-registration. Later changes go in an
"Amendments" section (A1, A2, ...) with the reason and the checks they affect. The original text is not edited.

## Defect under test
Found by the prediction-interval audit (PR #802, `docs/pi-audit/README.md`, branch `new/pi-audit`).
The "R Cross-Validation (WebR)" panel (`runWebRValidation()` in `mapriors/index.html`) shows a
"frequentist predictive interval" of the page's REML pool computed as `mu +/- z * sqrt(tau2 + SE^2)`, and
the R code it runs (`predict()` on a default `rma(..., method = "REML")` fit, which is `test = "z"`)
returns the same z-based interval, so the panel reports agreement on a wrong quantity.

Required quantity: `mu +/- qt(1 - (1 - level)/2, k - 1) * sqrt(tau2 + SE^2)` (Cochrane Handbook v6.5,
Higgins, Thompson and Spiegelhalter 2009), undefined for k < 2. Tell-tale of the defect: when tau2 = 0 the
z-based interval equals the z confidence interval of mu exactly.

Out of scope (must not change): the Bayesian MAP prior itself (posterior, mixtures, ESS, the MAP prior
interval `map_lower/map_upper`, which is a quantile interval of the normal-approximation prior
N(mu, tau2 + SE^2), not a frequentist prediction interval), the REML/DL pool, and the quick-mode R export.

## Reference
metafor `predict(rma(yi, vi, method = "REML", test = "t", control = list(threshold = 1e-10, maxiter = 1000)), level = L)`
`pi.lb` / `pi.ub`, run on pc2 with R 4.6.0 (metafor version recorded in the fixture; pc2 had 5.2-1 at
protocol time). Independent check inside the oracle: the same bounds recomputed as
`b +/- qt(1 - (1 - L)/2, k - 1) * sqrt(tau2 + se^2)` from the fit must agree with `predict()` to 1e-12,
otherwise the fixture is not written.

Oracle: `mapriors/tests/pi_oracle.R` writes `mapriors/tests/fixtures/pi_oracle.json` (R and package
versions recorded in the JSON).

## Corpus
| id | data | k | level | why |
|---|---|---|---|---|
| bcg_logrr | metadat `dat.bcg`, log risk ratio via `escalc("RR")` (yi/vi) | 13 | 0.95 | standard open dataset |
| bcg_ctrl | metadat `dat.bcg` control arms, events `cpos`, n `cpos + cneg` (page binary input) | 13 | 0.95 | same data through the page's own pool |
| crohns_demo | the page's built-in example (`loadExample('crohns')`, 8 placebo arms) | 8 | 0.95 | what a user sees first |
| crohns_k2 | first two studies of the built-in example | 2 | 0.95 | k = 2: t(1) = 12.706 vs z = 1.96 |
| tau0 | continuous, means 1.00, 1.10, 0.90, 1.05, SD 2, n 50 each | 4 | 0.95 | REML tau2 = 0 (checked in the fixture) |
| hetero90 | continuous, means 1, 3, 0, 4, 2, SD 2, n 50 (existing test data) | 5 | 0.90 | non-default level |

## Quantities and tolerances
1. Pure function (new `freqPredictionInterval(mu, se, tau2, k, level)` in the page), fed R's own
   mu, SE and tau2: lower and upper bound vs R `pi.lb`/`pi.ub`, absolute tolerance **1e-8**, every case.
2. End to end through the panel (`runWebRValidation()` with webR replaced by a shim that returns the
   fixture's R output): the JS prediction bounds the panel displays vs R, within **5e-6** (the panel shows
   6 decimals, and the page's own REML differs from R's converged REML by far less than that); the panel
   badge reads ALL MATCH; and the R code the panel runs requests `test="t"`.
3. k < 2: the pure function returns null (no interval), and the panel does not show a prediction row
   or run R (existing W5 behaviour).
4. tau0: tau2 = 0 in the fixture, and the panel's prediction interval is wider than the z confidence
   interval of mu by the factor qt/qz (it must not equal it).

Denominator: 6 cases x 2 bounds = 12 pure-function checks; 5 end-to-end cases (bcg_logrr has no page
input) x (2 bounds + badge + R-code check) = 20 end-to-end checks; 1 k<2 refusal check; 1 tau2 = 0 width
check. Total 34.

## Failure classes
- **App defect**: the page's value differs from the reference beyond tolerance.
- **R limitation**: metafor errors or returns a non-finite bound (recorded, not counted as app failure).
- **Specification ambiguity**: disagreement traceable to a definition (e.g. level, scale), recorded with
  the reason.

## Planted defects (in-memory mutations of the page source; each must be detected by the comparison)
- P1 `qnorm` for `qt`: the critical value uses the normal quantile.
- P2 df = k - 2 instead of k - 1.
- P3 tau2 dropped from the predictive variance (`sqrt(SE^2)` only).
- P4 the panel's R code loses `test="t"` (z-based reference again).

## Existing tests
All existing mapriors tests (`node mapriors/tests/*.test.js`; there is no pytest suite under
`mapriors/` at the base commit -- recorded as such) are run before and after the fix; counts reported.

## Browsers
Chromium, Firefox, WebKit (Playwright, port 8113): on the built-in example, the panel (webR replaced by
the fixture shim, since the page cannot fetch webR offline in CI) displays the t-based bounds; no console
errors.
