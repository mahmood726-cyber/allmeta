# Pre-registration: Copas-Heckman sensitivity analysis for rare-event GLMMs

Written before the simulation was run (26 Dec 2026). Already known at this point: the engine agrees with the paper's Tables C10 and C15
(examples 1 and 2). No simulated data had been analysed.

**Method (M).** Zhou et al. 2026 (doi 10.1002/sim.70595): hypergeometric-normal likelihood given publication, eqs (16)-(18), as shipped in
`rare-events-glmm/copas-heckman.js` (five starting values).

**Comparators**, on the same published studies:
- `HN0`: the same model without selection (the page's CM.EL).
- `CS`: normal-normal Copas-Shi (2000) likelihood, +0.5 in tables with a zero, publication probability rising with 1/SE, given the same
  pair of probabilities at the largest and the smallest SE.
- `CSrev`: CS with the two probabilities exchanged (large studies *less* likely to be published). The authors' public simulation code
  calls `COPAS2000(Psemax = pmax, Psemin = pmin)`; by that function's own definitions this is the reversed direction, unlike their
  application code. If CSrev and not CS gives the paper's "CS" column, that explains the poor showing of Copas-Shi in the paper.

**Data.** HN data-generating process of the paper: theta = -2, y_i ~ round U[5,15], n_i ~ U[50,200], (theta_i, delta_i) bivariate normal,
published if Z_i > 0. Scenarios (S = studies before selection):
1-6. S in {15, 50} x tau2 in {0.1, 0.3, 0.7}; 1:1; rho = 0.8; (Pmin, Pmax) = (0.2, 0.99); analysed with the true pair.
7-8. S in {15, 50}, tau2 = 0.3, 2:1 allocation; otherwise as above.
9-10. S in {15, 50}, tau2 = 0.3, **no selection at all**; analysed as if (0.5, 0.999).
11. S = 50, tau2 = 0.3, true pair (0.2, 0.99), analysed with the **wrong pair** (0.6, 0.999).
12. S = 30, theta = -0.7, tau2 = 0.3, selection by **p-value** (published if two-sided p < 0.05, otherwise with probability 0.4),
    analysed as if (0.5, 0.999).

500 replicates per scenario, seed 20261226 + scenario number, mulberry32. Replicates with < 4 published informative studies, equal sizes or
complete separation are redrawn and counted.

**Measures.** Bias, RMSE, coverage of theta by the Wald interval (paper) and the profile-likelihood interval (LR statistic at the true theta
<= 3.84), with Monte Carlo standard errors (MCSE); share of fits with rho on its bound; failures.

**Rules.**
- M is *less biased* than X in a scenario if |bias| is smaller by more than 2 MCSE of the paired difference. M "beats" X on bias if that
  holds in more than half of scenarios 1-8 and the reverse in none.
- RMSE: the same rule, on paired squared errors. A method that removes bias but has larger RMSE is reported as such.
- Interval: the page shows as its main interval the one with the smaller mean |coverage - 0.95| over scenarios 1-8; the other is still shown.
- Scenarios 9-12 are where M is expected to do badly; they are reported whatever they show and do not enter the "beats" rules.
