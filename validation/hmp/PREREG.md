# Harmonic mean p-value on the p-curve page: plan, written before any simulation was run

Method: harmonic mean p-value (Wilson 2019, doi:10.1073/pnas.1814092116), its Landau p-value (eq. 4), a bound valid
under any dependence (Vovk and Wang, arXiv:1212.4966v5, Proposition 9), and an exact null distribution for independent
p-values computed by a contour integral (ours; formula in `p-curve/hmp.js`).

Not implemented: the generalised harmonic mean of Li and Zhou 2026 (doi:10.1002/sim.70439). Its full text was not
accessible, so nothing here is, or should be read as, that method.

## 1. Accuracy (no simulation needed)
Exact tail against: the closed form at k = 2; repeated numerical convolution in R at k = 3, 4, 5, 10, 20 and unequal
weights at k = 3; Monte Carlo (10^7 draws) at k = 2, 5, 10, 20. Landau tail against: Nolan's integral for the stable law
in R; the C code of the CRAN package FMStable, which `harmonicmeanp` calls; Table 1 of the paper; numbers printed in the
package vignette. Pass: relative error below 1e-6 against integration, |z| < 4 against Monte Carlo.
Then: true size of the Landau rule and of "reject if HMP <= alpha" for k = 2..20 at alpha 0.05, 0.01, 0.001.

## 2. Type I error under correlation
Equicorrelated standard normal z (rho = 0, 0.1, 0.3, 0.5, 0.7, 0.9, one-factor model), two-sided p. k = 5, 10, 20.
alpha = 0.05 and 0.01. 400,000 replicates, seed 20261226 + scenario number. Rules: HMP exact-independence threshold,
HMP Landau, HMP <= alpha, HMP any-dependence, Cauchy, Fisher, Bonferroni. Also one-sided p at the same settings.
"Holds its level" means observed size <= alpha + 3 Monte Carlo standard errors; "inflated" means more than 1.1 alpha.

## 3. Power
alpha = 0.05, two-sided, k = 5, 10, 20, rho = 0 and 0.5, 200,000 replicates.
Sparse: one study with mean z = 3. Half: ceil(k/2) studies with mean 1.5. All: every study with mean 1.
"Better" means a power difference above 1 percentage point and above 3 paired Monte Carlo standard errors.
A rule with inflated size at that k and rho (section 2) is not called better there.
Expectation, stated in advance: Fisher beats HMP when many studies share an effect and are independent; Bonferroni and
HMP are close when one study carries it; HMP should not be recommended over a meta-analysis for estimating an effect.
