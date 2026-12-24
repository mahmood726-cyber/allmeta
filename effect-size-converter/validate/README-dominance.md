# Effect sizes from raw values: Cliff's delta, Vargha–Delaney A, Cohen's d

The panel "Effect sizes from raw values" on the converter page takes the raw values of two groups and gives

- **Cliff's delta** with its variance (unbiased or consistent estimate) and confidence interval (Student t or normal), as `effsize::cliff.delta`;
- **Vargha–Delaney A**, as `effsize::VD.A`, with the interval that follows from delta, since A = (delta + 1) / 2;
- **Cohen's d**, **Hedges' g** or **Glass's Delta** with interval and variance, as `effsize::cohen.d`;
- the size labels effsize prints (negligible, small, medium, large), the counts of pairs, R code and a CSV download.

Code: `effect-size-converter/dominance.js` (`AlmDominance`). It has its own Student t and normal quantiles and needs no other file.

## Check against R

`dominance-reference.R` runs effsize 0.8.1 (R 4.5.1) on 83 pairs of groups: seeded normal, skewed, Likert-type and very small
samples, groups that do not overlap, groups with no spread, 300 against 250 values. It also computes every quantity from its
definition in base R with the dominance matrix. `dominance-reference-build.mjs` turns the output into `dominance-reference.json`.

| Quantity | Calls | Largest difference |
|---|---|---|
| Cliff's delta, variance, limits against `cliff.delta(..., return.dm = TRUE)` and against the definitions | 664 | 7.9e-14 |
| Vargha–Delaney A against `VD.A` and against the Wilcoxon statistic over n1 n2 | 83 | 0 |
| d, g, Glass's Delta: estimate, limits, variance, SD against `cohen.d` | 490 | 1.4e-14 |
| What the default `cliff.delta(x, y)` prints, reproduced by `cliffDeltaRDefault` | 664 | 7.9e-14 |

Tests: `hub/shared/tests/unit/effect-size-dominance-r.test.mjs` (engine) and `hub/shared/tests/effect-size-dominance.spec.mjs` (browser).

## Where the page differs from R, and why

1. **The default `cliff.delta(x, y)` prints a wrong variance and interval for some data.** In 128 of the 664 calls (16 of the
   83 data sets) effsize's default algorithm ("row partitioning") gives a variance between 27% and 140% of the value of the
   formula it uses, and so another interval. The estimate itself is right. Ties are not needed: for 1, 3, ..., 19 against
   2, 4, ..., 20 the default prints variance 0.0593 where the formula gives 0.0693. The cause is one line of
   `CliffDelta.R`: `partitions[partitions[,1]>n1,2] = n1` sets column 2 where column 1 is meant (the matching line for the
   other group sets column 1). It acts when a value of group 2 lies above every value of group 1. With that index corrected
   the default equals the dominance matrix in all 664 calls. effsize's own `return.dm = TRUE` path does not have the fault.
   The page shows the values of the formula, says when the default call would print something else, quotes those values
   (also in the CSV), and its R code passes `return.dm = TRUE`.
2. **No spread.** When the standard deviation used is 0, `cohen.d` prints NaN or Inf; the page gives delta and A and says why no
   standardised difference is given.
3. **A has no interval in effsize.** The page reports the interval of delta carried over to A and says so.

Kept as in R: with groups that do not overlap, delta is 1 or -1, R shrinks it by 1/(n1 n2) inside the variance and interval
formulas, sets the outer limit to delta and warns that the interval is approximate; the page does the same and shows a note.
Labels use effsize's cut-offs (delta 0.147, 0.33, 0.474; d 0.2, 0.5, 0.8); the label of A is the label of 2A - 1.

## Not covered

Paired designs and the non-central t interval of `cohen.d` (`noncentral = TRUE`), within-subject corrections, the factor
(frequency table) input of `cliff.delta`. The panel is not wired into the converter above it: it starts from raw values, the
converter from summary statistics.

## To re-run

    EFFSIZE_SRC=/path/to/effsize/R Rscript effect-size-converter/validate/dominance-reference.R > out.txt
    node effect-size-converter/validate/dominance-reference-build.mjs out.txt
    node --test hub/shared/tests/unit/effect-size-dominance-r.test.mjs
