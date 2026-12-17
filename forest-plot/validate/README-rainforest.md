# Rainforest and thick forest plots: check against R

The panel "Rainforest and thick forest plots" on the forest-plot page (`forest-plot/rainforest.js`) is the page's
version of `viz_rainforest()` and `viz_thickforest()` of the R package **metaviz** (Schild and Voracek 2015;
Kossmeier, Tran and Voracek 2020). Both are forest plots that give visual weight to the precise studies instead of
the wide intervals:

- **rainforest plot**: each study is a raindrop, the log-likelihood of the true effect within the study's confidence
  interval. At a value `s` the drop has half-height `H * (1 - ((s - estimate) / (z * SE))^2)`, with
  `H = 0.45 * weight / largest weight` (at least 0.05). It is shaded darker where it is higher.
- **thick forest plot**: each study is a bar over its confidence interval with half-height
  `weight / (4 * largest weight)`.

The five displays of metaviz are offered: studies with summary, studies only, summaries only, cumulative summary and
leave-one-out summary; with or without subgroups; with the common-effect summary (metaviz default) or one of eight
random-effects estimators of metafor; any confidence level; six colours; axis labels and interval column as ratios
(`x_trans_function = exp`). The panel reads the studies from the page's data box and changes nothing above it.

## What was compared

`rainforest-reference.R` sources the four files of the CRAN source of metaviz 0.4.0 that make these plots (R 4.5.1,
ggplot2 4.0.3, metafor 4.8-0, dplyr), calls `viz_rainforest()` and `viz_thickforest()` 1,608 times on 16 data sets
(the four shipped with metaviz, three from metafor, nine constructed: one study, two studies, equal standard errors,
units a million times smaller and larger, standard errors from 0.001 to 10, intervals far from zero, a subgroup with
a single study) and reads from each plot object what the plot shows: row positions, intervals, relative weights,
ticks, bars, every point of every raindrop polygon with its shading colour, summary diamonds, axis limits, axis
breaks and labels, and the text of the interval column. Each plot is also built completely (`ggplot_gtable`), so a
call that R cannot draw is recorded as stopped. gridExtra and ggpubr, which only place the finished panels side by
side, are replaced by two stubs so that the interval column can be read. Next to that the script fits the same
summaries with metafor iterated to convergence ("tight"). Result: `rainforest-reference.json`
(`node rainforest-reference-build.mjs <R output files>`; the run takes about 45 minutes in parts, `RF_ONLY=<set>`).
The builder leaves out what repeats (a thick forest call has the same rows as its rainforest call, and so on; the
rules are at the top of the builder and in the file's note), which brings 12 MB of R output down to 2.7 MB. For the
four sets with more than 20 studies a smaller grid of calls is run.

| | calls | page against R |
|---|---|---|
| Rows, intervals, relative weights, ticks, bars, diamonds, axis limits (common effect) | 454 | 1e-13 of the plot range |
| Row labels and positions, axis breaks and labels, interval column text (common effect) | 454 | same text |
| Raindrop polygons as metaviz builds them, reproduced by `dropsR()`: number of points and segments, extent, sums, colours | 208 calls, 3,520 drops | 1e-12, same colours |
| Every polygon point and every segment colour | 3 calls, 7,528 points | 1e-15, same colours |
| Random-effects summaries, cumulative and leave-one-out rows, against converged metafor | 1,106 | 1e-9 |
| The same rows as metaviz plots them (metafor at its default stopping rule), data in ordinary units | 884 | within 5e-4 of the plot range |

Tests: `hub/shared/tests/unit/b1-rainforest-r.test.mjs` (11) and `hub/shared/tests/forest-plot-rainforest.spec.mjs`
(7 browser tests). Colours are RColorBrewer's palettes as R prints them; the shading follows ggplot2's gradient
(interpolation in CIE Lab, as the farver package does it), so the hex colours are R's.

## Where the page does not follow R, and why

1. **The raindrop stops short of the confidence limits in metaviz.** It evaluates the likelihood on a grid and keeps
   the grid points inside the interval, so the polygon ends up to one grid step before each limit: up to
   0.9% of the half-width at the default `detail_level`, 2.1% at 0.1. In 238 of the 3,520 drops
   checked the polygon also no longer holds its highest grid point, because the first point of every shading segment
   is replaced by the last point of the segment before it. The page draws the curve itself, from limit to limit and
   through the peak. `dropsR()` gives metaviz's polygons for anyone who needs them.
2. **The no-effect line can be off the plot.** metaviz takes the axis from the intervals of the rows, plus 5%; when
   they are all far from zero the dashed line at 0 is not drawn and nothing says so. The page keeps R's axis by
   default, says in a note that the line lies outside, and extends the axis to it when the box is ticked.
3. **Random-effects plots follow metafor's default stopping rule**, because metaviz calls `rma.uni()` without
   control settings:
   - data in small units (log risk ratios of the BCG trials times 1e-6) with `method = "PM"`: the summary interval
     has a half-width of 0.0051 where 3.5e-7 is right (14,000 times too wide), and in the cumulative display the
     axis runs from -0.005 to 0.005 for rows that all lie within 3e-6;
   - the same data times 1e6 with `method = "REML"` (and "ML", "EB" in the cumulative display): `rma.uni()` stops
     with "Fisher scoring algorithm did not converge" and no plot is made (18 calls); the page draws the plot, equal
     to the plot of the unscaled data;
   - standard errors from 0.001 to 10 with `method = "EB"`: metafor warns that results may be unstable and returns a
     summary standard error of 0.0020 where the converged value is 0.0100;
   - ordinary data: differences up to 5e-4 of the plot range (REML, leave-one-out rows of the exercise
     rehabilitation data).
   The page's summaries come from `shared/ma-core.js`, are converged, and do not depend on the unit. For the two
   rescaled sets even metafor with tight settings is not converged (its tolerances are absolute), so there the page is
   compared with the converged fit of the unscaled data, rescaled.
4. **Leave-one-out with a subgroup of one study**: R stops with metafor's "Processing terminated since k = 0." (30 calls: one study in all, or one study in a subgroup). The
   page says that every subgroup needs at least two studies and names the subgroup.
5. **An `rma` object with a categorical moderator**, the documented way to get subgroups, stops in R 4.3 and later
   with "'length = 76' in coercion to 'logical(1)'" (`all(x$X == 1 || x$X == 0)`). The R code the page writes passes
   the subgroups with `group =`, which works.
6. **`x_breaks` is an argument of both functions and is not passed on** (both wrappers call `viz_forest(...,
   x_breaks = NULL)`). The page has no such option; with R, call `viz_forest(variant = "rain", x_breaks = ...)`.

Kept as in metaviz: relative weights are taken over all rows shown, also across subgroups, with each subgroup's own
heterogeneity variance; the summary interval is the normal one (no Hartung-Knapp); cumulative and leave-one-out rows
are weighted by their own precision; the interval column is rounded to two decimals; subgroups are in alphabetical
order (R's order of the levels of `factor()`, which for labels in mixed case depends on the locale).

## Not covered

Extra columns left of the plot (`study_table`, `summary_table`, `table_layout`), per-study colours of the thick
forest plot, `text_size`, `x_limit` and `x_breaks`, and the classic variant of `viz_forest()` (the page's main plot
is a classic forest plot already).

## Licence note

metaviz is GPL-2. `dropR()`, the row layout and the interval text reproduce what its code does, re-written in
JavaScript from reading the source; the reference file stores numbers that R computed. As for the other ports in
this series, whether that is compatible with this repository's licence is for the maintainer to decide.
