# Leave-one-out influence for the rare-event GLMMs

Page: `rare-events-glmm`, panel "Leave-one-out: does one study drive the result?". Engine: `rare-events-glmm/leave-one-out.js`.

## Verdict
**The accuracy rule fixed before the run was not met as written**, so the pre-set verdict "adds what R lacks" was not earned. The rule asked for
every log odds ratio and standard error within 1e-3 of `metafor::rma.glmm` (5.2.1) wherever both fit. 180 of 183 fits meet it; 3 do not.

A check made **after** seeing this traces all three to R's optimizer, not to the page:
- 2 fits (dat.li2007, UM.FS, differences 0.0025 and 0.0011): the same `rma.glmm` call with tighter optimizer settings gives the page's
  estimate to 2e-6, and the likelihood written out separately in base R is higher at the page's answer than at R's default answer.
- 1 fit (dat.hine1989, CM.EL, without study 3): the estimate agrees to 1e-5, but R returned a standard error of 0.0000007 with a warning.

What can be said:
- metafor has no `leave1out()` or `influence()` method for `rma.glmm`; the page does the refits, for UM.FS, CM.AL and CM.EL.
- For the exact model CM.EL, a hand-written loop over `rma.glmm` with its defaults gave a usable fit for only 2 of 7 data sets of dat.hine1989
  (4 errors, 1 useless standard error) in 14 minutes. The page fits all 7 in under a second and agrees with a base-R integration to 1e-5.
- For UM.FS and CM.AL, a short loop in R does the same job. There the gain is convenience and speed, not a new capability.

## Measures
- Change: log odds ratio with all studies minus the one without study i. DFBETAS: change / SE without i. Cook's distance: (change / SE)².
  The definitions follow `influence.rma.uni`, but from full refits of the model.
- The panel names studies whose removal changes whether the 95% interval excludes 1. It is a sensitivity check, not a reason to drop a trial.

## Checks, fixed before any comparison was run (2026-12-23)
- Reference: a loop that refits `metafor::rma.glmm` without each study, because R has no method for this class.
- Data from metadat: dat.hine1989 (6 trials), dat.egger2001 (16), dat.li2007 (22), dat.nissen2007 myocardial infarction (42; the plan said
  48 by mistake). Models: UM.FS and CM.AL on all four; CM.EL on dat.hine1989 only, because of its run time in R.
- Pass: every log odds ratio and standard error within 1e-3 of R wherever both fit; failures on either side counted and listed.
- Speed is described and is not part of the verdict.

## Results
# R 4.6.0 metafor 5.2.1 lme4 2.0.1 BiasedUrn 2.0.12 
| data | studies | model | both fit | largest difference: log OR | SE | tau² | above 1e-3 | no fit in R | no fit here | R warnings | time in R, s | time here, s | studies whose removal changes the conclusion: here | in R |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| hine1989 | 6 | UM.FS | 7 / 7 | 2.7e-9 | 4.7e-10 | 1.2e-24 | 0 | 0 | 0 | 0 | 6 | 0.1 | 5 6 | 5 6 |
| egger2001 | 16 | UM.FS | 17 / 17 | 4.2e-4 | 7.6e-5 | 2.4e-4 | 0 | 0 | 0 | 12 | 72 | 0.7 | none | none |
| li2007 | 22 | UM.FS | 23 / 23 | 2.5e-3 | 2.1e-4 | 7.8e-4 | 2 | 0 | 0 | 0 | 143 | 1.0 | none | none |
| nissen2007_mi | 42 | UM.FS | 43 / 43 | 3.6e-9 | 6.4e-10 | 6.9e-17 | 0 | 0 | 0 | 43 | 151 | 2.4 | 8 41 42 | 8 41 42 |
| hine1989 | 6 | CM.AL | 7 / 7 | 5.7e-10 | 7.5e-11 | 3.1e-25 | 0 | 0 | 0 | 0 | 2 | 0.0 | 1 3 5 6 | 1 3 5 6 |
| egger2001 | 16 | CM.AL | 17 / 17 | 1.3e-5 | 2.9e-6 | 9.3e-6 | 0 | 0 | 0 | 0 | 6 | 0.4 | none | none |
| li2007 | 22 | CM.AL | 23 / 23 | 7.5e-6 | 1.7e-6 | 5.3e-6 | 0 | 0 | 0 | 0 | 8 | 0.5 | none | none |
| nissen2007_mi | 42 | CM.AL | 43 / 43 | 5.9e-10 | 4.8e-11 | 2.3e-25 | 0 | 0 | 0 | 43 | 12 | 1.1 | 8 41 42 | 8 41 42 |
| hine1989 | 6 | CM.EL | 3 / 7 | 7.0e-6 | 3.1e-1 | 1.4e-4 | 1 | 4 | 0 | 5 | 850 | 0.6 | 3 5 6 | none |

li2007 UM.FS without 4: page -0.58816 (0.14840) tau² 0.17896; R -0.59065 (0.14861) tau² 0.17974
li2007 UM.FS without 21: page -0.62107 (0.16454) tau² 0.21075; R -0.62221 (0.16464) tau² 0.21114
hine1989 CM.EL without 1: R ERROR error in evaluating the argument 'obj' in selecting a method for function 'unname': $ operator is invalid for atom; page fits
hine1989 CM.EL without 3: page 0.60584 (0.30932) tau² 0.00000; R 0.60585 (0.00000) tau² 0.00014
hine1989 CM.EL without 4: R ERROR Cannot fit ML model. Optimizer (nlminb) did not achieve convergence (convergence = 1).; page fits
hine1989 CM.EL without 5: R ERROR error in evaluating the argument 'obj' in selecting a method for function 'unname': $ operator is invalid for atom; page fits
hine1989 CM.EL without 6: R ERROR Cannot fit ML model. Optimizer (nlminb) did not achieve convergence (convergence = 1).; page fits

R time excludes loading packages; both were measured on the same, busy PC, one run each, so read them as orders of magnitude.
`rma.glmm` warned in every dat.nissen2007 fit and in 12 of 17 dat.egger2001 UM.FS fits; the values agree there.

## Which side is off? (added after the comparison)
`diagnose.R`, output in `results/diagnose.txt`:

```
li2007 UM.FS (default = rma.glmm as in r-fits.csv; tight = same call, bobyqa with rhoend 1e-10)
without  0  default -0.579942 (0.146520) tau2 0.174480 logLik -88.9588922 | tight -0.579766 (0.146501) tau2 0.174409 logLik -88.9610268
without  4  default -0.590647 (0.148610) tau2 0.179739 logLik -86.7806735 | tight -0.588160 (0.148398) tau2 0.178958 logLik -86.8063170
without 21  default -0.622206 (0.164641) tau2 0.211138 logLik -81.7321592 | tight -0.621075 (0.164544) tau2 0.210751 logLik -81.7419254
hine1989 CM.EL (base R integration)
without 0  theta 0.578374 se 0.279842 tau2 0.00e+00
without 1  theta 0.565456 se 0.287307 tau2 0.00e+00
without 2  theta 0.673849 se 0.304861 tau2 0.00e+00
without 3  theta 0.605840 se 0.309316 tau2 0.00e+00
without 4  theta 0.646524 se 0.316791 tau2 0.00e+00
without 5  theta 0.525517 se 0.305743 tau2 0.00e+00
without 6  theta 0.443837 se 0.319910 tau2 0.00e+00
li2007 UM.FS, the same 7-point adaptive likelihood written out in base R (study effects maximised out), per answer
without  0  at the rma.glmm answer -102.73486494 | own maximum -102.73486437 at -0.579767 tau2 0.174409
without  4  at the rma.glmm answer -100.64982972 | own maximum -100.64972060 at -0.588160 tau2 0.178959
without 21  at the rma.glmm answer -94.94161861 | own maximum -94.94159881 at -0.621074 tau2 0.210752
```

lme4's own reported log-likelihood is slightly higher at the default answers, which contradicts the separate calculation. We take the separate
calculation as decisive, since its maximum also coincides with the tight lme4 fit and with the page, but did not trace lme4's figure further.

## Downloadable R script
- UM.FS and CM.AL: the `rma.glmm` loop with tight optimizer settings. CM.EL: base R integration, not `rma.glmm`, because of the failures above.
- Run in R on 7 analyses: every fit MATCH (84 of 84 within 1e-3 of the page). UM.FS on dat.hine1989 (7 fits) and dat.li2007 (23);
  CM.AL on dat.hine1989 (7) and dat.egger2001 (17); CM.EL on dat.hine1989 (7), the first 6 trials of dat.li2007 (7) and the 15 trials of
  dat.egger2001 with fewer than 1300 treated patients (16, tau² about 0.2; 4 minutes in R).

## Limits
- Published data sets only; no simulation. CM.EL was checked against `rma.glmm` itself on 2 usable fits, otherwise against our own base-R code.
- `rma.glmm` was run with its defaults. Other optimizers may fit the CM.EL cases that failed; this was not tried.
- Whole-number counts and at least 3 studies. UM.RS is not offered. No residual or hat-value diagnostics.
- Leaving out one study at a time cannot show two studies that mask each other.
- Checked in Chromium only.

## Wording for the paper
"The metafor package offers leave-one-out analysis for several model classes but not for its generalised linear mixed models. We added it for three of
these models. In 183 refits of published data where both programs gave a result, 180 agreed with metafor within 0.001 for the log odds ratio and its standard
error; the other three were traced to early stopping or a failed standard error in the R fit. For the exact conditional model, metafor's default settings gave
a usable result in two of seven fits of one small meta-analysis."

## Reproduce
`Rscript r-reference.R` · `node compare.cjs` · `Rscript diagnose.R`
