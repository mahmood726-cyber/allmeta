# R validation for use-case papers B1 (pairwise tools) and B2 (dependent effects)

Run 2026-12-23. R 4.6.0 (Windows), metafor 5.2.1, metadat 1.6.0, meta 8.5.0, fragility 2.0,
lme4 2.0.1, robumeta 2.1, clubSandwich 0.7.0. Page engines were run in headless Chromium
(Playwright) from a local server on this branch, with the same inputs as the use-case text
(`inputs/`). Raw page text is in `page_output/`, R console output in `r_output/`, scripts in
`scripts/` (R: `*.R`; page drivers: `*.py`, need `python -m http.server 8765` in the repo root).

Nothing here was tuned: every page value is what the page printed, every R value is what R printed.

## Findings (page and R disagree, or a definition differs)

1. **rare-events-glmm, UM.RS, Wald-type heterogeneity statistic.** Page 160.6219; R (metafor
   rma.glmm, tight glmer control, tolPwrss 1e-11) 160.8563; stored tight fixture 160.8602; R with
   metafor default control 161.1955. Relative gap to R about 0.15 percent. The estimate, SE, tau2,
   sigma2, likelihood-ratio statistic, logLik and AIC agree to 1e-7 or better; only the Wald
   statistic differs. Not tuned.
2. **metafor default Paule-Mandel stops early.** With defaults `rma(method="PM")` returns tau2
   0.3180937 (log RR, dat.bcg); with `control=list(tol=1e-12)` it returns 0.3180685, which is the
   exact root and equals the page (0.3181) and the stored value. So "equal to R" needs the tolerance
   stated. Same effect for proportion-ma (tau2 1.4247483 default vs 1.4247476 tight; page 1.4247476).
3. **mh-peto random-effects "DL" is not metafor's DL.** The page uses meta::metabin(method="MH")
   with Q around the Mantel-Haenszel estimate: OR 0.4735, tau2 0.3682, Q 163.94 (matches meta
   exactly). metafor `rma(method="DL")` on the escalc log ORs, which the fragility page uses, gives
   OR 0.4736, tau2 0.3663, Q 163.17. Two pages, two meanings of "DL".
4. **Prediction intervals.** metafor `predict()` of a default fit is z-based (UM.FS: 0.155 to 1.453).
   The pages use t with k-1 df (UM.FS: 0.137 to 1.646, equal to the hand formula
   exp(b -/+ t_12 sqrt(tau2 + se^2)) = 0.1369 to 1.6462).
5. **proportion-ma I-squared** is Q-based (99.23), metafor reports 98.86; the Q-based formula in R
   gives 99.2271. Definition, not an error.

## Per-claim table (page value | R value | agree at the shown digits?)

### B1 (dat.bcg, 13 trials)
| claim | R call | page | R | agree |
|---|---|---|---|---|
| influence REML log RR, tau2 | rma REML | -0.7145, 0.3132 | -0.7145323, 0.3132433 | yes |
| influence Cook's D and DFFITS, 13 studies | influence() | e.g. 0.229 / -0.520 for Hart | same, all 26 values | yes (3 dp) |
| influence flags | influence()$is.infl | none | none | yes |
| influence PI | by hand, t_{k-1}, model SE | -1.9953, 0.5663 | -1.9953, 0.5663 | yes (rma+knha gives -1.9960, 0.5670, a different interval; default predict() is z-based, -1.8667, 0.4376) |
| fixed-effect radial: studies with abs(z) over 2 | rstandard | 6 of 13 | 6 of 13 | yes (count only) |
| GOSH FE 8191 subsets, median estimate | gosh() | -0.430 | -0.43028516 | yes |
| GOSH median I2 | gosh() | 87.7% (87.7069) | 87.706891 | yes |
| cumulative PM final | rma PM tol 1e-12 | -0.715 [-1.070, -0.360], tau2 0.3181 | -0.7149682 [-1.0695103, -0.3604260], 0.3180685 | yes (see finding 2) |
| subgroup Q_bw, p | PM per group + FE | 1.92, 0.383 | 1.9172829, 0.3834134 | yes |
| subgroup means | PM per group | -0.541 / -0.958 / -0.423 | -0.5408 / -0.9578 / -0.4226 | yes |
| MH OR | rma.mh | 0.623 [0.575, 0.675] | 0.6228740 [0.5747703, 0.6750036] | yes |
| Peto OR | rma.peto | 0.622 [0.575, 0.674] | 0.6222295 [0.5745681, 0.6738445] | yes |
| MH and Peto Q, CMH, Tarone | rma.mh, rma.peto, mantelhaen.test | 163.94, 167.73, 136.16, 171.76 | 163.94258, 167.73017, 136.16298, 171.75667 | yes (Breslow-Day 171.77 not run live) |
| RE panel DL / REML | meta::metabin MH | 0.4735 [0.3246, 0.6908] / 0.4746 [0.3296, 0.6835] | same, tau2 0.3682281 / 0.3377720 | yes (finding 3) |
| **rare events UM.FS** (the known gap) | rma.glmm UM.FS | log OR -0.7450, OR 0.475 [0.337, 0.670], tau2 0.2949 | -0.7450106, 0.4747 [0.3365, 0.6697], 0.2948910 | yes |
| UM.FS PI | by hand t_12 | 0.137 to 1.646 | 0.1369 to 1.6462 | yes |
| IV plus 0.5 comparison row | rma DL | 0.474 [0.325, 0.690], tau2 0.3663 | 0.4736 [0.3249, 0.6903], 0.3663 | yes |
| UM.RS estimate, SE, tau2, sigma2 | rma.glmm UM.RS tight | -0.76164896, 0.18214135, 0.31985976, 1.86160044 | -0.76164904, 0.18214133, 0.31985975, 1.86160058 | yes (1e-7) |
| UM.RS LRT, logLik, AIC | same | 174.13168, -126.296277, 260.592555 | 174.13158, -126.296277, 260.592555 | yes |
| UM.RS Wald heterogeneity | same | 160.6219 | 160.8563 | **no** (finding 1) |
| fragility index, quotient | fragility::frag.ma DL | 45, 0.00013 | 45, 0.000125928 | yes |
| fragility modification path, all 45 steps | frag.ma sid.iter | listed on page | identical row and arm and direction | yes |
| proportion pooled, CI, tau2, Q | rma PLO PM tol 1e-12 | 0.007467982 [0.003837607, 0.014482760]; 1.4247476; 1552.67 | 0.0074679822 [0.0038376074, 0.0144827595]; 1.424747585; 1552.6655 | yes |
| proportion PI | by hand t_12 | 0.1% to 10.1% | 0.0005028566 to 0.1011450311 | yes |
| tau2 CI QP, BJ, J | meta metagen | [0.1197, 1.1115] [0.1011, 1.6361] [0.1220, 1.1400] | same to 7 dp | yes |
| tau2 CI PL-REML, PL-ML | profile likelihood, own root find on metafor logLik | [0.1153, 0.9647] [0.1051, 0.8339] | 0.1152661 to 0.9646953; 0.1050774 to 0.8339125 | yes |
| HSk, DLIT, SJIT, GENQ, GENQM (1/SE) | rma | 0.24917, 0.31807, 0.31807, 0.3155, 0.35004 | same | yes |
| PMM | rma | 0.34339 | 0.34341 | yes to 2e-5 (iteration stop) |
| model-based I2 and CI | confint | 92.3 [81.9, 97.7] | 92.33 [81.92, 97.68] | yes |
| forest FE, HKSJ, PI | rma | -0.43 [-0.51, -0.35]; -0.71 [-1.11, -0.32]; -2.01 to 0.58 | -0.4303 [-0.5097, -0.3509]; -0.7150 [-1.1091, -0.3208]; -2.0055 to 0.5755 | yes |

### B2 (dat.assink2016, 100 effects, 17 studies)
| claim | R call | page | R | agree |
|---|---|---|---|---|
| three-level REML estimate, SE | metafor rma.mv | 0.4268, 0.1184 | 0.4267994, 0.1184292 | yes |
| variance components | rma.mv | 0.1879, 0.1120 | 0.1878702, 0.1119921 | yes |
| REML logLik, QE | rma.mv | -73.633, 809.46 | -73.6327054, 809.46113 | yes |
| I2 by level | Cheung formula in the page's R code | 58.3, 34.8, 93.1 | 58.31, 34.76, 93.06 | yes |
| PI z and t16 | predict, rma.mv test t | -0.671 to 1.525; -0.761 to 1.614 | -0.6713 to 1.5249; -0.7609 to 1.6145 | yes |
| CR2 SE, df, t, p, CI | clubSandwich coef_test/conf_int | 0.1186496, 15.44762, 3.59714, 0.0025343, 0.17454 to 0.67906 | 0.1186496, 15.44762, 3.59714, 0.0025343, 0.17454 to 0.67906 | yes (1e-8 default optimiser; page equals tight optimiser to 1e-9) |
| profile CIs of variances | confint | 0.08441 to 0.46734; 0.06709 to 0.18101 | 0.08441 to 0.46731; 0.06709 to 0.18101 | yes (3e-5 on one limit; default optimiser) |
| LRT between and within, AIC, BIC | anova, AIC, BIC | 62.8024, 81.8658, 153.265, 161.051 | 62.8024, 81.8658, 153.265, 161.051 | yes |
| moment block (page's own iteration): mu, SE, HKSJ t16 interval, PI, variances, shares | independent R implementation, not a package (`scripts/b2_mom.R`) | 0.552, 0.060, [0.190, 0.914], [-0.645, 1.750], 0.2439 / 0.0460, 78.1 / 14.7 / 7.2 % | 0.552094, 0.059654, [0.189753, 0.914435], [-0.6453, 1.7495], 0.243856 / 0.045982, 78.11 / 14.73 / 7.16 % | yes (reproduces the page's algorithm; not a published method with a package) |
| **robust variance, CORR rho 0.8** (the known gap) | robumeta::robu small=TRUE | 0.3586191137727, SE 0.0891927327350, t 4.020721, df 14.371658, CI 0.1677828 to 0.5494554, p 0.001203215, tau2 0.0862680 | identical | yes (max abs diff 1e-14) |
| CR2 via clubSandwich on the robu fit | coef_test | p 0.001203215 | 0.001203215296 | yes |
| rho sensitivity 0 to 1 | robu at each rho | 0.3583 ... 0.3587; SE 0.0890 to 0.0892; df 14.36 to 14.38 | 0.35826 ... 0.35871; 0.08903 to 0.08923; 14.357 to 14.375 | yes |
| HIER on assink2016 | robu HIER | 0.5315421, SE 0.2183411, df 8.67638 | identical | yes (1e-14) |
| HIER on robumeta hierdat | robu HIER | 0.249825976, SE 0.059440788, tau2 0.068355469, omega2 0.156080189 | identical | yes (1e-14) |
| header-less SE read as variance | robu with vi = SE | 0.354, SE 0.084, df 13.43, tau2 0.0496 | 0.3538, 0.0837, 13.429, 0.0496 | yes (the page reproduces R's number for the wrong input, confirming the hazard is the input convention, not the engine) |

## Not validated here
- Bayesian or WebR "Validate in R" buttons were not pressed (not needed: R was run directly).
- Hat values, covariance ratios, DFBETAS and leave-one-out columns of the influence page, the
  radial per-study values, GOSH subset-by-subset values, the cumulative steps before step 13,
  mh-peto leave-one-out, CM.EL and CM.AL: not compared in this pass.
- dose-response-ma, meta-regression, multivariate-ma and the other pages named as not run in the drafts.
- The UM.RS Wald statistic disagreement (finding 1) is unresolved.
