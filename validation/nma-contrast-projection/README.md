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

Reduced Cholesky pivots must exceed `1e-12` after diagonal equilibration. Covariance symmetry uses relative tolerance `1e-12`; covariance diagonal/embedding and inferred-arm coherence use relative `1e-10`. Effect coherence uses `1e-10 * max(1, max(abs(y)))`. Nonfinite intermediate results and numerically singular matrices refuse with `RangeError`. These are numerical tolerances, not permission to treat rounded or incoherent study data as exact.

## Canonical decomposition

Full pair `u:v` denotes v minus u, but its balance-incidence column has +1 at u and -1 at v. For each target, balances are obtained from the full-representation coefficients. Direct allocation takes `min(supply[a], demand[b])` in each study. The remaining supply/demand pair with largest minimum is allocated next. Ties within `1e-12` use sorted `(from, to)` labels.

Residual edges retain their study labels and are sorted by `(from, to, study)`. A max-min Dijkstra search finds the largest bottleneck; among paths tied within `1e-12`, ordered breadth-first search takes the fewest segments, then the lexicographically first edge sequence. The bottleneck is subtracted from all segments, and extraction repeats. Weights at or below `1e-12` are treated as numerical zero. The loop is bounded by the number of edges. Relabelling can change tied path identities under this declared rule, but not the checked target/study results.

Every requested contrast asserts weight normalisation and estimate reconstruction at absolute `1e-10`. Variance is reconstructed from the signed weighted full-pair vectors with the full covariance and must match GLS at absolute `1e-10`. Tests also reconstruct every study's signed contribution from the direct allocations and path segments.

**Covariance-domain limitation:** coherence and positive definiteness alone do not guarantee that the prescribed nonnegative path decomposition exists. For example, reduced AB/AC covariance `[[1,-0.9],[-0.9,1]]` in study s1, plus independent unit-variance AB and BC studies, can leave residual circulation for target AC. With effects `(1,2)` in s1, AB=3 and BC=1 in the other studies, GLS is defined, but the requested extraction cannot exhaust the flow. `fit` provides the GLS matrix; `contrast('A','C')` throws a plain `RangeError` identifying residual circulation. It does not invent percentages or discard a cycle. This case has a regression test. Independent-arm fixtures used for parity support the canonical decomposition.

## Q and conditional random effects

The design-specific model pools each distinct study treatment set in its own baseline coordinates. It has `pD = sum_designs(k_design-1)` parameters. Blockwise reduced GLS gives fitted network and design means, and the three residual quadratic forms give net, within-design heterogeneity, and between-design inconsistency Q. Their degrees of freedom are `rankV-(T-1)`, `rankV-pD`, and `pD-(T-1)`. Q additivity is asserted at absolute `1e-9`; integer degrees of freedom must be nonnegative and additive.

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

[`oracle.py`](oracle.py) defines invented fixture inputs and uses dense `numpy.linalg.pinv` on full singular V. [`oracle.R`](oracle.R) independently builds X and design-specific Z from CSV inputs, uses a symmetric eigen pseudo-inverse and base-R solves, and then separately calls netmeta. Neither oracle reads JS answers; R never reads NumPy answers. The JSON writer in R is base R. [`reference.json`](reference.json) contains fixture inputs, both oracle outputs, R chi-squared probabilities, netmeta results, and version metadata. Node tests use these saved references; the commands above regenerate them with live local R and Python.

| Check | Coverage | Tolerance / result |
|---|---|---|
| Node unit suite | 110 tests, zero skipped | 110 passed, 0 failed |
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
