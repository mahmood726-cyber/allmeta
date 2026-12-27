# Harmonic mean p-value on the p-curve page: results

Plan: `PREREG.md` (committed before the simulation). Code: `p-curve/hmp.js`, `p-curve/hmp-ui.js`.

## What it does
Combines 2 to 1000 p-values, with optional weights, by their harmonic mean (Wilson 2019, eq. 8). It gives three p-values:

- **Exact if independent.** Our own calculation of the exact null distribution, for any weights.
- **Landau.** Wilson's eq. 4, the large-number approximation in the R package `harmonicmeanp` 3.0.1.
- **Valid under any dependence.** Harmonic mean times a_K (Vovk and Wang, Proposition 9).

Cauchy combination (Liu and Xie), Bonferroni and Fisher are shown beside them. This is mostly parity with R.
The exact row is the addition; `harmonicmeanp` 3.0.1 has no such function (we read its source). We did not search other packages for one.

## Accuracy
| Check | Result |
|---|---|
| Exact, k = 2 and 3, and unequal weights at k = 3, against closed form and nested integration in R | relative difference below 1e-12 |
| Exact, k = 4, 5, 10, 20 against repeated convolution in R (spline limited) | below 3e-8 |
| Exact against 10^7 simulated draws, 16 comparisons | largest z 2.31 |
| Landau against Nolan's stable-law integral in R, 35 values | below 4e-10 |
| Landau against the C code of CRAN FMStable, 72 values | below 9e-9 |
| Wilson 2019, Table 1 | all 27 thresholds match as printed |
| `harmonicmeanp` vignette | threshold 0.02593083 and p 0.001343897 both match |
| Vovk and Wang, Table 3 | all 9 values match as printed |

The FMStable C code was compiled and run outside R (`fmstable-driver.c`), because the package is not in our R build.
The GWAS examples in the paper were not rerun from raw data; only the vignette numbers above were checked.

## How wrong is the Landau approximation with few studies?
True rejection rate (%) for independent p-values:

| k | Landau at 5% | Landau at 1% | "HMP <= 0.05" | "HMP <= 0.01" |
|---|---|---|---|---|
| 2 | 4.59 | 0.974 | 5.46 | 1.026 |
| 3 | 4.68 | 0.981 | 5.71 | 1.039 |
| 5 | 4.78 | 0.988 | 6.00 | 1.051 |
| 10 | 4.86 | 0.993 | 6.39 | 1.065 |
| 20 | 4.92 | 0.996 | 6.76 | 1.077 |

Landau is slightly cautious, never by much. It is more cautious with very unequal weights (4.33% at k = 3 with weights
0.9, 0.05, 0.05), because it uses only the number of p-values. Reading the harmonic mean itself as a p-value rejects too often.
For large p-values (HMP above about 0.5) the Landau p-value is too small, for example 0.57 against 0.64 at k = 2 and HMP 0.5.

## Type I error with correlated tests (400,000 replicates; Monte Carlo SE 0.03 points at 5%, 0.016 at 1%)
Worst size over k = 5, 10, 20 and correlation 0.1 to 0.9:

| Rule | two-sided, 5% | two-sided, 1% | one-sided, 5% | one-sided, 1% |
|---|---|---|---|---|
| HMP exact-independence | 5.42 | 1.18 | 5.82 | 1.26 |
| HMP Landau | 5.35 | 1.17 | 5.72 | 1.25 |
| HMP <= alpha | 7.15 | 1.27 | 7.69 | 1.35 |
| HMP any dependence | 1.61 | 0.32 | 1.63 | 0.32 |
| Cauchy | 6.22 | 1.25 | 7.14 | 1.35 |
| Fisher | 23.4 | 18.9 | 24.7 | 19.9 |
| Bonferroni | 4.89 | 1.00 | 4.86 | 1.01 |

By the planned rule (size above 1.1 alpha), the exact rule was inflated in 14 of 72 settings, Landau in 11, Cauchy in 34, Bonferroni and any-dependence in none.
So the exact rule is exact only under independence; under moderate correlation it is slightly worse than Landau.

## Power (%), alpha 5%, two-sided, independent (200,000 replicates; paired SE at most 0.13 points)
| Setting | HMP exact | Landau | Any dep. | Cauchy | Bonferroni | Fisher |
|---|---|---|---|---|---|---|
| One study, k = 5 | 68.1 | 67.4 | 51.9 | 67.6 | 67.6 | 58.5 |
| One study, k = 20 | 52.0 | 51.8 | 32.0 | 51.6 | 51.4 | 30.6 |
| Half, k = 5 | 41.2 | 40.3 | 21.8 | 41.9 | 37.9 | 48.4 |
| Half, k = 20 | 59.5 | 59.1 | 24.5 | 60.9 | 49.6 | 83.5 |
| All, k = 5 | 28.5 | 27.7 | 12.6 | 29.4 | 25.7 | 37.0 |
| All, k = 20 | 44.8 | 44.3 | 13.9 | 47.0 | 35.2 | 78.2 |

## Where it loses
- **Fisher** is better by 7 to 33 points when half or all of the independent studies share an effect. HMP is better by 10 to 21 points when one study carries it.
- **Bonferroni** is as good when one study carries the effect (difference under 0.7 points). HMP is better by 3 to 10 points otherwise.
- **Cauchy** is equal or better when effects are shared: more than 1 point better at k = 20 (half) and k = 10 and 20 (all) when independent.
- **Exact against Landau:** the gain is under 1 point in every setting, so it is not "better" by our planned rule.
- **The any-dependence row** had less power than Bonferroni, which has the same guarantee, in all 18 settings, by 8 to 25 points. It is shown for honesty about dependence, not because it is recommended.

## Limits
- A combined p says that at least one study has an effect: not which, not how large, not whether they agree. Two-sided p-values ignore direction. If only significant studies are entered, the result is meaningless; the page warns when every p is below 0.05.
- The page combines one full set. It does not offer Wilson's testing of subsets.
- Wilson's correction (doi:10.1073/pnas.1914128116): we could not open its text. The author's `harmonicmeanp` vignette states two errors: a subset must use the threshold for the total number of tests, and the mechanism for exact p-values was wrongly stated. Neither changes a test of the full set.
- Vovk and Wang prove a_K for equal weights and K > 2. We use the same factor for any weights; the short proof is in the header comment of `arbitraryFactor` in `hmp.js` and is ours. At K = 2 we use 2, which is Bonferroni.
- Li and Zhou 2026 (doi:10.1002/sim.70439), the generalised harmonic mean that prompted this work, is **not** implemented: we could not read it.
- Very close to p = 1 the exact and Landau values are good to about 1e-8 in absolute terms.
- Correlation was simulated only as equal positive correlation between normal statistics.

## Wording for the paper
"The p-curve page reports the harmonic mean p-value of Wilson (2019), agreeing with the numerical code behind the R
package harmonicmeanp to 1e-8. For 2 to 20 independent studies we also compute the exact null distribution. The usual
Landau approximation had a true level of 4.6% to 4.9% at a nominal 5%. With many studies sharing an effect, Fisher's
method was more powerful; with correlated studies, Fisher's level rose to 25% and that of the harmonic mean to 5.8%."
