# Sunset (power-enhanced) funnel plot: check against R

The panel "Power of the studies: sunset funnel plot" on the funnel-plot page (`funnel-plot/sunset.js`) is the page's
version of `viz_sunset()` of the R package **metaviz** (Kossmeier, Tran and Voracek 2020): a funnel plot whose
background shows the power of a study, at its standard error, to detect an assumed true effect with a two-sided test,
and under it the power-based summaries: median power, the true effects that would give a median power of 33% and 66%
(d33, d66), the expected (E) and observed (O) number of significant studies, the test of excess significance and the
R-Index.

## What was compared

`sunset-reference.R` sources `viz_sunset.R` from the CRAN source of metaviz 0.4.0 (R 4.5.1, ggplot2 4.0.3, metafor
4.8-0), calls it 131 times (the four data sets shipped with metaviz, five from metafor, constructed ones; default,
true effect given, alpha 0.01, DL and REML pooling, precision axis, wrong input) and reads from the plot object what
it shows: the caption, the nine power bands, the significance contours and the axis limits. Each plot is also drawn.
Next to that the script computes the same quantities at full precision ("own"), and for random-effects pooling again
at a pooled estimate with τ² iterated to convergence ("own.tight"). Result: `sunset-reference.json`
(`node sunset-reference-build.mjs <R output>`).

| | calls | page against R |
|---|---|---|
| Power per study, median power, E, O, chi-square, p-values, R-Index (common effect or true effect given) | 87 | 1e-12 |
| The same with DL or REML pooling, against R at a converged τ² | 40 | 1e-8 |
| d33 and d66 against R solved to full precision | 127 | 1e-13 |
| Standard error at which power is 10 ... 90% | 127 | 1e-8 |
| Axis limits and significance contours of the plot | 60+ | 1e-14 |
| metaviz's nine bands (nearest of 1,000 grid points), reproduced by `bandsGrid()` | 87 | identical |
| Caption text, reproduced by `caption()` | 87 | same text in 80+, the rest differ only in d33 / d66 (below) |

Tests: `hub/shared/tests/unit/b3-sunset-funnel-r.test.mjs` (8) and `hub/shared/tests/funnel-plot-sunset.spec.mjs` (5
browser tests). Band colours are RColorBrewer's RdYlGn, taken from R.

## Where the page does not follow R, and why

1. **d33 and d66 depend on the unit of measurement in metaviz.** It solves with a tolerance of 0.001 on the effect
   and rounds to two decimals, and prints "> 10" above 10. Data with standard errors around 0.002 print
   "d33 = 0, d66 = 0.01"; mean differences with standard errors around 50 print "> 10" for both. With ordinary units
   the tolerance still moves the second decimal in some calls (two studies: 0.2 printed, 0.19 is right). The page
   solves to full precision and shows four significant digits.
2. **The test of excess significance is two-sided in metaviz.** Its p-value is `1 - pchisq(c2, 1)`, which is also
   small when fewer studies are significant than expected. Example in the reference: dat.raudenbush1985 with a true
   effect of 0.3 has 3 significant studies against 8.08 expected and metaviz prints p = 0.018. The page shows that
   value, labelled as two-sided, and next to it the one-sided p-value for an excess (0.99 here), and says in a note
   which way the difference goes.
3. **Every study with power 1.** Then E equals the number of studies and the chi-square divides by zero. metaviz
   prints "p[TES]NANA" when all studies are significant, and "p < 0.001" when some are not (10 of 15 significant,
   15 expected: an infinite chi-square shown as an excess). The page says that the test is not defined.
4. **alpha of 0.33 or more with a transformed x axis**: metaviz stops with "non-numeric argument to mathematical
   function" because it transforms the text "n.a.". The page has no transformed axis; d33 is "not defined" there.
5. **Power bands**: metaviz takes the nearest of 1,000 grid points (up to 0.1% of the axis off); the page solves for
   the standard error. Not visible in a plot, but the page also lists these standard errors in a table.
6. **Random-effects pooling**: metaviz calls `rma.uni()` with default settings, whose REML iteration stops early in
   some data (pooled estimate 7e-4 off in one reference set); the page's estimate is the converged one.

Kept as in metaviz: the assumed true effect defaults to the common-effect estimate (the page adds a caution that this
is optimistic under selective publication); the dark significance wedges stay at p = 0.05 and 0.01 whatever
significance level is chosen; a study counts as significant when its two-sided p-value is at most alpha.

## Not covered

The precision (1/SE) axis, the continuous colour scale and the classic funnel contours of `viz_sunset()` (display
options; the numbers are the same), and metaviz's other plots (rainforest and thick forest plots).

## Run it again

```
git clone https://github.com/cran/metaviz
METAVIZ_SRC=metaviz Rscript funnel-plot/validate/sunset-reference.R > out.txt     # about 4 minutes
node funnel-plot/validate/sunset-reference-build.mjs out.txt
node --test hub/shared/tests/unit/b3-sunset-funnel-r.test.mjs
```
