# Covariance structure between levels: check against R

Panel "Covariance structure between levels" of the crossed-ma page (`../struct.js`,
`../struct-panel.js`) against `metafor::rma.mv(yi, V, random = ~ inner | outer, struct = )`.

- `struct-reference.R` (metafor 4.8-0, metadat 1.4-0, R 4.5.1) writes one raw file per data set;
  `struct-reference-build.mjs` merges them into `struct-reference.json` and writes three of the
  data sets into the panel as its examples.
- Tests: `hub/shared/tests/unit/crossed-ma-struct-r.test.mjs` (12 tests, every reference case),
  `hub/shared/tests/crossed-ma-struct.spec.mjs` (6 browser tests) and
  `crossed-ma-struct-a11y.spec.mjs` (axe, light and dark).

## What was run

518 fits on 22 data sets: 10 from metadat (`dat.berkey1998`, `dat.ishak2007`, `dat.kalaian1996`,
`dat.assink2016`, `dat.hasselblad1998`, `dat.pagliaro1992`, `dat.senn2013`, `dat.dogliotti2014`,
`dat.craft2003`, `dat.obrien2003`; 10 to 100 rows, 2 to 10 inner levels) and 12 simulated with
`set.seed` (unbalanced, repeated cells, zero heterogeneity, negative correlation, unequal time
spacing, units 1,000 times smaller and larger). Structures ID, CS, HCS, DIAG, UN (up to five
levels), and AR, HAR, CAR where the inner factor is a time point; REML and ML; one mean per level
and a common mean; 22 fits with correlated sampling errors (0.5 and -0.2, V equal to
`vcalc()` to 1e-15) and 8 with t tests.

For every fit the script saves metafor's result, the log-likelihood of an independent R
implementation at metafor's estimates, and the optimum of that implementation found with its exact
matrix-form gradient (`nlminb` from several starts, then Newton steps until the gradient
vanishes).

## Result

| Check | Fits | Largest difference |
|---|---|---|
| Same function: log-likelihood of the page at metafor's estimates | 512 | 1.1e-11 (relative) |
| Page against the exact optimum in R: log-likelihood | 503 | 3.4e-11 (relative) |
| Page against the exact optimum in R: coefficients, variances, correlations (fits without a flat direction) | 449 | 1.7e-10 |
| Page never below metafor or the R optimum | 518 | none below (tolerance 1e-9) |
| Page against metafor's printed coefficients, where metafor reached the optimum (within 1e-7 in log-likelihood) | 451 | 5.3e-6 |
| AIC, BIC, AICc penalty; Q test; number of studies per level | 512 | 1e-8 |
| Profile-likelihood limits against `confint()` | 19 parameters in 7 fits | 2e-3 (R's root-finding tolerance); the profile drops by the chi-square quantile to 1e-6 |

The page's gradient is below 1e-10 (scaled) in 516 fits and below 1e-9 in the other two
(`dat.obrien2003`, UN, ML: singular G).

R's own Newton polish did not settle in 15 of the 518 fits (data in units of 0.001, where
numDeriv's step is too coarse, and three degenerate fits with all variances near 0); those are
compared by log-likelihood only (the page is never below).

## What metafor does differently (recorded, not copied)

- **Stops early.** metafor's log-likelihood is below the page's by more than 1e-10 in 119 fits,
  by more than 1e-8 in 33 and by more than 1e-6 in 6.
- **Data in small units.** `sim_tiny3` (effects around 0.0003): the four HCS fits end 13.4 to
  15.1 log-likelihood units below the optimum, and the four UN fits stop with "Optimizer (nlminb)
  did not achieve convergence". The page gives the same answer in any units (tested).
- **A second local maximum.** `dat.craft2003`, HCS with a common mean: metafor ends at a local
  maximum 9.4 (REML) and 9.7 (ML) log-likelihood units below the highest one found. The page
  starts from several points, also from a larger variance, and reports the higher one.
- **Two more fits that stop with an error**: `dat.kalaian1996` DIAG ML and `sim_zero3` CS ML
  (all variances estimated as 0).
- **Boundaries.** Where the likelihood still rises at a correlation of 1 or -1 (103 of the 518
  fits have some parameter on a boundary) metafor prints a value such as 0.9999999992; the page
  reports the boundary value and names it.
- **CS and HCS** let the correlation go below -1/(m - 1), where G is not a covariance matrix. The
  page follows metafor so that the numbers agree, and warns when it happens (one reference fit:
  `sim_diag4`, HCS, ML, correlation -0.337 with four levels).
- **A level seen in one study only** gets variance 0 in DIAG, HCS, HAR and UN (with a warning;
  45 reference fits). The page does the same and says so in the table.

## Not checked

Unstructured G with more than five levels (more than 15 parameters) is not in the reference; the
panel fits it, and reports when the gradient does not vanish. Profile intervals for unstructured
G with three or more levels (including sparse designs) are not offered because those fits use a
Cholesky factor. Two-level UN fits support profile intervals. WebKit and
Firefox were not run in the cloud container (Chromium only).

## Sparse UN regression

Default metafor constructs a Cholesky covariance before replacing missing-pair correlations
with zero. Fully observed submatrices retain positive-semidefinite constraints; the reported
matrix after replacement can nevertheless be indefinite. Disabling Cholesky for the entire
sparse fit changes the model, so a higher likelihood is not evidence of a better optimum.

`crossed-ma-sparse-un.test.mjs` appends synthetic rows `(y,v,i,o) = (-0.2,0.1,4,separate1)`
and `(0.2,0.1,4,separate2)` to `cs-cases/c0.csv`. Default `rma.mv(y, v, random=~i|o,
struct="UN", method="REML")`, reproduced with R 4.6.0 / metafor 5.2.1, gives log-likelihood
1.34298144978955, pooled-effect SE 0.0358292966746806, and AIC 13.3140371004209.
The test checks each within 1e-6. The d11 fixture in `crossed-ma-free-params.test.mjs` also
checks two-sided likelihood agreement and the determinants of its fully observed triples.
Reproduced with R 4.6.0 / metafor 5.2.1, d11 gives log-likelihood -8.29710330303 in both
the page and default R. Sparse UN retains the Cholesky form; the earlier value near -7.669
came from removing constraints, not an R local maximum. It must not be described as an
optimizer improvement or evidence of parity for the default model.

No additional non-Cholesky starting points were added to the main fit. The existing
main-fit multi-start search and the Cholesky constraints for UN with three or more levels
remain unchanged.

## Profile convergence regression

The synthetic HCS case in `crossed-ma-profile-convergence.test.mjs` has a converged main
fit but failed nuisance convergence during profiling. Previously its reported lower rho
limit was -0.9659213786 with a likelihood drop of 3.0275964595 instead of the required
1.9207294103, and the interval was incorrectly marked reliable. Failed profile evaluations
now return an unavailable likelihood; the affected limit is unavailable and the interval
is marked unreliable. Interior limits also require a likelihood-drop residual within 1e-6.
The independently converged upper limit remains available. The panel and CSV export carry
the reliability warning. The committed HCS reference g11 also had an unconverged profile
at rho = -1 (scaled gradient 3.12), despite matching R's printed bound. Its lower limit is
now unavailable with a warning; its converged upper limit still agrees with the reference.
These synthetic regression inputs are test data, not study findings.

## Saturated and fixed-zero-variance regressions

`crossed-ma-saturated.test.mjs` uses synthetic review fixtures, checked against R 4.6.0 /
metafor 5.2.1. With `yi=[0,1,2]`, `vi=[.1,.1,.1]`, three distinct inner and outer levels,
and separate means, HCS, DIAG and UN use one denominator degree of freedom for t/F inference.
The nonzero means have p-values 0.1949822290 and 0.0998319659 and 95% intervals
[-3.0180547383,5.0180547383] and [-2.0180547383,6.0180547383]. Residual heterogeneity
still has zero degrees of freedom and no p-value.

For UN with `yi=[0,1,2,-.5]`, `vi=[.1,.1,.1,.1]`, `inner=[1,1,2,3]`,
`outer=[s1,s2,s1,s1]`, REML and a common mean, the row guard counts only the active
variance and observed covariances between active levels. Correlations involving fixed-zero
variances do not consume fitted coordinates, but remain in metafor's information-criterion
parameter count. The fit has log-likelihood -16.81044071133, mean 0.6911436314,
5 information-criterion parameters and AIC 43.62088142266.
