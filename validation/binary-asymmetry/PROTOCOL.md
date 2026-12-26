# Protocol, fixed before any result (2026-12-23)

Question: do funnel-asymmetry tests for odds ratios keep a 5% false-positive rate when nothing is wrong?

Method: Egger's regression t for log odds ratios, referred to a null distribution simulated with binomial events (page, 499 draws here,
1,999 in the page).

Data (`simulate.cjs data`, seed 20261227): k = 10 or 30 studies; arm size log-uniform on 25 to 400, equal arms; control risk uniform on 0.05 to
0.4; log odds ratio of study i from N(log OR, tau^2).

| Cells | OR | tau^2 | Bias | k |
|---|---|---|---|---|
| 1-2 | 1 | 0 | none | 10, 30 |
| 3-4 | 1 | 0.1 | none | 10, 30 |
| 5-6 | 0.3 | 0 | none | 10, 30 |
| 7-8 | 0.3 | 0.1 | none | 10, 30 |
| 9-10 | 0.7 | 0.1 | a study with two-sided p > 0.05 or an OR above 1 is kept with probability 0.15 | 10, 30 |

500 data sets per cell. Studies without events or without non-events in both arms are redrawn.

Comparators (two-sided 5%): `metafor::regtest()` 5.2-1 with `model = "lm"` (Egger) and with a REML model; `meta::metabias()` 8.5-0
`method.bias = "Harbord"` and `"Peters"`; `altmeta::pb.hybrid.binary()` 4.4 with `methods = "reg"`, 1,000 resamples, on the first 100
data sets of each cell (slow in R).

Primary metric: type I error in cells 1-8. A test holds its level in a cell when the rate is at most 5% + 2 MCSE + 1 point.
"Beats" a comparator needs: the page holds in all eight cells, the comparator fails in at least one, and power in cells 9-10 is
reported beside it. If a comparator also holds everywhere, the verdict is "parity", or "not better" if it also has more power.
