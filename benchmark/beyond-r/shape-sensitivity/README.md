# Shape sensitivity of the converted SD (B8, beyond R)

Page: `median-to-mean`, card "Optional: how much does the SD depend on the assumed shape?". Engine: `median-to-mean/shape-sensitivity.js` (uses `M2MEstmeansd.shapeFits`, the QE per-family fits). Method: Kumaranathunga, De Livera & Prendergast 2026, arXiv 2606.17424, section 4.1 (read): fit several two-parameter families to the quantiles by least squares and use a parametric-bootstrap goodness-of-fit p-value (their Algorithm 1) to see which shapes are plausible. The scaled-Beta estimator (their section 5.2) needs population minima/maxima and is NOT implemented.
**Page addition, not in the paper:** a 95% bootstrap interval for each family's SD, and the band = union over plausible families.

## What R gives
`metafor::conv.fivenum` / `estmeansd` return ONE mean and SD (the best-fitting family). No range, no goodness-of-fit, no interval.

## Checks
- Independent base R (WebR 4.5, own Nelder-Mead fit, `tests/shape/shape-sensitivity-r.R`): per-family SD and mean equal the page to 2e-5 (S2); S1 and gamma within 5e-4, S1 gamma 1e-2 (the page follows estmeansd's L-BFGS-B, which stops short: SSE 0.2493 vs R 0.2478); the log-normal bootstrap p: page 0.43-0.44 vs R 0.444 (1000 draws).
- 10 node tests (`median-to-mean/tests/shape-sensitivity.test.cjs`; fail-first: module absent on main), 3 Chromium specs. fivenum/estmeansd test files still pass.

## Benchmark (`run.cjs`, 100 seeded datasets per setting, 80 bootstrap draws, 28 settings: 7 truths x n 20/100 x min-median-max (S1) or Q1-median-Q3 (S2))
Does the interval contain the TRUE population SD?
| | in-family truths (normal, log-normal x2, gamma, Weibull; 20 settings) | out-of-family truths (log-logistic, 80/20 normal mixture; 8 settings) |
|---|---|---|
| **95% band** (this page) | median coverage **0.94**, worst 0.81 | median 0.79, range 0.42 to 1.00 |
| range of plausible families' point SDs only (paper's idea, no sampling noise) | median 0.13 | |
| single QE SD within 20% of truth | median 0.48 over all 28 settings | |
| Wan SD within 20% of truth | median 0.57 over all 28 settings | |

Band width (upper/lower), median over in-family settings: 5.2 (2 to 78).

## Honest reading
- The paper's message is confirmed by number: a single converted SD is within 20% of the truth in only about half of the settings (QE 48%, Wan 57%), so one number is not safe from three-number summaries.
- The paper's point range (SDs of the plausible families) almost never contains the truth (median 13%): it measures model uncertainty only. The band adds sampling noise and reaches 94% for in-family truths. The band is wide (median 5-fold) and, when the truth is outside the five families (log-logistic, mixture), coverage can fall to 42-53%.
- So this does not give a more accurate SD; it tells the reviewer how unsure the SD is, which no R function does. It does not repair the SD.
- Limits: five families only; a bootstrap p cannot confirm a shape from three quantiles; B = 80 in the benchmark (page default 200); Weibull sometimes fails to fit (listed as "no fit").
