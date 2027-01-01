# Contrast-space projection for network meta-analysis

This directory validates [`shared/nma-contrast-projection.js`](../../shared/nma-contrast-projection.js). The UMD module implements the method description supplied for Wang, Zhang, Jin and O'Connor, *Contrast-Space Projection for Network Meta-Analysis*, arXiv 2604.21994 v2. The paper metadata and worked-example inputs came from the task; the paper itself was not retrieved. No paper text or figures were copied. The authors' CSP-NMA repository was not searched for, read, or executed. No network access or Cochrane data was used. All fixtures except the supplied worked example are explicitly invented test data.

**This is parity with the authors' method as specified in the task, and overlaps netmeta's contribution matrix. It is NOT beyond R:** `netmeta::netcontrib`, `hatmatrix`, and `netsplit` compute related quantities. This does not establish parity with the authors' unexamined implementation. The distinctive implementation choices here are the canonical study-level and study-labelled path allocation, including multi-arm studies, and the explicit design-specific Z model for Q inconsistency.

## API and conventions

```js
var CSP = require('./shared/nma-contrast-projection.js');
var fit = CSP.fit([
  {study: 's1', t1: 'A', t2: 'B', est: 1, se: Math.sqrt(2)},
  {study: 's1', t1: 'A', t2: 'C', est: 2, se: Math.sqrt(2)},
  {study: 's2', t1: 'A', t2: 'B', est: 2, se: Math.sqrt(2)},
  {study: 's3', t1: 'A', t2: 'C', est: 1, se: Math.sqrt(2)}
], {covariances: {s1: [[2, 1], [1, 2]]}});
var result = fit.contrast('B', 'C'); // C minus B
```

The browser global is `AlmNmaContrastProjection`; AMD and CommonJS loaders are supported. The module uses ES5 syntax and ES5 built-ins, has no DOM access, and does not mutate the input. Browser inference of multi-arm covariance needs the existing `nma-multiarm-v1.js` loaded first; CommonJS loads it automatically. That existing dependency uses newer built-ins; an actual ES5-only browser would need its polyfills. Explicit covariance blocks and two-arm studies do not invoke that helper. Browser execution and an ES5 runtime were not verified; Node VM loader tests are not browser tests.

Rows require nonempty string study/treatment labels, finite numeric `est`, and finite positive `se`. Numeric strings are refused. `est` always means `t2 - t1`. A repeated comparison must have a distinct study ID; duplicate unordered pairs within a study are refused. Labels such as `__proto__`, `constructor`, and punctuation are supported. Treatment and study sorting uses JavaScript's fixed UTF-16 string order, not locale collation. `opts.ref` defaults to the first sorted treatment. `opts.basis` optionally supplies an invertible `(T-1) x (T-1)` transform of the reference basis; it changes coordinates, not results.

`fit` returns:

| Field | Meaning |
|---|---|
| `treatments`, `ref` | Sorted labels and reference |
| `thetaNMA[i][j]` | Treatment j minus treatment i; diagonal zero |
| `contrast(a,b)` | Lazy calculation of the target b minus a, refusing identical or unknown labels |
| `Q.net`, `Q.het`, `Q.inc` | Each contains `Q`, `df`, `p`, and `status`; also `Q.rankV`, `Q.pD` |
| `model`, `tau2`, `warnings` | Common effect or explicitly conditional random effects |

Each `contrast` result includes `est`, `se`, `variance`, numeric `coefficients` in original input-row order, and `studyContributions` with signed `contribution`, row indices, supplied-row coefficients, full-pair coefficients, pair labels, balances, and direct weight. A study contribution is a signed effect contribution, **not a percentage**. It sums with other studies to the NMA estimate.

It also returns `direct` allocations, `paths` with weights, ordered treatments, study-labelled segments and their effects, `wDirect`, `wIndirect`, `CDirect`, `CIndirect`, `thetaDirect`, `thetaIndirect`, `varDirect`, `varIndirect`, `varCDirect`, `varCIndirect`, and `covCDirectCIndirect`. `varDirect`/`varIndirect` are variances of the normalised estimates; `varC*` are variances of the unnormalised contributions. A zero-weight normalised estimate and variance are `null`. Total variance includes twice the direct/indirect covariance; these parts need not be independent.

## Covariance and fitting decisions

Studies are independent blocks. Each study's rows are represented by a connected incidence matrix A against its first sorted treatment. With explicit covariance, reduced rows, a full pairwise clique, or an intermediate connected subset are accepted only if their effects and covariance embed coherently in the same `(k-1)`-dimensional contrast space. No rounded inconsistent effects are silently projected away.

`opts.covariances[studyId]` is a matrix over **that study's listed rows in their input order**, with signs matching those rows. Its diagonal must match `se^2`. Symmetry, finite entries, embedding consistency, and positive definiteness on the reduced contrast space are checked. Full pairwise covariance is singular by construction; a full-rank diagonal covariance over a multi-arm clique is refused.

When no block is supplied:

* A two-arm study has variance `se^2`.
* A multi-arm study needs every pairwise row. The existing `AlmNmaMultiarm.buildStudies` and `assemble` functions are reused, unmodified. The supplied pair variances must be sums of nonnegative independent arm variances. Against baseline 0, covariance is `(v_0i + v_0j - v_ij)/2`, equal to the baseline arm variance off the diagonal under this assumption. This implementation checks that assumption at numerical precision; it does not inherit the neighbour's allowance for reporting-rounding inconsistencies.
* Reduced multi-arm rows alone do **not** identify shared-baseline arm variance from their SEs. They require an explicit covariance block. No arbitrary correlation is invented.

Fitting is blockwise GLS in reduced coordinates. For a full-column-rank embedding A and reduced covariance C, `A+ = (A'A)^-1 A'` and `V+ = A+' C^-1 A+`. Thus the module obtains the Moore-Penrose full-row coefficients without a large global eigen decomposition. The canonical calculation independently embeds every study into its complete pairwise representation. Information matrices use diagonally equilibrated Cholesky inversion. Designs are keyed by serialized sorted treatment arrays, avoiding delimiter and prototype collisions.

Reduced Cholesky pivots must exceed `1e-12` after diagonal equilibration. The independent review additionally imposes a conservative precision budget: `8*n*machineEpsilon*||R||inf*||R^-1||inf <= 1e-7`, where R is the equilibrated matrix. This is a conditioning guard, not an eigenvalue-based rank estimator or a promise of that accuracy for every downstream quantity. Covariance symmetry uses relative tolerance `1e-12`; covariance diagonal/embedding and inferred-arm coherence use relative `1e-10`. Effect coherence uses `1e-10 * max(1, max(abs(y)))`. Nonfinite intermediate results and numerically singular/ill-conditioned matrices refuse with `RangeError`. No ridge or silent rank truncation is applied. These are numerical tolerances, not permission to treat rounded or incoherent study data as exact.

## Canonical decomposition

Full pair `u:v` denotes v minus u, but its balance-incidence column has +1 at u and -1 at v. For each target, balances are obtained from the full-representation coefficients. Direct allocation takes `min(supply[a], demand[b])` in each study. The remaining supply/demand pair with largest minimum is allocated next. Ties within `1e-12` use sorted `(from, to)` labels.

Residual edges retain their study labels and are sorted by `(from, to, study)`. A max-min Dijkstra search finds the largest bottleneck; among paths tied within `1e-12`, ordered breadth-first search takes the fewest segments, then the lexicographically first edge sequence. The bottleneck is subtracted from all segments, and extraction repeats. Weights at or below `1e-12` are treated as numerical zero. The loop is bounded by the number of edges. Relabelling can change tied path identities under this declared rule, but not the checked target/study results.

Every requested contrast asserts weight normalisation at absolute `1e-10`. Following the independent review, estimate reconstruction uses `1e-10` times the largest of 1, the input effect magnitude, the target magnitude, and `abs(CDirect)+abs(CIndirect)`. Variance is reconstructed from the signed weighted full-pair vectors with the full covariance and must match GLS at relative `1e-10`, with no unit-sized absolute floor. Tests also reconstruct every study's signed contribution from the direct allocations and path segments.

**Covariance-domain limitation:** coherence and positive definiteness alone do not guarantee that the prescribed nonnegative path decomposition exists. For example, reduced AB/AC covariance `[[1,-0.9],[-0.9,1]]` in study s1, plus independent unit-variance AB and BC studies, can leave residual circulation for target AC. With effects `(1,2)` in s1, AB=3 and BC=1 in the other studies, GLS is defined, but the requested extraction cannot exhaust the flow. `fit` provides the GLS matrix; `contrast('A','C')` throws a `RangeError` with `code='CSP_RESIDUAL_CIRCULATION'`. The error now includes `projection` (estimate, SE, variance, row coefficients and signed study contributions) and `residualEdges` (study-labelled remaining flow and effects), but no direct/indirect percentages. Its message identifies the target and explains the covariance domain and next steps. It does not discard cycles. See **Review findings** for a positive-correlation example and measured domain coverage.

## Q and conditional random effects

The design-specific model pools each distinct study treatment set in its own baseline coordinates. It has `pD = sum_designs(k_design-1)` parameters. Blockwise reduced GLS gives fitted network and design means, and the three residual quadratic forms give net, within-design heterogeneity, and between-design inconsistency Q. Their degrees of freedom are `rankV-(T-1)`, `rankV-pD`, and `pD-(T-1)`. Q additivity is asserted at `1e-9 * max(1, abs(Qnet), abs(Qhet)+abs(Qinc))`; integer degrees of freedom must be nonnegative and additive. Rank is the sum of accepted study contrast dimensions. Additional rank deficiency inside a reduced block is refused, not counted as a lower-dimensional study.

For common effects, p-values use a regularised incomplete gamma implementation: a power series below `x=a+1`, otherwise a continued fraction for the upper tail directly. There is no statistics-library dependency. `df=0` gives `p=null` and `status='no test available'`. Two treatments reduce to inverse-variance pooling and Cochran's Q.

Random effects are **conditional only**:

* `{model:'re', tau2: value}` adds the supplied nonnegative tau2 to each reduced variance and tau2/2 to each off-diagonal covariance. Existing covariance blocks in this form describe sampling covariance.
* `{model:'re', covariances: allStudyBlocks}` without `tau2` treats every supplied block as the already constructed V(tau2); `se` must describe its diagonal. A block for every study is required.

There is no automatic tau2 estimator here. A caller may supply an external DL estimate as `tau2`. Tau2 uncertainty is never propagated. All three random-effects Q p-values are null, including at tau2=0; their status labels them conditional descriptive diagnostics with no chi-squared reference distribution.

## Verification and reproducibility

Executed offline with Node 24.15.0, Python 3.13 / NumPy 2.4.4, R 4.6.0, and netmeta 3.6-1 (packageVersion reports `3.6.1`). The R startup printed locale-setting warnings; it completed successfully. Paths are resolved from this repository, and generated temporary files stay under `.codex-scratch/csp/`.

```powershell
# RSCRIPT is the caller's installed Rscript executable path.
python -I validation/nma-contrast-projection/oracle.py --rscript "$env:RSCRIPT"
python -I validation/nma-contrast-projection/oracle.py --check
node --test hub/shared/tests/unit/nma-contrast-projection.test.mjs
node --check shared/nma-contrast-projection.js
```

[`oracle.py`](oracle.py) defines invented fixture inputs and uses dense `numpy.linalg.pinv` on full singular V. [`oracle.R`](oracle.R) independently builds X and design-specific Z from CSV inputs, uses a symmetric eigen pseudo-inverse and base-R solves, and then separately calls netmeta. Neither oracle reads JS answers; R never reads NumPy answers. The JSON writer in R is base R. [`reference.json`](reference.json) contains fixture inputs, both oracle outputs, R chi-squared probabilities, netmeta results, and version metadata. Node tests use these saved references; the commands above regenerate them with live local R and Python. The following table records the original implementation's validation; current results and the changed numerical/performance contracts are in **Review findings**.

| Check | Coverage | Tolerance / result |
|---|---|---|
| Original Node unit suite (before independent review) | 110 tests, zero skipped | 110 passed, 0 failed; current suite below |
| Independent R and NumPy | 9 fixtures, all 137 unordered target pairs each; coefficients, estimates, variances, study contributions, Q, dfs | `1e-10`; `1e-8` allowed only for near-singular fixture |
| Worst oracle error, ordinary fixtures | Maximum over estimates, variances, coefficients and Q | NumPy `1.12e-14`; R `2.85e-14` upper bounds |
| Near-singular pseudo-inverse fixture | Reduced covariance eigenvalue about `1e-5` versus about 2 | NumPy `4.53e-12`; R `4.75e-12` upper bounds |
| netmeta common-effect estimates and variances | All 137 pairs, all 9 fixtures | `1e-8`; worst observed error below `1.01e-12` |
| Signed study effects aggregated to designs vs Ruecker hat matrix | All 137 pairs | `1e-8`; worst below `3.03e-13` |
| Gamma survival vs R `pchisq` | 88 `(Q,df)` points, df 1 to 1000, plus df=0 and far-tail tests | Absolute `1e-10` |
| Invariance | Every fixture: relabelling, study/row order, signed flips, reduced/full representations, changed reference and nonsingular basis, scaling | `1e-10`, near-singular `1e-8` |
| Refusal / domain-boundary cases | 30 tests, including covariance failures, disconnected graph, invalid inputs, df/targets, and residual circulation | Expected plain `RangeError` or specified circulation error |
| Normalisation and reconstruction | Every fixture/target and performance target | Weights, estimate, total variance `1e-10`; Q additivity `1e-9` |
| Performance, fit plus **every pair** | 20 treatments / 60 studies / 190 pairs | 0.198 s observed |
| Performance, fit plus **every pair** | 50 treatments / 200 studies / 1,225 pairs | 6.774 s observed, required below 10 s |
| Mutation / fail-first | One `min` to `max` direct-allocation mutation, paper target AB | Rejected: `Study balance allocation failed` |

Performance figures are observations from this machine, not universal guarantees, and include all reconstruction assertions in the test harness. The initial full 50-treatment traversal took 33.2 seconds; adjacency-based widest-path traversal reduced it without changing tolerances or input fixtures. It took 3.590 seconds before adding the extra per-study reconstruction assertions, and 6.774 seconds with those assertions. A denser 15-treatment/40-study candidate exceeded the 30-second R contribution-call limit. The final independent-oracle random fixture uses a fixed-seed spanning tree plus six extra edges (15 treatments, 20 studies), for which both netcontrib methods complete. The separate 50/200 performance fixture remains unchanged.

The fail-first demonstration is `.codex-scratch/csp-mutation.mjs`: it changes exactly one `Math.min(supply[ia], demand[ib])` to `Math.max(...)` in memory, evaluates the mutated module, and verifies that the paper's AB contrast refuses. It never modifies the production file. The worked BC contrast alone would not catch this mutation because its two balances are equal.

## Worked example, asserted

Inputs are ABC contrasts `(AB,AC)=(1,2)` with covariance `[[2,1],[1,2]]`, a separate AB=2 with variance 2, and a separate AC=1 with variance 2. The implied ABC BC=1. Tests contain the hand derivation: information is `[[7,-2],[-2,7]]/6`, its inverse is `2*[[7,2],[2,7]]/15`, and the BC target vector is `(-1,1)`.

| Quantity for BC (C versus B) | Asserted result |
|---|---|
| NMA estimate; variance | `1/3`; `4/3` |
| Full coefficients, AB1 / AC1 / BC1 / AB2 / AC3 | `(-2/9, 2/9, 4/9, -1/3, 1/3)` |
| Reduced coefficients, AB1 / AC1 / AB2 / AC3 | `(-2/3, 2/3, -1/3, 1/3)` |
| Direct | `(2/3) * BC1`; weight `2/3`; estimate 1; variance 2 |
| Indirect | `(1/3) * (-AB2 + AC3)`; B -> A in s2, A -> C in s3; weight `1/3`; estimate -1; variance 4 |
| Q net / het / inc | `2/3`, `0`, `2/3` |
| df net / het / inc | `2`, `0`, `2` |
| Net/inc p | `exp(-1/3) = 0.716531310573789`; supplied paper description rounds to 0.717 |

## What was compared with netmeta, and why results differ

Netmeta receives `TE=-est` because its TE orientation is treatment 1 minus treatment 2. Row identities and any internal pair reversals are explicitly checked and aligned. Estimates and variances agree for all fixtures.

For signed contributions, `hatmatrix(method='Ruecker')` is extended to all target pairs through the treatment design, its columns are multiplied by the corresponding study effects, and the resulting study terms are aggregated by treatment-set design. These **signed effect contributions** agree. Raw per-row coefficients need not agree in a redundant multi-arm clique: netmeta's edge-weight representation and the Moore-Penrose representation can differ by within-study cycle vectors. Tests verify that the coefficient difference has zero treatment balance within each study. Maximum coefficient differences are 0.152445 in multiarm34 and 0.333325 in near_singular, while their study/design effects agree. Equal-variance paper coefficients agree directly.

`netsplit(method='Back-calculation')$prop.common` is the installed version's direct proportion field (not `prop.direct`). Tests verify its variance-ratio construction: `Var(NMA) * sum_direct(1/se^2)`. That ratio and the canonical study-balance minimum agree for two-arm fixtures. In a multi-arm study, correlated information can be assigned differently between direct and indirect routes. The canonical minimum does not generally equal the inverse-variance ratio. This is a difference of definitions, not evidence of an error in either implementation.

| Fixture | Targets | Direct proportions agree / differ, at `1e-8` |
|---|---:|---:|
| two_treatment | 1 | 1 / 0 |
| star | 6 | 6 / 0 |
| loop | 3 | 3 / 0 |
| paper | 3 | 1 / 2 |
| multiarm34 | 10 | 2 / 8 |
| repeated | 3 | 3 / 0 |
| random15 | 105 | 105 / 0 |
| large_inconsistency | 3 | 3 / 0 |
| near_singular | 3 | 1 / 2 |
| Total | 137 | 125 / 12 |

Every direct-proportion difference is listed below (fractions, not percentages):

| Fixture / target | Canonical | netsplit |
|---|---:|---:|
| paper AB | 0.866666667 | 0.933333333 |
| paper AC | 0.866666667 | 0.933333333 |
| multiarm34 AB | 0.469107551 | 0.548158935 |
| multiarm34 AC | 0.717391304 | 0.744851259 |
| multiarm34 BC | 0.903508772 | 0.938888889 |
| multiarm34 BD | 0.861174676 | 0.916704805 |
| multiarm34 BE | 0.562547674 | 0.596941960 |
| multiarm34 CD | 0.594202899 | 0.656114925 |
| multiarm34 CE | 0.434782609 | 0.489702517 |
| multiarm34 DE | 0.654462243 | 0.695143656 |
| near_singular AB | 0.666671111 | 0.666674444 |
| near_singular AC | 0.666671111 | 0.666674444 |

For paper AB, the canonical direct allocations are 0.4 from ABC and 7/15 from AB2, summing to 13/15. Netmeta uses NMA variance 14/15 divided by direct pooled variance 1, giving 14/15. For the requested paper BC target, both constructions instead give 2/3.

The `netcontrib` comparisons are a **separate, nonnegative attribution comparison**, not the signed effects above. For that comparison only, a canonical direct edge gets its weight and each segment of a canonical path gets `pathWeight / segmentCount`. These shares sum to one. They are aggregated either by unordered comparison, or by study and then design. Dividing by path length is used only for this comparison table, never for the canonical effect estimator.

Both `netcontrib(method='shortestpath')$common` and `netcontrib(method='randomwalk')$common` were compared at the comparison level on every fixture. The shortestpath study table was also aggregated to designs wherever returned. Maximum absolute differences in fractional shares are:

| Fixture | Comparison shares vs shortestpath | Comparison shares vs randomwalk | Study/design shares vs shortestpath |
|---|---:|---:|---:|
| two_treatment | <1e-10 | <1e-10 | Unavailable |
| star | <1e-10 | <1e-10 | <1e-10 |
| loop | <1e-10 | <1e-10 | <1e-10 |
| paper | 0.222222222 | 0.222222222 | <1e-10 |
| multiarm34 | 0.392254924 | 0.392254924 | 0.033309002 |
| repeated | <1e-10 | <1e-10 | <1e-10 |
| random15 | 0.044208590 | 0.046607966 | 0.044208590 |
| large_inconsistency | <1e-10 | <1e-10 | <1e-10 |
| near_singular | 0.166663611 | 0.166663611 | <1e-10 |

The paper's BC canonical allocation puts 2/3 on BC1 and 1/6 on each of AB2 and AC3 for this attribution comparison. Netcontrib's comparison matrix instead gives BC=4/9 and AB=AC=5/18: multi-arm information is redistributed across the triangle's comparison edges. Its study-level table recovers the same study shares in this example. In multiarm34, multiple overlapping multi-arm studies plus different route allocation also change design shares. In random15, all studies are two-arm: the differences arise from widest-bottleneck paths versus shortest paths or random-walk averaging over possible paths, demonstrating that contribution-matrix differences are not exclusively a multi-arm issue. Unique/simple routes in the star and triangle fixtures agree. No difference is forced to zero or labelled an error of netmeta.

One explicit external limitation remains: on two_treatment, `netcontrib(method='shortestpath', study=TRUE)` reports `no rows to aggregate`. Retrying with `study=FALSE` yields the comparison matrix, which was compared. Its study-level contribution matrix was not verified. Randomwalk does not return a study table in these calls; its comparison matrix was checked. The independent Ruecker hat-based study/design comparison succeeds on all nine fixtures.

## Review findings

Independent adversarial review on 2027-01-01, using the committed branch as the baseline. No network, author repository, commit, push, UI change or portfolio-status change. All added inputs are invented numerical test fixtures, not research results. The paper was not present in the searched local locations (repository/scratch, C: Downloads/Documents, F: Downloads/Documents/E156/E156_Library/ProjectIndex). Consequently **the paper's own general-case wording was not checked**. The Proposition 2.3 scope comes from the user's summary; the algebra and counterexample below are independent derivations, not quotations or a claim about the authors' implementation.

### Defects and minimal changes

| Severity | Input and expected result | Observed on committed baseline | Fix / regression |
|---|---|---|---|
| P1 — valid inputs falsely refused | New repeated-four-arm fixture with SEs multiplied by `1e-6` or `1e6`, with and without matching outcome scaling; explicit and inferred covariance. GLS scales predictably. | 5 of 8 combinations refused at Q additivity, estimate reconstruction or variance reconstruction solely because of absolute tolerances. A mixed-scale multi-arm star also refused. | Scale-aware Q/effect checks and relative variance check. All eight scaling cases and the mixed star now pass, against independent answers. Unitless flow tolerances remain unchanged. |
| P2 — late conditioning failure | Reduced `C=[[1,1-d],[1-d,1]]`, `d=1e-8,1e-10,1e-12`; correlated AB/AC plus independent BC. Either accurate output or an early numerical-domain refusal is required. | Positive Cholesky pivots alone passed these blocks. Failure appeared later as Q additivity, normalisation or projection-estimate errors; for some inputs `fit` had already exposed theta. | Equilibrated condition budget before exposing the fit. These cases now fail early with a conditioning message. `d=1e-4,1e-6` remain accepted and match the independent two-estimate pooling formula; `1e-14` and zero remain refused. No rank reduction or regularisation. |
| P2 — unactionable general-covariance refusal | Coherent positive-correlation adjusted-contrast example below. Valid GLS should remain accessible; path-only shares must not omit a nonzero cycle. | Generic residual-circulation error obscured which target/edges failed and made target variance/coefficients inaccessible through `contrast`. | Retained the mathematically necessary refusal, with target, code, GLS projection and residual edges. Message says to verify covariance and use a method retaining cycle contributions, without changing justified covariance to force percentages. |
| P3 — benchmark measured validation overhead | 50 treatments / 200 studies / every pair. Measure module work separately from exhaustive assertions. | The original 10-second wall-time assertion passed initially (7.689 s) but failed at 10.492 s and 20.305 s during review. It charged the expensive per-study/path assertions and scheduling delays to the module. | Kept all assertions; retained a 10-second budget on measured module CPU work and separately logged total wall time. Final run: 4.151 s module CPU, 13.379 s wall including validation. This is not a 10-second wall-time guarantee. |

The committed code was loaded **in memory** with `git show HEAD:shared/nma-contrast-projection.js` for fail-first regression verification; the working-tree module was never reverted. Original suite: **110/110 passed**. New review tests against the committed implementation: **19 passed, 10 failed**. Patched combined suite: **139 passed, zero failed/skipped**. The ten failures cover the six scaling refusals, three late conditioning failures and missing actionable circulation diagnostics. Syntax and whitespace checks also pass. The validation timer change does not remove any numerical assertions.

### Independent projection, Q and degrees of freedom

[`review.py`](review.py) creates ten new networks. It constructs the full singular V, full treatment incidence D, an orthonormal sum-zero basis B from SVD, and a separate design-specific Z. It evaluates `W=pinv(V)`, `P=B*(B'D'WDB)^-1*B'D'W`, and three quadratic forms from network/design fitted values. It computes canonical direct weights directly from `-D_k' p_k`, independently of the JS flow algorithm. Full-row coefficients, estimates, variances, signed study effects and every Q/df are compared. The 80 target pairs have maximum estimate/variance/coefficient/direct-weight discrepancy `2.67e-15`; Q/df checks pass at `1e-10`. Q values below are rounded display values; tiny numerical zeros are displayed as 0.

| New fixture | Coverage | Q net / het / inc | df net / het / inc |
|---|---|---|---|
| review_three | Unequal-variance three-arm plus BC and AC | 0.534603659 / 0 / 0.534603659 | 2 / 0 / 2 |
| review_four | Four-arm plus AD and BD | 0.713636364 / 0 / 0.713636364 | 2 / 0 / 2 |
| review_five | Five-arm plus BE and CD | 0.443529412 / 0 / 0.443529412 | 2 / 0 / 2 |
| review_repeat_design | Two four-arm studies sharing a design, plus AC | 4.97386791 / 4.55417154 / 0.419696373 | 4 / 3 / 1 |
| review_shared_pair | ABC and two AB studies | 3.9 / 2.5 / 1.4 | 2 / 1 / 1 |
| review_multiarm_star | ABC, ADE, AFGH meeting at A | 0 / 0 / 0 | 0 / 0 / 0 |
| review_tree | AB, BC, BD, DE and repeated BC | 0.385714286 / 0.385714286 / 0 | 1 / 1 / 0 |
| review_inconsistent_loop | Inconsistent AB–BC–AC, repeated AC | 12.2922559 / 0.0842105263 / 12.2080454 | 2 / 1 / 1 |
| review_re_multiarm | Five-arm, three-arm and DE, tau2=0.63 | 1.28233841 / 0 / 1.28233841 | 3 / 0 / 3 |
| review_two | Three studies, two prototype-like treatment labels | 3.54202899 / 3.54202899 / 0 | 2 / 2 / 0 |

The star has within-study pairwise triangles but no between-design inconsistency degrees of freedom. The ordinary tree correctly has `df_inc=0` despite repeated-edge heterogeneity. Random-effects Q tests remain unavailable; these are conditional GLS diagnostics. Normalisation, effect/variance reconstruction, individual study reconstruction, repeated-call determinism and deep-frozen input checks all pass on the new fixtures.

### Which covariance inputs leave circulation?

For ordinary independent arms, reduced `C_ij=v_baseline` off-diagonal and `C_ii=v_baseline+v_i`. This includes unequal arm variances. Adding tau2/2 to every arm gives the usual RE covariance and stays in this class. Exact pair-SE-derived covariance also stays in this class when the pair variances really are arm sums. Positive correlation alone does **not** establish membership.

A small, entirely invented, positive-correlation counterexample uses reduced AB/AC effects `(0.4,1.1)` with `C=[[1,1.5],[1.5,4]]`, plus independent AB=1.3 and BC=-0.2, each with variance 1. The block is SPD, with determinant 7/4. The implied full pair variances are AB=1, AC=4, BC=2; thus it can also be specified by complete pair SEs `(1,2,sqrt(2))`. These are coherent *contrast* variances but imply independent arm variances `(1.5,-0.5,2.5)`. They are incompatible with independent raw arms, but a correlated/adjusted contrast model need not have that interpretation. Without an explicit block, the module intentionally refuses the independent-arm inference for these SEs.

For target AB, independently:

* `C^-1=[[16,-6],[-6,4]]/7`, network information `I=[[30,-13],[-13,11]]/7`, and `I^-1=[[11,13],[13,30]]/23`.
* Row coefficients `(AB_adj,AC_adj,AB_other,BC_other)=(14,-2,11,2)/23`; target variance `11/23`; estimate `17.3/23`.
* Adjusted-study balances `(A,B,C)=(12,-14,2)/23`. Direct AB weight is `12/23`, plus `11/23` from the AB-only study: already 1.
* Remaining edges are C→B in the adjusted study and B→C in the other study, each weight `2/23`. Their cycle contribution is `(-0.7-0.2)*2/23=-1.8/23`.
* Direct-only contribution is `19.1/23`, **not** the GLS estimate. Dropping the cycle would be wrong even though the direct weights already sum to one. A general extension needs a cycle term and its variance/covariances or a different signed decomposition; it cannot be fixed by renormalising the path weights. Such an extension is not attributed to the unavailable paper or silently introduced here.

This example still circulates after tau2=0.2; tau2=1.2 makes the implied arm variances positive and the decomposition succeeds. RE preserves the arm-based guarantee when the sampling covariance is arm-based; it does not generally repair an arbitrary correlated block.

Fixed-seed sweep (`260421994`): 100 invented connected six-treatment/eight-study networks per class, all 15 targets each. Three- to five-arm studies are mixed with two-arm studies. The last column counts path-identity changes after reversing treatment-label order (and mapping results back), among successfully decomposed targets.

| Covariance class | Networks with circulation / 100 | Targets refusing / 1500 | Path identities changed |
|---|---:|---:|---:|
| Independent arms / shared baseline | 0 | 0 | 8 |
| Exact pair-SE-derived arm covariance | 0 | 0 | 5 |
| Independent arms plus tau2=0.47 | 0 | 0 | 4 |
| Positive-entry correlated reduced SPD blocks | 93 | 716 | 2 |
| General reduced SPD blocks | 98 | 1151 | 1 |
| Equal arm variances, frequent ties | 0 | 0 | 139 |
| SEs rounded to three decimals, explicitly reconstructed covariance | 0 | 0 | 4 |

**User impact:** ordinary independent-arm NMA inputs are supported; the requested common covariance forms did not hit circulation in this sweep. Valid adjusted/correlated contrast inputs can readily hit it, including with positive covariance. The constructed stress-class rates are not estimates of prevalence in published networks or users. Rounded multi-arm SEs may separately fail the strict *implicit independent-arm* inference: the rounded sweep supplies explicit covariance and does not claim otherwise. Check contrast orientation, row order, SE diagonals and the scientific covariance model; retain a justified correlated covariance and use `error.projection` for GLS when path shares are unavailable.

### Tie order and direct proportion

The direct proportion is fixed **before** residual allocation: `sum_k min(max(balance_k[a],0),max(-balance_k[b],0))`. Neither residual-pair tie order nor path tie order appears in this formula. Therefore changing those orders cannot change the mathematical direct proportion. The sweep reverses lexical treatment order, exercising both pair and path ordering. Across successful paired outputs the maximum direct-weight change is `1.25e-14`, numerical noise; equal-arm tied networks show 139/1500 path-identity changes but only `3.56e-15` maximum direct-weight change. Path identity is convention-dependent; the direct proportion, estimator and study contributions are not. Repeated identical calls on all 80 new oracle targets are exactly equal.

### Independent netmeta rerun and hand derivation

[`review.R`](review.R) uses installed netmeta 3.6-1 (R package version `3.6.1`), reads only input CSVs, and independently reruns `netmeta` and `netsplit`. It does not call the old R oracle or read JS answers. It checks all 137 original and 80 new targets, including the conditional RE fixture at preset tau. Largest estimate/variance discrepancy is `1.01e-12`; largest discrepancy from `prop.common=Var(NMA)*sum_direct(1/se^2)` is `8.33e-12`. All **12 original direct-share differences** are reproduced, including their signs and magnitudes. [`review-definitions.json`](review-definitions.json) additionally recomputes the original fixtures' canonical balances with the new NumPy oracle; the module agrees within `1e-8`.

For the supplied paper fixture's AB target, use baseline coordinates `(B-A,C-A)`. The ABC inverse covariance is `[[2,-1],[-1,2]]/3`, and the two other studies add `diag(1/2,1/2)`. Hence `I=[[7,-2],[-2,7]]/6`, `I^-1=[[14,4],[4,14]]/15`, and `u=I^-1*(1,0)=(14,4)/15`. ABC's reduced coefficients are `(8,-2)/15`; its treatment balances are `(6,-8,2)/15`. Direct allocation from ABC is therefore `min(6,8)/15=6/15`. The separate AB study contributes `7/15`; AC contributes no direct AB weight. Canonical direct proportion is **13/15**. Marginal direct AB precision is `1/2+1/2=1`, and network variance is `14/15`, so netsplit's variance ratio is **14/15**. The discrepancy follows from the definitions; it is not a sign, covariance, or coefficient bug.

### Other numerical checks and limits

* New R tail reference: 4,805 pchisq points, every integer df 1..600, Q from zero and tiny values through 100*df plus explicit extreme tails. Maximum absolute error `2.41e-13`; maximum relative error `5.88e-13` for reference tails at least `1e-300`. Smaller/underflow tails are checked on an absolute scale. `df=0` returns null, including Q=0 and large Q. No gamma change needed.
* T=2, mixed SE scales `1e-6` and `1e6`, prototype treatment/study labels (`__proto__`, `constructor`, `toString`), frozen rows and nested covariance arrays pass. No mutation/prototype defect found.
* Independent new 50-treatment/200-study network: 151 three-arm and 49 two-arm studies (502 rows), all 1,225 targets validated. Observed fitting took 18–38 ms; total fit/all-target computation **including exhaustive reconstruction assertions** ranged 12.7–23.4 s across review runs (final run 13.315 s). The original two-arm benchmark's final separately measured module CPU is 4.151 s. These are machine/load observations, not UI latency guarantees.
* No paper-text validation, author-code parity, empirical prevalence estimate, browser/UI test, or unconditional RE inference was performed. No release certification is claimed.

Reproduce offline (RSCRIPT is an already installed executable supplied by the caller):

```powershell
python -I validation/nma-contrast-projection/review.py --rscript "$env:RSCRIPT"
node validation/nma-contrast-projection/review.mjs
node --test hub/shared/tests/unit/nma-contrast-projection.test.mjs
node --check shared/nma-contrast-projection.js
git diff --check
```

`review.py` writes scratch inputs under `.codex-scratch/csp-independent-v2/`; R prints its live versions and saves CSV references. Saved `review-reference.json`, `review-definitions.json`, `review-gamma.csv` and `review-netmeta-output.csv` support offline regression testing without R. [`review-results.json`](review-results.json) records the final sweep, errors and runtime. The sweep harness exits nonzero for unexpected numerical failures and requires both R output files; it does not silently skip the comparator. Baseline/final logs and the in-memory baseline loader remain in ignored scratch. All added reference numbers are computed from explicit test inputs, never production constants.

| Review item | Static versus dynamic disclosure |
|---|---|
| Ten fixture recipes, seven stress classes, seed | Static, invented validation inputs |
| Independent expected estimates/coefficients/Q/df/direct weights | Generated by NumPy from full matrices |
| netmeta and pchisq references | Generated by the installed offline R packages |
| Precision budget, tolerances, ordering | Static numerical policy, documented above |
| Failure counts, error maxima, timing and tables | Snapshots of executed checks; timing/load-dependent |

## Static versus dynamic disclosure

| Item | Static or dynamic | Interpretation |
|---|---|---|
| Supplied paper worked-example inputs | Static | Explicit test specification; not inferred research data |
| Other fixture recipes, integer RNG seed, performance recipes | Static, labelled invented | Deterministic test inputs only |
| Numerical tolerances, sorting and path tie rules | Static | Declared algorithm decisions |
| `reference.json` numeric answers | Generated and saved | Computed by independent R/NumPy/netmeta runs; never used by production JS |
| NMA estimates, coefficients, shares, paths, variances, Q and dfs | Dynamic | Computed from caller rows/covariance on each fit/contrast |
| README counts, maxima and timings | Snapshot of executed checks | Reproducible tests; timings machine-dependent |
| Empirical paper numbers below | Static, supplied context | Not reproduced or independently validated |

## Not verified

* Authors' implementation; the authors' code was not accessed. Method parity refers to the supplied mathematical specification.
* nmadb and real empirical networks; no Cochrane data was used.
* The paper's psoriasis example is not reproduced because it is Cochrane-derived.
* The antidepressant result **-0.412 with 65.2% direct contribution** is not reproduced: the supplied description requires the Cipriani 2018 network of **473 trials**, which is not available here.
* The paper's COVID subset is not reproduced.
* Actual browsers, legacy ES5 runtimes, and UI integration; only Node execution and VM loader contracts were checked.
* Automatic tau2 estimation and unconditional random-effects inference; neither is implemented.
* General coherent correlated covariance is not guaranteed to admit the requested nonnegative decomposition; the documented circulation case refuses.
* Netmeta's two-treatment shortestpath study table, which failed as described above.

No commit, push, deployment, portfolio status update, or release certification was performed. Only the requested module, test, validation files, and permitted scratch files were written.
