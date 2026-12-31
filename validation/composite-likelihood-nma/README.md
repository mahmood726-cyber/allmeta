# Equal-tau composite-likelihood NMA: validation record

This is an independent, clean-room implementation from Liu, Zhang, Chu and Chen,
*Network meta-analysis made simple: A composite likelihood approach*, Research
Synthesis Methods 16 (2025), 272-290, DOI 10.1017/rsm.2024.12. The engine was
written from the paper alone, before the authors' repository was read. Afterwards
the repository's label comments and saved output files were read as data to
identify the IOP treatment ids; none of their code was run or copied into this
repository. No Cochrane data was used. The paper is OA under CC BY 4.0.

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
