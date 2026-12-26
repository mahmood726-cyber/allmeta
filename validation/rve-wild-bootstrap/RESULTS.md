# Cluster wild bootstrap on the RVE page: against clubSandwich HTZ and wildmeta

**Question.** With 10 or 20 studies, which test of several coefficients together finds real effects more often at a true 5% level?

**Compared.** The page's cluster wild bootstrap (Joshi, Pustejovsky and Beretvas 2022, doi:10.1002/jrsm.1554; CR0 residuals, Rademacher
signs, tau^2 re-estimated) against `clubSandwich::Wald_test(test = "HTZ")` 0.7.0 on `robumeta::robu()` 2.1 fits, and against
`wildmeta::Wald_test_cwb()` 0.3.2, R 4.6.0. Metrics and verdict rule were fixed first (`PROTOCOL.md`); 8 cells of 500 data sets.

## 1. Joint test of three slopes at 5% (`results.json`)

| Rejections, % (MCSE) | Page | HTZ | Paired difference |
|---|---|---|---|
| No effect (2,000): type I error | 5.8 (0.52) | 4.0 (0.44) | 1.8 (0.41) |
| One slope of 0.5 (2,000): power | 52.8 (1.12) | 44.3 (1.11) | **8.5 (0.78)** |
| ... 10 studies, study SD 0.1 | 44.6 (2.22) | 25.4 (1.95) | 19.2 (1.96) |
| ... 10 studies, study SD 0.3 | 20.6 (1.81) | 10.0 (1.34) | 10.6 (1.57) |
| ... 20 studies, study SD 0.1 | 90.0 (1.34) | 89.0 (1.40) | 1.0 (1.00) |
| ... 20 studies, study SD 0.3 | 55.8 (2.22) | 52.8 (2.23) | 3.0 (1.42) |

**Verdict: beats HTZ** on power, with type I error inside the pre-set limit. The gain is large with 10 studies and small with 20. Part of it
comes from HTZ rejecting too rarely (4.0% overall, 2.4% and 3.4% with 10 studies).

## 2. Interval for one slope

Coverage of the study-level slope: page 94.4% (0.36), CR2 with Satterthwaite df 95.0% (0.34), paired difference -0.6 (0.21).
**Verdict: not better.** For one coefficient the page's main CR2 table remains the first choice.

## 3. Against wildmeta, the R implementation of the same test

Five data sets with 10 studies, `R = 999`, four seeds. The observed F agrees to a relative 1e-12 and each of the 19,980 bootstrap F values
is one of the page's 512 enumerated values (largest relative difference 5e-12).

| Data set | Exact p (page) | wildmeta p, seeds 1 to 4 |
|---|---|---|
| 1 | 0.3770 | 0.3704, 0.3574, 0.3844, 0.3614 |
| 2 | 0.1816 | 0.1742, 0.1782, 0.1802, 0.1732 |
| 3 | 0.0293 | 0.0270, 0.0290, 0.0270, 0.0310 |
| 4 | 0.0195 | 0.0210, 0.0180, 0.0180, 0.0150 |
| 5 | 0.0195 | 0.0200, 0.0190, 0.0150, 0.0220 |

**Verdict: same test, without simulation error** when there are 14 clusters or fewer: the page's p has no seed. wildmeta also covers metafor models,
CR2-adjusted residuals and other sign distributions, which the page does not.

## Limits

- One family of designs: standardised mean differences, three predictors, normal errors. The true correlation varied around 0.5 while the working value was 0.8.
- Type I error was 6.8% (1.13) in one cell (20 studies, SD 0.3); HTZ had 6.2% there.
- "Exact" means no simulation error in the bootstrap p-value. The test itself remains approximate.
- With 5 clusters the smallest possible p is 1/16, so 5% significance cannot be reached; the page says so.
- Only the correlated-effects model is covered.
- clubSandwich 0.7.1 (CRAN, 2026-12-06) was not run; its NEWS lists no change to `Wald_test`.

## Reproduce

`node generate.cjs d.csv 500`; `Rscript htz.R d.csv h.csv`; `Rscript wildmeta.R d.csv w.csv`; `node analyse.cjs d.csv h.csv w.csv`.

## Wording for the paper

In 4,000 simulated meta-analyses with 10 or 20 studies, a cluster wild bootstrap joint test had power 52.8% (MCSE 1.1) against 44.3% (1.1) for
the HTZ test of clubSandwich 0.7.0, with type I error 5.8% (0.5) and 4.0% (0.4). The gain was concentrated in meta-analyses of 10 studies. With at most
14 clusters the page enumerates every sign pattern, so its p-value carries no simulation error, unlike that of wildmeta 0.3.2. Bootstrap intervals
for single coefficients were not better than CR2 intervals (coverage 94.4% against 95.0%).
