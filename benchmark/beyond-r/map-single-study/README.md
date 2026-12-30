# Single-study MAP prior (B6, beyond R)

Page: `mapriors` (card "Optional: prior from ONE historical study"). Engine: `shared/map-single-study.js`. Method: arXiv 2505.15502 (read in full), normal-normal model with k = 1: theta2 | y1, tau ~ N(y1, s1^2 + 2 tau^2), flat prior on mu, informative prior on tau (one study says nothing about tau). The page averages exactly over the tau prior (deterministic quadrature, no MCMC).

## What was checked
| Check | Result |
|---|---|
| Paper's own worked examples (TOPCAT, Alport) | SD 0.362, 95% interval -0.899 to 0.665, P(effect<0) 71%, ESS_ELIR 397 (paper 399); Alport SD 0.84, 97.5% offset 1.72. All reproduced. |
| Independent base R (WebR 4.5, nested `integrate`/`uniroot`, `reference.R`), 4 cases incl. exponential and half-Cauchy tau | 95% limits within 2e-5, P(theta<0) within 1e-7, ELIR ESS within 2.2e-4 (relative). |
| Closed-form variance s1^2 + 2 E[tau^2] vs the quadrature | within 1e-2 (numerical integration of the tail). |
| Fixed-tau limit equals the power prior with a0 = 1/(1 + 2 tau^2/s1^2) | exact by construction, tested. |
| Time | about 0.23 s per summary in node (N = 4000 components); ELIR ESS adds about 0.3 s. |

## Calibration benchmark (run.cjs, seeded, 40,000 draws per cell, s1 = 0.15)
Coverage of the 95% predictive interval for the NEW study's true effect, one old study. "naive" = take the old study at face value, N(y1, s1^2) (what a tool without this method gives for one study).

| True tau | naive | MAP-single, tau ~ HN(0.1) | HN(0.25) | HN(0.5) |
|---|---|---|---|---|
| 0 | 0.951 | 0.993 | 1.000 | 1.000 |
| 0.1 | 0.844 | 0.953 | 1.000 | 1.000 |
| 0.25 | 0.561 | 0.718 | 0.965 | 1.000 |
| 0.5 | 0.322 | 0.435 | 0.739 | 0.969 |
| 1.0 | 0.164 | 0.230 | 0.435 | 0.730 |
| tau drawn from the prior used | 0.859 / 0.675 / 0.504 | 0.949 | 0.950 | 0.951 |

Interval widths (s1 = 0.15): naive 0.59, HN(0.1) 0.82, HN(0.25) 1.62, HN(0.5) 3.12.

## Honest reading
- When tau is drawn from the prior that is used, coverage is 95.0% (as it must be); the naive interval covers only 50-86% for tau drawn from HN(0.1) to HN(0.5).
- The result is exactly as good as the tau prior. A prior scale of 0.1 when the true tau is 0.5 covers 44%; a scale of 0.5 when tau is 0 covers 100% with an interval 5 times too wide. One study cannot tell you which.
- This is NOT a method that beats R's numbers: bayesmeta (which the paper's own appendix uses) gives the same mixture. What the page adds is the closed form in the browser (no Stan/MCMC; RBesT needs Stan), the ELIR ESS, the average power-prior weight, and an R script that reproduces it from base R. bayesmeta and RBesT were NOT run here (not installed); a head-to-head with them is owed on pc2.
