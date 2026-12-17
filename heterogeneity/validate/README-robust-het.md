# Heterogeneity measures less affected by outlying studies

The panel "Heterogeneity measures less affected by outlying studies" on the heterogeneity page gives, for the studies of the
last analysis, the measures of Lin, Chu and Hodges (2017, Biometrics 73:156-166), as R's `altmeta::metahet`:

| Based on | Statistic | τ² | H | I² |
|---|---|---|---|---|
| squared distances from the weighted mean (conventional) | Q | DL | H | I² |
| absolute distances from the weighted mean | Qr | τ²r | Hr | Ir² |
| absolute distances from the weighted median | Qm | τ²m | Hm | Im² |

Each value has a percentile bootstrap interval (resampling studies), and Q, Qr and Qm have a p-value under one common effect
(simulation), with Q also against chi-square. R code and a CSV download are offered. The frozen cards of the page are not
changed. Code: `heterogeneity/robust-het-panel.js` (`AlmRobustHet`); it uses the root finder of `tau2-ci-panel.js` only to
reproduce what R prints.

## Check against R

`robust-het-reference.R` runs altmeta 4.4 (R 4.5.1) on 56 data sets (altmeta's and metafor's examples, seeded sets with and
without an outlier, 2 to 109 studies, the same data in other units) and solves the same equations to full precision in base
R. `robust-het-reference-build.mjs` writes `robust-het-reference.json`.

| Quantity | Compared with | Cases | Largest difference |
|---|---|---|---|
| The 12 measures, weighted mean and median | full-precision solution in R | 55 sets | 7.6e-14 (relative) |
| `measuresR` (what `metahet.base` prints, step by step) | altmeta | 55 sets | 7.6e-14 |
| Chi-square p-value of Q | `pchisq(lower.tail = FALSE)` | 55 sets | 1e-12 (relative, also in the far tail) |
| Simulated p-values of Q, Qr, Qm | 20,000 simulations in R | 24 sets, 72 values | within simulation error (largest z about 2) |
| Intervals, 6 studies or fewer | R enumeration of all k^k resamples, 90/95/99% | 21 sets, 1,512 limits | 5.8e-15 |
| Intervals, more than 6 studies | band of a 20,000-resample bootstrap in R | 6 sets, 144 limits | all inside |
| `metahet(seed 1234, n.resam = 1000)` itself | page | 3 sets | consistent within R's simulation error |

(The 56th set has identical estimates: Q is rounding noise in both programs and is only checked to be 0.)

Tests: `hub/shared/tests/unit/b1-heterogeneity-robust-r.test.mjs` (12) and `hub/shared/tests/heterogeneity-robust.spec.mjs` (5).

## Where the page differs from R, and why

1. **R's median-based and τ² values are approximate, and wrong for effects in small units.** `metahet.base` finds the
   weighted median as the root of a smoothed equation (logistic with scale 0.0001 in the unit of the effect) with
   `uniroot()` at its default tolerance (0.00012, absolute), and finds τ²r and τ²m with the same tolerance, whatever the size
   of τ². On log ratios and standardised differences that costs the third or fourth digit (dat.hipfrac: τ²m 0.4% high). For
   the BCG risk differences R prints τ²r 17% too large and τ²m 2.9 times the solution; with data in thousandths it prints
   τ²m = 0 for plainly heterogeneous data and moves Qm by several percent. The page takes the weighted median itself (the
   limit of R's equation as the smoothing goes to 0; the midpoint when the weights balance over a gap between two studies)
   and solves both equations to full precision, so results do not depend on the unit. When R's printed value differs by
   more than 1 in 1,000 the page says so and quotes it; the CSV always carries R's value.
2. **The search bound for τ²m can lie below the solution**; R then prints 0. Example: estimates 0 and 0.88 with variances
   0.17 and 0.2: solution 0.0957, bound 0.0860, R prints 0. Seen in about 1.5% of random sets of 2 to 6 studies.
3. **pi is written 3.14159 in R** (Hr, Ir², Hm, Im² and both τ² equations): relative effect 8e-7.
4. **Simulation size.** R uses 1,000 resamples for p-values and intervals unless told otherwise, so its smallest p-value is
   0.001 and its limits move from run to run. The page uses 100,000 simulations for p-values and states the simulation
   error; for intervals it evaluates every one of the k^k resamples when there are at most 6 studies (no simulation error)
   and 10,000 seeded resamples otherwise. The seed is shown and can be changed.
5. **Chi-square p-value of Q**: R computes `1 - pchisq()`, which prints 0 beyond about 1e-16; the page gives the tail.

Kept as in R: H, I² and their robust versions are not truncated (I² can be negative, and is -Inf in a resample made of one
study only); the interval level is 95% in R, the page also offers 90% and 99%.

## Not covered

`metahet.hybrid` (the family of Q-gamma tests and their hybrid, by simulation only). Intervals other than the percentile
bootstrap.

## To re-run

    for p in 1 2 3 4; do ALTMETA_SRC=/path/to/altmeta ALMRH_PART=$p Rscript heterogeneity/validate/robust-het-reference.R > out$p.txt; done
    node heterogeneity/validate/robust-het-reference-build.mjs out1.txt out2.txt out3.txt out4.txt
    node --test hub/shared/tests/unit/b1-heterogeneity-robust-r.test.mjs
