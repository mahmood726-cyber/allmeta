# bayesmeta stress test against exact quadrature (B6a, beyond-R)

`bayesmeta-stress.R` fits bayesmeta 3.5 (R 4.6.0) to **240 simulated datasets x 4 tau priors = 912 fits**
(k = 2, 3, 5, 8, 12; true tau 0, 0.1, 0.3, 0.8; every fourth dataset with k >= 3 has a planted outlier; seed 20260101)
and compares the posterior mean and SD of mu with exact 1-D quadrature over tau (mu | tau is normal, so
Var(mu | y) = E[1/sum w] + Var(mh)). Priors: half-normal(0.5), half-Cauchy(0.5), inverse-gamma on tau^2 (1, 0.1), flat `"uniform"` (k >= 3 only).
Per-fit rows: `bayesmeta-stress.csv`. Run: `Rscript bayesmeta-stress.R out.csv` (about 85 min).

## Numbers
* **Refusals: 0 of 912.** (The tiny-sigma failure, sigma <= 1e-5, is outside this simulation's range.)
* **Posterior mean of mu:** largest |difference| 1.4e-4 over all fits.
* **Posterior SD of mu**, relative departure from quadrature: 240 fits exceed 1%, 96 exceed 5%, 59 exceed 20%.
  They are confined to two cells, where the true posterior variance of mu is infinite, so both bayesmeta and the quadrature
  return a truncation-dependent number:
  half-Cauchy with k = 2 (max 21%) and flat prior with k = 3 (max 245%).
* Everywhere else: half-normal max 0.19%, inverse-gamma max 2.5% (k = 2) and 0.5% (k = 3), half-Cauchy 3.7% (k = 3), 0.3% at k >= 5; flat prior 2.9% at k = 5, 0.17% at k >= 8.

## Verdict
**Level.** bayesmeta is accurate and did not refuse any simulated dataset. Departures appear only where the posterior SD is not finite;
a page that reports an SD for those combinations should warn instead (check for the page engine is not part of this PR).
Limits: one R version, one seed, tau grid quadrature to 1e3 x scale; the page engine itself was not run here.
