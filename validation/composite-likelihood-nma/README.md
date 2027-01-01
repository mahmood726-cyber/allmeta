# Equal-tau composite-likelihood NMA: validation record

This is an independent, clean-room implementation from Liu, Zhang, Chu and Chen,
*Network meta-analysis made simple: A composite likelihood approach*, Research
Synthesis Methods 16 (2025), 272-290, DOI 10.1017/rsm.2024.12. The engine was
written from the paper alone, before the authors' repository was read. Afterwards their scripts, label comments and saved outputs were read to check definitions and treatment ids; none of their code was run or copied.
No Cochrane data was used. The paper is OA under CC BY 4.0.

**not beyond R: the authors' R package xmeta (CRAN, GPL) implements it**

## Estimand and likelihood

Each input is `{study, t1, t2, y, se}` with
`y = effect(t2) - effect(t1)`. Treatment and study labels are stringified;
nonempty strings and finite numbers are accepted. Numerical effect and SE fields
must be numbers, with finite `y` and strictly positive finite `se`.
Writing the paper's marginal mean as `d_j - d_k`, our mapping is `j=t2, k=t1`.
Equivalently the consistency contrast is `mu[t2] - mu[t1]`, with a design row
containing -1 for t1 and +1 for t2 (reference column omitted).

For `v_i = se_i^2 + tau2`, the working log likelihood, apart from constants, is

```
ell(mu, tau2) = -0.5 sum_i [ log(v_i) + (y_i - x_i' mu)^2 / v_i ]
H = sum_i x_i x_i' / v_i
b = sum_i x_i y_i / v_i
mu = solve(H, b)
ell_REML = ell - 0.5 log det(H)
```

The REML expression uses the **full design information determinant**, not a
scalar sum of precisions and not one independent correction per comparison.
The transcription degrades the paper's restricted-likelihood typography; a scalar
sum-of-precisions reading was also tried and does not reproduce the paper's tau2. Completing
the square gives `ell(mu,tau) = ell(mu_hat,tau) -
0.5 (mu-mu_hat)' H (mu-mu_hat)`. Integrating its exponential over the K basic
parameters contributes `det(H)^(-1/2)` (and a constant), giving precisely the
correction above. It does not depend on mu, so the weighted linear solve remains
valid in the REML alternating algorithm. A reference change is an invertible
contrast reparameterization with determinant of magnitude one, preserving the
criterion and every pairwise effect.

The JS engine profiles out the basic effects: every candidate tau2 gets a fresh
weighted linear solve. The scalar step scans a geometric grid, bisects
negative-to-positive profile-derivative crossings and compares their likelihoods
with the zero boundary. Holding the previous means fixed could trap the former
alternating algorithm at a suboptimal boundary; see Bug-hunt round 2 below.
This handles multiple detected scalar minima, but is not a proof of a global
optimum for every possible heteroscedastic dataset. The search is repeated until
the variance change is at most `1e-12 * (min(se_i^2) + tau2)` in internally
scaled units, or after 500 iterations (configurable `maxIterations`, cap 10000).
Reported `converged` describes this stopping rule, not a global-optimality proof.
Canonical sorting, spanning-tree centering and common effect/SE scaling ensure reproducibility
under row permutations, reference changes and row direction reversals. Cholesky
solves use no ridge or pseudoinverse; numerical singularity fails closed.

## Study-cluster sandwich and small-sample corrections

The default is `sandwich: 'study'`; `sandwich: 'row'` preserves the former
row-score estimator. Any other supplied value throws a plain `RangeError`.
The selected mode is returned as `out.sandwich`. Neither mode nor correction
changes the fitted means, likelihood, optimizer, or tau2.

```
H = sum_i x_i x_i' / v_i
e_i = y_i - x_i' mu
s_c = sum_{i in study c} x_i e_i / v_i
S = sum_c s_c s_c'
V = inverse(H) S inverse(H)
```

For correction `none`, these are unadjusted study scores. For KC/MD, let
`W_c = diag(1/v_i)`, `A_c = X_c H^-1 X_c' W_c`, and
`B_c = I - W_c^(1/2) X_c H^-1 X_c' W_c^(1/2)`.
We use **weighted symmetric similarity**, not the arithmetic average of A and
its transpose: `I-A_c = W_c^(-1/2) B_c W_c^(1/2)`. Thus

```
KC: e_c* = W_c^(-1/2) B_c^(-1/2) W_c^(1/2) e_c
MD: e_c* = W_c^(-1/2) B_c^(-1)   W_c^(1/2) e_c
s_c = X_c' W_c e_c*
```

This is the principal inverse square root/inverse of `I-A_c` under its
similarity to a symmetric matrix, preserving unequal row weights. JS computes
the symmetric power by cyclic Jacobi eigendecomposition (off-diagonal tolerance
1e-15, at most 60 sweeps); failure to converge throws. R independently uses
base `eigen(..., symmetric=TRUE)` for KC and a direct `solve(I-A_c, e_c)` for MD.
Any eigenvalue of B at or below 1e-12 (cluster leverage at or near one) throws a
plain `RangeError` in JS; there is no clipping, ridge, or pseudoinverse.

With one row per study, B is the scalar `1-h_i`, where
`h_i=x_i' H^-1 x_i/v_i`: KC multiplies the residual/score by `(1-h_i)^(-1/2)`
and MD by `(1-h_i)^(-1)`, exactly the former scalar definitions. Tests check
this equality for all three single-row-study fixtures. Explicit row mode keeps
these scalar corrections and the original `1-h_i <= 1e-12` refusal threshold.
No additional n/(n-K), cluster-count, or t-distribution factor is applied.
Study mode warns when the number of independent study clusters is at most K:
uncorrected fitted scores sum to zero and their meat has rank at most G-1.
KC/MD do not create additional independent studies. This count warning is not
a complete rank diagnostic; covariance can also be singular with G greater than K.
Intervals use 1.959963984540054 and two-sided normal tails.

A multi-arm study contributes **all rows supplied by the caller**, including
redundant pairwise rows; no rows are inferred, discarded or de-duplicated.
The working likelihood still treats rows as independent; the default covariance
now includes within-study score cross-products. Study labels define clusters
and must identify independent studies correctly. Only explicit `row` mode with
multi-row studies emits the old independent-row/dependence warning. Clustering
does not establish finite-sample coverage in every network or repair dependent
studies assigned different labels.

At nRows=K the fitted network is saturated: tau2 is unidentifiable under REML.
The engine selects zero and warns about degenerate residual-based uncertainty;
KC/MD are undefined there and throw. Degenerate contrast z statistics are null,
with limiting p=0 for a nonzero effect and p=1 for a zero effect. Numerical
overflow/underflow outside supported precision throws, never serializes NaN.

## API and ranking

UMD exports `AlmCompositeLikelihoodNMA` in browsers, an AMD module, or
`module.exports` in Node. No dependencies; ES5 syntax and APIs.

```js
var result = AlmCompositeLikelihoodNMA.fit(rows, {
  ref: 'Placebo', reml: true, sandwich: 'study', correct: 'KC', sucra: 'analytic'
});
var comparison = AlmCompositeLikelihoodNMA.contrast(result, 'A', 'B');
// comparison estimates effect(B) - effect(A)
```

Defaults: lexically first treatment as reference, REML, study-cluster sandwich, correction `none`,
no ranking. `treatments` optionally supplies a permutation of every observed
treatment, with no duplicates. `mu`, `se`, `ci95` are dictionaries keyed by
treatment, **including the reference at zero**. `V` is a full square matrix in
`treatments` order, including the reference's zero row/column. `contrasts` lists
all unordered pairs in that order, with t2-minus-t1 estimates, SE, ci95 (also
available as ci), z, p.
`contrast(result,t1,t2)` supports either direction, using the full covariance.
Counts are observed rows and distinct study labels. Inputs are not mutated.

`sucra: 'draws'` (or true) uses joint normal draws of the fitted basic effects
with their sandwich covariance. Default seed **2025**, default 20000 draws;
`seed` is an unsigned 32-bit integer and `draws` is 1..1000000. A specified LCG
(`state = 1664525*state + 1013904223 mod 2^32`) and Box-Muller normal generator
make draws reproducible. The covariance factorization uses the canonical basis,
so the same seed yields the same rankings across references. Ties use midranks.
`lowerBetter` defaults to true; false prefers larger effects. SUCRA values are
fractions, not percentages; `ranking` records method, seed, draws and direction.

`sucra: 'analytic'` computes the exact expected SUCRA under the same joint normal
distribution: the mean, over all other treatments, of the probability that a
treatment beats that competitor. This follows from
`SUCRA_j = (T - E[rank_j])/(T-1)` and linearity of expectation. Pairwise normal
differences use the full sandwich covariance. It avoids Monte Carlo noise but
does not produce a full rank-probability distribution. Exact ties contribute
one half. Across T treatments the SUCRA values sum to T/2.

## Independent reference and data provenance

`oracle.R` uses only base/recommended R-distribution functionality. It performs
joint K+1 dimensional constrained optimization with `stats::nlminb`, analytic
gradients, three starting points, and numerical-Hessian Newton polishing.
It does not implement the JS profiled scalar search. It calculates each of the
three corrections for both sandwich modes from the fitted scores. Every result must
have a projected gradient below 1e-7 before `reference.json` is written.
The JSON records the R version, source CSV byte MD5s, converted rows, estimates,
tau2, full basic covariance matrices and SEs for ML and REML. The original
`se`/`V` fields remain row-sandwich references; new `study_se`/`study_V` fields
contain cluster results for every fixture, including the real datasets.

Synthetic fixtures are a triangle of two-arm studies, a four-treatment network
including all three rows of a three-arm study, a replicated star and an
unbalanced network. They are artificial numerical validation fixtures, not
clinical evidence. The real datasets are the **unchanged user-supplied CSVs**.
Their identifiers and numerical fields are checked directly against the CSVs;
no external trial records or dates were fetched or independently verified.

For both files the source effect is first-minus-second. Conversion swaps the
source treatment labels while preserving md/TE, giving the project's
second-minus-first convention. The IOP file has 150 rows, 125 distinct studies
and 15 numeric treatment IDs. The source's label comments identify ID 1 as
placebo/vehicle/no treatment and ID 15 as unoprostone (table below); the engine and
oracle work on the numeric ids only.
The mapping, from those comments: 1 placebo/vehicle/no treatment, 2 apraclonidine,
3 brimonidine, 4 betaxolol, 5 carteolol, 6 levobunolol, 7 timolol, 8 levobetaxolol,
9 brinzolamide, 10 dorzolamide, 11 bimatoprost, 12 latanoprost, 13 travoprost,
14 tafluprost, 15 unoprostone.
The CP/CPPS file has 20 rows, 13 distinct studies and five IDs. The paper describes
19 trials overall; the supplied file is a smaller observed subset. A different
outcome-availability subset is plausible but is not verified from trial records.
The CP/CPPS name columns are inconsistent: ID 2 is labelled both Placebo and
Anti-inflammatory, and the name assignments in the first rows disagree with
effect patterns. These name columns are not used by either estimator.

## Static versus dynamic disclosure

| Item | Static or dynamic | Role |
|---|---|---|
| Normal quantile, optimizer tolerances, PRNG constants/default seed | Static | Numerical conventions, not research results |
| Four small synthetic fixture definitions | Static | Explicit artificial test inputs |
| Printed paper estimates, intervals and rankings | Static | Quoted validation targets; never engine inputs |
| IOP drug-ID mapping | Static source metadata | Label comments in the source repository, checked against matching CSV records; not an engine lookup |
| CSV effects, SEs, study IDs and treatment IDs | Dynamic reads | Supplied observations, preserved and hash-checked |
| Oracle estimates and covariances | Computed by R | Regenerated `reference.json`, not hand-tuned |
| JS estimates, comparisons and rankings | Computed on each fit | No hardcoded clinical outputs |
| Quantified paper discrepancies in tests | Static regression expectations | Explicit known differences, not claimed reproductions |

## Scope

Equal tau2 only; contrast-based independent working likelihood; no arm-based
model, no known-correlation likelihood, no treatment-specific heterogeneity,
no inconsistency model. The simulations check independent single-row studies
and one all-pairs three-arm cluster setting, not broad calibration. This is an engine addition, with no UI integration,
deployment, commit, push or certification.

## Results and checks

- **Oracle:** JS and the independent base-R oracle (`oracle.R`, `reference.json`)
  agree within 1e-6 (72 comparisons: estimates, tau2, row and study-cluster
  sandwich, KC and MD).
- **Coverage:** a seeded simulation with many three-arm studies each contributing
  all three rows gives about 96.5% coverage for the default study-cluster sandwich
  and 91.0% for the row sandwich (`sandwich: 'row'`); seeds and sizes are in the
  unit tests. A second check with 50 studies and 2000 simulations found 93.1% for
  the cluster form against 86.9% for the row form.
- **Heterogeneity:** our REML and ML tau2 agree with an independent R likelihood
  and metafor `rma.mv` (a check done by the second-check thread; not re-run here).
  The paper's tau2 of about 0.49 for the glaucoma data is not reproduced by the
  full model.
- **Estimates:** glaucoma (IOP) contrasts against placebo (id 1) agree with the
  paper's printed estimates to about 0.05.
- **Ranking:** the paper's four printed "SUCRA" values match single-rank
  probabilities in the authors' saved rank counts, not standard SUCRA.
- **Standard errors:** the study-cluster sandwich gives larger standard errors than
  the row sandwich for contrasts against placebo (up to about 15% for IOP and 21%
  for CP/CPPS, uncorrected).

The detailed comparison tables and the investigation notes are not part of this
repository record.

## Bug-hunt round 2

Local execution-only audit, 2027-01-01, on `claude/nma-composite-likelihood`.
No network access, authors' repository access/execution, Cochrane data, commit,
push, deployment or certification. The already-local paper transcription was
used for the likelihood and information-orthogonality definitions. New inputs
below are explicitly artificial. Existing supplied CSVs and their identifiers
were unchanged and checked against the original reference/source-hash tests.

### Findings and fixes

| Severity | Input and independent expectation | Observed before fix | Root fix and regression |
|---|---|---|---|
| High | Four A-B studies: effects `offset + [0,1,2,4]`, SEs `[0.2,0.7,0.3,1]`, offsets 0, 1e9 and 1e12. A fitted treatment shift must preserve tau2 and sandwich uncertainty. Joint base-R and an independent profile oracle give ML tau2 `1.44739062821405`, REML `2.15976846330057`. | At offset 1e9: ML `2.00382463595852`, REML `3.08004753131104`, both falsely converged after one iteration. At 1e12: ML `2.00351894782352`, REML `3.07961537472047`. Scaling by raw effects made the absolute stopping tolerance dominate the residual variance; large fitted means also lost residual precision. | Subtract deterministic spanning-tree treatment offsets **before** scaling, restore them for estimates and both ranking modes, and use a variance-relative stopping tolerance. The large-offset regression covers ML/REML, both sandwich modes and all three corrections; tau2 and SEs agree within 1e-6. Means use a tolerance respecting representable spacing at 1e12. |
| High | Three A-B studies: y `[0.2583212712779641,-0.6872983379289508,-0.8882514601573348]`, SE `[0.3450645325991288,0.5406231581203342,0.02642276090021539]`. Joint base-R and independent scalar profiling give ML tau2 `0.184608044294321`, mean `-0.499148828110279`. | Conditional variance search returned tau2 0 and `converged: true` after one iteration. The negative log likelihood was worse by `0.658761762642` (constants omitted). This was discovered in a deterministic 400-fit heteroscedastic pairwise sweep. | Refit weighted means at **every** variance candidate and compare profiled likelihoods. `boundaryTrap` is now an R-generated fixture tested under ML/REML and all six sandwich/correction variants. All six ML checks failed before this fix. The repeated 400-fit sweep has maximum objective gap below 2e-15 against the independent scalar search. |
| Medium | Six treatments in two complete six-arm studies: 30 rows, five basic parameters, two independent clusters. Also four treatments in three complete four-arm studies (G=K). Expected: an explicit support/rank warning. Unadjusted meat rank is at most G-1. | Fits returned finite, rank-deficient covariance without any warning. | Study mode now warns whenever G <= K. Regression covers below/equal counts, ML/REML and none/KC/MD, plus a sufficient-count negative control. No unsupported degrees-of-freedom multiplier or fabricated uncertainty was added. |

### Independent derivation and executed coverage

At a fixed variance, solving the mean score gives `mu(tau2)=H^-1 X'Wy`.
The derivative of the profiled criterion has no extra `d mu/d tau2` term because
the mean score is zero. Thus the variance derivative remains
`0.5 sum(1/v - e^2/v^2 - x'H^-1 x/v^2)` for REML; omit the last term for ML.
Subtracting `X * offset` changes neither residuals nor that profile criterion.

For a single comparison with n equal SEs, the independent hand calculations are
`mu=mean(y)`, `tau2=max(0, SS/(n-1)-se^2)` for REML (denominator n for ML),
and row/study covariance `SS/n^2 * (1-1/n)^(-2p)`, with p=0, 1/2 or 1 for
none, KC or MD. Tests exercise n=2 and 3, SEs 1e-6, 0.5 and 1e6, zero-boundary
data, and effects multiplied by 1e8 (tau2 up to approximately 4.5e16).

The R oracle now writes a separate `round2` reference section: the boundary trap,
two- and three-study pairwise cases, centered pairwise data, three replicated
complete 3-, 4-, 5- and 6-arm studies, two overlapping four-arm studies with
additional pairwise evidence, two six-arm studies, a replicated star, and a
60-treatment/300-study network (LCG seed 2027). Every oracle fit passes the
projected-gradient gate <1e-7. Small fixtures cover all six sandwich/correction
variants under ML and REML. The large fixture stores every mean and every entry
of the uncorrected study covariance for both likelihoods. Its other covariance
variants are computed by R but omitted from the JSON to keep it compact.

An additional scratch-only independent base-R **profile** implementation scans
800 grid points, solves profile-derivative roots, and computes dense study
blocks (symmetric eigen KC, direct inverse MD). Across 354 successful fit
configurations, the largest errors divided by `1+abs(expected)` were below
2.1e-14 for tau2, means and covariance. It includes a second independently
seeded 60-treatment/300-study network, mixed SEs 1e-6/1e6, scaled inputs and
ten random small networks. Refusals are checked separately, not counted as
successful agreements. Installed `metafor::rma.mv` also checked the matching
independent-row working likelihood; its tau2 estimates differed from the
profile oracle by at most 1.19e-6 with the selected optimizer settings.
The tighter validation gate uses the projected-gradient-checked base-R oracle.
`netmeta` was installed but not used: its multi-arm likelihood is not this
independent-row composite likelihood. No private R library was needed.

For each of ten deterministic random four-treatment networks (12 studies, 16
rows; seed 9182), tests observe the module's actual uncorrected study score
immediately before its information-inverse multiplication. They independently
finite-difference each study's original-input log likelihood, holding fitted
tau2 fixed, at step 1e-5. Both ML and REML are checked: 240 study score vectors,
720 components. Maximum score discrepancy was 5.7e-11. A separate pivoted
Gauss-Jordan inverse and the finite-difference score outer products reconstruct
every covariance entry within the required 1e-6. Instrumentation exists only
in the test VM; no production API or diagnostic hook was added.

Further executed regressions cover disconnected-network RangeErrors; a single
multi-arm study; a treatment occurring in only one study; KC/MD singular blocks
in study and row modes; duplication with preserved versus new study labels;
common unit scaling by 1e-6 and 1e6; SE-only changes with hand-derived results;
all references, reversed row order and t1/t2 flips; SUCRA ties, two/three
treatments, both `lowerBetter` directions and sum T/2; recursive finite-number
checks; deep-frozen rows/options; and treatment/study labels `__proto__` and
`constructor`. `lowerBetter` is the documented API option (not `lowerIsBetter`).
Unrepresentable effect differences or SE ranges throw plain RangeErrors.

**Checks:** baseline 191/191 tests passed; final expanded suite 343/343 passed,
zero failures/skips. The R oracle was regenerated successfully. For the stored
60-treatment/300-study fixture, the latest full-suite timing was approximately
1.46 s ML and 2.07 s REML on this machine (earlier post-fix run: 1.15 s / 1.42 s);
timings are observations, not portable
performance guarantees. Every mean, tau2 and covariance entry passes absolute
1e-6 against the independent joint-R reference. Node syntax checks, UTF-8/BOM
inspection, scoped diff/whitespace checks and source-input checks passed.
Scratch scripts, logs, independent outputs and checkpoints are under ignored
`.codex-scratch/`; only the five requested source/test/validation files change.

### Exact remaining limits and could-not-check

- The geometric derivative scan still cannot prove a global optimum for every
  heteroscedastic likelihood: two crossings wholly inside one grid interval
  could be missed. The fixed boundary-trap case and 400-fit sweep do not prove
  otherwise. `converged` reports the documented numerical stopping rule.
- Insufficient independent studies cannot be repaired numerically. A treatment
  appearing in only one study can have zero residual-based uncertainty for a
  contrast, even with many studies elsewhere. KC/MD must refuse singular or
  near-singular leverage blocks; none can return degenerate covariance. G>K
  does not guarantee full covariance rank or finite-sample coverage.
- Double precision cannot recover detail already rounded out of supplied
  effects, nor represent every finite-input variance/contrast. Extreme-range
  cases fail closed; the centering fix does not promise arbitrary precision.
- Normal intervals and rankings retain the assumptions and calibration limits
  stated above. No new clinical coverage claim follows from numerical parity.
- No remote PR/deployment checks, external identifier/date validation, authors'
  software comparison or new clinical-data checks were attempted, per the
  offline scope. No UI changed, so a browser/UI contract was not applicable.

| Round-2 item | Static or dynamic | Interpretation |
|---|---|---|
| Artificial fixture definitions, LCG seeds, tolerances and hand formulas | Static | Declared numerical experiments; not research findings |
| `reference.json` round2 estimates/covariances | Computed by joint base R | Regenerated expected values, never estimator inputs |
| Scratch profile-R, metafor and 400-fit sweep results | Computed from declared inputs | Independent verification, not universal guarantees |
| Score differences, test totals and runtimes above | Observed executions | Traceable local checks; runtime is machine-specific |
| Existing source CSVs and historical paper comparisons | Unchanged source evidence | No new identifiers, dates or clinical claims |
