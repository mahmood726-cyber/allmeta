# Protocol, fixed before the full run (2026-12-23)

Question: does the bootstrap likelihood-ratio test of a scale coefficient (is heterogeneity related to a moderator?) hold its 5%
level where metafor's tests do not?

Data (`simulate.cjs data`, seed 20261224): k = 10, 20 or 40 studies, v ~ U(0.02, 0.12), effects N(0.2, v + exp(-2.5 + a1 x + a2 w)),
x and w standard normal with correlation 0.5. Location model: intercept only.

| Cell | k | Scale model | a1 | a2 |
|---|---|---|---|---|
| 1-3 | 10, 20, 40 | x | 0 | 0 |
| 4-6 | 10, 20, 40 | x, w | 0 | 1.5 |
| 7-9 | 10, 20, 40 | x | 1 | 0 |

500 data sets per cell. Test of a1 = 0 at 5%:

- page: bootstrap likelihood ratio (ML), B = 199 here for speed (999 in the page; the level does not depend on B when 0.05(B + 1) is whole);
- metafor 5.2-1 `rma(scale = )`: the default (REML, z), `test = "t"`, and the likelihood ratio `anova()` with ML and chi-square;
- metafor `permutest()` with 199 permutations: first 100 data sets of cells 2 and 5 only, because each takes many seconds in R.

Primary metric: type I error in the null cells 1-6. A test holds its level in a cell when the rate is at most 5% + 2 MCSE + 1 point.
"Beats" a metafor test needs: the page holds in all six cells, the metafor test fails in at least one, and in cells 7-9 the page's
power is reported beside it. If metafor's test also holds everywhere, the verdict is "parity" or, with less power, "not better".
Cells 4-6 check partial tests: permutest() permutes whole rows of the scale matrix, so it tests a1 under "no scale effect at all".
Secondary: coverage and share of unbounded 95% intervals for a1 in cells 1-3 and 7-9 (page: calibrated profile likelihood; metafor: Wald z).
metafor fits that fail count as "no rejection" and are listed.
