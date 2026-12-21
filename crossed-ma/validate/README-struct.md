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

## Profile recovery limitation

The additional HCS fixtures in `profile-limits-reference.json` record metafor's printed
`confint()` limits. Agreement with those limits does not establish that the fitted likelihood
is the global maximum. In `g11` (HCS, REML, common mean), profiling at rho = -0.7 recovers a
log-likelihood of -3.513023, above the fitted -3.982115. The stored limits therefore have an
invalid reference maximum.

The engine marks all intervals from that fit unreliable when any evaluated profile exceeds
the fitted likelihood by more than 1e-7, including intervals returned before the discovery.
The panel and CSV export carry the warning. The fit and limits are not recomputed: refitting
is required before interpreting them. This check detects better evaluated candidates; it
does not certify a global maximum. The regression and offline browser checks are
`crossed-ma-profile-consistency.test.mjs` and `crossed-ma-profile-warning.test.mjs` under
`hub/shared/tests/unit/`.

Finite recovery fits can also switch between local optima: a narrow parameter bracket
alone does not establish a likelihood crossing. The engine checks the returned interior
endpoint and both final bracket sides against the likelihood-drop cutoff (absolute
tolerance 1e-6). A mismatch marks that interval unreliable, with a warning in the panel
and CSV; it does not repair the endpoint or certify the profile optimum. The regression
uses the stored synthetic `g43` fixture with every sampling variance multiplied by 0.7
(`crossed-ma-profile-discontinuity.test.mjs` and `crossed-ma-profile-warning.test.mjs`).

The saved `g11` limits are version-specific metafor 4.8 output, not a reference for all
metafor versions; newer versions may return different limits. The likelihood checks and
unreliable-interval warning still apply.

## Not checked

Unstructured G with more than five levels (more than 15 parameters) is not in the reference; the
panel fits it, and reports when the gradient does not vanish. Profile intervals for unstructured
G with three or more levels are not offered. WebKit and Firefox were not run in the cloud
container (Chromium only).
