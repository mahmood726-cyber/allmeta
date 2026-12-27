# lnM on the effect-size converter: results

Method: Nakagawa et al. 2026, Ecology Letters, doi 10.1111/ele.70428. The authors have R code: `R/SAFE_fun.R` in their repository and `magnitude_effects()` in orchaRd (2.2.1 read). Ours was written from the equations. Plan: PREREG.md.

## What it does
Takes means, SDs and sample sizes (plus r for paired data) for one comparison or up to 500 pasted rows. Gives plug-in lnM (eq 4), delta variance (eq 5, 6) and SAFE estimate and variance (eq 7-13), with seed, share of undefined draws and simulation error. Undefined draws are discarded and drawing continues until 10,000 are valid. After 2,000,000 tries with fewer than 1,000 valid, no value is given.

## Checks against independent calculations
- **Formulas.** Eq 5 and 6 were re-derived and are right to the order used (first-order terms plus the variance of a squared normal). Eq 5 takes var(MSW) as 2 MSW^2/(N-2), which assumes equal variances; the appendix's own A6 would give a different value when the two SDs differ.
- **lnM = 0 is d = 1.41.** Confirmed: s_B^2 estimates (mean difference)^2 / 2, so s_B = s_W means d = sqrt 2.
- **R.** 12 inputs, base R with numerical gradient and numerical integration in place of the bootstrap. Plug-in and delta variance agree to 1e-8; SAFE mean, variance and undefined share agree within simulation error.
- **Paper's simulation.** The 46 cells we share with the authors' stored summary agree: SAFE means within 2.5 joint simulation SEs, mean variances within 1.1%, undefined shares within 1.1 points. The 63.5% at n = 3 and 7 also follows from the noncentral F distribution (63.46%).
- **Worked examples**, from the authors' data. Undefined: 270 of 683 and 177 of 486, as printed.

| | Paper | Ours, mean of valid draws | Ours, eq 12/13 |
|---|---|---|---|
| Nutrition, overall | -0.14 (-0.37, 0.08) | -0.14 (-0.37, 0.08) | -0.43 (-0.68, -0.18) |
| Nutrition, N >= 40 | -0.41 (-0.95, 0.12) | -0.41 (-0.95, 0.12) | -0.63 (-1.21, -0.05) |
| Nutrition, Egger slope | 1.61 (0.79, 2.44) | 1.62 (0.79, 2.44) | 1.37 (0.42, 2.31) |
| Nutrition, adjusted | -0.59 (-0.91, -0.27) | -0.59 (-0.91, -0.27) | -0.80 (-1.16, -0.44) |
| Noise, overall | -0.46 (-0.65, -0.27) | -0.46 (-0.65, -0.27) | -0.92 (-1.22, -0.62) |
| Noise, N >= 40 | -0.76 (-1.06, -0.46) | -0.76 (-1.06, -0.46) | -1.62 (-2.42, -0.83) |
| Noise, Egger slope | 2.60 (1.40, 3.82) | 2.61 (1.39, 3.82) | 3.98 (1.66, 6.31) |
| Noise, adjusted | -0.93 (-1.22, -0.64) | -0.93 (-1.22, -0.64) | -1.56 (-2.07, -1.05) |

Not reproduced: the meta-regressions on recovery and taxon, the |d| models, and the exact 23.5% bias reduction.

## Points in the paper to know about
1. **Two different SAFE estimates.** The paper defines SAFE as bias-corrected (eq 12) and its simulation uses that. Its worked examples match only the plain mean of valid draws, which is also what the authors' functions return. The two give different conclusions for the first example (interval includes 0, or not). The page offers both; the default is the published equation.
2. **A jump at the boundary.** Eq 12 falls to minus infinity as MSB comes down to MSW, then eq 13 jumps back up. With n = 10 per group, d = 0.44 gives -0.95 but d = 0.46 gives -4.2, with nearly the same variance. So the paper's expectation that eq 13 values are smaller than all others does not hold. The page marks such rows.
3. **The simulation's truth depends on sample size.** It uses 0.5 ln(theta^2/2 - 1/n0). MSB - MSW already removes that noise, so the population value is ln(theta / sqrt 2). At n = 5, theta = 0.7 their truth is -1.55 and the population value -0.70. That is why bias "near one log unit" is reported; against the population value the plug-in bias there is about 0.2.
4. **Paired data.** The expected MSB with no difference is sigma^2 (1 - r), not sigma^2, so the subtraction is too large when r > 0 and most near-null paired studies are undefined (95% at n = 10, r = 0.8, no difference).
5. In orchaRd 2.2.1 the unexported helper `.v_lnM` has (n0^2/2)^2 where eq 5 has (n0/2)^2, and multiplies by (n - 1) where eq 6 divides. `magnitude_effects()` does not use it.

## Simulation
`node sim.cjs all` (2 minutes; seeds 1001, 2002, 3003). All settings are in results/.

**One study** (10,000 data sets per cell; simulation error of bias at most 0.01). Bias, coverage of the 95% interval, and mean SAFE variance over the true variance:

| n per group | true d | plug-in undefined | eq 12/13: bias, coverage, ratio | mean of draws: bias, coverage, ratio |
|---|---|---|---|---|
| 10 | 0.2 | 62% | 0.68, 87%, 0.76 | 1.01, 84%, 6.7 |
| 10 | 0.5 | 43% | -0.11, 87%, 0.56 | 0.24, 96%, 3.7 |
| 10 | 1 | 11% | -0.28, 86%, 0.48 | -0.07, 95%, 1.9 |
| 20 | 0.5 | 28% | -0.29, 86%, 0.49 | 0.00, 97%, 2.7 |
| 20 | 1 | 1.6% | -0.13, 92%, 0.66 | -0.12, 97%, 1.5 |
| 50 | 0.5 | 6% | -0.23, 89%, 0.50 | -0.14, 97%, 1.9 |
| 50 | 1 | 0% | -0.01, 96%, 1.35 | -0.06, 96%, 1.1 |

The mean of draws had the lower root mean squared error in 33 of 56 cells with a true difference.

**Pooling 20 studies** (n = 10, 20, 50 per arm; 1,000 meta-analyses). Bias on the SMD scale, coverage. Simulation error of bias is at most 0.004, except 0.006 for plug-in at zero.

| True difference | \|g\| | lnM, eq 12/13 | lnM, mean of draws | lnM plug-in, undefined dropped | signed g, then size |
|---|---|---|---|---|---|
| 0.2 | 0.070, 91% | 0.089, 50% | 0.203, 0% | 0.357, 25% | -0.003, 98% |
| 0.5 | 0.005, 98% | -0.048, 93% | 0.076, 87% | 0.199, 46% | -0.008, 98% |
| 0.8 | -0.012, 97% | -0.010, 91% | 0.053, 92% | 0.126, 71% | -0.014, 97% |
| 1.4 | -0.025, 95% | 0.075, 89% | 0.058, 92% | 0.074, 89% | -0.025, 95% |
| varies, N(0, 0.5^2) | 0.049, 93% | 0.147, 47% | 0.292, 0% | 0.553, 1% | -0.010 |
| varies, N(0.5, 0.5^2) | 0.030, 95% | 0.145, 65% | 0.297, 6% | 0.576, 1% | -0.006 |

In the last two rows lnM is judged against its own target, the geometric mean of the sizes. By rule 1 of the plan, **lnM was better than |g| pooling in no setting.** Pooling signed g first was as accurate or better, apart from a 0.004 difference in bias at 0.8; it gives no interval for the last two rows here.

**No true difference.** lnM is minus infinity, so nothing can be right. What a user would read: 20 studies pool to an SMD equivalent of 0.27 (eq 12/13), 0.37 (mean of draws) or 0.54 (plug-in), with the lower limit above 0.1 in 97%, 100% and 74% of meta-analyses. |g| gives 0.21 (25%). Signed g gives 0.05 (0%). With 100 studies the wrong lnM answer stays (0.26) and its interval gets narrower.

**Egger-type test, no publication bias** (40 studies, n = 5 to 100 per arm). False alarms at the 5% level:

| True difference | 0 | 0.2 | 0.5 | 0.8 | 1.4 | 2 | N(0, 0.5^2) |
|---|---|---|---|---|---|---|---|
| lnM, eq 12/13 | 94% | 85% | 7% | 11% | 14% | 15% | 24% |
| lnM, mean of draws | 100% | 100% | 56% | 21% | 24% | 25% | 54% |
| signed g | 4% | 4% | 5% | 6% | 6% | 6% | 7% |

Small studies give higher lnM even when nothing is hidden. The positive slopes in the paper's examples may partly be this; we did not test how much.

## Limits
- Normal data and equal population SDs were simulated; no selection, no multilevel structure. We did not simulate meta-regression, where the paper argues lnM is most useful.
- The page needs means, SDs and n. It refuses an SD of 0, which the authors keep (1 and 6 rows of their examples).
- Paired rows need r; an assumed r changes the variance.

## Reproduce
`reference.R` through webR with numDeriv; `sim.cjs`; `worked-examples.cjs` and `.R` with the authors' two data files, which are not copied here.

## Tests
Before the feature was added the unit file failed at once ("effect-size-converter/lnm.js is missing") and all 3 browser tests failed. With it, 8 unit and 3 browser tests pass. Seven planted formula errors are each caught by the comparison with R.

## Wording for the paper
"The converter computes lnM (Nakagawa et al. 2026) in the browser, with the delta-method variance and the SAFE bootstrap. Results agree with independent R calculations, and reproduce the main pooled estimates of the paper's two examples when the mean of valid draws is used. In our simulations lnM did not improve on pooling |g| or signed g, gave clearly positive sizes when there was no difference, and made Egger-type tests reject too often."
Do not claim: that R lacks lnM, that lnM corrects the bias of |SMD|, or that it detects publication bias.
