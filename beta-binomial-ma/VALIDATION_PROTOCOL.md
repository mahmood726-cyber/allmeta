# Validation protocol: beta-binomial meta-analysis (`beta-binomial-ma`)

Pre-registered 4 Dec 2026, before any comparison run. The commit that adds this file is the pre-registration.
Later changes go in the "Amendments" section at the end (A1, A2, ...); the text above it is never edited.

## 1. Method under test
Common-rho beta-binomial model for 2x2 meta-analysis (Kuss 2015, Stat Med 34:1097-1116; the "BBST" model as
described by Felsch et al. 2022, BMC Med Res Methodol 22:319; beta-binomial for odds ratios: Bakbergenuly &
Kulinskaya 2017, Stat Med 36:1715-1734). Each arm j (T or C) of study i:

    y_ij ~ BetaBinomial(n_ij, mu_j, rho),  logit(mu_j) = b0 + b1 * x_j  (x = 1 treatment, 0 control)

with alpha = mu (1 - rho) / rho, beta = (1 - mu)(1 - rho) / rho, Var(y) = n mu (1 - mu) (1 + (n - 1) rho).
One common rho for both arms. b1 is the summary log odds ratio. Arms are treated as independent (no study
effect); studies with zero events in both arms (double-zero) contribute to the likelihood and are NOT dropped.
Fitted by maximum likelihood with rho constrained to [0, 1); rho = 0 is the binomial boundary.
Reported: b1 with Wald CI (inverse observed information) and profile-likelihood CI (LR, chi-square 1 df, 95%),
rho, b0, log-likelihood, k, number of double-zero studies included.

The Kuss (2015) full text is behind a paywall and could not be fetched in this session; the specification
above is taken from the open descriptions in Felsch et al. (2022, PMC9745934) and Bakbergenuly & Kulinskaya
(2017, PMC5434808), and from the R package documentation of aod::betabin and glmmTMB::betabinomial.

## 2. References (R)
- aod 1.3.3 (installed from CRAN on desktop-iljmsi3, 4 Dec 2026): `betabin(cbind(y, n - y) ~ trt, ~ 1, data)`,
  default settings. Its `phi` is rho (Var = n mu (1-mu)(1 + (n-1) phi)).
- glmmTMB 1.1.15.2 (desktop-iljmsi3): `glmmTMB(cbind(y, n - y) ~ trt, family = betabinomial, data)`, default
  settings. Its dispersion theta = alpha + beta, so rho = 1 / (1 + theta). Profile CI via
  `confint(fit, parm = "trt", method = "profile")` where it runs.
- Independent reference (IND), written for this lane and not calling aod or glmmTMB: the same log-likelihood
  written with `lbeta` in base R, maximised over (b0, b1) by `optim` (BFGS, reltol 1e-14) for each rho on a dense
  grid (rho = 0 and 400 log-spaced points in [1e-6, 0.95]), refined with `optimize` (tol 1e-12) around the best
  grid point; profile CI of b1 by `uniroot` (tol 1e-10) on the profile deviance with rho and b0 re-maximised.
- Contrast (reported, not a pass/fail check): metafor 5.2.1 `rma.glmm(measure = "OR", model = "UM.FS")` and
  `model = "CM.EL"` (binomial-normal models, which drop double-zero studies).
- R 4.6.0 on desktop-iljmsi3. Versions are written into `tests/fixtures/oracle.json`.

## 3. Corpus
Real (metadat 1.6.0; treatment arm listed first):
1. `nissen_mi`: dat.nissen2007, treat.infarction / treat.total vs cont.infarction / cont.total (42 studies).
2. `nissen_death`: dat.nissen2007, treat.death / treat.total vs cont.death / cont.total (42; 19 double-zero).
3. `axfors`: dat.axfors2021, hcq_arm_event / hcq_arm_total vs control_arm_event / control_arm_total (33; 15 double-zero).
4. `li2007`: dat.li2007, ai / n1i vs ci / n2i (22).
5. `egger2001`: dat.egger2001, ai / n1i vs ci / n2i (16).
6. `hine1989`: dat.hine1989, ai / n1i vs ci / n2i (6).
7. `damico2009`: dat.damico2009, xt / nt vs xc / nc (16).
8. `lee2004`: dat.lee2004, ai / n1i vs ci / n2i (16).
9. `gurusamy2011`: dat.gurusamy2011, rows with treatment "Aprotonin" (treatment) vs "Control/Placebo" (control),
   paired by study; studies without both arms are omitted and named.

Synthetic (defined in `tests/fixtures/cases.json`):
10. `syn_dz`: 6 studies, 3 of them double-zero.
11. `syn_k2`: 2 studies.
12. `syn_boundary`: homogeneous arms where the MLE of rho is 0.
13. `syn_overdisp`: strongly overdispersed control-arm risks.
14. `syn_one_informative`: one study with events, three double-zero studies.
15. `syn_sparse_ci`: few events, where the profile likelihood for b1 may not close on one side.
Refusal inputs (the app must refuse with a reason):
16. `ref_no_events`: no events in any arm.
17. `ref_sep_T`: zero events in every treatment arm (b1 has no finite MLE).
18. `ref_sep_all`: every treatment participant has the event (b1 has no finite MLE).
19. `ref_nonint`: a non-integer count.
20. `ref_events_gt_n`: events > n in one arm.
21. `ref_negative`: a negative count.

## 4. Quantities and tolerances
Fits (cases 1-15). Against IND (primary):
- b1 (log OR), b0: absolute 1e-5. rho: absolute 1e-5.
- maximised log-likelihood: app >= IND - 1e-8, and |app - IND| <= 1e-6.
- profile 95% CI bounds of b1: absolute 1e-4 (an open bound must be open in both).
- Wald SE of b1: relative 1e-3 against IND's numerical Hessian (rho interior); at the rho = 0 boundary the SE is
  the (b0, b1) information at rho = 0, compared the same way.
Against aod and glmmTMB (parity, where they return a fit without error or convergence warning):
- b1 absolute 1e-3; rho absolute 1e-3; SE(b1) relative 2e-2; log-likelihood absolute 1e-3 (after aligning the
  binomial-coefficient constant).
Refusals (cases 16-21): the app must return ok = false with a reason; what aod and glmmTMB do is recorded.

## 5. Failure classes
- App defect: app differs from IND beyond tolerance, or app fails/refuses a valid input, or app returns a number
  on a refusal input.
- R limitation: aod or glmmTMB errors, warns of non-convergence, or differs from IND beyond the parity tolerance
  while the app agrees with IND.
- Specification ambiguity: the references disagree among themselves for a reason of definition (e.g. a constant in
  the log-likelihood, a boundary convention); recorded, not counted against the app.

## 6. Planted defects (`tests/planted-defects.test.cjs`)
Each mutation is applied to the engine source in memory; the IND comparison must fail for at least one corpus case.
- PD1 double-zero studies dropped before fitting.
- PD2 wrong overdispersion mapping: gamma = rho instead of rho / (1 - rho) in the likelihood terms.
- PD3 sign flip of the treatment indicator.
- PD4 profile CI cut-off 1.96 instead of qchisq(0.95, 1) = 3.841459.
- PD5 off-by-one in the beta-binomial product (k <= y instead of k < y).
Detected / planted is reported.

## 7. What counts as "beats R"
A claim is made only with a `tests/beats-r-*.test.cjs` that runs against the committed oracle fixture, and only if:
(a) aod or glmmTMB, called with default settings, errors, warns of non-convergence, or returns b1 or the
log-likelihood worse than IND beyond the parity tolerance on a corpus input, while the app matches IND; or
(b) the app reports a quantity the R function does not (e.g. aod::betabin gives no profile CI), and that quantity
matches IND; or
(c) the app refuses with a stated reason an input on which an R function returns a number.
If no such case is found for a given axis, the README and PR say so.

## 8. Reporting
Pass counts as n_pass / n_checks with the denominator enumerated by kind (fits x quantities, refusals) and
failures listed by class. Browsers: chromium, firefox, webkit (Playwright), counts per engine.

## Amendments
A1 (4 Dec 2026, after the first oracle run; affects the IND reference on the rho = 0 boundary cases hine1989,
gurusamy2011, syn_k2, syn_boundary, syn_sparse_ci). Root cause: in the first run IND's `optimize` refinement used
the bracket [0, grid point 2], so it could return rho in (0, 1e-6) (it returned 1e-11 to 1e-9). At such rho the
lbeta form subtracts two numbers of order 1e9 to 1e11 and its rounding error (about 1e-6 in the log-likelihood)
exceeded the true log-likelihood gain, so IND reported a spurious interior maximum with a log-likelihood about
1e-6 above the true (binomial, closed-form) maximum, and its SE (optimHess with a step of rho/10) was meaningless
(0.043 instead of 0.553 on gurusamy2011). The app was at the closed-form binomial MLE in all five cases
(checked: identical to logit(sum y_T / sum (n_T - y_T)) - logit(...) to 1e-12). Change: the refinement bracket
is clipped at 1e-6 (the lower end of the pre-registered grid; rho = 0 is still evaluated exactly with dbinom),
and the boundary SE formula is used when rho is exactly 0. The app engine was not changed for this.
A2 (4 Dec 2026; affects only how failed parity checks are labelled in `tests/compare-lib.cjs`, not any number):
the first implementation labelled a parity failure "R limitation" only when R's log-likelihood fell short of IND's.
Section 5 defines it per quantity (R differs from IND beyond the parity tolerance while the app agrees with IND);
the labelling now follows section 5. Example: aod's SE of b1 on nissen_death (0.3655 vs IND 0.3776) with aod's
log-likelihood within 2e-6 of IND.
A3 (4 Dec 2026): metafor's CM.EL contrast needs the BiasedUrn package, which is not installed on the node; the
contrast reports UM.FS only. CM.EL was a contrast, not a check, so no pass count changes.

A4 (15 Dec 2026, post hoc, wider R check): `hub/shared/tests/unit/beta-binomial-ma-r-validation.R` is a second,
exact-derivative R reference (log-likelihood, gradient and Hessian written out; Newton to a gradient of ~1e-12; the
rho = 0 boundary decided by the exact score; SE from the exact Hessian; profile limits as exact roots), run in R 4.5.1
on 69 datasets (11 published, 8 constructed edge cases, 50 seeded simulations; 23 on the rho = 0 boundary). The page
agrees on 1134 of 1134 checks: log-likelihood 1.4e-10, estimates 5e-12, SE 2e-12 (relative), profile limits 1e-10,
LR statistic 7e-10. One simulated dataset has no event in any arm; the page refuses it and the test requires that.
No page fault was found.
