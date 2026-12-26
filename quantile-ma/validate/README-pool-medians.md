# Pooling medians: check against R

Panel "Pooling medians" on the quantile meta-analysis page (`quantile-ma/pool-medians.js`). For studies that report
the median of an outcome it gives:

| Method | What it does | R function (metamedian 1.2.2) |
|---|---|---|
| Median of medians | median of the study medians, or of the differences of medians between two groups | `metamedian(median_method = "mm")`, `pool.med(yi)` |
| Weighted median of medians | the same, weighted by sample size | `metamedian(median_method = "wm")`, `pool.med(yi, wi)` |
| Confidence distributions | pooled median from medians with quartiles, a variance, a confidence interval, or a mean and SD; fixed or random effects; jackknife variance and t interval | `metamedian(median_method = "cd")`, `cd()` |
| Survival medians | standard errors from the confidence intervals of median survival times; median of one group, difference or ratio; inverse-variance pooling | `metamedian_survival()` with `metafor::rma.uni` |

The data box takes a heading line with metamedian's column names (`med.g1`, `n.g1`, `q1.g1`, ...; ".g1" may be left
out). Use unquoted fields separated by commas, tabs or semicolons, with decimal points. Quoted CSV fields are not
supported; for study labels containing commas (including `Smith 2019,2020`), use tabs or semicolons as the separator.
Decimal-comma validation applies only to numeric columns. Study labels beginning
with `#` are preserved in delimited rows. Only `#` lines without commas, tabs or semicolons are comments.
SD and median variance may be zero; negative values are refused. The median-of-medians methods do not use
these fields. Confidence-distribution pooling still requires a strictly positive computed variance for each study.

CSV exports label normal-approximation, confidence-distribution and survival interval coverage as nominal,
and include the analysis notes, including warnings when too few studies prevent the stated coverage.

## How it was checked

`pool-medians-reference.R` runs metamedian 1.2.2 (CRAN source; `wtd.quantile` from the Hmisc 5.3-2 source) in R 4.5.1
on the data sets shipped with the package (dat.age, dat.asat, dat.ck, dat.phq9, dat.lung) and on constructed sets:
1 to 57 studies, ties, all values equal, one dominant weight, weights that are not whole numbers, tiny and huge units,
every form of study summary the confidence-distribution method takes, confidence intervals whose upper limit was not
reached. `pool-medians-reference-build.mjs` turns the output into `pool-medians-reference.json` and writes the panel's
example data (rows of the package data) into `pool-medians.js`. The run takes about two minutes.

    METAMEDIAN_SRC=/path/to/metamedian HMISC_SRC=/path/to/Hmisc Rscript pool-medians-reference.R > out.txt
    node pool-medians-reference-build.mjs out.txt

Tests: `hub/shared/tests/unit/b8-pool-medians-r.test.mjs` (10 tests),
`hub/shared/tests/unit/b8-pool-medians-range.test.mjs` (2 tests),
`hub/shared/tests/unit/b8-pool-medians-review1141.test.mjs` (47 regression tests), and
`hub/shared/tests/quantile-ma-pool-medians.spec.mjs` (6 browser tests).

## Result

| What | R calls | Largest relative difference |
|---|---|---|
| `pool.med`, unweighted and weighted, both intervals, three levels | 336 (298 results, 38 refusals) | 6e-15; the 38 refusals carry R's message |
| `metamedian()` on the package data, mm and wm | 8 | 6e-15 |
| `cd`, RE and FE, three levels | 102 (84 results) | 6e-14 (study values, estimate, jackknife variance, interval, tau²) |
| `metamedian_survival`, four estimands, REML / DL / EE | 24 | study values 2e-15; pooled estimate and SE 3e-12; tau² 1e-7 |

## Where the page differs from the package, on purpose

1. **"Exact" interval of the median of medians** (`pool.med(yi, norm.approx = FALSE)`). The sign-test interval with
   continuous-distribution benchmark coverage 1 − 2 P(Bin(k, ½) ≤ T) runs from the (T+1)-th smallest to the
   (T+1)-th largest study value. The package takes `yi.sorted[n - ind]` as the upper limit, which is the
   (T+2)-th largest, one order-statistic position lower. Under independent sampling from a common continuous distribution,
   its coverage differs from the function's `cov.level`. With 9 studies and 95% asked: reported 96.1%, benchmark
   89.1%. In 45 of the 65 reference calls with a solution the binomial benchmark is below the coverage asked for;
   the largest gap is 15.6 percentage points (5 studies: 93.75% reported, 78.1% benchmark). These are benchmarks,
   not actual coverage for tied or discrete populations. For six values all equal to 3.5, both displayed intervals
   are [3.5, 3.5]; for a population concentrated at 3.5 both procedures cover 100%, despite their continuous
   benchmarks of 96.88% and 87.50%. The page and CSV qualify both percentages with this assumption.
2. **"Exact" interval of the weighted median.** R takes weighted quantiles at the positions of the unweighted sign
   test and reports the unweighted coverage. There is no exact interval for a weighted median; the page shows R's
   numbers and says that the coverage is not known.
3. **Studies that lack what a method needs.** For the weighted median, Hmisc's `wtd.quantile` drops a study with a
   missing value without a message; the unweighted median stops with "missing values and NaN's not allowed". The
   page refuses with the row and the reason.
4. **One study in the confidence-distribution method.** R returns NaN with the warning "NaNs produced"; the page
   says that the jackknife needs at least two studies.
5. **Invalid confidence-distribution summaries.** The page refuses reversed confidence limits, quartiles that
   violate `q1 <= median <= q3`, and tail probabilities outside (0, 1) or summing to 1 or more, before computing variance.

The committed reference cases agree with R within the tolerances above. Extreme finite inputs can overflow the
browser's confidence-distribution calculation, survival pooling, the subtraction of two group medians, or the total
sample-size weight for weighted medians. Non-finite survival fit statistics or pooled confidence limits are refused
before results are displayed or CSV download is enabled, with a message to rescale the input units.

## Same numbers as the package, with a note (confidence distributions)

The page keeps metamedian's values in two cases where the package gives no message, and says so under the result:

1. **Quartile ranks ending in .5.** For a study with a median and both quartiles, `cd()` uses the ranks
   `round(n/4)` and `round(3n/4)`. R's `round()` rounds a half to the even number, so for n = 4m + 2 the two ranks
   move in opposite directions: n = 10 uses ranks 2 and 8, n = 14 uses ranks 4 and 10. The standard error is then
   IQR/√n times 5/6 (n = 10) or 7/6 (n = 14); for quartiles 2 and 5 it is 0.7906 at n = 10, 0.8660 at n = 12,
   0.9354 at n = 14 and 0.7500 at n = 16. With halves rounded up it would be IQR/√n for every n = 4m + 2. The note
   names the studies, gives both standard errors and the pooled median with halves rounded up.
2. **Mean and SD given as well as median and quartiles.** `get.scenario.cd()` tests "mean and SD" before "median
   and quartiles", so such a study is pooled by its mean. The note names the studies.

Test: `hub/shared/tests/unit/rbug-med-pool-medians-cd-notes.test.mjs`.

## Not covered

The quantile-estimation method (`median_method = "qe"`, `qe()`), which fits distributions to each study's summary
values (the same estimators as the median-to-mean page), `metamean()`, and `describe_studies()`.
