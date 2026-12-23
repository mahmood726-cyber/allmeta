# Bootstrap test of a scale coefficient: not better than metafor's likelihood ratio (negative result)

**Question.** Does heterogeneity change with a moderator? In a location-scale model (Viechtbauer and López-López 2022, doi:10.1002/jrsm.1562)
this is a test of a slope of log tau^2. Does a parametric bootstrap likelihood-ratio test do better than the tests metafor already has?

**Compared.** `ls-boot.js` here (maximum likelihood, 199 bootstrap samples per test) against `metafor` 5.2-1 (CRAN current on 2026-12-23), R 4.6.0:
`rma(scale = )` with its default Wald z test, `test = "t"`, and `anova()` of two ML fits (likelihood ratio with a chi-square reference).
Data, metrics and verdict rule were fixed first (`PROTOCOL.md`): 9 cells of 500 data sets with 10, 20 or 40 studies.

## Rejections at 5%, % (MCSE)

| Cells | Bootstrap | metafor `anova()` | metafor default z | metafor t |
|---|---|---|---|---|
| Slope 0 (3,000): type I error | 6.1 (0.44) | 5.7 (0.42) | 1.0 (0.18) | 0.8 (0.17) |
| Slope 1 (1,500): power | 42.3 (1.28) | 42.5 (1.28) | 23.9 (1.10) | 20.2 (1.04) |
| ... 10 studies | 20.8 (1.82) | 18.2 (1.73) | 3.0 (0.76) | 0.6 (0.35) |
| ... 20 studies | 40.2 (2.19) | 42.0 (2.21) | 17.0 (1.68) | 12.6 (1.48) |
| ... 40 studies | 65.8 (2.12) | 67.2 (2.10) | 51.8 (2.23) | 47.4 (2.23) |

Paired difference from `anova()`: type I error +0.40 (0.27), power -0.20 (0.51) points. Every test held its level in all six null cells by the
pre-set limit. The bootstrap was highest with 10 studies and one moderator, at 8.0% (1.21).

**Verdict: not better.** The bootstrap test and metafor's `anova()` are the same within simulation error, so it was not added to the page.

**What is useful:** the Wald tests almost never reject when there is no effect (1.0% instead of 5%), and lose about half the power. The Wald p-value is
metafor's default, and is what the page prints for the log tau^2 slope. For this question, compare two ML fits with `anova()`.

## Interval

The interval that inverts the bootstrap test covered the true slope in 93.4% (0.45) of 3,000 data sets, and in 92.0 to 92.4% (1.2) with 10 or 20 studies.
It had an open end in 43 to 56% of data sets with 10 studies. The Wald interval covered 96.4 to 100%. Neither is a clear improvement on the other.

## Not finished

`permutest()` takes about a minute per data set. It was planned for 200 data sets and stopped at 59, all in cell 2, once the comparison with `anova()` had
settled the verdict: it rejected in 2 of the 59. It permutes whole rows of the scale matrix, so with two moderators it tests "no scale effect at
all"; that case (cell 5) was not run. metafor's `confint()` (profile likelihood) was not compared.

## Limits

- One moderator distribution, one level of residual heterogeneity, normal effects, no moderator in the location model.
- metafor's REML fit failed in 111 of 4,500 data sets, mostly with 10 studies; a failure counts as no rejection.
- 199 bootstrap samples per test; more samples could add a little power but not enough to change the verdict.

## Reproduce

`node simulate.cjs data d.csv`; `node simulate.cjs page d.csv p.csv`; `Rscript metafor.R d.csv m.csv`; `Rscript permutest.R d.csv q.csv`;
`node simulate.cjs table p.csv m.csv q.csv`.

## Wording for the paper

In 4,500 simulated meta-regressions, a parametric bootstrap likelihood-ratio test of whether heterogeneity depends on a moderator performed no better than
the chi-square likelihood-ratio test in metafor 5.2-1 (type I error 6.1% against 5.7%, power 42.3% against 42.5%). The default Wald test rejected a true null in
only 1.0% of data sets and had power 23.9%. We therefore recommend the likelihood-ratio test and did not adopt the bootstrap.
