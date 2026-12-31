# Equal-tau composite-likelihood NMA: validation record

This is an independent, clean-room implementation from Liu, Zhang, Chu and Chen,
*Network meta-analysis made simple: A composite likelihood approach*, Research
Synthesis Methods 16 (2025), 272-290, DOI 10.1017/rsm.2024.12. The supplied local
paper transcription, especially Section 3 and Algorithm 1, was the method source.
The original implementation used only the paper. In this second pass, the
user-authorized local authors' repository was read as text to audit labels and
definitions; none of its code was executed, imported or copied into this repo.
No xmeta, netmeta, authors' treatment reordering, network access or Cochrane data
was used. The paper is OA under CC BY 4.0. This implementation
does not incorporate the authors' software.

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

## Sandwich and dependence limitation

```
score_i = x_i (y_i - x_i' mu) / v_i
h_i = x_i' inverse(H) x_i / v_i
none: adjusted_score_i = score_i
KC:   adjusted_score_i = score_i / sqrt(1 - h_i)
MD:   adjusted_score_i = score_i / (1 - h_i)
S = sum_i adjusted_score_i adjusted_score_i'
V = inverse(H) S inverse(H)
```

H is positive definite; the KC/MD exponents apply to the **score**, not its outer
product. Corrections fail with RangeError when `1-h_i <= 1e-12`, rather than
silently truncating the leverage. No additional n/(n-K) or t-distribution
correction is applied. Intervals use 1.959963984540054 and two-sided normal tails.

A multi-arm study contributes **all rows supplied by the caller**, including
redundant pairwise rows; no rows are inferred, discarded or de-duplicated.
The likelihood treats them as independent. The requested row-score sandwich
allows non-model-based marginal variability, but **does not generally account
for within-study dependence**: its meat omits cross-products of distinct rows
from the same study. A study-cluster sandwich would sum scores within each study
before taking their outer product. That is a different estimator and is not
silently substituted here. Multi-row studies trigger a warning. The paper's
broad dependence-robustness claim is not established for this requested formula.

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
  ref: 'Placebo', reml: true, correct: 'KC', sucra: 'analytic'
});
var comparison = AlmCompositeLikelihoodNMA.contrast(result, 'A', 'B');
// comparison estimates effect(B) - effect(A)
```

Defaults: lexically first treatment as reference, REML, correction `none`,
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
three sandwich variants analytically from the fitted scores. Every result must
have a projected gradient below 1e-7 before `reference.json` is written.
The JSON records the R version, source CSV byte MD5s, converted rows, estimates,
tau2, full basic covariance matrices and SEs for ML and REML.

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
no inconsistency model and no study-cluster sandwich. The small simulation
checks only a single independent-study setting, not broad calibration or
dependence robustness. This is an engine addition, with no UI integration,
deployment, commit, push or certification.

## Results versus the printed paper

The original comparison tables in this section use REML with the full determinant
correction. IOP uses the
uncorrected row sandwich; CP/CPPS reports each correction separately because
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
mislabeling. ID 1 versus ID 15 is +1.809213 (95% CI 0.952110 to 2.666316).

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

| Quantity | Convention | Paper (estimate, L, U) | Ours (estimate, L, U) | Difference (estimate, L, U) |
|---|---|---|---|---|
| bimatoprost vs ID 1 | source placebo | -5.530000, -6.240000, -4.820000 | -5.549405, -6.261837, -4.836973 | -0.019405, -0.021837, -0.016973 |
| bimatoprost vs ID 15 | historical mislabel | -5.530000, -6.240000, -4.820000 | -3.740192, -4.405406, -3.074978 | 1.789808, 1.834594, 1.745022 |
| travoprost vs ID 1 | source placebo | -4.820000, -5.510000, -4.120000 | -4.830372, -5.530410, -4.130335 | -0.010372, -0.020410, -0.010335 |
| travoprost vs ID 15 | historical mislabel | -4.820000, -5.510000, -4.120000 | -3.021160, -3.652154, -2.390165 | 1.798840, 1.857846, 1.729835 |
| latanoprost vs ID 1 | source placebo | -4.610000, -5.310000, -3.920000 | -4.626240, -5.324967, -3.927514 | -0.016240, -0.014967, -0.007514 |
| latanoprost vs ID 15 | historical mislabel | -4.610000, -5.310000, -3.920000 | -2.817027, -3.383466, -2.250589 | 1.792973, 1.926534, 1.669411 |
| levobunolol vs ID 1 | source placebo | -4.500000, -5.680000, -3.320000 | -4.533868, -5.701720, -3.366017 | -0.033868, -0.021720, -0.046017 |
| levobunolol vs ID 15 | historical mislabel | -4.500000, -5.680000, -3.320000 | -2.724656, -3.751516, -1.697795 | 1.775344, 1.928484, 1.622205 |
| tafluprost vs ID 1 | source placebo | -3.930000, -5.040000, -2.810000 | -3.983875, -5.106701, -2.861049 | -0.053875, -0.066701, -0.051049 |
| tafluprost vs ID 15 | historical mislabel | -3.930000, -5.040000, -2.810000 | -2.174662, -3.267220, -1.082104 | 1.755338, 1.772780, 1.727896 |
| unoprostone vs ID 1 | source placebo | -1.790000, -2.650000, -0.940000 | -1.809213, -2.666316, -0.952110 | -0.019213, -0.016316, -0.012110 |
| unoprostone vs ID 15 | historical mislabel | -1.790000, -2.650000, -0.940000 | 0.000000, 0.000000, 0.000000 | 1.790000, 2.650000, 0.940000 |
| brinzolamide vs betaxolol | IOP none | -0.960000, -1.630000, -0.290000 | -0.970240, -1.643795, -0.296685 | -0.010240, -0.013795, -0.006685 |
| carteolol vs apraclonidine | IOP none | -1.470000, -2.690000, -0.240000 | -1.441601, -2.698168, -0.185034 | 0.028399, -0.008168, 0.054966 |
| tafluprost vs levobetaxolol | IOP none | -1.160000, -2.400000, 0.080000 | -1.161678, -2.407860, 0.084503 | -0.001678, -0.007860, 0.004503 |
| brinzolamide vs dorzolamide | IOP none | -0.730000, -1.300000, -0.160000 | -0.736051, -1.310298, -0.161803 | -0.006051, -0.010298, -0.001803 |
| levobunolol vs carteolol | IOP none | -1.080000, -2.190000, 0.020000 | -1.097519, -2.207070, 0.012032 | -0.017519, -0.017070, -0.007968 |
| CP antibiotics vs placebo | none | -7.750000, -12.400000, -3.100000 | -7.354733, -11.921769, -2.787697 | 0.395267, 0.478231, 0.312303 |
| CP anti-inflammatory vs placebo | none | -3.110000, -4.480000, -1.740000 | -3.156477, -4.551788, -1.761166 | -0.046477, -0.071788, -0.021166 |
| CP antibiotics vs combination | none | -3.440000, -6.080000, -0.800000 | -3.441885, -6.083481, -0.800289 | -0.001885, -0.003481, -0.000289 |
| CP combination vs placebo (standard NMA target) | none | -4.580000, -9.820000, 0.670000 | -3.912848, -7.551242, -0.274454 | 0.667152, 2.268758, -0.944454 |
| CP antibiotics vs placebo | KC | -7.750000, -12.400000, -3.100000 | -7.354733, -12.473515, -2.235951 | 0.395267, -0.073515, 0.864049 |
| CP anti-inflammatory vs placebo | KC | -3.110000, -4.480000, -1.740000 | -3.156477, -4.713609, -1.599346 | -0.046477, -0.233609, 0.140654 |
| CP antibiotics vs combination | KC | -3.440000, -6.080000, -0.800000 | -3.441885, -6.464375, -0.419395 | -0.001885, -0.384375, 0.380605 |
| CP combination vs placebo (standard NMA target) | KC | -4.580000, -9.820000, 0.670000 | -3.912848, -8.049309, 0.223612 | 0.667152, 1.770691, -0.446388 |
| CP antibiotics vs placebo | MD | -7.750000, -12.400000, -3.100000 | -7.354733, -13.095822, -1.613644 | 0.395267, -0.695822, 1.486356 |
| CP anti-inflammatory vs placebo | MD | -3.110000, -4.480000, -1.740000 | -3.156477, -4.895621, -1.417333 | -0.046477, -0.415621, 0.322667 |
| CP antibiotics vs combination | MD | -3.440000, -6.080000, -0.800000 | -3.441885, -6.906755, 0.022985 | -0.001885, -0.826755, 0.822985 |
| CP combination vs placebo (standard NMA target) | MD | -4.580000, -9.820000, 0.670000 | -3.912848, -8.625412, 0.799715 | 0.667152, 1.194588, 0.129715 |

### Heterogeneity and ranking

| Quantity | Paper | Ours | Difference |
|---|---:|---:|---:|
| IOP tau2, REML | about 0.49 | 0.664470 | 0.174470 |
| IOP tau2, ML | about 0.49 | 0.561511 | 0.071511 |
| IOP bimatoprost SUCRA (%) | 98.7 | 99.899886 | 1.199886 pp |
| IOP travoprost SUCRA (%) | 66.5 | 89.946688 | 23.446688 pp |
| IOP latanoprost SUCRA (%) | 51.5 | 82.837475 | 31.337475 pp |
| IOP levobunolol SUCRA (%) | 42.5 | 81.740084 | 39.240084 pp |
| CP antibiotics SUCRA (%), none | 94.6 | 97.812447 | 3.212447 pp |
| CP combination SUCRA (%), none | 41.3 | 51.649764 | 10.349764 pp |
| CP alpha-blockers SUCRA (%), none | 42.4 | 57.961136 | 15.561136 pp |
| CP antibiotics SUCRA (%), KC | 94.6 | 96.602250 | 2.002250 pp |
| CP combination SUCRA (%), KC | 41.3 | 51.302824 | 10.002824 pp |
| CP alpha-blockers SUCRA (%), KC | 42.4 | 57.599071 | 15.199071 pp |
| CP antibiotics SUCRA (%), MD | 94.6 | 95.020902 | 0.420902 pp |
| CP combination SUCRA (%), MD | 41.3 | 50.960371 | 9.660371 pp |
| CP alpha-blockers SUCRA (%), MD | 42.4 | 57.324800 | 14.924800 pp |

The original comparison above uses exact analytic normal expectations. The
second-pass source audit below establishes that the authors' saved output is
14-treatment rank-position counts with placebo excluded. Calculating actual
SUCRA from those counts still does not reproduce the four percentages called
SUCRA in the paper. The four percentages are instead close to four different
rank-position probabilities. This supports a reporting/definition discrepancy,
not replacing SUCRA with a different statistic under the same API name.

### Interpretation of discrepancies

The source-backed IOP labels resolve the common 1.809213 shift. Valid full-data
likelihood variants tested below do not reproduce tau2 about 0.49. An explicit
defect diagnostic that omits placebo rows only in the variance update reproduces
tau2 and the printed leading effects, consistent with an indexing problem in
the authors' source text. It is not a corrected joint REML estimator and is not
added as an engine option. The engine's likelihood, covariance, ranking API and
defaults are unchanged. Its known-difference tests remain applicable.

For CP/CPPS, antibiotics versus combination matches the printed point
estimate within 0.01, and its uncorrected interval also matches within 0.02.
The corrected endpoints and other estimates differ. KC/MD both
leave the combination-versus-placebo interval crossing zero here,
contrary to the paper's statement that all active treatments were significant
under its proposed analysis. The supplied 13-study subset, correction convention,
heterogeneity fitting and inconsistent labels limit interpretation. The printed
-4.58 (-9.82, 0.67) is explicitly **standard NMA**, not a target for this engine.

## Second-pass investigation (2026-12-31)

**Outcome:** no valid full-data objective tested closes gap 1; no standard SUCRA
variant tested closes gap 2. A deliberately inconsistent variance-row diagnostic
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
[-6.241052, -4.819888], also rounding to the printed limits. This closes the **numerical
explanation** of gap 1 conditionally on the documented omission, not the gap
between two valid full-data estimators. Dropping placebo rows from both steps
would disconnect placebo and make its relative means unidentified. Shipping
this inconsistent update as corrected REML would be misleading; it remains
scratch-only, with no new engine option or altered default.

For contrast, deliberately fixing tau2 to the printed 0.49 gives effects
-5.530593, -4.815297, -4.613654 and -4.499919. This target-conditioned result
confirms sensitivity, but is explicitly not evidence that an objective
estimates 0.49. Neither this check nor the defect diagnostic is used to loosen
the engine's known-difference assertions.

### Gap 2: actual SUCRA variants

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

`H` is the current full-determinant REML fit. `higherBetter` intentionally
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

The **actual JS engine** uses its documented LCG/Box-Muller stream (seed 2025),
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
produce the paper's four numbers as SUCRA. The two discrepancies therefore
have distinct explanations. No corrected ranking option was added, and all
existing quantified-difference tests remain.

## Verification commands and limits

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
The regular suite covers all six fixtures, both variance estimators and all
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

Only this README and the unit test file are tracked edits. No production option,
engine default, source CSV or oracle output was changed. Scratch work is ignored;
no authors' code was executed or shipped, and no commit, push or deploy was made.
The source/claim review checked IDs, denominators, variance versus SD, all four
reported rank percentages, objective signs, and the distinction between numerical
defect reproduction and a valid statistical correction.
