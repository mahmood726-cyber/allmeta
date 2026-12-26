# Crossed and multilevel random effects (crossed-ma)

Meta-analysis with several random-intercept terms, each with its own variance: three-level and
four-level (nested) models, crossed (cross-classified) models, and mixtures of the two, with
optional numeric moderators. This is `metafor::rma.mv(yi, vi, random = list(~ 1 | a/b, ~ 1 | c))`.

- Engine: `shared/crossed-ma.js` (`AlmCrossedMa`): REML or ML, Newton and Fisher-scoring steps on
  the exact matrix-form gradient, active set for variances on the zero boundary, profile-likelihood
  intervals for variance components when endpoint validation succeeds.
- Input: a table with a header; `yi` and `vi` (or `sei`), any grouping and moderator columns.
  Headers must be unique after trimming and case folding, including selected coordinates
  and other extra columns. Ambiguous headers are rejected before any rows are constructed.
  Random effects are named as `district/school, year` (nested terms with `/`, crossed terms
  separated by commas, `a:b` for a combination).
- Output: coefficients with tests and intervals, prediction interval, Q test, moderator test,
  variance components with profile intervals, share of variance by grouping (multilevel I2), fit
  statistics; CSV, R script and JSON downloads.

## Checked against R

`validate/crossed-ma-reference.R` (metafor 4.8-0, R 4.5.1) saves 35 fits on six data sets in
`validate/crossed-ma-reference.json`: `dat.konstantopoulos2011`, `dat.assink2016`,
`dat.crede2010`, `dat.white2020` (all from metadat) and two test sets (fully crossed raters and
sites; one with variances estimated as zero). Models: one, two and three terms, nested, crossed,
with an interaction term, with a moderator, REML and ML, z and t tests.

For every fit the script also finds the optimum independently in R from the matrix-form gradient
(Fisher scoring until the gradient is below 1e-12), and saves the log-likelihood and gradient at
metafor's own estimates.

`hub/shared/tests/unit/crossed-ma-metafor.test.mjs` (11 tests):

- against the exact optimum: variance components, coefficients, standard errors within 1e-10,
  log-likelihood within 1e-11;
- against metafor as printed: 1e-6 (variances, coefficients), 1e-7 (log-likelihood, AIC, BIC,
  AICc), Q test 1e-12; metafor stops with a gradient above 1e-8 in most fits, the page never;
- profile intervals: within 1e-4 of `confint()` (R's uniroot tolerance), and the profile deviance
  at each limit equals the chi-square quantile to 1e-7.

Browser checks: `hub/shared/tests/crossed-ma.spec.mjs` (9 tests) and `crossed-ma-a11y.spec.mjs`.

No fault was found in metafor. Where a variance is estimated as zero metafor prints a value near
1e-11; the page gives exactly 0 and says the estimate is on the boundary.

## Panel: covariance structure between levels (`struct=`)

Below the main analysis. For effect sizes that come in a fixed set of kinds within each study
(outcomes, treatment arms, time points): the true effects of one study get a covariance matrix G
over the levels of an inner factor, `metafor::rma.mv(yi, V, random = ~ inner | outer, struct = )`
with `struct` = `ID`, `CS`, `HCS`, `DIAG`, `UN`, `AR`, `HAR` or `CAR`.

- Engine: `struct.js` (`AlmStructMa`); panel: `struct-panel.js`, `struct-panel.css`. The panel has
  its own data box and does not change the main analysis.
- REML or ML; one mean per level (`mods = ~ inner - 1`) or a common mean; z or t tests; Wald tests
  that all means are zero and that all means are equal; optional common correlation between the
  sampling errors of one study (`vcalc(vi, cluster, obs, rho)`); profile-likelihood intervals for
  variances and correlations; a table comparing all eight structures (AIC, BIC, AICc); CSV and R
  script downloads.
- Estimation: Newton steps on the exact matrix-form gradient until every free parameter has a
  gradient below 1e-10; variances are held at or above 0 and correlations inside -1 to 1 by an
  active set, so an estimate on a boundary is reported as exactly 0, 1 or -1 and named as such.
- Conventions taken from metafor, so that the same function is maximised: unstructured G with
  three or more levels uses a Cholesky factor, then replaces missing-pair correlations with 0.
  Fully observed submatrices retain their positive-semidefinite constraints. The replacement can
  make the reported G indefinite; the panel warns when this happens. For the
  other structures only the marginal covariance must be positive definite; with `DIAG`, `HCS`,
  `HAR`, `UN` the variance of a level that occurs in one study only is fixed at 0; a `UN`
  correlation whose two levels never occur in the same study is shown as 0 and marked. HCS/HAR
  fix the shared correlation at 0 when there are exactly two inner levels and at least one variance
  is fixed at 0 because its level occurs in only one study. Separately, they fix the correlation at
  0 when every outer block has only one row. With three or more levels, fixed-zero variances alone
  do not remove the shared correlation parameter, even if only one variance is estimable.

Checked against R: see `validate/README-struct.md`.

## Known correlation matrix between levels (`R =`)

In the main analysis, a random-effects term can have a known correlation matrix between its
levels: `metafor::rma.mv(yi, vi, random = list(~ 1 | species, ~ 1 | species2), R = list(species = Rmat), Rscale = "none")`
(phylogeny, kinship, any matrix the user supplies). The variance of that term is sigma2 times
the supplied matrix, without normalization. R exports preserve this scale and allocate distinct
matrix object names even when grouping names become identical after sanitization.
Variance shares and prediction intervals in the page and R export weight each component by the
supplied matrix's diagonal averaged over observed rows, including repeated groups. For known
matrices, the export explicitly adjusts the prediction interval from `predict(res)` using these
effective variances and the selected z or t critical value. The CSV's "all groupings" estimate sums these effective
variances; individual component estimates remain on the sigma2 scale.
The matrix is typed or pasted under the model fields: first line the column name,
then a header with the level names. A blank leading header cell declares a row-label column:
every row must contain its label and one value per level; truncated rows are rejected.
Without that leading cell, unlabelled matrix rows remain supported. There must be
one line per level; the page checks that the matrix is square, has finite numeric entries
and every level of the data. Each mirrored pair must be symmetric within 1e-10 times the larger
absolute entry of that pair; unrelated entries cannot relax this check. These checks include
unused levels, so the supplied matrix also remains valid for export.
The matrix must have a positive diagonal and be positive definite on the levels
used (levels of the matrix that the data never use are dropped, as metafor does). The same column can
appear twice only when one of the two terms has a matrix and the covariance components remain
distinguishable: copy the column under another name for the ordinary (non-phylogenetic) variance.
Known-matrix fits are refused when their covariance components are linearly dependent (after
removing the fixed effects for REML). A nonidentity matrix alone does not establish identifiability:
for example, a compound-symmetric matrix and an ordinary copy of the same grouping are confounded
under intercept-only REML. Engine: `shared/crossed-ma.js` (`input.R`). Both `fit` and `logLikAt`
reject matrix names that do not match an expanded random-effects term.

Known-matrix fits compare deterministic starts at several variance scales and zero-boundary
solutions, releasing boundary constraints before checking convergence. Profile nuisance fits
use the same search. This is a finite search, not a guarantee of the global maximum; exported
R can reach a different local optimum, so compare convergence and log-likelihoods.
Multiple starts add computation, especially for profile intervals.
Profile root tolerances and initial brackets respect the supplied matrix's scale.
Both endpoints are validated with the full nuisance search, including after a retry.
If validation still fails, the analysis reports an error instead of publishing the interval;
disable profile intervals to inspect point estimates separately.

Checked against R: `validate/crossed-ma-known-reference.R` (26 metafor 4.8-0 fits on 5 data sets
with 7 matrices, REML and ML, moderators, t tests, a matrix with diagonal 2 and extra labels (its known-term variance is 0 in both programs, so the unnormalised `Rscale = "none"` convention is not tested against metafor for a non-zero variance; the archived script uses metafor's default scale, which is identical for unit-diagonal matrices), two
known matrices at once); `hub/shared/tests/unit/crossed-ma-known-r.test.mjs` (11 tests) and
`hub/shared/tests/crossed-ma-known-spatial.spec.mjs`. Against the exact optimum found in R:
1e-10 (largest relative difference 9e-14); against metafor as printed 4e-7 in the log-likelihood.

## Spatial structures (`struct = SPEXP, SPGAU, SPLIN, SPRAT, SPSPH`)

In the covariance-structure panel: rows of one study sit at locations (one or two coordinate
columns, with euclidean, manhattan or maximum distance, or a distance matrix in the engine) and
their true effects are correlated by tau2 * f(d / rho): exponential, Gaussian, linear,
rational-quadratic or spherical. Parameters are tau2 and the range rho > 0. Rows of different
studies are independent; rows of one study at the same location are fully correlated. The mean is
common (no moderators). Engine: `struct.js`.
Kernel and distance combinations are not guaranteed to produce a positive-semidefinite
random-effects covariance. The engine checks the fitted spatial G within each independent
study block using its correlation scale, allowing singular boundaries within numerical tolerance.
Cross-study distances do not affect this check because random effects in different studies
are independent.
An indefinite G is flagged in the fit, the panel warning and the status message. The CSV always
exports the selected fit's `indefiniteG` flag, independently of profiles and comparison. When
true, it warns that the covariance is not positive semidefinite and the fit must not be used
for inference or model selection. Comparison rows also preserve their flags in the table and
CSV export, and an invalid comparison triggers a
warning even when the selected model is valid. Invalid rows retain diagnostic fit statistics
but must not be used for model selection. Optimizer
convergence and agreement with metafor do not establish that G is a valid covariance matrix.
Spatial fits require at least one positive within-study distance. Fits without one are refused
because the range has no effect on the likelihood; distances between studies do not identify it.
Positive distances alone do not establish identifiability. Spatial REML fits with one study
and only one distinct positive distance (relative tolerance 1e-12) are also refused, including
two locations with repeated rows or equidistant locations. REML then identifies only
`tau2 * (1 - f(d / rho))`; the variance and range remain confounded, so the mean's standard
error, interval and p-value cannot be reported uniquely. Single-study `SPLIN` REML fits with
positive tau2 are also refused when the fitted range reaches or exceeds the largest within-study
distance, even with several distinct distances: only `tau2/rho` is identified there.
Single-study `SPSPH` REML fits with positive tau2 are refused when numerically indistinguishable
from the same unbounded variance/range ridge: the cubic covariance correction relative to the
linear term is at most `(max within-study distance / rho)^2 / 3`, and the guard triggers at
1e-8 or below. Finite optimizer termination on this limit does not determine the mean's SE,
interval or p-value. This check runs even with profile intervals disabled and is independent
of distance units. Single-study `SPEXP` REML fits with positive tau2 and range beyond the
largest within-study distance are also refused if the nonlinear correction relative to the
linear term is at most 1e-8 (`max within-study distance / (2*rho)`), or if the covariance
calculation exceeds the existing roundoff budget (`Number.EPSILON * block size *
normInfinity(V+G) * normInfinity(inverse(V+G)) >= 1e-8`). Such fits cannot reliably
distinguish a finite optimum from the unbounded variance/range ridge; mean inference is
withheld even with profiles disabled. These guards do not guarantee identifiability for
every spatial design.
Engine distance matrices must be symmetric within 1e-10 times the larger of each pair of
transposed distances, without an absolute tolerance floor for small distance units.
Spatial R exports use safe internal coordinate names and an explicit mapping to original
headers, including R keywords and names of `data.frame()` arguments.
The panel rejects repeated resolved coordinate columns (including case aliases) before fitting,
so exported R formulas cannot silently deduplicate coordinates used by the page.
When tau2 is zero, the range is not identified; its displayed estimate and profile interval
are unavailable.
Variance profiles compare deterministic range starts based on within-study distances, even when
the first nuisance fit converges: a short-range plateau can lie below the profile maximum.
This finite search does not guarantee a global maximum and adds computation to profile intervals.
Profile limits require converged nuisance fits, adequately conditioned covariance calculations,
and a likelihood drop matching the requested cutoff. If these checks fail, the unresolved limit
is reported as unavailable with a warning; this does not establish an infinite interval.

`SPLIN` and `SPSPH` are zero beyond the range. `SPLIN` can have a likelihood corner when the range
equals a within-study distance; `SPSPH` has a continuous first derivative there. The page tries
nearby within-study distances and checks the free range direction before reporting joint convergence
(both one-sided derivatives at a `SPLIN` corner). Search scales use only within-study distances.
Convergence is a local check, not a guarantee of the global maximum; compare exported R results
and convergence diagnostics.

Checked against R: `validate/spatial-reference.R` (56 cases on 6 data sets: 51 metafor 4.8-0 fits,
5 where metafor stops with an error; REML and ML, three distances, a distance matrix, t tests, nine
`confint()` sets) and `hub/shared/tests/unit/crossed-ma-spatial-r.test.mjs` (13 tests). Page against the independent R
optimum: within 1e-9 in the log-likelihood in the cases that are compared; the test skips a case where metafor or the page ends more than 1e-9 away from that optimum (those are the R faults listed below), so the 1e-9 claim covers only the compared cases.

R faults found (metafor 4.8-0):

- `rma.mv` with `SPLIN` stops with "Optimizer (nlminb) did not achieve convergence" in 5 of the 10
  SPLIN fits; the page fits all of them to the maximum (the independent R optimum is the check).
- In 4 of the 51 fits that metafor does return, it ends below the maximum: `SPLIN` and `SPSPH`, by
  up to 0.054 in the log-likelihood (local optimizer termination, including `SPLIN` corners).
- `confint(res, rho = 1)` returns estimate / 10 as the lower limit of the range whenever the profile
  never reaches the cut-off (6 of the 9 range intervals checked; in the other 3 the profile crosses the cut-off and metafor agrees with the page); the page says "0 (bound)": the
  data do not exclude a very short range.

## Not covered

A full user-supplied V matrix (the panel offers a common correlation only), random slopes, two
structured terms at once (`~ inner | outer` twice), moderators in the structure panel, the
phylogenetic structures `PHYBM`, `PHYPL`, `PHYPD`, a known matrix on a term with `a/b` or `a:b`,
great-circle distances (`dist = "gcd"`), cluster-robust standard errors. Profile intervals are not
given for unstructured G with three or more levels. Dense matrices: slow above about 500 rows,
refused above 2,000 (panel: 1,500).

Series plan: bundle B2 (dependent effects).

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** standalone (no `ma-studies` bus integration).
- **Purpose:** Several variance components: three-level, four-level and crossed models (metafor rma.mv).

## Reproducibility

- The R script and the saved R results this page is checked against are in `validate/`; the tests that compare the page with them are listed above.
- **Download R script** on the page writes an R script that fits the same model to the data currently entered.
- This section was edited by hand: the page has no "Cite as" or "Verify in R" button.

<!-- ALM-AUTO-README-END -->

## Leave-one-cluster-out influence (`influence.js`, `influence-panel.js`)

Panel `#almci`: refits the model above without each level of a chosen column (variance components re-estimated); Cook's distance (full coefficient covariance) and DFBETAS equal `metafor::cooks.distance` / `dfbetas` with `cluster =` to 1e-4 relative on a simulated crossed study x species model with a moderator and on `dat.konstantopoulos2011` with moderator year (metafor 4.8-0, webR). Test: `hub/shared/tests/unit/crossed-influence.test.mjs`. Known-correlation matrices are refused.
