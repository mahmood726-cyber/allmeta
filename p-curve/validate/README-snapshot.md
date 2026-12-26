# Snapshot hybrid panel (`puniform::snapshot`, `snapshot_naive`, `req_ni_r`)

The panel "Snapshot hybrid: one original study and its replication" on the p-curve page (`#alm-snapshot`) is for one
original study that was published because it was significant and one replication of it (van Aert & van Assen 2017).
It has its own fields and does not touch the p-curve, p-uniform* or hybrid panels.

Files: `../snapshot.js` (engine `AlmSnapshot`; uses the normal distribution of `../puni-star.js`), `../snapshot-ui.js`
(panel), `snapshot-reference.R` (R script), `snapshot-reference-build.mjs` (makes `snapshot-reference.json` from the R
output), `hub/shared/tests/unit/p-curve-snapshot-r.test.mjs`, `hub/shared/tests/p-curve-snapshot.spec.mjs`.

## What is computed

Inputs are a correlation and sample size, or two groups given as means, standard deviations and sizes, or as a t
value and sizes, for each of the two studies. Effects are Fisher's z or Hedges' g with the variances of puniform's
`escompute()`. A negative original effect mirrors both studies, as in R.

1. **Posterior probabilities** of four true effects (r = 0, 0.1, 0.3, 0.5, or d = 0, 0.2, 0.5, 0.8; equal prior
   probabilities). *Snapshot*: the original study's normal density is truncated at `qnorm(1 - alpha/2) * se`, the
   replication's is not. *Naive*: neither is truncated.
2. **Sample size for a planned replication** (`req_ni_r`): the total sample size at which the posterior probability
   of the true effect exceeds a target (default 0.75) with a given power (default 0.8), once using the original study
   and once for the replication alone. Shown as R computes it and, beside it, exactly (below).

## Check against R

`snapshot-reference.R` runs puniform 0.2.8 (R 4.5.1; the package's R source, which is pure R for these functions):
389 pairs of studies (169 correlation, 110 means, 110 t values; alpha 0.05, 0.01, 0.1) and 231 calls of `req_ni_r`
(33 original studies, five pairs of target probability and power).

| Quantity | Compared | Largest difference |
|---|---|---|
| Effect, variance, z, one-sided p, critical z (`escompute`) | 3,890 values | 5.1e-13 (relative) |
| Posterior probabilities, snapshot and naive | 3,112 values | 3.4e-13 (relative) |
| `req_ni_r`, both columns, as printed | 1,847 cells where R ends | identical |
| Exact power against an independent computation in R | 7,508 values | 7.9e-14 |
| Exact sample size against the same search in R | 760 entries | identical |

## Where R is weak, and what the page does

- **`req_ni_r` can run for ever.** Its bisection never updates either end when the function it searches is exactly 0
  at the starting size 4 (the estimated power there equals the target). One of the 231 calls did this
  (`req_ni_r(n1i.o = 15, n2i.o = 15, tobs.o = 2.85, alpha = 0.05, des.pprob = 0.25, des.pow = 0.5)`; stopped by a
  15 second limit in the reference run). The page reports "no answer" for that cell, says why, and gives the exact
  size.
- **"> 100,000" for a size below 4.** In the replication-alone column R does not check whether the target is already
  reached at the smallest size, so the failed search is printed as "> 100,000" (112 cells in 33 of the 231 calls, all
  with low targets). The page prints R's text, flags it, and gives "4 or fewer".
- **The size is approximate.** R estimates the power on 1,000 quantile points, evaluates each hypothesis on a grid
  built with its own variance (so with two groups the four densities are not taken at the same effect), and stops
  anywhere the estimate equals the target. Of the 668 sizes R gives where an exact size exists, 222 equal the exact
  one, 386 are smaller and 60 larger; at 326 of them the exact power is below the target (by at most 0.0052). The
  largest relative difference is 2.6% for correlations and one step of the group size (5 against 6) for two groups.
  The page shows R's size, the exact size, and the exact power at R's size.
- **Power is not always rising.** When the original study alone already gives the true effect a probability above
  the target, a tiny replication "reaches" it, a larger one can fall below it, and a still larger one reaches it for
  good. R prints "< 4" there. The page prints "4 or fewer", says that the power dips, and gives the size from which it
  stays at or above the target.
- **`snapshot` on a non-significant original.** R applies the truncation even when the original effect is below the
  cut-off (117 of the 389 pairs in the reference are such), without a warning. The page shows the same numbers and
  flags them.

The exact power: the replication effect is normal around the true effect with the variance under that hypothesis; all
four hypotheses are evaluated at the same effect; the set of effects where the posterior probability exceeds the
target is located (grid of 0.005 standard deviations over ±12, every boundary refined by bisection, every local
extremum between grid points checked) and its normal probability summed. The R script does this independently on a
grid of 200,001 points with `uniroot`. The exact size is the smallest total (even for two groups, which are split
equally) whose exact power reaches the target, up to 100,000.

## Limits

One original study and one replication; four fixed true effects with equal prior probabilities, as in the R
functions. One-group designs (`escompute` measures "M", "MT") are not offered because `snapshot` does not offer them.

## Rebuild

```
PUNIFORM_SRC=/path/to/puniform/R Rscript snapshot-reference.R > out.txt     # about 10 minutes; ALMSN_ONLY=COR|MD|MDT splits it
node snapshot-reference-build.mjs out.txt
node --test hub/shared/tests/unit/p-curve-snapshot-r.test.mjs
```

Licence note: puniform is GPL (>= 2); this is an independent implementation of the published formulas, checked
against the package's output. The reference JSON stores numbers printed by R.
