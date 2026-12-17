# Recover the 2×2 table panel (metafor `conv.2x2`, estimraw `estim_raw`)

The panel "Recover the 2×2 table from a reported result" on the effect-size-converter page (`#alm-recover2x2`) works
the four cell counts back from what a paper reports. It is separate from the converter above and keeps its inputs out
of the page's autosave.

Files: `../recover-2x2.js` (engine `AlmRecover2x2` and the panel), `recover-2x2-reference.R`,
`recover-2x2-reference-build.mjs`, `recover-2x2-reference.json`,
`hub/shared/tests/unit/b8-recover-2x2-r.test.mjs`, `hub/shared/tests/effect-size-converter-recover-2x2.spec.mjs`.

## What is computed

1. **Known margins and one statistic** (`metafor::conv.2x2`). From the total, the row total a + b, the column total
   a + c and the odds ratio (Bonett 2007), the phi coefficient, the chi-square statistic (with or without Yates's
   correction, with its direction) or the p-value of that test. The count a is rounded to a whole number as R does;
   a statistic that the margins cannot hold gives no table (R: `NA` with a warning).
2. **Estimate, 95% interval and group sizes** (`estimraw::estim_raw`, Di Pietrantonj 2006), for a risk ratio, odds
   ratio or risk difference. As in R, the counts are solved for the 1,000 combinations of unrounded values that would
   print as the reported estimate and limits. Without the number of events the panel shows the point solution and the
   smallest and largest value of each cell (two solutions for odds ratios and risk differences, the two roots of a
   quadratic); with it, every distinct table of the grid whose events add up.

Added by the page, and said on screen:

- every recovered table is put back through the formulas and compared with what was entered, at the reported number of
  decimals ("fits what was reported: yes / no");
- **all tables that fit**: every whole-number table with the given margins or group sizes whose statistic, or estimate
  and interval, print as the reported values, by direct enumeration (up to 4 million candidates). This shows whether
  the reconstruction is unique;
- the p-value route (R needs `qchisq()` first), and an odds ratio of exactly 1.

## How it was checked against R

`recover-2x2-reference.R` (metafor 4.8-0, estimraw 1.0.0 sourced from CRAN, base R):

- **conv.2x2**: 74 known tables (the examples of `?conv.2x2`, edge cases, 60 random tables with 12 to 20,000
  observations), each statistic unrounded and rounded to 2 decimals, plus 13 edge calls: 673 calls. The page gives the
  same four counts in all 667 calls where R gives counts, no table in the 1 call where R gives `NA`, and the table of
  independence in the 5 calls where R gives `NaN`.
- **estim_raw**: the 4 worked examples of `?estim_raw` and 642 calls from random tables (three measures, 1 to 3
  decimals, with and without the number of events): 646 calls. Point values, minima, maxima (including R's `NA`),
  the listed tables and their order are the same in every call.
- **Tables that fit**: equal to an independent enumeration in base R in all 646 calls. Statistics recomputed from a
  table (odds ratio, phi, chi-square with and without Yates, p-values) equal R's `chisq.test` within 1e-9.

## Where the R functions fall short (pinned in the unit test)

- `conv.2x2(ori = 1, ...)` returns `NaN`: its formula divides 0 by 0 at an odds ratio of exactly 1. The page evaluates
  the same formula in a form without that division (and without cancellation near 1).
- An odds ratio rounded to 2 decimals does not always give the table back (4 of 71 tables here), and in 6 of 71
  several tables print as the same odds ratio. `conv.2x2` returns one table without saying so; the page lists them.
- `estim_raw` with the number of events known (323 calls, the reported values computed from a known table): the true
  table is among its solutions in 276 calls; in 28 it prints "No raw data satisfying the provided estimates" although
  fitting tables exist; in 42 it lists a table whose estimate or interval does not print as reported; in 51 it misses
  a table that does. The enumeration contains the true table in all 646 calls and is unique in 281 of the 323.
- Without the number of events, `estim_raw` prints `NA` ranges whenever one rounding combination has no real root
  (736 cells here); the page also gives the range over the combinations that have one.

## Limits

Both methods assume the usual large-sample formulas without continuity correction (log odds ratio and log risk ratio
with Woolf-type variances, Wald interval for the risk difference) and a 95% interval. A paper that used another
interval (exact, score, adjusted) will not be reproduced, and the page then reports that no table fits. estimraw is
licensed GPL-2 and metafor GPL (>= 2); the engine is a new implementation checked against them.
