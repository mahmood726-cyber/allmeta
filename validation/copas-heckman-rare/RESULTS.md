# Publication-bias sensitivity analysis for rare-event odds ratios (Copas-Heckman GLMM)

Page: `rare-events-glmm`, panel "Publication bias: what if small studies went unpublished?". Engine: `rare-events-glmm/copas-heckman.js`.

## Verdict
The engine reproduces the paper's tables. With the correct publication chances entered it **removes most of the bias** of the unadjusted
exact model (smaller |bias| in 7 of 8 scenarios, larger in none), but its **RMSE is larger in 6 of 8 and smaller in none**. It does **nothing**
when studies are hidden by p-value. It is a what-if analysis, not a better pooled estimate.

## Method
Zhou Y, Hu T, Sakamoto Y, Huang A, Zhou XH, Hattori S, Stat Med 2026, doi 10.1002/sim.70595. Read as the arXiv source (2405.03603) and
checked against the published text (PMC13162210): model, equations (13)-(18) and the example 1 and 2 results in the text are the same.
The published version adds a comparator (Hu et al.) and a misspecified-selection simulation. Its supplement was not available to us, so the example tables are those of
the arXiv supplement.
- True log OR and publication tendency are correlated (rho); P(published) = Phi(alpha0 + alpha1 sqrt(n)); alpha comes from the chosen
  chances for the smallest (Pmin) and largest (Pmax) study; (theta, tau, rho) by maximum likelihood on the exact (HN) or approximate (CBN) likelihood.
- The method has no single "marginal publication probability". The user varies Pmin; the panel also shows the implied number of
  unpublished studies M and the share published N / (N + M).
- "No selection" row = the page's own CM.EL / CM.AL result.
- **Ours, not the paper's**: five starting values; the profile-likelihood interval; the bisection for the change point; at least 4 informative
  studies required; the share N / (N + M).
- The page has no proportions, so the paper's one-sample model is not built.

## Agreement
| Check | Result |
|---|---|
| Paper, examples 1 and 2, HN and CBN, 10 values of Pmin (theta, 95% CI, tau, rho): 200 numbers | all within 0.0011 (tables have 3 decimals); M equal |
| Separate base-R likelihood (`reference.R`, R 4.5.1), 3 data sets x 2 models x 3 Pmin | theta within 5e-4, -logL within 2e-5, SE within 1e-3 |
| Profile limits against base R, 5 cases | within 1e-3 |
| P(count given publication) summed over all counts | 1 to 1e-9 |
| rho = 0 against the page's CM.EL fit | theta within 2e-5 |
| Arms swapped, study order reversed, double-zero study added | mirrored / unchanged / likelihood unchanged |

metafor's CM.EL did not converge in this R setup (its built-in density, no BiasedUrn) on the page's default data, where tau2 = 0. Not a check there.

Example 2 (magnesium, 16 trials, HN; no selection OR 0.430):

| Pmin | M | OR | profile 95% CI | Wald 95% CI (paper) |
|---|---|---|---|---|
| 0.9 | 1.5 | 0.451 | 0.250 to 0.679 | 0.293 to 0.695 |
| 0.5 | 13 | 0.621 | 0.384 to 0.989 | 0.450 to 0.857 |
| 0.4 | 19 | 0.692 | 0.410 to 1.184 | 0.497 to 0.964 |
| 0.3 | 30 | 0.785 | 0.437 to 1.501 | 0.541 to 1.138 |

The conclusion is lost at Pmin of about 0.49 (14 unpublished studies) with the profile interval, 0.37 (22) with the paper's.
Example 1 (catheters, 18 trials): never lost down to Pmin 0.1, as in the paper.
`metasens::copas` (normal-normal, ML, +0.5 where a cell is zero): example 1 adjusted = unadjusted = -0.966; example 2 gives no adjusted estimate; page data adjusted = unadjusted.

## Two things in the paper
1. **The interval when rho is at its limit.** In example 2 every fit has rho at -0.999 (HN) or -0.99 (CBN). The printed intervals equal, to three decimals,
   those with rho held fixed there, as if it were known; the authors' code replaces the undefined second derivatives by a constant. They are
   narrower than the profile intervals (at Pmin 0.5: width 0.645 against 0.945 on the log scale). We show both.
2. **The Copas-Shi comparator in the simulation.** The public simulation code calls `COPAS2000(Psemax = 0.99, Psemin = 0.2)`; by that function's own
   definitions large studies are then *less* likely to be published. Run that way, our simulation gives the paper's "CS" bias column; run in the
   intended direction it does not. The intended direction is much worse, so the paper's ranking stands, but its CS column is not the Copas-Shi method as described.
   (Our Copas-Shi code gives the paper's application-table values at the 9 settings compared.)

| Bias, tau2 0.1 / 0.3 / 0.7, 1:1 | S = 15 | S = 50 |
|---|---|---|
| paper's CS column | -0.236 / -0.148 / -0.025 | -0.093 / 0.010 / 0.139 |
| ours, direction reversed | -0.231 / -0.156 / -0.011 | -0.098 / 0.009 / 0.138 |
| ours, intended direction | 0.723 / 0.844 / 1.038 | 0.777 / 0.908 / 1.112 |

## Simulation (`sim.cjs`, rules in `PREREG.md`; 500 replicates; MCSE of bias 0.009 to 0.026, of coverage about 0.01)
HN0 = exact model without selection, M = this method, CS = Copas-Shi, intended direction.

| Scenario | N published | bias HN0 | bias M | bias CS | RMSE HN0 | RMSE M | RMSE CS | cover HN0 | cover M Wald | cover M profile | rho at limit |
|---|---|---|---|---|---|---|---|---|---|---|---|
| S=15 tau2=0.1 1:1 | 10.8 | 0.029 | -0.028 | 0.723 | 0.350 | 0.414 | 0.781 | 0.940 | 0.962 | 0.968 | 0.812 |
| S=15 tau2=0.3 1:1 | 10.9 | 0.086 | -0.007 | 0.844 | 0.374 | 0.430 | 0.896 | 0.912 | 0.954 | 0.978 | 0.778 |
| S=15 tau2=0.7 1:1 | 10.7 | 0.172 | 0.025 | 1.038 | 0.461 | 0.578 | 1.099 | 0.856 | 0.912 | 0.946 | 0.680 |
| S=50 tau2=0.1 1:1 | 37 | 0.066 | 0.011 | 0.777 | 0.182 | 0.211 | 0.791 | 0.934 | 0.956 | 0.962 | 0.706 |
| S=50 tau2=0.3 1:1 | 36.9 | 0.130 | 0.024 | 0.908 | 0.240 | 0.266 | 0.922 | 0.836 | 0.904 | 0.930 | 0.586 |
| S=50 tau2=0.7 1:1 | 37.1 | 0.206 | 0.037 | 1.112 | 0.300 | 0.291 | 1.124 | 0.780 | 0.926 | 0.950 | 0.384 |
| S=15 tau2=0.3 2:1 | 10.9 | 0.127 | 0.043 | 0.587 | 0.333 | 0.398 | 0.644 | 0.876 | 0.934 | 0.948 | 0.722 |
| S=50 tau2=0.3 2:1 | 37 | 0.133 | 0.028 | 0.592 | 0.203 | 0.202 | 0.609 | 0.844 | 0.930 | 0.946 | 0.490 |
| S=15 no selection, analysed as Pmin 0.5 | 15 | 0.003 | -0.011 | 0.539 | 0.292 | 0.327 | 0.587 | 0.932 | 0.950 | 0.974 | 0.768 |
| S=50 no selection, analysed as Pmin 0.5 | 50 | 0.001 | -0.006 | 0.577 | 0.171 | 0.197 | 0.590 | 0.950 | 0.928 | 0.952 | 0.516 |
| S=50 true Pmin 0.2, analysed as 0.6 | 36.9 | 0.121 | 0.087 | 0.587 | 0.220 | 0.213 | 0.603 | 0.850 | 0.900 | 0.934 | 0.772 |
| S=30 selection by p-value, analysed as Pmin 0.5 | 14.8 | -0.260 | -0.262 | 0.032 | 0.385 | 0.412 | 0.255 | 0.840 | 0.844 | 0.876 | 0.640 |

- **Bias** (scenarios 1-8): M beats HN0 (7 of 8, never worse) and CS (8 of 8).
- **RMSE**: M beats CS (8 of 8). Against HN0 it is **worse in 6 of 8** and no different in 2.
- **Interval**: mean distance from 95% coverage 0.011 (profile) against 0.021 (Wald), so by the rule fixed beforehand the profile interval is the panel's main one.
  The paper reports Wald coverage of 0.89 to 0.94 for its method in these eight cells.
- **No selection present**: no bias is introduced; RMSE rises from 0.292 to 0.327 (S = 15) and 0.171 to 0.197 (S = 50).
- **Wrong publication chances** (true 0.2, entered 0.6): 28% of the bias removed.
- **Selection by p-value**: bias -0.262 against -0.260 unadjusted; coverage 0.876. The paper says the same of all its methods under this kind of selection.
  Copas-Shi was closer there (bias 0.032, RMSE 0.255 against 0.412): its large upward error in these sparse data happens to offset the selection.
- rho sits at its limit in 38% to 81% of data sets: these data say little about rho.
- For 15 studies our bias is somewhat closer to 0 than the paper's (tau2 0.1 / 0.3 / 0.7, 1:1: -0.028 / -0.007 / 0.025 against -0.070 / -0.044 / 0.090); for 50 studies
  the two agree within 0.05. Simulation error explains part of it; the paper's runs start from the true values with one start.

## Limits
- Pmin and Pmax cannot be estimated; the answer depends on them. Any small-study effect is read as selection.
- Selection by size only. The study-level direction is through the true effect, not the observed one or its p-value.
- Fewer than about 10 studies: rough. All studies of equal size: refused. Complete separation: refused.
- CBN is for rare events only; the paper finds it biased when events are not rare (we did not simulate it).
- The simulated conditions follow the paper's own model, which favours the method.

## Wording for the paper
- "We implemented the Copas-Heckman-type sensitivity analysis of Zhou et al. (2026) for exact conditional (hypergeometric-normal) odds-ratio
  models in the browser; it reproduces the 200 published estimates and limits we compared to within rounding."
- "In our simulation the adjustment removed most of the bias when the publication probabilities were correctly specified, at the price of a larger RMSE
  than the unadjusted model in 6 of 8 scenarios, and it did not reduce bias when selection was by p-value."
- "The authors provide R code (github.com/meta2020/remetasa-r); we did not find the method in metafor, meta or metasens." Do not write that R cannot do this.
