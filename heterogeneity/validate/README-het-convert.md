# H and I² with intervals from published summary values

The panel "H and I² with intervals from published summary values" on the heterogeneity page is for a published
meta-analysis that reports only Cochran's Q, or I², or the p-value of the heterogeneity test. From one of these and the
number of studies it gives Q, its p-value, H and I², with the test-based interval of Higgins and Thompson (2002, Stat Med
21:1539-1558), as R's `heterometa::higgins`. It is independent of the studies entered on the page. R call and CSV are offered.

Code: `heterogeneity/het-convert-panel.js` (`AlmHetConvert`), with its own chi-square tail, chi-square quantile and normal
quantile.

## Check against R

`het-convert-reference.R` runs heterometa 0.5 (R 4.5.1) and writes the formulas out in base R;
`het-convert-reference-build.mjs` makes `het-convert-reference.json`.

| Route | Calls | Largest relative difference |
|---|---|---|
| from Q (0 to 10,000; below, at and above the number of studies) | 422 | 3.0e-13 (H, I², limits) |
| from I² (0% to 99.9%) | 300 | 1.4e-12 |
| from the p-value (1 down to 1e-300) | 360 | 3.0e-13; chi-square quantile 1e-12 |
| p-value of Q, all calls | 1,082 | 2.7e-11 |

2 to 200 studies; 90%, 95% and 99% intervals. The five examples of the paper listed in `?higgins` are included.

Tests: `hub/shared/tests/unit/b1-heterogeneity-convert-r.test.mjs` (6) and `hub/shared/tests/heterogeneity-convert.spec.mjs` (4).

## Where the page differs from R, and why

`higgins()` documents that it does "limited error checks". The page removes the ambiguities:

1. **I² is always percent.** `higgins()` reads a value up to 1 as a proportion and above 1 as percent: `I2 = 0.5` means 50%,
   an I² of 0.5% cannot be entered, `I2 = 1` fails, and in a vector `c(0.5, 50)` the same 0.5 is read as 0.5%. The R code on the page therefore sends an I² of 1% or less as the Q it implies, `Q = (k - 1) / (1 - I2)`.
2. **The confidence level is chosen from a list.** `higgins(conflevel = 0.95)` is read as alpha = 0.95 and returns a 5%
   interval with no message (documented, but easy to miss); the R call shown by the page passes percent.
3. **I² = 100% and p = 0** would need an infinite Q. R returns NA (with warnings about other arguments) or NaN; the page
   refuses and says what to enter instead.
4. **A missing or non-whole number of studies.** R's check for a missing `k` assigns with `>-` and so never fires (the call
   stops later with an unrelated error), and `k = 10.5` is accepted. The page asks for a whole number of at least 2.
5. **Notes the user needs.** A reported I² of 0% only bounds Q (Q at most k - 1; the largest value is used); with 2
   studies and Q of 2 or less the method has no standard error and no interval is given (R: NA); τ² cannot be recovered
   from these values.

Kept as in R: H is not below 1, the limits of H are not below 1, and the standard error switches formula at Q = k.

## Not covered

The print method's rounding. Intervals for I² by other methods (Q-profile and others need the study data; they are on the
page's main analysis and in the τ² interval panel).

## To re-run

    HETEROMETA_SRC=/path/to/heterometa/R Rscript heterogeneity/validate/het-convert-reference.R > out.txt
    node heterogeneity/validate/het-convert-reference-build.mjs out.txt
    node --test hub/shared/tests/unit/b1-heterogeneity-convert-r.test.mjs
