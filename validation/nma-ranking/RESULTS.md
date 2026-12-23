# Ranking probabilities that allow for uncertain heterogeneity

**Result.** "Which treatment is best, and how sure are we?" Averaged over the values of tau^2 that fit the data, the probability of being best was closer to the
truth than `netmeta::rankogram` and `NMA::nmarank` when trials really differ and are few. When tau^2 was exactly 0 it was slightly worse. The rule was fixed before
the run (`PROTOCOL.md`) and was met against both packages.

## 36,000 simulated networks (4 treatments, 6 to 20 trials, one third with three arms)

Log score of the probability given to the truly best treatment, lower is better; Monte Carlo SE of the paired difference in brackets.

| Settings | netmeta 3.9.0 | NMA 3.1.1 | Averaged | Averaged - netmeta | Averaged - NMA |
|---|---|---|---|---|---|
| All 18 | 0.801 | 0.789 | **0.772** | -0.029 (0.002) | -0.017 (0.001) |
| tau^2 > 0 (12) | 0.910 | 0.890 | **0.863** | -0.047 (0.002) | -0.027 (0.002) |
| tau^2 = 0 (6) | **0.584** | 0.585 | 0.590 | +0.006 (0.001) | +0.005 (0.001) |

- **Largest gain:** 6 trials, tau^2 = 0.2, similar treatments: 1.362 against 1.536 (netmeta) and 1.479 (NMA).
- **Worse by more than 2 SE** than both packages in 3 of 18 settings: SD of effects 0.3 and tau^2 = 0, with 6, 10 and 20 trials (by 0.007 to 0.017).
- **With 20 trials** the difference from netmeta is at most 0.028.
- **Brier score** (all settings): 0.429, 0.427, 0.426. The gain is small on this measure.
- **"At least 90% sure" was right** in 91.6% of 10,522 networks (netmeta), 92.4% of 9,688 (NMA) and 93.4% of 8,671 (averaged): it says so less often and is right slightly more
  often. With tau^2 > 0: 88.5%, 89.5%, 90.7%. With 6 trials and tau^2 = 0.2 all three are far too sure (61 to 85% right).

| SD of effects | Trials | tau^2 | netmeta | NMA | Averaged | Averaged - netmeta (SE) | Averaged - NMA (SE) | Right when >= 90%: netmeta | NMA | Averaged |
|---|---|---|---|---|---|---|---|---|---|---|
| 0.15 | 6 | 0 | 0.949 | 0.946 | 0.944 | -0.005 (0.004) | -0.002 (0.004) | 85% of 266 | 88% of 180 | 84% of 161 |
| 0.15 | 6 | 0.05 | 1.201 | 1.161 | 1.122 | -0.079 (0.010) | -0.039 (0.008) | 72% of 275 | 70% of 219 | 69% of 143 |
| 0.15 | 6 | 0.2 | 1.536 | 1.479 | 1.362 | -0.174 (0.015) | -0.117 (0.013) | 61% of 240 | 64% of 218 | 67% of 135 |
| 0.15 | 10 | 0 | 0.739 | 0.740 | 0.740 | +0.001 (0.003) | -0.001 (0.003) | 94% of 458 | 95% of 373 | 96% of 347 |
| 0.15 | 10 | 0.05 | 1.009 | 0.987 | 0.967 | -0.042 (0.006) | -0.020 (0.006) | 82% of 398 | 82% of 358 | 82% of 295 |
| 0.15 | 10 | 0.2 | 1.218 | 1.202 | 1.148 | -0.070 (0.009) | -0.053 (0.008) | 76% of 313 | 76% of 288 | 76% of 238 |
| 0.15 | 20 | 0 | 0.526 | 0.527 | 0.529 | +0.003 (0.002) | +0.002 (0.003) | 97% of 770 | 97% of 725 | 98% of 668 |
| 0.15 | 20 | 0.05 | 0.791 | 0.778 | 0.771 | -0.020 (0.005) | -0.006 (0.005) | 90% of 547 | 92% of 518 | 91% of 481 |
| 0.15 | 20 | 0.2 | 1.005 | 0.996 | 0.977 | -0.028 (0.006) | -0.019 (0.004) | 85% of 331 | 85% of 324 | 87% of 285 |
| 0.3 | 6 | 0 | 0.600 | 0.607 | 0.617 | +0.017 (0.003) | +0.010 (0.003) | 95% of 614 | 95% of 522 | 96% of 454 |
| 0.3 | 6 | 0.05 | 0.807 | 0.782 | 0.776 | -0.032 (0.008) | -0.007 (0.006) | 88% of 547 | 90% of 463 | 91% of 382 |
| 0.3 | 6 | 0.2 | 1.040 | 1.005 | 0.964 | -0.076 (0.010) | -0.042 (0.008) | 83% of 425 | 85% of 383 | 85% of 287 |
| 0.3 | 10 | 0 | 0.419 | 0.422 | 0.433 | +0.014 (0.002) | +0.011 (0.002) | 98% of 923 | 98% of 849 | 98% of 787 |
| 0.3 | 10 | 0.05 | 0.540 | 0.531 | 0.533 | -0.008 (0.005) | +0.001 (0.003) | 96% of 776 | 96% of 736 | 97% of 674 |
| 0.3 | 10 | 0.2 | 0.802 | 0.795 | 0.773 | -0.029 (0.006) | -0.022 (0.005) | 90% of 519 | 90% of 491 | 91% of 424 |
| 0.3 | 20 | 0 | 0.270 | 0.270 | 0.278 | +0.008 (0.001) | +0.007 (0.002) | 98% of 1266 | 98% of 1234 | 98% of 1183 |
| 0.3 | 20 | 0.05 | 0.381 | 0.379 | 0.381 | -0.000 (0.002) | +0.002 (0.002) | 98% of 1071 | 98% of 1050 | 98% of 1009 |
| 0.3 | 20 | 0.2 | 0.588 | 0.585 | 0.582 | -0.007 (0.003) | -0.003 (0.002) | 94% of 783 | 95% of 757 | 95% of 718 |

The NMA column of the simulation uses the page project's own Kenward-Roger code (`kenward-roger.cjs`), checked against the package below.

## Checks against R (R version 4.6.0 (2026-04-24 ucrt))

Five networks (Senn 2013 and four simulated ones), both directions of "better", `reference.json`. Everything is by random draws, 100,000 each, so differences near 0.01 are noise.

| Compared | Largest difference |
|---|---|
| P(best), one tau^2, against `netmeta::rankogram` | 0.0031 |
| SUCRA, one tau^2, against `netmeta::rankogram` | 0.0037 |
| P(best), Kenward-Roger column, against `NMA::nmarank` | 0.0035 |
| P(best) and SUCRA, averaged, against the R code the page exports | all 10 MATCH (limit 0.02) |

For two treatments the averaged probability equals the exact normal mixture (unit test).

## Method

Draw tau^2 from the distribution given by the generalised Q statistic, P(tau^2 <= t) = P(chi-square > Q(t)), then the effects given that tau^2; count ranks. The distribution is that of
Noma and Schwarzer (arXiv:2608.26527) for one comparison, extended to networks as in `validation/nma-prediction`. We know of no paper that uses it for ranking.

## Limits

- Normal effects, 4 treatments, one common tau^2, consistent networks. Larger networks were not simulated.
- True effects were drawn from a normal distribution; with other effects the size of the gain changes.
- Bayesian packages (gemtc, multinma) also average over tau^2, given a prior. They were not compared, so no claim is made about them.
- At least 2 degrees of freedom for heterogeneity are needed.
- A rank says nothing about the size of a benefit.

## Wording for the paper

> Ranking probabilities average over the distribution of the between-trial variance instead of treating its estimate as known. In 36,000 simulated networks of 6 to 20 trials the mean log
> score for the best treatment was 0.772, against 0.801 for netmeta and 0.789 for the NMA package; it was slightly worse (0.590 against 0.584 and 0.585) when there was no heterogeneity.

## Reproduce

`node make-reference-input.cjs`; `Rscript reference.R`; `for s in 101 102; do for d in 0.15 0.3; do node simulate.cjs 1000 $s $d; done; done; node simulate.cjs table`.
