# Albatross and Schweder–Spjøtvoll plots: check against R

The panel "Albatross and Schweder–Spjøtvoll plots" on the p-curve page (`p-curve/p-plots.js`, `p-curve/p-plots-ui.js`)
draws the two p-value plots of the R package **metap**: `albatros()` (Harrison et al. 2017,
[doi:10.1002/jrsm.1239](https://doi.org/10.1002/jrsm.1239)) and `schweder()` (Schweder and Spjøtvoll 1982, with the
lowest-slope line of Benjamini and Hochberg 2000).

## What was compared

`p-plots-reference.R` runs metap 1.14 (CRAN source) in R 4.5.1. A plot has no return value to compare, so the script
replaces the plotting calls inside the two functions and records every number they are given: axis limits, the position
of every point, tick positions and labels, and for each contour the exact knots and the 101 points of the curve R
draws. Each `albatros()` call is then run once more with nothing replaced, to record whether the real function
completes. The result is `p-plots-reference.json` (`node p-plots-reference-build.mjs <R output>`).

| | calls | completed by R | page against R |
|---|---|---|---|
| `albatros()` (3 scales, 3 contour types, limits given and free, p of 0 and 1, n below 2) | 24 | 18 | limits and ticks identical, tick labels the same text, points 9e-16, contour knots 3e-15 |
| `schweder()` (data sets of the package, ties, values outside 0 to 1, fractions 0.1 to 1) | 70 | 56 | plotted values and lowest-slope line identical, least-squares line 1.5e-14 (40 calls) |

Tests: `hub/shared/tests/unit/b3-p-plots-r.test.mjs` (10 tests) and `hub/shared/tests/p-curve-p-plots-panel.spec.mjs`
(6 browser tests; the positions read from the drawing are R's).

## Where the page does not follow R, and why

1. **A p-value of exactly 0 or 1 stops `albatros()`.** Its help says such studies are left out. They are removed from
   the p-values, but the sample sizes are then marked with the unfiltered vector, so the two differ in length and
   `plot()` stops with "'x' and 'y' lengths differ" (5 of 5 reference calls with such a value). The page leaves the
   study out, plots the rest and says that R stops.
2. **R's contours are a spline through 4 to 12 exact points.** The contour is known in closed form, but metap
   computes it at a few p-values (0.4, 0.05, 0.01, 0.001, ...) and joins them with `spline()`. Between p = 0.05 and
   0.4, where most non-significant studies lie, the drawn curve is up to 35% away from the true sample size (for
   sample sizes of 5 or more; up to 3% below p = 0.05). The page computes the contour at each of 200 positions. The
   knots themselves agree with R to 3e-15.
3. **`schweder()` least-squares line.** With `frac`, R takes the value at position floor(frac × k) of the p-values
   sorted downwards and fits the line through (k + 1, 1) to the p-values **strictly above** it, so fewer than frac × k
   values are used, and with ties at the top none: R then stops with "0 (non-NA) cases" (10 reference calls). The
   page fits the same line, reports how many values it used, and when none is left it draws the plot without that line
   and gives the reason.
4. An unknown contour type (for example "rr"): R draws the plot without contours and says nothing; the page names the
   types it has.
5. One p-value: R stops with "n > 1 is not TRUE"; the page asks for at least two.

## Beyond metap

- **Two-sided p-values with a direction**, as in the paper (metap takes one-sided p-values only). The contour uses the
  z-value of the two-sided p. Check: SMD 0.1 at two-sided P = 0.05 gives 1539 participants, the number worked in the
  paper.
- **Contours for a correlation or standardised beta by equation 7 of the paper**, N = (2 − ρ²) Z² / (2ρ²), next to
  metap's Fisher-z form N = Z² / atanh(ρ)² + 3.
- Without sample sizes only the Schweder–Spjøtvoll plot is drawn.

## Not covered

metap's other plot options (`plotpars` colours and symbols; its `ltys` for contours are ignored by metap itself).

## Run it again

```
git clone https://github.com/cran/metap
METAP_SRC=metap/R METAP_DATA=metap/data/dat.metap.rda Rscript p-curve/validate/p-plots-reference.R > out.txt
node p-curve/validate/p-plots-reference-build.mjs out.txt
node --test hub/shared/tests/unit/b3-p-plots-r.test.mjs
```
