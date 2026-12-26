# Power of a meta-analysis panel: check against the R package metapower

The panel `#alm-metapower` on the power page (`metapower.js`, `metapower-ui.js`) gives, for a planned meta-analysis
of k studies of equal size, the power of

| Test | R function | Method |
| --- | --- | --- |
| Pooled effect, common-effect and random-effects | `mpower()` | Hedges and Pigott (2001); Jackson and Turner (2017) |
| Homogeneity (Q) | `homogen_power()` | Hedges and Pigott (2001); Pigott (2012) |
| Subgroups reported inside every study | `subgroup_power()` | Hedges and Pigott (2004) |
| Categorical moderator between studies | `mod_power()` | Hedges and Pigott (2004) |

for standardised mean differences, correlations (on Fisher's z) and odds ratios (from a 2×2 table).

Every number is shown twice: **as metapower returns it**, and **without metapower's rounding** of intermediate
values (the variance of d to 5 decimals, Fisher's z to 2 decimals in `mpower`, the log odds ratio and its variance to
3 decimals). The rounding moves the power by up to 0.005 in the reference grid.

## What is compared

`metapower-reference.R` (R 4.5.1, metapower 0.2.2 from the CRAN source) makes 2,572 calls: 1,356 to `mpower`, 680 to
`homogen_power`, 268 each to `subgroup_power` and `mod_power`. It also evaluates the Jackson-Turner distribution
function at 288 points by a second quadrature that does not use metapower, and runs eight seeded simulations of
400,000 meta-analyses each. `metapower-reference-build.mjs` writes `metapower-reference.json`.
`hub/shared/tests/unit/powerma-metapower-r.test.mjs` compares the page with all of it;
`hub/shared/tests/powerma-metapower.spec.mjs` checks what a user sees.

## Result

| Comparison | Calls | Largest difference |
| --- | --- | --- |
| `mpower`, common-effect power | 1,356 | 9.4e-15 |
| `mpower`, random-effects power | 1,356 | 6.2e-10 |
| `homogen_power`, five common-effect lines | 680 | 2.7e-14 |
| `homogen_power`, random-effects line, where R returns a number | 455 | 4.7e-14 |
| `subgroup_power` and `mod_power`, both models | 533 | 6.6e-13 |
| Variance and effect on the analysis scale (R's rounding reproduced) | all | equal |
| Jackson-Turner distribution function, page vs metapower `CDF()`, up to 3,000 studies | 216 points | 2.6e-13 |
| The same, page vs second quadrature in R, up to 100,000 studies | 251 points | 1.6e-11 |

## Where R goes wrong and the page does not

- **Random-effects power of the homogeneity test.** With equal within-study variances v, Q is exactly
  (1 + τ²/v) times a chi-square with k − 1 degrees of freedom, so the power is P(chi-square > c (1 − I²)).
  metapower uses a gamma approximation in which scale and shape are interchanged. Its value is off the exact one by
  more than 0.05 in 173 of the 455 calls where it returns a number, and by up to 0.465. Simulation settles it: for
  k = 5 and I² = 0.75, 400,000 simulated meta-analyses give 0.6677, the exact formula 0.6677, metapower 0.996. The
  page shows both values and says which is exact.
- **The same line is missing for precise studies.** metapower rounds the variance to 2 decimals before taking its
  reciprocal. For variances below 0.005 (for example d with 1,000 participants per study, or correlations with more
  than about 200) that is 1/0, and R returns `NaN`: 225 of the 680 calls. The page gives the exact value.
- **Three participants per subgroup with correlations.** The variance 1/(n − 3) is infinite; `subgroup_power`
  returns the significance level as the "power" without a message. The page refuses.
- **Very many studies.** With 10,000 or more studies the `integrate()` call to infinity inside `CDF()` misses the
  integrand: wrong at 32 of 71 points (random-effects power printed as 1 where it is 0.05) and an error at one. Up to
  3,000 studies it is right to 2.6e-13. This matters little in practice and is noted for completeness.

## Where the page copies R and R is not calibrated

- **Common-effect lines of the homogeneity test** ("true between-study SD = 1 to 5 standard errors"). metapower
  evaluates the non-central chi-square with a noncentrality of SD² (1, 4, 9, 16, 25) whatever the number of studies,
  so the lines fall as studies are added (SD = 3: 0.66 with 5 studies, 0.30 with 30, 0.16 with 100). The page shows
  these values as R returns them, in both columns: 2,680 of the 3,400 pinned values (every call with more than two
  studies) are in this regime. When the true effects differ with variance SD² v, the noncentrality is (k − 1) SD²
  (Hedges and Pigott 2001, λ = Σ w (θᵢ − θ̄)²); if the true effects are drawn from a normal distribution, Q is
  (1 + SD²) times a chi-square with k − 1 degrees of freedom. For 30 studies and SD = 1 that is 0.887 and 0.849
  (seeded simulations of 200,000 meta-analyses: `hub/shared/tests/unit/relpkg-power-fix-homogen-fixed.test.mjs`);
  metapower gives 0.067. The page states both calibrated values in a note under the table (`calibrated` in the
  engine's result). With two studies the lines are right for fixed true effects; for true effects drawn from a
  normal distribution they are too high (SD = 2: 0.516 shown, 0.381 calibrated), and the page says so in a note.

Two calls are refused by both R and the page (a sample size that is not a multiple of the number of groups; a number
of studies that is not a multiple of the number of moderator levels).

## Assumptions (the package's, kept)

All studies have the same size; τ² follows from I² as I² v / (1 − I²); effect sizes are entered as sizes (0 or above).
"Subgroups" are reported inside every study (each rests on n / groups participants); "moderator" levels split the k
studies equally.

## Licence note

metapower is GPL-2. The page code is written from the published formulas and the package's documented behaviour;
its rounding steps are reproduced so that the numbers match.

## Re-running

```
METAPOWER_SRC=<R directory of the metapower source> Rscript powerma/validate/metapower-reference.R > out.txt
node powerma/validate/metapower-reference-build.mjs out.txt
node --test hub/shared/tests/unit/powerma-metapower-r.test.mjs
```
