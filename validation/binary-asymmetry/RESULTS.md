# Egger's test for odds ratios with a simulated reference: not better than Harbord's test (negative result)

**Question.** A log odds ratio and its standard error come from the same counts, so Egger's test can report asymmetry when nothing is wrong. Does comparing
Egger's statistic with a simulated reference fix that, and is it better than the tests R already has?

**Compared.** The simulated test (`binary-null.js`, 499 draws per test) against `metafor::regtest()` 5.2-1 (`model = "lm"`, that is Egger, and REML),
`meta::metabias()` 8.5-0 (Harbord, Peters) and `altmeta::pb.hybrid.binary()` 4.4 (Lin's resampling version of Egger). R 4.6.0. Metrics and verdict rule were
fixed first (`PROTOCOL.md`): 10 cells of 500 data sets, all run; altmeta on the first 100 of each cell, as planned.

## Rejections at 5%, % (MCSE)

| Data | Simulated | Egger (metafor) | REML (metafor) | Harbord (meta) | Peters (meta) |
|---|---|---|---|---|---|
| No bias, 4,000: false positives | 4.5 (0.33) | 7.6 (0.42) | 7.0 (0.41) | 4.6 (0.33) | 4.1 (0.31) |
| ... worst cell: OR 0.3, tau^2 0.1, 30 studies | 4.0 (0.88) | 16.8 (1.67) | 17.8 (1.71) | 3.4 (0.81) | 4.2 (0.90) |
| Biased, 1,000: true positives | 11.3 (1.00) | 20.9 (1.29) | 25.4 (1.38) | 13.9 (1.09) | 10.3 (0.96) |
| ... 30 studies | 12.8 (1.49) | 28.4 (2.02) | 33.0 (2.10) | 17.6 (1.70) | 14.0 (1.55) |

Paired differences in true positives, simulated minus: Harbord **-2.6 (0.66)**; Peters +1.0 (0.93).

| altmeta, 100 data sets per cell | altmeta | Simulated, same data |
|---|---|---|
| No bias (800) | 4.2 (0.71) | 4.6 (0.74) |
| Biased (200) | 23.0 (2.98) | 13.0 (2.38) |

**Verdicts by the pre-set rule**

- **metafor `regtest()`: beats** on false positives. The simulated test held its level in all eight unbiased cells; Egger failed in two and the REML version in two.
  metafor's higher true-positive rates are partly the same inflation.
- **Harbord: not better.** It also held its level in all eight cells and detected more.
- **Peters: parity.**
- **altmeta: not better.** It held its level within the wide limits of 100 data sets per cell (11.0% (3.1) in the worst cell) and detected more.

**Overall: negative.** Harbord's test does the same job without simulation and is already on the page, so the new test was not added.

**What is useful.** For odds ratios far from 1, Egger's test gave up to 17% false positives. Harbord's test is the better choice for such data.

## Limits

- Equal arms, arm size 25 to 400, control risk 0.05 to 0.4, one form of selection. All tests have low power here.
- The simulated test uses a Mantel-Haenszel mean and DerSimonian-Laird tau^2 estimated from the possibly biased data.
- The REML regression failed in 23 of 5,000 data sets; these are left out for that column only.
- `metabin()` stopped on a few data sets because its REML tau^2 did not converge; tau^2 "DL" was used there. Harbord and Peters p-values do not depend on it (checked: identical on 40 data sets).
- meta 9.0-0 is on CRAN; 8.5-0 was tested. Its NEWS lists no change to these tests for odds ratios.

## Reproduce

`node simulate.cjs data d.csv 500`; `node simulate.cjs page d.csv p.csv`; `Rscript packages.R d.csv r.csv`; `node simulate.cjs table p.csv r.csv`.

## Wording for the paper

In 4,000 simulated meta-analyses of odds ratios without publication bias, Egger's test in metafor 5.2-1 was positive in 7.6% (MCSE 0.4), and in 16.8% (1.7) with an odds
ratio of 0.3, heterogeneity and 30 studies. A version with a simulated reference distribution was positive in 4.5% (0.3), but so was Harbord's test (4.6%), which detected
simulated bias more often (13.9% against 11.3%). We therefore recommend Harbord's test for odds ratios and did not adopt the simulated version.
