# Equal-tau composite-likelihood NMA: validation record

This is an independent, clean-room implementation from Liu, Zhang, Chu and Chen,
*Network meta-analysis made simple: A composite likelihood approach*, Research
Synthesis Methods 16 (2025), 272-290, DOI 10.1017/rsm.2024.12. The supplied local
paper transcription, especially Section 3 and Algorithm 1, was the method source.
No other composite-likelihood implementation was read, imported, copied or run;
no network access was used. The paper is OA under CC BY 4.0. This implementation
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
The transcription garbles the paper's restricted-likelihood term. Completing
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
and 15 numeric treatment IDs, with ID 15 specified by the user as placebo.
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
| Provisional drug-ID mapping | Static inference | Paper-to-CSV comparison only; not an engine lookup |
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

All tables below use REML with the full determinant correction. IOP uses the
uncorrected row sandwich; CP/CPPS reports each correction separately because
the supplied text does not unambiguously associate every printed interval with
KC or MD. Differences are **ours minus paper**, including each CI endpoint.
Tests use 0.01 for matching point estimates and 0.02 for matching endpoints.
Every nonmatching row instead asserts its measured signed differences to 1e-6;
no test is skipped, and no coefficient was tuned to the printed numbers.

### IOP treatment-ID conflict and provisional mapping

The supplied instruction identifies ID 15 as placebo. Honoring that reference,
the best estimated effect (ID 11) is -3.740192, not the printed -5.53, and ID 1
is +1.809213 (95% CI 0.952110 to 2.666316) versus ID 15. The much closer global
match to the paper's effect pattern is obtained by treating **ID 1 as placebo**
and **ID 15 as unoprostone**. This is evidence of a likely label conflict; it is
not independent verification of drug identities. The primary fit and the oracle
retain requested ref=15; the diagnostic ID-1 comparison uses exact contrasts
from the same fit, with no re-estimation or tuning. Changing references never
changes tau2 or any named pairwise contrast.

| Candidate treatment | CSV ID | Evidence from our contrasts / paper |
|---|---|---|
| Placebo | 1 | Common reference giving close matches to six printed drug effects; contradicts supplied ID 15 label |
| Bimatoprost | 11 | versus ID 1: -5.549405 / -5.53 |
| Travoprost | 13 | versus ID 1: -4.830372 / -4.82 |
| Latanoprost | 12 | versus ID 1: -4.626240 / -4.61 |
| Levobunolol | 6 | versus ID 1: -4.533868 / -4.50; versus ID 5: -1.097519 / -1.08 |
| Tafluprost | 14 | versus ID 1: -3.983875 / -3.93 |
| Unoprostone | 15 | versus ID 1: -1.809213 / -1.79; conflicts with supplied placebo designation |
| Brinzolamide | 9 | versus ID 4: -0.970240 / -0.96; versus ID 10: -0.736051 / -0.73 |
| Betaxolol | 4 | Joint match with candidate brinzolamide |
| Dorzolamide | 10 | Joint match with candidate brinzolamide |
| Carteolol | 5 | versus ID 2: -1.441601 / -1.47; joint match with levobunolol |
| Apraclonidine | 2 | Joint match with candidate carteolol |
| Levobetaxolol | 8 | ID 14 versus ID 8: -1.161678 / -1.16 |
| Unresolved | 3, 7 | No sufficiently identifying named contrasts in supplied prose; no names asserted |

These assignments are a mutually consistent candidate mapping from printed
effect patterns, not source-backed drug metadata. The code and oracle use
numeric IDs only. Independent source metadata is needed before clinical naming.
The row comparing candidate unoprostone (15) with requested placebo (15) is
necessarily zero; it exposes the conflicting assignments rather than endorsing
both names for one treatment.

### CP/CPPS candidate mapping

The paper names five regimens. Matching the estimated effect pattern suggests
1=placebo, 2=alpha-blockers, 3=antibiotics, 4=alpha-blockers plus antibiotics,
5=anti-inflammatory/immune modulatory agents. Evidence: ID 3 has the strongest
benefit, ID 5 the smallest; ID 3 minus ID 4 is -3.441885 versus printed -3.44.
These remain provisional because the CSV name columns contradict one another.
They are not silently used as valid row-level metadata.

### Estimates and normal 95% limits

Each triple is estimate, lower limit, upper limit. “Requested placebo” uses ID 15;
“inferred placebo” uses ID 1. Unqualified IOP pair names use the candidate mapping.
The explicitly labelled **standard NMA target** is a contextual comparison with
a different estimator, not a composite-likelihood reproduction claim.

| Quantity | Convention | Paper (estimate, L, U) | Ours (estimate, L, U) | Difference (estimate, L, U) |
|---|---|---|---|---|
| bimatoprost vs ID 1 | inferred placebo | -5.530000, -6.240000, -4.820000 | -5.549405, -6.261837, -4.836973 | -0.019405, -0.021837, -0.016973 |
| bimatoprost vs ID 15 | requested placebo | -5.530000, -6.240000, -4.820000 | -3.740192, -4.405406, -3.074978 | 1.789808, 1.834594, 1.745022 |
| travoprost vs ID 1 | inferred placebo | -4.820000, -5.510000, -4.120000 | -4.830372, -5.530410, -4.130335 | -0.010372, -0.020410, -0.010335 |
| travoprost vs ID 15 | requested placebo | -4.820000, -5.510000, -4.120000 | -3.021160, -3.652154, -2.390165 | 1.798840, 1.857846, 1.729835 |
| latanoprost vs ID 1 | inferred placebo | -4.610000, -5.310000, -3.920000 | -4.626240, -5.324967, -3.927514 | -0.016240, -0.014967, -0.007514 |
| latanoprost vs ID 15 | requested placebo | -4.610000, -5.310000, -3.920000 | -2.817027, -3.383466, -2.250589 | 1.792973, 1.926534, 1.669411 |
| levobunolol vs ID 1 | inferred placebo | -4.500000, -5.680000, -3.320000 | -4.533868, -5.701720, -3.366017 | -0.033868, -0.021720, -0.046017 |
| levobunolol vs ID 15 | requested placebo | -4.500000, -5.680000, -3.320000 | -2.724656, -3.751516, -1.697795 | 1.775344, 1.928484, 1.622205 |
| tafluprost vs ID 1 | inferred placebo | -3.930000, -5.040000, -2.810000 | -3.983875, -5.106701, -2.861049 | -0.053875, -0.066701, -0.051049 |
| tafluprost vs ID 15 | requested placebo | -3.930000, -5.040000, -2.810000 | -2.174662, -3.267220, -1.082104 | 1.755338, 1.772780, 1.727896 |
| unoprostone vs ID 1 | inferred placebo | -1.790000, -2.650000, -0.940000 | -1.809213, -2.666316, -0.952110 | -0.019213, -0.016316, -0.012110 |
| unoprostone vs ID 15 | requested placebo | -1.790000, -2.650000, -0.940000 | 0.000000, 0.000000, 0.000000 | 1.790000, 2.650000, 0.940000 |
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

Ranking uses the exact analytic normal expectation, not noisy draws. The paper's
four stated leading IOP SUCRAs also do not fit the usual 15-treatment identity:
their sum is 2.592; if the remaining 11 are no higher than the fourth (0.425),
the total is at most 7.267, whereas valid SUCRAs must sum to 7.5. Thus at least
the quoted ordering, scale or set of ranked treatments differs from standard
all-treatment SUCRA. The unavailable supplementary rank calculations were not
inspected; this is a mathematical inconsistency in that interpretation, not an
assertion about the authors' code.

### Interpretation of discrepancies

The IOP label conflict accounts for a common 1.809213 shift when comparing the
two candidate placebo IDs. With the inferred ID-1 reference, residual point
differences for the six named drugs are about 0.010 to 0.054, still outside the
requested rounding tolerance in several cases. REML convention, the paper's
reported heterogeneity possibly referring to a different model, and row-versus-
study score conventions are plausible additional explanations, not established
causes. ML also does not reproduce tau2=0.49. The missing/garbled supplementary
details were not reconstructed from software.

For CP/CPPS, candidate antibiotics versus combination matches the printed point
estimate within 0.01, and its uncorrected interval also matches within 0.02.
The corrected endpoints and other estimates differ. KC/MD both
leave the candidate combination-versus-placebo interval crossing zero here,
contrary to the paper's statement that all active treatments were significant
under its proposed analysis. The supplied 13-study subset, correction convention,
heterogeneity fitting and inconsistent labels limit interpretation. The printed
-4.58 (-9.82, 0.67) is explicitly **standard NMA**, not a target for this engine.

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

The first regular run had 13 passes and 36 failures because named R matrix rows
were serialized as objects rather than arrays. That reference writer defect was
fixed without changing the estimator.

Final verification on 2026-12-31:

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
agreement with the paper. No author code, additional package or network source
was used to resolve those discrepancies.

Not verified: author-package equivalence; supplementary-material calculations;
trial-level drug identity or source dates; applicability beyond the supplied
outcome subsets; general correlated-study coverage; global optimizer convergence
for every possible input; real legacy-browser execution; a UI or Overmind release
gate. The browser export is tested in Node's VM, not a real browser.
