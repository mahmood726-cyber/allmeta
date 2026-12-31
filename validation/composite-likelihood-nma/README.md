# Equal-tau composite-likelihood NMA: validation record

This is an independent, clean-room implementation from Liu, Zhang, Chu and Chen,
*Network meta-analysis made simple: A composite likelihood approach*, Research
Synthesis Methods 16 (2025), 272-290, DOI 10.1017/rsm.2024.12. The supplied local
paper transcription, especially Section 3 and Algorithm 1, was the method source.
The original implementation used only the paper. In the historical second pass, the
user-authorized local authors' repository was read as text to audit labels and
definitions; none of its code was executed, imported or copied into this repo.
No xmeta, netmeta, authors' treatment reordering, network access or Cochrane data
was used. The paper is OA under CC BY 4.0. This implementation
does not incorporate the authors' software. In this third pass, no authors'
code was read or run; only the existing validation record and supplied contrast
CSVs were used. No Cochrane data was accessed.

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
sum-of-precisions reading is tested separately below. Completing
the square gives `ell(mu,tau) = ell(mu_hat,tau) -
0.5 (mu-mu_hat)' H (mu-mu_hat)`. Integrating its exponential over the K basic
parameters contributes `det(H)^(-1/2)` (and a constant), giving precisely the
correction above. It does not depend on mu, so the weighted linear solve remains
valid in the REML alternating algorithm. A reference change is an invertible
contrast reparameterization with determinant of magnitude one, preserving the
criterion and every pairwise effect.

The JS engine alternates this solve with constrained one-dimensional variance
optimization, starting at tau2=0. The scalar step scans a geometric grid,
bisects negative-to-positive derivative crossings and compares their likelihoods
with the zero boundary. This handles multiple detected scalar minima, but is not
a proof of a global optimum for every possible heteroscedastic dataset. Iteration
stops at a variance change of `1e-12 * (1 + tau2)` in internally scaled units,
or after 500 iterations (configurable `maxIterations`, cap 10000).
Reported `converged` describes this stopping rule, not a global-optimality proof.
Canonical sorting, anchoring and common effect/SE scaling ensure reproducibility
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
It does not implement the JS alternating algorithm. It calculates each of the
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
and 15 numeric treatment IDs. The earlier instruction called ID 15 placebo;
the authors' explicit source metadata instead identifies ID 1 as placebo and
ID 15 as unoprostone (verified in the second pass below). The existing oracle
retains reference ID 15 as a numerical parameterization, not a drug-name claim.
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
| IOP drug-ID mapping | Static source metadata | Explicit Figure 1 comments, checked against matching CSV records; not an engine lookup |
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

## Results versus the printed paper

The current comparison tables in this section use REML with the full determinant
correction and the default study-cluster sandwich. IOP uses correction `none`; CP/CPPS reports each correction separately because
the supplied text does not unambiguously associate every printed interval with
KC or MD. Differences are **ours minus paper**, including each CI endpoint.
Tests use 0.01 for matching point estimates and 0.02 for matching endpoints.
Every nonmatching row instead asserts its measured signed differences to 1e-6;
no test is skipped, and no coefficient was tuned to the printed numbers.

### IOP treatment IDs: resolved from explicit source metadata

The original ID-15 placebo instruction was incorrect. The authors'
[Figure 1 label metadata](https://github.com/nbxszby416/uni-CLNMA/blob/main/RSM_12-2023-0247_Reproducibility/Figure%201/Figure1_network_plot.do),
lines 5-20, explicitly lists the original
`tt1`/`tt2` codes. Reading that comment table resolves every name without running
netmeta or reconstructing the authors' treatment reordering. All 150 rows of
`Figure S3/IOP_n125.csv` match the local CSV in original order: study identifiers
match as strings, and both treatment IDs, effects and SEs match numerically.
The files have different byte hashes, so byte identity is not claimed.

| Original CSV ID | Treatment from source metadata |
|---|---|
| 1 | Placebo/Vehicle/No treatment |
| 2 | Apraclonidine |
| 3 | Brimonidine |
| 4 | Betaxolol |
| 5 | Carteolol |
| 6 | Levobunolol |
| 7 | Timolol |
| 8 | Levobetaxolol |
| 9 | Brinzolamide |
| 10 | Dorzolamide |
| 11 | Bimatoprost |
| 12 | Latanoprost |
| 13 | Travoprost |
| 14 | Tafluprost |
| 15 | Unoprostone |

This is source-backed dataset metadata, not independent trial-record validation.
The engine/oracle continue using numeric IDs, and changing the reference does
not change any pairwise effect or the full-determinant tau2. The historical
ID-15 comparisons below remain explicit negative controls for the earlier
mislabeling. ID 1 versus ID 15 is +1.809213 (cluster 95% CI 0.935084 to 2.683342).

### CP/CPPS source metadata and conflicting CSV names

The paper names five regimens. Matching the estimated effect pattern suggests
1=placebo, 2=alpha-blockers, 3=antibiotics, 4=alpha-blockers plus antibiotics,
5=anti-inflammatory/immune modulatory agents. Evidence: ID 3 has the strongest
benefit, ID 5 the smallest; ID 3 minus ID 4 is -3.441885 versus printed -3.44.
The authors' Figure 1 script also explicitly lists these five numeric codes.
The conflicting names in the supplied CP/CPPS CSV remain a row-metadata defect;
they are not silently rewritten or used by the engine.

### Estimates and normal 95% limits

Each triple is estimate, lower limit, upper limit. "Historical mislabel" uses
ID 15 (unoprostone); "source placebo" uses ID 1. IOP pair names use the verified
source metadata above.
The explicitly labelled **standard NMA target** is a contextual comparison with
a different estimator, not a composite-likelihood reproduction claim.

| Quantity | Convention | Paper (estimate, L, U) | Ours, cluster (estimate, L, U) | Difference (estimate, L, U) |
|---|---|---|---|---|
| bimatoprost vs ID 1 | source placebo | -5.530000, -6.240000, -4.820000 | -5.549405, -6.315302, -4.783507 | -0.019405, -0.075302, 0.036493 |
| bimatoprost vs ID 15 | historical mislabel | -5.530000, -6.240000, -4.820000 | -3.740192, -4.448323, -3.032061 | 1.789808, 1.791677, 1.787939 |
| travoprost vs ID 1 | source placebo | -4.820000, -5.510000, -4.120000 | -4.830372, -5.560714, -4.100031 | -0.010372, -0.050714, 0.019969 |
| travoprost vs ID 15 | historical mislabel | -4.820000, -5.510000, -4.120000 | -3.021160, -3.651248, -2.391072 | 1.798840, 1.858752, 1.728928 |
| latanoprost vs ID 1 | source placebo | -4.610000, -5.310000, -3.920000 | -4.626240, -5.351132, -3.901349 | -0.016240, -0.041132, 0.018651 |
| latanoprost vs ID 15 | historical mislabel | -4.610000, -5.310000, -3.920000 | -2.817027, -3.384013, -2.250042 | 1.792973, 1.925987, 1.669958 |
| levobunolol vs ID 1 | source placebo | -4.500000, -5.680000, -3.320000 | -4.533868, -5.717560, -3.350177 | -0.033868, -0.037560, -0.030177 |
| levobunolol vs ID 15 | historical mislabel | -4.500000, -5.680000, -3.320000 | -2.724656, -3.746991, -1.702321 | 1.775344, 1.933009, 1.617679 |
| tafluprost vs ID 1 | source placebo | -3.930000, -5.040000, -2.810000 | -3.983875, -5.122587, -2.845162 | -0.053875, -0.082587, -0.035162 |
| tafluprost vs ID 15 | historical mislabel | -3.930000, -5.040000, -2.810000 | -2.174662, -3.267456, -1.081868 | 1.755338, 1.772544, 1.728132 |
| unoprostone vs ID 1 | source placebo | -1.790000, -2.650000, -0.940000 | -1.809213, -2.683342, -0.935084 | -0.019213, -0.033342, 0.004916 |
| unoprostone vs ID 15 | historical mislabel | -1.790000, -2.650000, -0.940000 | 0.000000, 0.000000, 0.000000 | 1.790000, 2.650000, 0.940000 |
| brinzolamide vs betaxolol | IOP none | -0.960000, -1.630000, -0.290000 | -0.970240, -1.687167, -0.253313 | -0.010240, -0.057167, 0.036687 |
| carteolol vs apraclonidine | IOP none | -1.470000, -2.690000, -0.240000 | -1.441601, -2.698035, -0.185168 | 0.028399, -0.008035, 0.054832 |
| tafluprost vs levobetaxolol | IOP none | -1.160000, -2.400000, 0.080000 | -1.161678, -2.565993, 0.242636 | -0.001678, -0.165993, 0.162636 |
| brinzolamide vs dorzolamide | IOP none | -0.730000, -1.300000, -0.160000 | -0.736051, -1.311841, -0.160260 | -0.006051, -0.011841, -0.000260 |
| levobunolol vs carteolol | IOP none | -1.080000, -2.190000, 0.020000 | -1.097519, -2.202627, 0.007589 | -0.017519, -0.012627, -0.012411 |
| CP antibiotics vs placebo | none | -7.750000, -12.400000, -3.100000 | -7.354733, -12.390956, -2.318510 | 0.395267, 0.009044, 0.781490 |
| CP anti-inflammatory vs placebo | none | -3.110000, -4.480000, -1.740000 | -3.156477, -4.551788, -1.761166 | -0.046477, -0.071788, -0.021166 |
| CP antibiotics vs combination | none | -3.440000, -6.080000, -0.800000 | -3.441885, -5.445462, -1.438308 | -0.001885, 0.634538, -0.638308 |
| CP combination vs placebo (standard NMA target) | none | -4.580000, -9.820000, 0.670000 | -3.912848, -8.316158, 0.490462 | 0.667152, 1.503842, -0.179538 |
| CP antibiotics vs placebo | KC | -7.750000, -12.400000, -3.100000 | -7.354733, -13.210882, -1.498584 | 0.395267, -0.810882, 1.601416 |
| CP anti-inflammatory vs placebo | KC | -3.110000, -4.480000, -1.740000 | -3.156477, -4.713609, -1.599346 | -0.046477, -0.233609, 0.140654 |
| CP antibiotics vs combination | KC | -3.440000, -6.080000, -0.800000 | -3.441885, -5.950417, -0.933352 | -0.001885, 0.129583, -0.133352 |
| CP combination vs placebo (standard NMA target) | KC | -4.580000, -9.820000, 0.670000 | -3.912848, -9.607831, 1.782134 | 0.667152, 0.212169, 1.112134 |
| CP antibiotics vs placebo | MD | -7.750000, -12.400000, -3.100000 | -7.354733, -14.224517, -0.484950 | 0.395267, -1.824517, 2.615050 |
| CP anti-inflammatory vs placebo | MD | -3.110000, -4.480000, -1.740000 | -3.156477, -4.895621, -1.417333 | -0.046477, -0.415621, 0.322667 |
| CP antibiotics vs combination | MD | -3.440000, -6.080000, -0.800000 | -3.441885, -6.800047, -0.083723 | -0.001885, -0.720047, 0.716277 |
| CP combination vs placebo (standard NMA target) | MD | -4.580000, -9.820000, 0.670000 | -3.912848, -11.463295, 3.637599 | 0.667152, -1.643295, 2.967599 |

### Heterogeneity and ranking

| Quantity | Paper | Ours | Difference |
|---|---:|---:|---:|
| IOP tau2, REML | about 0.49 | 0.664470 | 0.174470 |
| IOP tau2, ML | about 0.49 | 0.561511 | 0.071511 |
| IOP bimatoprost SUCRA (%) | 98.7 | 99.863926 | 1.163926 pp |
| IOP travoprost SUCRA (%) | 66.5 | 90.045015 | 23.545015 pp |
| IOP latanoprost SUCRA (%) | 51.5 | 82.753471 | 31.253471 pp |
| IOP levobunolol SUCRA (%) | 42.5 | 81.741970 | 39.241970 pp |
| CP antibiotics SUCRA (%), none | 94.6 | 97.188717 | 2.588717 pp |
| CP combination SUCRA (%), none | 41.3 | 50.696728 | 9.396728 pp |
| CP alpha-blockers SUCRA (%), none | 42.4 | 57.607885 | 15.207885 pp |
| CP antibiotics SUCRA (%), KC | 94.6 | 95.445036 | 0.845036 pp |
| CP combination SUCRA (%), KC | 41.3 | 49.284246 | 7.984246 pp |
| CP alpha-blockers SUCRA (%), KC | 42.4 | 57.229642 | 14.829642 pp |
| CP antibiotics SUCRA (%), MD | 94.6 | 92.830309 | -1.769691 pp |
| CP combination SUCRA (%), MD | 41.3 | 47.816966 | 6.516966 pp |
| CP alpha-blockers SUCRA (%), MD | 42.4 | 56.984075 | 14.584075 pp |

The current comparison above uses exact analytic normal expectations with cluster covariance. The
second-pass source audit below establishes that the authors' saved output is
14-treatment rank-position counts with placebo excluded. Calculating actual
SUCRA from those counts still does not reproduce the four percentages called
SUCRA in the paper. The four percentages are instead close to four different
rank-position probabilities. This supports a reporting/definition discrepancy,
not replacing SUCRA with a different statistic under the same API name.

### Interpretation of discrepancies

The source-backed IOP labels resolve the common 1.809213 shift. Valid full-data
likelihood variants tested below do not reproduce the paper's tau2 about 0.49;
that value remains unexplained. The earlier variance-row defect calculation is
a diagnostic only, not evidence of what the authors actually ran or a claim
that their reported result was caused by that defect.

The user's second check reports that our IOP tau2 of approximately **0.664
(REML), 0.5615 (ML)** and CP/CPPS **13.4558 (REML), 10.4443 (ML)** agree with
an independent R likelihood and **metafor `rma.mv` for the stated model**.
This is an attributed second-check finding: **metafor was not rerun in this
third pass**. The base-R oracle rerun here gives 0.6644696051, 0.5615105148,
13.4558524319 and 10.4442860081 respectively; the supplied 13.4558 is an
approximation (four-decimal rounding of our value is 13.4559).

For CP/CPPS, antibiotics versus combination still matches the printed point
estimate within 0.01, but the default cluster uncorrected CI is now
[-5.445462, -1.438308], versus printed [-6.08, -0.80]. The old row CI matched
within 0.02 and is retained as an explicit row-option test. Cluster KC/MD
combination-versus-placebo CIs both cross zero, as does the uncorrected cluster
CI; the table reports these changes without claiming paper agreement.
The supplied 13-study subset, correction convention, heterogeneity fitting
and inconsistent labels limit interpretation. The printed -4.58 (-9.82, 0.67)
is explicitly **standard NMA**, not a target for this engine.

The paper's four printed top values, **98.7, 66.5, 51.5, 42.5**, cannot be
standard SUCRAs for 15 treatments. Standard SUCRAs must average **50%**;
if each of the other 11 is at most 42.5%, their mean is at most
`(259.2 + 11*42.5)/15 = 48.4467%`, approximately **48.4%**, below 50%.
Even allowing 0.05 percentage points of rounding per value does not close
that gap. The earlier saved rank-position probabilities are close to the
printed values, as recorded below. They measure different individual ranks,
not SUCRA; this establishes a reporting/definition issue.

## Historical second-pass investigation (2026-12-31)

All covariance, CI and ranking diagnostics in this historical section use the
**legacy row sandwich**, now requested explicitly in the retained tests. They
are not current cluster-default results. No authors' source was revisited in
the third pass.

**Outcome:** no valid full-data objective tested reproduces tau2 about 0.49;
the printed top-four percentages cannot be standard SUCRAs by the arithmetic above. A deliberately inconsistent variance-row diagnostic
reproduces gap 1 numerically. Saved rank-position probabilities explain the scale
of gap 2, but do not reproduce all four printed values to their 0.1-point
rounding precision. Neither finding warrants a "corrected" method option.

### Scope, evidence and reproducibility

The supplied paper, Section 3.2, Algorithm 1, Section 3.3 and Section 5.1 were
read. Section 3.3 describes cumulative probabilities across competing treatments,
with best=1 and worst=0. Thus the standard identity is
`SUCRA = (T - E[rank])/(T-1)`, equivalently the average pairwise win probability.

The authors' local [reproducibility repository](https://github.com/nbxszby416/uni-CLNMA/tree/main/RSM_12-2023-0247_Reproducibility)
was inspected only as text/data: both READMEs, Figure 1's label/network script,
Figure S3's ranking script and both input/reordering helpers and likelihood
script, plus Figure 4/5 plot scripts and relevant saved IOP output. The identical
Figure 2/3 likelihood copies were confirmed by SHA256. No authors' code or
package was run, translated into shipped code, or copied here. Their netmeta
ranking-dependent permutation was neither run nor recreated. Explicit label
comments and already-named CSV rows provide the necessary metadata.

Source paths below are relative to the authors' reproducibility directory. These
hashes identify the inspected local text, not a verified remote commit.

| Source | SHA256 |
|---|---|
| `Figure 1/Figure1_network_plot.do` | `06ea88b570a8f40386d5b8540b03fde7084c07fd51e2a3704d9a92bda7db0ba1` |
| `Figure S3/IOP_n125.csv` | `2dc638886bdd38aea488cdb4d6baed41250798324f9db177095ec3023a864786` |
| `Figure S3/IOP_sucra_counts.csv` | `a32c29d8419ac5fce7ee9753d1b02ec9d7fbfc47eb3b73427a739a369f83990f` |
| `Figure S3/FigureS3_sucra.R` | `9046207cf16e784b80991bf8838d8d1b5733259d5d71e7040383c240df574320` |
| `Figure S3/CLNMA.equal.tau.R` | `e441312b4fc94f4a8857050ce64c5fedf27c3eb41432d6e5bff03963c038868a` |
| `Figure S3/get_table_IOP.R` | `a28573ab30518a2576eab1b256196f0b6c60920fe76d99b1727723cedb5eb2bc` |
| `Figure S3/get_table_meta.R` | `c72f5930050dfbecd4d4f3a1a850ef56d85c109c385a6787ae9531471b30b624` |

Scratch scripts (git-ignored, retained locally) are
`.codex-scratch/second-pass-clnma.py`, `second-pass-extra.py`, and
`second-pass-source-audit.py`. Their JSON results are next to them. The first
uses Python/NumPy/SciPy on the supplied contrast CSV and fixed original IDs;
the source audit accepts the read-only authors' repository path as an argument.
The regular test suite does not depend on scratch files, the authors' repository,
Python, R packages or drive letters.

| Item | Static or dynamic | Interpretation |
|---|---|---|
| Objective formulas, covariance assumptions, tolerances | Static | Declared mathematical hypotheses |
| Paper numbers and explicit label metadata | Static source facts | Validation targets only |
| Original CSV records | Dynamic reads | All fits start from real supplied observations |
| Authors' saved rank counts | Read-only observed artifact | Recalculated SUCRA; no source execution |
| Alternative tau2/effect/ranking results | Computed | Not manually tuned to printed targets |
| tau2 fixed to 0.49 | Explicit target conditioning | Sensitivity check, not an estimated variance |
| Variance step dropping placebo rows | Deliberate defect diagnostic | Not valid joint REML or a proposed option |
| Conventional GLS | Assumption-based computation | Reconstructed independent-arm covariance; not netmeta execution/parity |

### Gap 1: objective experiments

Here `t=tau2`, `v_i=se_i^2+t`, `H=X' diag(1/v) X`, and `V` is the uncorrected
row-score sandwich. Unless labelled otherwise, every objective uses all 150
rows and the weighted linear solution for mu at each t. "Correction" below
is **added to the log likelihood**. Sandwich variants are plug-in profile
experiments, not claims that the weighted solution maximizes a joint
sandwich-penalized objective. Independence information for the mean parameters
is exactly H. Both signs of log det(V) are tested to remove sign ambiguity.
All effect columns compare against source placebo ID 1.

The scalar search checks zero and all local minima bracketed by a 180-point
geometric scan from 1e-8 to 1e4, then refines them; it checks that the upper end
is increasing. No parameter, coefficient or search range was selected to fit
0.49. This is a bounded numerical investigation, not a global proof.

| Objective / log-likelihood correction | tau2 | Bimatoprost | Travoprost | Latanoprost | Levobunolol |
|---|---:|---:|---:|---:|---:|
| ML, no correction | 0.561511 | -5.539257 | -4.822406 | -4.619431 | -4.515242 |
| REML: -0.5 log det(H); also mean independence information | 0.664470 | -5.549405 | -4.830372 | -4.626240 | -4.533868 |
| -0.5 log det(V), literal covariance penalty | 0.548088 | -5.537748 | -4.821188 | -4.618425 | -4.512537 |
| +0.5 log det(V), i.e. -0.5 log det(G), G=V^-1 | 0.575174 | -5.540743 | -4.823598 | -4.620424 | -4.517922 |
| -0.5 log det(H) -0.5 log(0.5 sum 1/v^2), joint independence information | 0.682613 | -5.550973 | -4.831567 | -4.627301 | -4.536818 |
| -0.5 sum log H_jj, diagonal information (ref=1) | 0.665443 | -5.549490 | -4.830438 | -4.626298 | -4.534029 |
| -0.5 log(sum 1/v), scalar precision reading | 0.568280 | -5.539999 | -4.823002 | -4.619927 | -4.516579 |
| +0.5 log(sum v), reciprocal-of-sum reading | 0.566329 | -5.539786 | -4.822832 | -4.619785 | -4.516195 |

Algorithm 1's **conditional one-dimensional update** was also run independently,
freezing mu in the scalar step and then re-solving the means. This tests the
algorithm rather than assuming profile optimization is equivalent. The degraded
transcription does not justify silently inventing missing loop typography;
the runs below use a stated variance-change tolerance and a 500-iteration cap.

| Conditional objective; start; tolerance | tau2 | Bimatoprost | Iterations |
|---|---:|---:|---:|
| ML; start=0.0; tol=1e-10 | 0.561511 | -5.539257 | 7 |
| ML; start=0.5; tol=1e-05 | 0.561511 | -5.539257 | 4 |
| H; start=0.0; tol=1e-10 | 0.664470 | -5.549405 | 17 |
| H; start=0.5; tol=1e-05 | 0.664470 | -5.549405 | 4 |
| scalar_precision; start=0.0; tol=1e-10 | 0.568280 | -5.539999 | 14 |
| scalar_precision; start=0.5; tol=1e-05 | 0.568280 | -5.539999 | 4 |
| reciprocal_variance_sum; start=0.0; tol=1e-10 | 0.566329 | -5.539786 | 25 |
| reciprocal_variance_sum; start=0.5; tol=1e-05 | 0.566329 | -5.539786 | 4 |

Optimizing over nonnegative standard deviation and squaring it instead of
optimizing the variance gives scalar-precision tau2=0.568280;
it does not resolve the gap. The authors' field named `tau` is a variance: it is
added to squared SEs, not squared again. The full-determinant fit has
SD=0.815150, not 0.49.

| Reference sensitivity | tau2 | Bimatoprost minus placebo |
|---|---:|---:|
| H;ref=1 | 0.664470 | -5.549405 |
| scalar_precision;ref=1 | 0.568280 | -5.539999 |
| independence_diagonal;ref=1 | 0.665443 | -5.549490 |
| H;ref=15 | 0.664470 | -5.549405 |
| scalar_precision;ref=15 | 0.568280 | -5.539999 |
| independence_diagonal;ref=15 | 0.664528 | -5.549410 |
| H;ref=11 | 0.664470 | -5.549405 |
| scalar_precision;ref=11 | 0.568280 | -5.539999 |
| independence_diagonal;ref=11 | 0.664499 | -5.549407 |

Only diagonal-information approximations are reference dependent here; none
closes the gap. Switching the reference does not remove or relabel observations.

### Conventional NMA and I-squared consistency

An independent standard contrast GLS calculation assumes independent arm
sampling errors and common heterogeneity covariance `t D D'/2` within a study.
Arm sampling variances are reconstructed from the supplied complete pairwise
variances, not fetched or inferred from treatment names. There are 114 two-arm,
10 three-arm and one four-arm studies; 137 independent contrasts, 14 mean
parameters and residual df=123. Independent contrast rows are chosen in supplied
row order, without treatment ranking or relabeling. All reconstructed arm
variances are positive (minimum 0.044457); maximum effect-consistency residual
is 3.1e-8 or less, and pairwise-variance reconstruction is checked within 1e-6.
These assumptions make the sensitivity calculation well defined, but do not
establish parity with any particular netmeta version or default.

| Conventional estimator | tau2 | Bimatoprost | Travoprost | Latanoprost | Levobunolol |
|---|---:|---:|---:|---:|---:|
| DL | 0.710160 | -5.600220 | -4.907408 | -4.667128 | -4.583761 |
| REML | 0.690719 | -5.598467 | -4.905595 | -4.665769 | -4.580668 |
| ML | 0.575401 | -5.586422 | -4.892869 | -4.656459 | -4.559802 |

Treating all contrast rows as independent instead gives network moment/DL
tau2=0.686805. None is about 0.49. The conventional GLS
Q=495.628195, df=123 implies Q-based I2=75.183010%; the
independent-row Q=521.849892, df=136 gives 73.938866%.
No saved netmeta tau2 or I2 result was found in the inspected text/output.
An exact netmeta run and the authors' ordering remain unperformed as instructed.

For `I2=t/(t+s_typical^2)`, I2=0.43 requires
`s_typical^2=t*0.57/0.43`. At t=0.49 that is **0.649535**; at the full-determinant
estimate it is **0.880809**. I2 alone therefore cannot determine t.

| Typical-variance convention | Typical variance | tau2 required for 43% | I2 at tau2=0.49 (%) | I2 at full REML (%) |
|---|---:|---:|---:|---:|
| row_network | 0.242077 | 0.182620 | 66.932834 | 73.296781 |
| GLS_network | 0.234415 | 0.176840 | 67.640769 | 73.921555 |
| arithmetic | 0.625259 | 0.471686 | 43.935989 | 51.520118 |
| harmonic | 0.223463 | 0.168577 | 68.679144 | 74.833372 |
| median | 0.359714 | 0.271363 | 57.666442 | 64.877959 |
| univariate_DL | 0.225291 | 0.169956 | 68.503612 | 74.679615 |

For row-network typical variance, use `(N-K)/trace(P)`, with
`P=W-WX(X'WX)^-1 X'W`. For GLS use `(n-K)/trace(P B)` with reconstructed
between-study covariance factor B. The univariate DL convention uses
`(N-1)/(sum w - sum w^2/sum w)` and ignores the network. The arithmetic mean
variance is closer to the 43% narrative than the network moment conventions,
but choosing a denominator to force 43% would be tuning, not validation.
Even using only non-placebo rows gives arithmetic variance 0.616972 and
I2=44.218391% at the defect-diagnostic tau2 below. The reported 43% is therefore
not independently reproduced; its exact source/variance convention was not
found in the inspected files.

### Defect diagnostic: numerical explanation, not corrected REML

Reading the [Figure S3 likelihood text](https://github.com/nbxszby416/uni-CLNMA/blob/main/RSM_12-2023-0247_Reproducibility/Figure%20S3/CLNMA.equal.tau.R) reveals two differences from the full-design
REML model: its correction uses the reciprocal of the **sum of variances**,
not the sum of their reciprocals; and its reference-row selector uses the
previous loop variable rather than the current reference-comparison index.
Its mean update nevertheless uses all rows. The script's displayed label order
places apraclonidine at the stale-index position; the original CSV has zero
apraclonidine-placebo comparisons. The generated permutation itself was not
executed or recreated, so its exact runtime correspondence is not asserted.

An independent, explicitly defective sensitivity calculation therefore tested
using all 150 rows for mu but only the 132 non-placebo rows in the variance-step
likelihood, with correction terms still computed over all rows. This is a
mathematical mask on source IDs, not a translation or execution of author code.

| Variance-step-only omission; correction | tau2 | Bimatoprost | Travoprost | Latanoprost | Levobunolol |
|---|---:|---:|---:|---:|---:|
| ML | 0.484569 | -5.529866 | -4.814688 | -4.613169 | -4.498655 |
| scalar_precision | 0.491190 | -5.530751 | -4.815429 | -4.613759 | -4.500194 |
| reciprocal_variance_sum | 0.489077 | -5.530470 | -4.815194 | -4.613572 | -4.499705 |

The reciprocal-sum variant matches tau2 about 0.49 and rounds all four effects
to the printed -5.53, -4.82, -4.61 and -4.50. Its bimatoprost 95% interval is
[-6.241052, -4.819888], also rounding to the printed limits. This establishes a conditional numerical match under a deliberately defective
calculation. It does not explain the provenance of the paper's 0.49 or establish
that the authors ran this calculation. Dropping placebo rows from both steps
would disconnect placebo and make its relative means unidentified. Shipping
this inconsistent update as corrected REML would be misleading; it remains
scratch-only, with no new engine option or altered default.

For contrast, deliberately fixing tau2 to the printed 0.49 gives effects
-5.530593, -4.815297, -4.613654 and -4.499919. This target-conditioned result
confirms sensitivity, but is explicitly not evidence that an objective
estimates 0.49. Neither this check nor the defect diagnostic is used to loosen
the engine's known-difference assertions.

### Historical SUCRA definition checks (legacy row covariance)

The authors' [Figure S3 ranking text](https://github.com/nbxszby416/uni-CLNMA/blob/main/RSM_12-2023-0247_Reproducibility/Figure%20S3/FigureS3_sucra.R)
specifies **50,000 joint multivariate normals**,
seed 1, using the full uncorrected sandwich. It sorts smaller IOP effects first
and ranks 14 active treatments, excluding placebo. Its saved CSV contains
counts/probabilities for each **individual rank**, and the plotting script does
not integrate cumulative ranks into SUCRA. The caption/prose calling these
plots SUCRA does not change the statistic in the saved columns.

Every vector below is **bimatoprost, travoprost, latanoprost, levobunolol**, in
percent. The paper vector is **98.7, 66.5, 51.5, 42.5**. All-15 includes placebo;
active-14 excludes only source ID 1. Four-only and four-plus-placebo are
explicit exploratory subsets, not the set used by the authors. Subsetting
affects ranking only, never refits the network. Diagonal variants discard
covariance in the **placebo basis**, except where another ref is specified.

| Analytic pairwise-normal variant | Bimatoprost | Travoprost | Latanoprost | Levobunolol |
|---|---:|---:|---:|---:|
| H;all15;full | 99.899886 | 89.946688 | 82.837475 | 81.740084 |
| H;all15;diagonal | 98.585251 | 87.637741 | 83.532026 | 81.176571 |
| H;active14;full | 99.892185 | 89.173357 | 81.517281 | 80.335475 |
| H;active14;diagonal | 98.476424 | 86.686798 | 82.265259 | 79.728614 |
| H;four_only;full | 99.562008 | 54.516640 | 23.174541 | 22.746812 |
| H;four_only;diagonal | 93.771130 | 46.714982 | 31.024496 | 28.489392 |
| H;four_plus_placebo;full | 99.671506 | 65.887480 | 42.380905 | 42.060109 |
| H;four_plus_placebo;diagonal | 95.328347 | 60.036237 | 48.268372 | 46.367044 |
| H;all15;higherBetter | 0.100114 | 10.053312 | 17.162525 | 18.259916 |
| ML;all15;full | 99.904077 | 90.033779 | 82.977464 | 81.637096 |
| ML;all15;diagonal | 98.593843 | 87.721931 | 83.663191 | 81.070452 |
| ML;active14;full | 99.896698 | 89.267147 | 81.668038 | 80.224565 |
| ML;active14;diagonal | 98.485677 | 86.777464 | 82.406514 | 79.614333 |
| ML;four_only;full | 99.576064 | 54.756412 | 23.507436 | 22.160088 |
| ML;four_only;diagonal | 93.776643 | 46.868904 | 31.273314 | 28.081139 |
| ML;four_plus_placebo;full | 99.682048 | 66.067309 | 42.630577 | 41.620066 |
| ML;four_plus_placebo;diagonal | 95.332482 | 60.151678 | 48.454985 | 46.060854 |
| ML;all15;higherBetter | 0.095923 | 9.966221 | 17.022536 | 18.362904 |
| scalar_precision;all15;full | 99.903796 | 90.027972 | 82.967443 | 81.644214 |
| scalar_precision;all15;diagonal | 98.593273 | 87.716213 | 83.653770 | 81.077848 |
| scalar_precision;active14;full | 99.896396 | 89.260893 | 81.657246 | 80.232230 |
| scalar_precision;active14;diagonal | 98.485063 | 86.771306 | 82.396368 | 79.622298 |
| scalar_precision;four_only;full | 99.575120 | 54.740794 | 23.483134 | 22.200951 |
| scalar_precision;four_only;diagonal | 93.776381 | 46.858910 | 31.255128 | 28.109581 |
| scalar_precision;four_plus_placebo;full | 99.681340 | 66.055595 | 42.612351 | 41.650714 |
| scalar_precision;four_plus_placebo;diagonal | 95.332285 | 60.144182 | 48.441346 | 46.082186 |
| scalar_precision;all15;higherBetter | 0.096204 | 9.972028 | 17.032557 | 18.355786 |
| H;all15;diagonal;ref=15 | 98.987398 | 87.978989 | 83.622230 | 81.342965 |
| H;all15;diagonal;ref=11 | 99.899886 | 88.721182 | 83.493721 | 81.499559 |
| H;active14;KC | 99.842203 | 88.863483 | 81.305596 | 80.124204 |
| H;active14;MD | 99.718746 | 88.339703 | 80.823540 | 79.567797 |

`H` is the full-determinant REML fit with historical row covariance. `higherBetter` intentionally
reverses direction and gives one minus standard SUCRA. Diagonal draws are
reference dependent; the full joint distribution and pairwise difference
variances are invariant. No tested analytic variant matches the printed vector.

The following independent Monte Carlo checks use NumPy PCG64 seed 2025,
Cholesky in original numeric-ID order and nested first-20k/50k/200k draws.
They are not intended to reproduce R's seed-1 random stream. The standard
Monte Carlo SE of a SUCRA fraction is at most `0.5/sqrt(N)` (0.224 percentage
points at 50,000 draws); tens-of-percentage-point gaps are not draw noise.

| Draw variant | Bimatoprost | Travoprost | Latanoprost | Levobunolol |
|---|---:|---:|---:|---:|
| H;all15;full;n=20000 | 99.897500 | 89.947857 | 82.872143 | 81.712857 |
| H;all15;full;n=50000 | 99.898429 | 89.945286 | 82.847571 | 81.709714 |
| H;all15;full;n=200000 | 99.901643 | 89.942500 | 82.845286 | 81.732107 |
| H;active14;full;n=20000 | 99.889615 | 89.174615 | 81.554615 | 80.306154 |
| H;active14;full;n=50000 | 99.890615 | 89.171846 | 81.528154 | 80.302769 |
| H;active14;full;n=200000 | 99.894077 | 89.168846 | 81.525692 | 80.326885 |
| H;all15;diagonal;n=20000 | 98.585357 | 87.617143 | 83.597500 | 81.129286 |
| H;all15;diagonal;n=50000 | 98.577000 | 87.643286 | 83.523429 | 81.144143 |
| H;all15;diagonal;n=200000 | 98.585643 | 87.627750 | 83.533143 | 81.181929 |
| H;active14;diagonal;n=20000 | 98.476538 | 86.664615 | 82.335769 | 79.677692 |
| H;active14;diagonal;n=50000 | 98.467538 | 86.692769 | 82.256000 | 79.693692 |
| H;active14;diagonal;n=200000 | 98.476846 | 86.676038 | 82.266462 | 79.734385 |
| scalar_precision;all15;full;n=20000 | 99.901071 | 90.033571 | 83.007143 | 81.618214 |
| scalar_precision;all15;full;n=50000 | 99.903571 | 90.031857 | 82.979286 | 81.618000 |
| scalar_precision;all15;full;n=200000 | 99.905821 | 90.026929 | 82.972250 | 81.637036 |
| scalar_precision;active14;full;n=20000 | 99.893462 | 89.266923 | 81.700000 | 80.204231 |
| scalar_precision;active14;full;n=50000 | 99.896154 | 89.265077 | 81.670000 | 80.204000 |
| scalar_precision;active14;full;n=200000 | 99.898577 | 89.259769 | 81.662423 | 80.224500 |
| scalar_precision;all15;diagonal;n=20000 | 98.595357 | 87.701786 | 83.719286 | 81.033214 |
| scalar_precision;all15;diagonal;n=50000 | 98.585000 | 87.719571 | 83.647143 | 81.050429 |
| scalar_precision;all15;diagonal;n=200000 | 98.594929 | 87.709750 | 83.657143 | 81.082429 |
| scalar_precision;active14;diagonal;n=20000 | 98.487308 | 86.755769 | 82.466923 | 79.574231 |
| scalar_precision;active14;diagonal;n=50000 | 98.476154 | 86.774923 | 82.389231 | 79.592769 |
| scalar_precision;active14;diagonal;n=200000 | 98.486846 | 86.764346 | 82.400000 | 79.627231 |

The **historical row-mode JS engine check** uses its documented LCG/Box-Muller stream (seed 2025),
not NumPy's generator. Its full-covariance/all-15 checks are:

| JS draws | Bimatoprost | Travoprost | Latanoprost | Levobunolol |
|---|---:|---:|---:|---:|
| 20000 | 99.896429 | 89.934286 | 82.869643 | 81.761429 |
| 50000 | 99.899000 | 89.932857 | 82.846143 | 81.747857 |
| 200000 | 99.901464 | 89.945321 | 82.848929 | 81.728679 |

### Saved author counts distinguish rank probabilities from SUCRA

The source audit checks 196 cells (14 treatments by 14 ranks), each count divided
by 50,000 against its saved probability, and both row and column totals of
50,000. Recomputing SUCRA from these counts gives:

| Treatment | Paper labelled SUCRA (%) | Saved probability at rank 1/2/3/4 (%) | Difference from paper (pp) | Actual saved-count SUCRA, 14 treatments (%) |
|---|---:|---:|---:|---:|
| Bimatoprost | 98.7 | 98.728000 | +0.028000 | 99.902154 |
| Travoprost | 66.5 | 66.816000 | +0.316000 | 89.347846 |
| Latanoprost | 51.5 | 51.632000 | +0.132000 | 81.832462 |
| Levobunolol | 42.5 | 42.782000 | +0.282000 | 80.057538 |

Only the first saved rank-position percentage rounds to the printed value.
The remaining differences (0.316, 0.132 and 0.282 pp) could reflect a different
Monte Carlo realization or saved analysis revision, but that is not proven.
They are retained as differences, not declared exact reproductions. The
probabilities refer to four different ranks and must not be relabelled SUCRA.
Actual SUCRAs from the saved counts sum to 700% over all 14 treatments.

For completeness, rank-position probabilities from our own joint-normal
diagnostics (also not SUCRA) are:

| Fit / number of draws, active 14 | P(Bimatoprost rank 1) | P(Travoprost rank 2) | P(Latanoprost rank 3) | P(Levobunolol rank 4) |
|---|---:|---:|---:|---:|
| H;active14;full;n=20000 | 98.570000 | 64.990000 | 48.680000 | 40.365000 |
| H;active14;full;n=50000 | 98.586000 | 65.136000 | 49.044000 | 40.526000 |
| H;active14;full;n=200000 | 98.631000 | 65.152000 | 49.192500 | 40.541500 |
| scalar_precision;active14;full;n=20000 | 98.620000 | 65.855000 | 49.845000 | 41.445000 |
| scalar_precision;active14;full;n=50000 | 98.658000 | 65.994000 | 50.128000 | 41.530000 |
| scalar_precision;active14;full;n=200000 | 98.689000 | 66.001500 | 50.272500 | 41.558000 |
| variance-row defect diagnostic; n=20000 | 98.680000 | 66.580000 | 51.100000 | 42.595000 |
| variance-row defect diagnostic; n=50000 | 98.708000 | 66.694000 | 51.280000 | 42.560000 |
| variance-row defect diagnostic; n=200000 | 98.730000 | 66.693500 | 51.322000 | 42.595000 |

The defect diagnostic's analytic active-14 SUCRAs are 99.899997%, 89.334576%, 81.792774%, 80.138841%. Even that tau2 match does not
produce the paper's four numbers as SUCRA. The rank-probability finding is separate from the still-unexplained paper tau2. No corrected ranking option was added, and all
existing quantified-difference tests remain.

## Third-pass standard errors: row versus study

All values below are computed from the unchanged supplied CSVs, REML, and the
same fitted means/tau2. Each cell is **old row SE -> new study SE (relative
change %)**. Pair IDs are the original CSV IDs; SE is direction invariant.
All 105 IOP and 10 CP/CPPS unordered contrasts are included, for none/KC/MD.
Clinical ID/name caveats above still apply. Relative change is
`100*(studySE/rowSE - 1)`; negative cross-products can decrease cluster SEs.

For placebo-only contrasts (ID 1), the uncorrected maxima are **14.9090% IOP**
(betaxolol, ID 4: 0.353134 -> 0.405783) and **21.0235% CP/CPPS**
(combination, ID 4: 1.856358 -> 2.246628), consistent with the earlier
approximately 15%/21% expectation. Across **all pairs**, maxima are larger:

| Dataset | Correction | IDs at largest increase | Old row SE | New study SE | Largest relative increase |
|---|---|---|---:|---:|---:|
| iop | none | 4 / 8 | 0.469677 | 0.631697 | 34.4961% |
| iop | KC | 4 / 8 | 0.527096 | 0.813970 | 54.4255% |
| iop | MD | 4 / 8 | 0.593431 | 1.069713 | 80.2592% |
| cpcpps | none | 2 / 4 | 1.391885 | 1.694455 | 21.7382% |
| cpcpps | KC | 2 / 4 | 1.621523 | 2.311544 | 42.5539% |
| cpcpps | MD | 2 / 4 | 1.893736 | 3.199485 | 68.9510% |

Uncorrected decreases reach 4.8940% for IOP IDs 12/13
and 24.1528% for CP/CPPS IDs 3/4; the latter exceeds that dataset's largest
uncorrected increase in absolute magnitude.

### IOP: every contrast

| IDs | none: row -> study (%) | KC: row -> study (%) | MD: row -> study (%) |
|---|---:|---:|---:|
| 1 / 10 | 0.344999 -> 0.358478 (+3.9070%) | 0.369602 -> 0.383288 (+3.7029%) | 0.396458 -> 0.409349 (+3.2516%) |
| 1 / 11 | 0.363492 -> 0.390771 (+7.5046%) | 0.385104 -> 0.412459 (+7.1035%) | 0.408506 -> 0.434553 (+6.3762%) |
| 1 / 12 | 0.356500 -> 0.369849 (+3.7447%) | 0.378032 -> 0.390369 (+3.2635%) | 0.401401 -> 0.411159 (+2.4310%) |
| 1 / 13 | 0.357169 -> 0.372630 (+4.3289%) | 0.378762 -> 0.393325 (+3.8450%) | 0.402178 -> 0.414285 (+3.0102%) |
| 1 / 14 | 0.572881 -> 0.580987 (+1.4149%) | 0.635525 -> 0.642214 (+1.0526%) | 0.706947 -> 0.711306 (+0.6167%) |
| 1 / 15 | 0.437306 -> 0.445992 (+1.9864%) | 0.468447 -> 0.476127 (+1.6394%) | 0.502278 -> 0.507885 (+1.1163%) |
| 1 / 2 | 0.600795 -> 0.608521 (+1.2860%) | 0.874662 -> 0.879505 (+0.5537%) | 1.461794 -> 1.463869 (+0.1419%) |
| 1 / 3 | 0.408400 -> 0.420092 (+2.8629%) | 0.431911 -> 0.442974 (+2.5613%) | 0.457209 -> 0.466375 (+2.0048%) |
| 1 / 4 | 0.353134 -> 0.405783 (+14.9090%) | 0.373778 -> 0.436419 (+16.7588%) | 0.396096 -> 0.470365 (+18.7501%) |
| 1 / 5 | 0.540066 -> 0.549129 (+1.6781%) | 0.590132 -> 0.597871 (+1.3114%) | 0.645832 -> 0.651243 (+0.8378%) |
| 1 / 6 | 0.595853 -> 0.603935 (+1.3564%) | 0.636108 -> 0.643876 (+1.2212%) | 0.679672 -> 0.686349 (+0.9824%) |
| 1 / 7 | 0.334181 -> 0.347879 (+4.0992%) | 0.355896 -> 0.367638 (+3.2991%) | 0.379469 -> 0.387385 (+2.0859%) |
| 1 / 8 | 0.487396 -> 0.493373 (+1.2264%) | 0.544366 -> 0.635876 (+16.8103%) | 0.609912 -> 0.849017 (+39.2033%) |
| 1 / 9 | 0.393820 -> 0.404023 (+2.5906%) | 0.421302 -> 0.430847 (+2.2656%) | 0.451154 -> 0.458959 (+1.7302%) |
| 10 / 11 | 0.280446 -> 0.305984 (+9.1063%) | 0.295219 -> 0.323134 (+9.4558%) | 0.311180 -> 0.341679 (+9.8009%) |
| 10 / 12 | 0.258651 -> 0.260237 (+0.6132%) | 0.272808 -> 0.274761 (+0.7156%) | 0.288154 -> 0.290577 (+0.8409%) |
| 10 / 13 | 0.261946 -> 0.266225 (+1.6336%) | 0.276368 -> 0.281432 (+1.8323%) | 0.291997 -> 0.297995 (+2.0542%) |
| 10 / 14 | 0.516175 -> 0.516975 (+0.1549%) | 0.577515 -> 0.578346 (+0.1439%) | 0.647624 -> 0.648546 (+0.1425%) |
| 10 / 15 | 0.371513 -> 0.372574 (+0.2857%) | 0.397383 -> 0.398734 (+0.3400%) | 0.425431 -> 0.427189 (+0.4131%) |
| 10 / 2 | 0.546889 -> 0.547662 (+0.1413%) | 0.833399 -> 0.833985 (+0.0703%) | 1.434008 -> 1.434431 (+0.0295%) |
| 10 / 3 | 0.337921 -> 0.339405 (+0.4390%) | 0.356313 -> 0.358068 (+0.4927%) | 0.376037 -> 0.378131 (+0.5567%) |
| 10 / 4 | 0.259230 -> 0.287288 (+10.8238%) | 0.273533 -> 0.308618 (+12.8266%) | 0.289150 -> 0.334457 (+15.6690%) |
| 10 / 5 | 0.464827 -> 0.466280 (+0.3127%) | 0.511203 -> 0.512722 (+0.2971%) | 0.562977 -> 0.564630 (+0.2936%) |
| 10 / 6 | 0.480958 -> 0.482067 (+0.2307%) | 0.511684 -> 0.513293 (+0.3144%) | 0.544979 -> 0.547135 (+0.3956%) |
| 10 / 7 | 0.223181 -> 0.225068 (+0.8454%) | 0.237028 -> 0.239081 (+0.8661%) | 0.252058 -> 0.254452 (+0.9499%) |
| 10 / 8 | 0.470237 -> 0.565120 (+20.1778%) | 0.529621 -> 0.725802 (+37.0418%) | 0.598070 -> 0.953062 (+59.3562%) |
| 10 / 9 | 0.292989 -> 0.293776 (+0.2687%) | 0.314754 -> 0.315740 (+0.3135%) | 0.338531 -> 0.339780 (+0.3689%) |
| 11 / 12 | 0.205470 -> 0.243769 (+18.6398%) | 0.212188 -> 0.254989 (+20.1709%) | 0.219191 -> 0.266798 (+21.7195%) |
| 11 / 13 | 0.206139 -> 0.260694 (+26.4653%) | 0.212744 -> 0.272772 (+28.2160%) | 0.219595 -> 0.285449 (+29.9888%) |
| 11 / 14 | 0.500231 -> 0.514231 (+2.7988%) | 0.559411 -> 0.573734 (+2.5604%) | 0.627330 -> 0.641900 (+2.3226%) |
| 11 / 15 | 0.339401 -> 0.361298 (+6.4515%) | 0.360195 -> 0.383952 (+6.5954%) | 0.382650 -> 0.408310 (+6.7059%) |
| 11 / 2 | 0.532811 -> 0.545763 (+2.4308%) | 0.821822 -> 0.831463 (+1.1731%) | 1.425650 -> 1.431997 (+0.4452%) |
| 11 / 3 | 0.346999 -> 0.369802 (+6.5715%) | 0.361589 -> 0.386626 (+6.9243%) | 0.376911 -> 0.404329 (+7.2743%) |
| 11 / 4 | 0.292853 -> 0.339698 (+15.9961%) | 0.304310 -> 0.359759 (+18.2211%) | 0.316629 -> 0.384721 (+21.5054%) |
| 11 / 5 | 0.445121 -> 0.460549 (+3.4661%) | 0.488677 -> 0.504740 (+3.2870%) | 0.537503 -> 0.554150 (+3.0971%) |
| 11 / 6 | 0.455516 -> 0.467391 (+2.6069%) | 0.481999 -> 0.495325 (+2.7647%) | 0.510626 -> 0.525433 (+2.8997%) |
| 11 / 7 | 0.186037 -> 0.220406 (+18.4742%) | 0.192405 -> 0.230126 (+19.6050%) | 0.199080 -> 0.240351 (+20.7308%) |
| 11 / 8 | 0.466346 -> 0.577222 (+23.7754%) | 0.524009 -> 0.732788 (+39.8425%) | 0.590901 -> 0.953225 (+61.3172%) |
| 11 / 9 | 0.345030 -> 0.367210 (+6.4285%) | 0.365827 -> 0.389730 (+6.5341%) | 0.388322 -> 0.413996 (+6.6113%) |
| 12 / 13 | 0.168639 -> 0.160386 (-4.8940%) | 0.173963 -> 0.166224 (-4.4485%) | 0.179528 -> 0.172372 (-3.9862%) |
| 12 / 14 | 0.489570 -> 0.489786 (+0.0442%) | 0.548585 -> 0.548845 (+0.0473%) | 0.616277 -> 0.616581 (+0.0494%) |
| 12 / 15 | 0.289005 -> 0.289283 (+0.0965%) | 0.308062 -> 0.308389 (+0.1060%) | 0.328653 -> 0.329021 (+0.1118%) |
| 12 / 2 | 0.525883 -> 0.526120 (+0.0451%) | 0.816974 -> 0.817179 (+0.0251%) | 1.422631 -> 1.422786 (+0.0109%) |
| 12 / 3 | 0.327461 -> 0.328304 (+0.2573%) | 0.341119 -> 0.342059 (+0.2755%) | 0.355450 -> 0.356494 (+0.2937%) |
| 12 / 4 | 0.277274 -> 0.302350 (+9.0435%) | 0.287963 -> 0.319743 (+11.0360%) | 0.299495 -> 0.342151 (+14.2427%) |
| 12 / 5 | 0.436456 -> 0.436867 (+0.0942%) | 0.480105 -> 0.480589 (+0.1009%) | 0.529044 -> 0.529603 (+0.1057%) |
| 12 / 6 | 0.445204 -> 0.442860 (-0.5265%) | 0.471239 -> 0.469258 (-0.4205%) | 0.499413 -> 0.497783 (-0.3263%) |
| 12 / 7 | 0.165150 -> 0.165903 (+0.4563%) | 0.170512 -> 0.171491 (+0.5742%) | 0.176165 -> 0.177413 (+0.7080%) |
| 12 / 8 | 0.459165 -> 0.563564 (+22.7365%) | 0.517175 -> 0.722421 (+39.6862%) | 0.584436 -> 0.946357 (+61.9264%) |
| 12 / 9 | 0.328914 -> 0.328832 (-0.0248%) | 0.349403 -> 0.349371 (-0.0092%) | 0.371601 -> 0.371607 (+0.0016%) |
| 13 / 14 | 0.490809 -> 0.492558 (+0.3562%) | 0.550372 -> 0.552290 (+0.3485%) | 0.618672 -> 0.620740 (+0.3343%) |
| 13 / 15 | 0.321942 -> 0.321479 (-0.1437%) | 0.342458 -> 0.342369 (-0.0262%) | 0.364635 -> 0.364917 (+0.0775%) |
| 13 / 2 | 0.524356 -> 0.526367 (+0.3835%) | 0.815974 -> 0.817530 (+0.1907%) | 1.422046 -> 1.423109 (+0.0748%) |
| 13 / 3 | 0.326889 -> 0.330185 (+1.0084%) | 0.340953 -> 0.344750 (+1.1137%) | 0.355751 -> 0.360088 (+1.2192%) |
| 13 / 4 | 0.276315 -> 0.305120 (+10.4250%) | 0.287197 -> 0.323397 (+12.6045%) | 0.298951 -> 0.346902 (+16.0398%) |
| 13 / 5 | 0.434410 -> 0.436876 (+0.5677%) | 0.478170 -> 0.480874 (+0.5655%) | 0.527204 -> 0.530132 (+0.5553%) |
| 13 / 6 | 0.443094 -> 0.442311 (-0.1767%) | 0.469160 -> 0.468987 (-0.0369%) | 0.497356 -> 0.497795 (+0.0881%) |
| 13 / 7 | 0.160223 -> 0.166687 (+4.0342%) | 0.165656 -> 0.173158 (+4.5290%) | 0.171371 -> 0.179984 (+5.0260%) |
| 13 / 8 | 0.457889 -> 0.562930 (+22.9403%) | 0.516070 -> 0.721176 (+39.7440%) | 0.583502 -> 0.944172 (+61.8112%) |
| 13 / 9 | 0.325739 -> 0.328262 (+0.7744%) | 0.346548 -> 0.349381 (+0.8175%) | 0.369086 -> 0.372230 (+0.8518%) |
| 14 / 15 | 0.557438 -> 0.557558 (+0.0216%) | 0.620240 -> 0.620335 (+0.0153%) | 0.691722 -> 0.691780 (+0.0083%) |
| 14 / 2 | 0.683282 -> 0.683283 (+0.0002%) | 0.957583 -> 0.957584 (+0.0001%) | 1.533087 -> 1.533088 (+0.0001%) |
| 14 / 3 | 0.556623 -> 0.557064 (+0.0792%) | 0.615618 -> 0.616048 (+0.0700%) | 0.683192 -> 0.683622 (+0.0630%) |
| 14 / 4 | 0.520707 -> 0.535108 (+2.7657%) | 0.580070 -> 0.597159 (+2.9459%) | 0.648308 -> 0.670055 (+3.3544%) |
| 14 / 5 | 0.616002 -> 0.615944 (-0.0093%) | 0.691639 -> 0.691590 (-0.0072%) | 0.777397 -> 0.777355 (-0.0055%) |
| 14 / 6 | 0.619322 -> 0.616494 (-0.4566%) | 0.682412 -> 0.679854 (-0.3748%) | 0.754251 -> 0.751946 (-0.3056%) |
| 14 / 7 | 0.466472 -> 0.466474 (+0.0003%) | 0.527819 -> 0.527821 (+0.0004%) | 0.597922 -> 0.597925 (+0.0004%) |
| 14 / 8 | 0.635819 -> 0.716500 (+12.6894%) | 0.721504 -> 0.881071 (+22.1158%) | 0.819901 -> 1.106431 (+34.9469%) |
| 14 / 9 | 0.554360 -> 0.554589 (+0.0414%) | 0.617041 -> 0.617213 (+0.0278%) | 0.688462 -> 0.688574 (+0.0163%) |
| 15 / 2 | 0.588272 -> 0.588401 (+0.0219%) | 0.865510 -> 0.865589 (+0.0091%) | 1.455928 -> 1.455963 (+0.0024%) |
| 15 / 3 | 0.420105 -> 0.420746 (+0.1526%) | 0.444353 -> 0.445059 (+0.1588%) | 0.470359 -> 0.471140 (+0.1660%) |
| 15 / 4 | 0.381931 -> 0.402917 (+5.4946%) | 0.405204 -> 0.431428 (+6.4719%) | 0.430503 -> 0.465035 (+8.0213%) |
| 15 / 5 | 0.511233 -> 0.511452 (+0.0429%) | 0.560175 -> 0.560387 (+0.0378%) | 0.614576 -> 0.614768 (+0.0313%) |
| 15 / 6 | 0.523918 -> 0.521609 (-0.4407%) | 0.558383 -> 0.556362 (-0.3619%) | 0.595692 -> 0.593959 (-0.2909%) |
| 15 / 7 | 0.311104 -> 0.311348 (+0.0782%) | 0.332771 -> 0.332976 (+0.0618%) | 0.356204 -> 0.356345 (+0.0396%) |
| 15 / 8 | 0.527193 -> 0.612121 (+16.1095%) | 0.588518 -> 0.765364 (+30.0493%) | 0.658924 -> 0.982863 (+49.1618%) |
| 15 / 9 | 0.420541 -> 0.420539 (-0.0005%) | 0.450105 -> 0.450131 (+0.0060%) | 0.482116 -> 0.482184 (+0.0141%) |
| 2 / 3 | 0.585597 -> 0.586028 (+0.0736%) | 0.860665 -> 0.860983 (+0.0369%) | 1.450800 -> 1.451010 (+0.0145%) |
| 2 / 4 | 0.550752 -> 0.564455 (+2.4880%) | 0.834875 -> 0.846893 (+1.4394%) | 1.434129 -> 1.444140 (+0.6981%) |
| 2 / 5 | 0.641117 -> 0.641049 (-0.0106%) | 0.915433 -> 0.915385 (-0.0052%) | 1.496508 -> 1.496479 (-0.0020%) |
| 2 / 6 | 0.644097 -> 0.641301 (-0.4342%) | 0.908327 -> 0.906346 (-0.2181%) | 1.484521 -> 1.483310 (-0.0816%) |
| 2 / 7 | 0.499278 -> 0.499278 (-0.0000%) | 0.798982 -> 0.798982 (+0.0000%) | 1.411682 -> 1.411682 (-0.0000%) |
| 2 / 8 | 0.660504 -> 0.738640 (+11.8298%) | 0.938498 -> 1.066129 (+13.5995%) | 1.519262 -> 1.691144 (+11.3135%) |
| 2 / 9 | 0.583106 -> 0.583363 (+0.0441%) | 0.861348 -> 0.861498 (+0.0174%) | 1.453009 -> 1.453078 (+0.0048%) |
| 3 / 4 | 0.345220 -> 0.365400 (+5.8456%) | 0.360673 -> 0.386125 (+7.0570%) | 0.377154 -> 0.411085 (+8.9966%) |
| 3 / 5 | 0.506989 -> 0.507694 (+0.1392%) | 0.551438 -> 0.552154 (+0.1298%) | 0.601048 -> 0.601782 (+0.1222%) |
| 3 / 6 | 0.513153 -> 0.512005 (-0.2237%) | 0.542420 -> 0.541561 (-0.1583%) | 0.573899 -> 0.573320 (-0.1008%) |
| 3 / 7 | 0.306016 -> 0.306841 (+0.2694%) | 0.319956 -> 0.320810 (+0.2669%) | 0.334627 -> 0.335536 (+0.2716%) |
| 3 / 8 | 0.518197 -> 0.610990 (+17.9070%) | 0.575370 -> 0.763987 (+32.7820%) | 0.641530 -> 0.982451 (+53.1418%) |
| 3 / 9 | 0.319301 -> 0.319641 (+0.1065%) | 0.341342 -> 0.341706 (+0.1065%) | 0.365148 -> 0.365529 (+0.1043%) |
| 4 / 5 | 0.470266 -> 0.488752 (+3.9309%) | 0.514754 -> 0.536468 (+4.2185%) | 0.564730 -> 0.591980 (+4.8253%) |
| 4 / 6 | 0.472876 -> 0.501552 (+6.0642%) | 0.499930 -> 0.532811 (+6.5771%) | 0.529292 -> 0.568583 (+7.4233%) |
| 4 / 7 | 0.232487 -> 0.263308 (+13.2573%) | 0.242166 -> 0.280812 (+15.9582%) | 0.252746 -> 0.304459 (+20.4602%) |
| 4 / 8 | 0.469677 -> 0.631697 (+34.4961%) | 0.527096 -> 0.813970 (+54.4255%) | 0.593431 -> 1.069713 (+80.2592%) |
| 4 / 9 | 0.343657 -> 0.365786 (+6.4393%) | 0.364788 -> 0.392395 (+7.5679%) | 0.387811 -> 0.423859 (+9.2952%) |
| 5 / 6 | 0.566108 -> 0.563841 (-0.4004%) | 0.620171 -> 0.618102 (-0.3336%) | 0.680521 -> 0.678637 (-0.2768%) |
| 5 / 7 | 0.402186 -> 0.402077 (-0.0270%) | 0.446818 -> 0.446720 (-0.0219%) | 0.496680 -> 0.496592 (-0.0177%) |
| 5 / 8 | 0.593444 -> 0.678467 (+14.3270%) | 0.667951 -> 0.837082 (+25.3208%) | 0.752928 -> 1.057244 (+40.4176%) |
| 5 / 9 | 0.505522 -> 0.506061 (+0.1066%) | 0.554033 -> 0.554527 (+0.0891%) | 0.608015 -> 0.608460 (+0.0732%) |
| 6 / 7 | 0.406919 -> 0.402478 (-1.0914%) | 0.432072 -> 0.427891 (-0.9676%) | 0.459301 -> 0.455372 (-0.8554%) |
| 6 / 8 | 0.602877 -> 0.679829 (+12.7641%) | 0.664357 -> 0.828138 (+24.6526%) | 0.734818 -> 1.040510 (+41.6010%) |
| 6 / 9 | 0.516739 -> 0.515614 (-0.2177%) | 0.550486 -> 0.549650 (-0.1518%) | 0.587035 -> 0.586481 (-0.0944%) |
| 7 / 8 | 0.432421 -> 0.544345 (+25.8832%) | 0.492349 -> 0.705875 (+43.3690%) | 0.561527 -> 0.931195 (+65.8326%) |
| 7 / 9 | 0.301221 -> 0.301718 (+0.1651%) | 0.321790 -> 0.322190 (+0.1243%) | 0.344077 -> 0.344370 (+0.0850%) |
| 8 / 9 | 0.513019 -> 0.599780 (+16.9118%) | 0.573712 -> 0.755094 (+31.6154%) | 0.643471 -> 0.975606 (+51.6162%) |

### CP/CPPS: every contrast

| IDs | none: row -> study (%) | KC: row -> study (%) | MD: row -> study (%) |
|---|---:|---:|---:|
| 1 / 2 | 1.617791 -> 1.740772 (+7.6018%) | 1.792389 -> 1.983199 (+10.6456%) | 1.987627 -> 2.278490 (+14.6337%) |
| 1 / 3 | 2.330163 -> 2.569549 (+10.2733%) | 2.611671 -> 2.987886 (+14.4051%) | 2.929181 -> 3.505056 (+19.6599%) |
| 1 / 4 | 1.856358 -> 2.246628 (+21.0235%) | 2.110478 -> 2.905657 (+37.6777%) | 2.404413 -> 3.852340 (+60.2195%) |
| 1 / 5 | 0.711906 -> 0.711906 (+0.0000%) | 0.794469 -> 0.794469 (+0.0000%) | 0.887335 -> 0.887335 (+0.0000%) |
| 2 / 3 | 1.812881 -> 1.969336 (+8.6302%) | 2.040674 -> 2.323421 (+13.8556%) | 2.299871 -> 2.764321 (+20.1946%) |
| 2 / 4 | 1.391885 -> 1.694455 (+21.7382%) | 1.621523 -> 2.311544 (+42.5539%) | 1.893736 -> 3.199485 (+68.9510%) |
| 2 / 5 | 1.767501 -> 1.880718 (+6.4055%) | 1.960572 -> 2.136413 (+8.9689%) | 2.176700 -> 2.445175 (+12.3340%) |
| 3 / 4 | 1.347778 -> 1.022252 (-24.1528%) | 1.542115 -> 1.279887 (-17.0044%) | 1.767823 -> 1.713380 (-3.0797%) |
| 3 / 5 | 2.436488 -> 2.666344 (+9.4339%) | 2.729837 -> 3.091706 (+13.2561%) | 3.060631 -> 3.615630 (+18.1335%) |
| 4 / 5 | 1.988184 -> 2.356724 (+18.5365%) | 2.255061 -> 3.012312 (+33.5801%) | 2.562921 -> 3.953212 (+54.2463%) |

### Third-pass validation and disclosure

| Item | Static or dynamic | Role |
|---|---|---|
| Weighted block-power formulas, tolerances | Static | Declared correction convention |
| SE/CI/ranking tables above | Computed from supplied CSVs | Current cluster-default results, not tuned paper targets |
| Row differences retained in tests | Static regression expectations | Preserve the old named option |
| R study covariance references | Regenerated from CSVs/fixtures | Independent dense eigen/solve calculations |
| Coverage simulation | Seeded artificial arm data | Narrow calibration check, not clinical evidence |
| Metafor agreement | User-supplied second-check finding | Attributed, not rerun here |

The fail-first unit test uses the multiarm REML B-versus-A SE from independent
R: **0.35662441033403214**. A scratch VM mutation replaced the study branch
with row meat once, without modifying the shipped engine. Original SE
0.3566244103340308 passed; mutant SE **0.33184106968344534** failed the same
1e-6 assertion (difference -0.0247833406505868). The scratch command
`node --test .codex-scratch/fail-first-study-clnma.test.cjs` returned exit 1:
one pass and one intentional failure. The normal unit suite includes the
unmutated fail-first assertion and must pass.

The new unit simulation uses LCG/Box-Muller seed **726**, **400 replications**,
**50 independent three-arm studies** each contributing **all three pairs**,
independent normal arm errors with variance 0.1, true means (0, 1, -0.7),
reported contrast SE sqrt(0.2), true tau2=0, REML, and correction `none`.
For B versus A, cluster coverage is **386/400 = 96.5%** and row coverage
**364/400 = 91.0%**, an asserted **5.5 percentage-point gap** (at least 5 pp).
The nominal 95% three-sigma interval is **[91.7308%, 98.2692%]**;
cluster coverage is inside and row coverage below it. The simulation itself
runs in a few seconds. A scratch summary of the same fixed draws gave empirical
SD **0.0617043**, mean study SE **0.0623553**, mean row SE **0.0510829**.
This is a specified regression scenario, not a reproduction of the separate
2,000-replication check or evidence of universal 95% calibration.

Third-pass verification on 2026-12-31:

| Check | Observed result |
|---|---|
| Baseline required Node suite | 105 passed, 0 failed, 0 skipped |
| Updated required Node suite | 191 passed, 0 failed, 0 skipped; about 10.4 seconds |
| JS versus independent R | 72 cases: six fixtures x ML/REML x none/KC/MD x study/row, tolerance 1e-6 |
| R oracle rerun with --vanilla | PASS: six fixtures, 12 joint fits, projected gradients below 1e-7 |
| Frozen pre-edit JS comparison | All 12 fits' means and tau2 exactly unchanged |
| Frozen pre-edit R reference comparison | Means, tau2 and original row SE/covariance exactly unchanged |
| Mutation demonstration | Original passes; row replacement intentionally fails |
| Refusal tests | Invalid sandwich options and singular/near-singular cluster corrections throw RangeError |
| Syntax and whitespace checks | PASS: node --check; git diff --check; UTF-8 without BOM |
| Final table/claim review | PASS: 345 SE cells and 29 paper CI/difference rows independently checked against R; source IDs retained |

R emitted the same locale startup warnings; numerical checks completed.
No authors' code was read/run, no Cochrane data used, and no metafor run,
commit, push, deployment or release-status change was made. No requested
implementation was left incomplete. No broad calibration or release claim
is made; the historical verification limits below still apply.

## Historical verification commands and limits

Run from repository root (Rscript must be on PATH, or invoke the installed
executable by an environment-specific path outside these shipped files):

```text
Rscript --vanilla validation/composite-likelihood-nma/oracle.R
node --check shared/composite-likelihood-nma.js
node --test hub/shared/tests/unit/composite-likelihood-nma.test.mjs
node --test .codex-scratch/fail-first-clnma.test.mjs
git diff --check
```

The last Node command is an intentionally failing scratch mutation check, not
part of the regular passing suite. It loads a modified copy in a VM, replacing
the sandwich with inverse(H), and applies the same oracle-SE assertion to the
original and the mutant. No shipped engine file is modified by that experiment.
The historical first-pass suite covered all six fixtures, both variance estimators and all
three corrections (36 oracle cases), full covariance, source-record and byte
integrity, reference/row/direction/order invariance, error handling, zero boundary,
normal tails, browser/AMD exports, ranking reproducibility and a small simulation.
Simulation seed 726: 149/160 intervals cover the true A-to-B effect (93.125%),
within 95% +/- 3*sqrt(0.95*0.05/160) = 95% +/- 5.169 percentage points.
This is a 20-independent-study, 3-treatment, KC setting, not a validation of
within-study correlation handling.

Historical first-pass verification (before this second pass):

The first regular run had 13 passes and 36 failures because named R matrix rows
were serialized as objects rather than arrays. That reference writer defect was
fixed without changing the estimator.

First-pass verification recorded on 2026-12-31 (historical):

| Check | Observed result |
|---|---|
| Base-R oracle, final run with --vanilla | PASS: six fixtures, 12 joint fits, all projected gradients below 1e-7 |
| JS syntax check | PASS |
| Regular node:test suite | 93 passed, 0 failed, 0 skipped; about 4.5 seconds on this machine |
| R comparisons within that suite | 36 passed: six fixtures x ML/REML x none/KC/MD, absolute tolerance 1e-6 for means, tau2, SE and covariance |
| Scratch mutation demonstration, run once | 1 passed (original), 1 intentionally failed (mutant), exit code 1 |
| Mutation's triangle REML B-versus-A SE | Required 0.2623928669440669; mutant 0.35223338012245464; excess 0.08984051317838776 |
| git diff --check | PASS; added files also inspected separately because they are untracked |

R emitted locale startup warnings about C.UTF-8; all numerical runs completed
successfully. The fixture numbers and labels used by the oracle are ASCII.
The passing paper-difference tests establish documented discrepancies, not
agreement with the paper. The second pass adds read-only author-source facts
and independent NumPy/SciPy scratch calculations as explicitly recorded above;
no author code, xmeta, netmeta or network source was executed or fetched.

Not verified: author-package equivalence or its runtime treatment permutation;
independent trial-level drug identity or source dates; applicability beyond the supplied
outcome subsets; general correlated-study coverage; global optimizer convergence
for every possible input; real legacy-browser execution; a UI or Overmind release
gate. The browser export is tested in Node's VM, not a real browser.


Second-pass verification on 2026-12-31:

| Check | Observed result |
|---|---|
| Original suite before edits | PASS: 93 passed, 0 failed, 0 skipped |
| Updated required node:test command | PASS: 105 passed, 0 failed, 0 skipped (93 retained + 12 additional) |
| Existing base-R parity assertions | PASS: all 36 cases, tolerance 1e-6 |
| Oracle rerun | Not needed/not rerun: engine likelihood and oracle/reference files are unchanged |
| Objective/GLS/ranking scratch scripts | PASS: bounded fits and covariance/schema/consistency checks completed |
| Read-only source audit | PASS: 150 source records matched; 196 rank-count cells checked; explicit 15-ID metadata read |
| Engine syntax check | PASS |
| UTF-8 without BOM; git diff --check | PASS |

At the end of the historical second pass, only this README and the unit test file were tracked edits. No production option,
engine default, source CSV or oracle output was changed. Scratch work is ignored;
no authors' code was executed or shipped, and no commit, push or deploy was made.
The source/claim review checked IDs, denominators, variance versus SD, all four
reported rank percentages, objective signs, and the distinction between numerical
defect reproduction and a valid statistical correction.
