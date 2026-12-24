# Fixed selection weights panel (Vevea and Woods sensitivity analysis)

The panel "Sensitivity analysis with fixed selection weights" on the publication-bias page (`#alm-fixw`) refits the
meta-analysis under a step-function selection model in which every weight is given, not estimated (Vevea & Woods
2005). It offers the four Vevea and Woods sets (moderate and severe, one-tailed and two-tailed, as tabled in metafor's
`selmodel` documentation) and the user's own cut-points and weights, with one-sided ("greater", "less") or two-sided
p-values, random effects (maximum likelihood) or equal effects.

R equivalents: `metafor::selmodel(rma(yi, vi, method = "ML"), type = "stepfun", steps = , delta = )` with all `delta`
fixed, and `weightr::weightfunct(yi, vi, steps = , weights = )`.

Files: `../fixed-weights.js` (engine `AlmFixedWeights`), `../fixed-weights-ui.js` (panel),
`fixed-weights-reference.R`, `fixed-weights-reference-build.mjs`, `fixed-weights-reference.json`,
`hub/shared/tests/unit/b3-fixed-weights-r.test.mjs`, `hub/shared/tests/pubbias-fixed-weights.spec.mjs`.

## Method

Only the mean and the between-study variance are estimated. The log-likelihood is maximised directly: a profile over
a grid of the variance (several starts for the mean), then Newton steps on the exact gradient and second derivatives,
with the variance kept at or above 0 and the score brought to zero (below 1e-13 of its scale in every reference fit).
Standard errors come from the exact second derivatives. When the likelihood has several local maxima the highest is
reported and the panel says so (13 of the reference fits).

## Check against R

`fixed-weights-reference.R` (metafor 4.8-0, weightr 2.0.2 from CRAN source, R 4.5.1): 33 data sets (published sets from metadat,
subsets, edge cases, the BCG data in thousandths and in thousands, 14 simulated), 9 sets of weights, 3 kinds of
p-value, 2 models = 1,782 fits. Each fit is run three ways in R: `selmodel` as shipped, `weightfunct` as shipped
("greater" only), and a direct maximisation of the same log-likelihood written out in R (nlminb from several starts,
Newton steps and standard errors from numDeriv).

| Against | Fits | Result |
|---|---|---|
| Direct maximisation in R | 1,755 | log-likelihood within 2.8e-13; mean 9.4e-9 and variance 1.2e-8 (in units of a typical standard error); standard error 7.5e-6; the page is never below R's maximum |
| metafor `selmodel` | 1,782 | 1,580 at the same maximum (mean within 6.4e-4 standard errors, SE within 3.9e-4); in 202 metafor stops below the maximum (by up to 0.43 in log-likelihood; mean off by up to 0.31 standard errors); the page is never below metafor |
| weightr `weightfunct` | 594 | 585 fits, 9 errors; estimates agree to the accuracy of its optimiser (it is up to 0.31 standard errors from the maximum); it gives no standard errors for fixed weights |

The other 27 direct maximisations (random effects, data in thousandths) have no R answer because numDeriv steps to a
negative variance; there the page is checked against the same data in ordinary units, which it reproduces after
rescaling to 1e-9.

## Where R is weak, and what the page does

- **metafor uses 1 for the first weight whatever is passed.** Given weights 0.5, 0.35, 0.2 it fits 1, 0.35, 0.2 and
  still prints 0.5; given 2, 1 it fits no selection at all. Only the ratios of the weights define the model, so the
  page fits the ratios, says so, and its R code divides the weights by the first one.
- **metafor stops short of the maximum** in 202 of 1,782 fits (it starts from the unadjusted estimates and its
  optimiser halts early), most often with many studies or strong selection.
- **metafor's standard errors depend on the unit of the data.** They come from a numerical Hessian: for the BCG data
  in thousandths they are up to 9% off, while the same data in ordinary units agree. The page's are exact and scale
  with the data.
- **metafor holds a small between-study variance fixed** (below `min(vi/10, 1e-4)`, a rule that also depends on the
  unit) when it computes standard errors. The page keeps its own exact rule (fixed only at the boundary 0) and prints
  what metafor would show.
- **A weight of 0.** Under such weights a study in that interval could not have been published. metafor answers
  "Error during the optimization"; the page refuses and names the study. With no study in the interval both fit.
- **weightr** gives estimates only for fixed weights, and its optimiser is loose on some data.
- One standard error of the direct maximisation in R (equal effects, estimate almost 0) is 1.2e-4 off because
  numDeriv's step is relative to the parameter; the page's value there equals a fourth-order difference of its own
  log-likelihood to 1e-7.

## Rebuild

```
Rscript fixed-weights-reference.R > out.txt     # hours in webR for the large sets; ALMFW_ONLY=set1,set2 runs a part
node fixed-weights-reference-build.mjs out.txt [more parts]   # probes are taken from the first file that has them
node --test hub/shared/tests/unit/b3-fixed-weights-r.test.mjs
```

Licence note: metafor and weightr are GPL; this is an independent implementation of the published model, checked
against their output. The reference JSON stores numbers printed by R.
