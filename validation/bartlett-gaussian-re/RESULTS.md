# Bartlett correction for a Gaussian random-effects mean

Implemented from Haben Michael, *Bartlett adjustment for Gaussian random effects
meta-analysis*, arXiv:2606.14837v1 (12 June 2026), using the supplied three-page
plain-text extraction, read in full. No network access was used. Source text
SHA-256: `6475837a09e0f159c55c6eceee5491c92c4103dea3da424e9119cac0f65cccb4`.

**Checked on 8 synthetic cases against independent base-R 4.6.0 recomputation**
of the ML estimates, plain likelihood-ratio statistic, both correction factors,
and all three chi-square upper-tail p-values, with absolute tolerance `1e-6`.
**Checked on 9 intervals against independent R test inversion**, comprising
three methods on three of those cases. These are implementation checks, not a
claim of general finite-sample calibration.

## What was built

`shared/bartlett-gaussian-re.js` exports pure, deterministic functions through
CommonJS or `AlmBartlettGaussianRE` for a classic script. No page uses it.
It uses the existing `shared/upper-tail.js` for direct survival probabilities.

For independent Gaussian effects with known within-study variances `v[i]`,
the model variance is `v[i] + tau2`. Both the unrestricted fit and the fit
restricted to the tested mean use **ML, not REML**. With `Sj = sum(w[i]^j)`
and `w[i] = 1/(v[i] + tau2_restricted)`, readable Proposition 1 gives

```
W = 2 * (logLik_unrestricted - logLik_restricted)
c = 1 + 2*S3/(S1*S2) - S2/(2*S1*S1)
corrected statistic = W/c
p = Pr(chi-square(1) >= W/c)
```

The plain Hardy--Thompson (1996) LR comparison uses `W`. The earlier Noma
(2011) formula, identified by the paper as omitting the third term, uses
`cNoma = 1 + 2*S3/(S1*S2)`. It is exposed **as a comparison only**.

API:

```js
const B = require('../../shared/bartlett-gaussian-re.js');
const y = [-0.5, 0.2, 0.7, 1.2, -0.1]; // synthetic effects
const v = [0.1, 0.2, 0.3, 0.15, 0.08]; // variances, not SEs
B.fit(y, v);
B.test(y, v, 0); // W, c, nomaC, plain/bartlett/noma p-values and both fits
B.confidenceInterval(y, v, {level: 0.95, method: 'bartlett'});
B.correction([0, 0, 0, 0, 0], 2); // analytic limit helper; c=1.3
```

The CI routine recomputes restricted ML and the correction at every candidate
mean. It brackets an outward crossing on each side of the global ML estimate
and bisects the test at `p = 1-level`. It returns the interval around that
estimate; **it does not enumerate a possibly disconnected acceptance set or
guarantee detection of narrow intervening gaps**. This numerical inversion
scope is also returned in the result metadata. The checked regular cases
have the expected endpoint probabilities. Unusual nonconnected cases remain
outside the interval evidence here.

The likelihood search uses score bounds with subdivision, includes zero,
and compares competing modes rather than assuming a unimodal likelihood.
It has a finite evaluation cap and refuses unresolved searches. Effects are
centered and rescaled internally; inputs are never changed. Bad types,
nonfinite effects, invalid variances, fewer than two studies, invalid levels,
unsupported methods and unrepresentable numerical calculations throw explicit
`Bartlett Gaussian RE:` errors. Normalized variances below `1e-14` are refused
as outside the supported numerical dynamic range. The fitting API requires
strictly positive within-study variances; the standalone correction helper
also permits zero within-study variances when total variances are positive.

## Printed formulas and numbers checked

The paper prints **no numerical worked example**. Page 2 prints the limiting
formulas `1 + 3/(2n)` (Michael) and `1 + 2/n` (Noma). Both were checked at
`n=2,5,10,25`, including approach to the first limit with unequal positive
within-study variances tending to zero. The following decimal values are
evaluations of those printed formulas, not reported example results:

| n | Michael limit | Noma limit | Outcome |
| --- | --- | --- | --- |
| 2 | 1.75 | 2 | matched |
| 5 | 1.3 | 1.4 | matched |
| 10 | 1.15 | 1.2 | matched |
| 25 | 1.06 | 1.08 | matched |

The exact equal-weight checks use `1e-14` tolerance; unequal variances
`v[i]=(i+1)*1e-10` with `tau2=2` approach the limit within `1e-12`.
Proposition 1's subtraction and use of the **restricted**, rather than
unrestricted, variance estimate have separate assertions.

Figure 1 describes `n=5,...,25`; the plot artwork, KS distances and fitted
slope numbers are absent from the extraction. They were not reconstructed.
The general matrix formula (3) and its repaired display in the proof contain
lost symbols/subscripts (for example `k-,1`, `k-,2`, and matrix-product glyphs).
Their complete notation cannot be read reliably and was not guessed or
implemented. Proposition 1 itself, equation (2), and the two limiting formulas
are readable. The paper's `O(1/n)` versus `O(1/n^2)` convergence claim was not
established by these checks.

## Independent R recomputation

`synthetic-cases.csv` contains all inputs; no Cochrane or other clinical data
were used. `reference.R` uses base R's `dnorm(log=TRUE)`, a dense log-variance
grid followed by `optimize` on all sampled maxima, score-root polishing with
`uniroot`, `pchisq(lower.tail=FALSE)`, and a separate `uniroot` CI inversion.
The JS optimizer instead uses interval score bounds. Both implement the
paper's model; this is **not** a comparison to the author's software.

R 4.6.0 was confirmed locally and the script was executed. Four startup locale
warnings (`LC_COLLATE`, `LC_CTYPE`, `LC_MONETARY`, `LC_TIME`) appeared; the
script completed and produced finite reference results. Reproduce offline
with an installed Rscript executable:

```
Rscript validation/bartlett-gaussian-re/reference.R
node --test --test-concurrency=1 hub/shared/tests/unit/bartlett-gaussian-re.test.mjs
```

`r-reference.csv` retains the R results and `checks.json` retains the measured
differences and simulation counts.

| Synthetic case | R W | R c | Outcome at 1e-6 |
| --- | --- | --- | --- |
| heterogeneous | 0.715568145525015 | 1.31876031621606 | matched |
| equal-variance | 0.0220872805336114 | 1.3 | matched |
| small-tau | 0.800000000000001 | 1.3 | matched |
| two-study | 0.579878713288736 | 1.79497472124332 | matched |
| multimodal | 0.0495251340773564 | 1.40296721956606 | matched |
| log-ratio | 0.119146598222775 | 1.38186057298651 | matched |
| ten-study | 0.00130417743194755 | 1.15319284388002 | matched |
| boundary-full-interior-null | 16.2878631725254 | 1.3 | matched |

Maximum absolute differences: `W` **2.49e-14**, `c` **3.78e-15**, ML variance
estimates **2.49e-14**, p-values **2.01e-14**. Across all 18 CI endpoints the
maximum difference was **1.72e-11**. The multimodal case selects the larger
variance mode, `tau2=6.35246264812568`; the last case distinguishes a boundary
unrestricted fit from an interior restricted fit. An additional equal-variance
analytic LR check is independent of either numerical optimizer.

## Fixed-seed type-I-error checks

Null mean zero, alpha `0.05`, **4,000 independent synthetic draws per cell**,
Mulberry32 PRNG and Box--Muller normals. At `tau2=1`, within-study variances
are linearly spaced from `0.02` to `0.08`. Seeds and outcomes were fixed by
the test before its first complete run; they were not selected after seeing
outcomes. Tolerance is `3*sqrt(0.05*0.95/4000)=0.0103380365641` around `0.05`,
applied separately to each Michael-corrected rate. These are pointwise
Monte Carlo checks, not a simultaneous error bound or a reproduction of
Figure 1's KS experiment.

| n | Seed | Plain LR | Michael | Noma comparison | Michael within 3 sigma? |
| --- | --- | --- | --- | --- | --- |
| 5 | 260614842 | 355/4000 = 0.08875 | 234/4000 = 0.0585 | 200/4000 = 0.05 | yes |
| 10 | 260614847 | 291/4000 = 0.07275 | 217/4000 = 0.05425 | 196/4000 = 0.049 | yes |
| 25 | 260614862 | 227/4000 = 0.05675 | 197/4000 = 0.04925 | 190/4000 = 0.0475 | yes |

**Small heterogeneity deliberately checked separately:** `n=5`, true
`tau2=0.0001`, all `v=1`, seed `260614838`, 4,000 draws. Plain LR rejected
109/4000 (**0.02725**), Michael 35/4000 (**0.00875**) and Noma 28/4000
(**0.007**). There were 2,343 restricted estimates at zero. Noma's corrected
statistic over-corrects in this regime: its rejection rate is more than three
Monte Carlo standard errors below nominal. **Michael's correction is also
substantially conservative here**, and plain LR is conservative too. Passing
the deliberate over-correction regression test does not mean this boundary
regime has nominal coverage.

A deterministic small-tau fit uses `y=[0.3,0.5,0.4,0.6,0.2]`, `v=[1,1,1,1,1]`:
both variance estimates are zero, `W=0.8`, `c=1.3`, `cNoma=1.4`;
`W/cNoma=0.5714285714` is below `W/c=0.6153846154`.

**R availability status supplied by the coordinator, not independently
verified:** Noma's earlier Bartlett-type formula has R code on the author's
page, `ism.ac.jp/~noma/file/software`. No network was used to inspect or run
that code. The independently executed reference above is our base-R
recomputation, and must not be described as the author's implementation.

## Fail-first and checks run

A planted defect temporarily removed `-S2/(2*S1^2)` from Michael's coefficient,
turning it into the earlier Noma expression. Running the two tests named
`printed` produced **0 passes, 2 failures**: the limit test returned `2`
instead of `1.75` at `n=2`, and the heterogeneous formula check returned
`1.4215997225926666` instead of `1.3187603162160606`. The source was restored
byte-for-byte in a `finally` block, then the full suite passed. The local
mutation driver and raw output are in `.codex-scratch/fxW11`.

All test commands ran serially, with no concurrent test processes:

| Check | Result |
| --- | --- |
| `node --test --test-concurrency=1 --test-reporter=tap hub/shared/tests/unit/bartlett-gaussian-re.test.mjs` | 12 passed, 0 failed; includes 16,000 simulation draws |
| `python -X utf8 scripts/lint_repo.py` | passed; 329 shipped assets clean; two existing non-gating notes |
| `python -X utf8 -m pytest -q -p no:cacheprovider tests/test_readme_mojibake.py tests/test_gen_app_readmes_preserve.py tests/test_hub_groups.py tests/test_hub_sw.py prisma-checklist/tests/test_section_count_label.py` | 33 passed |
| `git diff --check` | passed |

The requested `tests/lint_repo.py` does not exist in this checkout; its existing
equivalent is `scripts/lint_repo.py`. Likewise the requested `poisson-tte.js`,
its unit test/report, and `ce-meta.js` are absent from the checkout, the searched
local git history and sibling worktrees. Existing `fiducial-re.js`,
`pubbias-sensitivity.js`, `upper-tail.js` and local test/report patterns supplied
the library conventions instead.

## Scope and limits

- Independent normal effects and known within-study variances only. Positive
  heterogeneity is assumed by the paper's higher-order statement. The code
  permits and flags boundary ML fits; it does not extend that theorem to them.
- Ratios must enter as log effects and corresponding log-scale variances.
  No raw-ratio inference, logit/Fisher transform, HKSJ or prediction interval is
  implemented. Thus there is no unfloored HKSJ or alternative prediction df.
  Any future logit/Fisher adapters must clamp boundaries before transforming;
  any future HKSJ/PI implementation must follow the repository's floor/df rules.
- CI evidence covers ordinary connected cases; disconnected acceptance regions
  are not enumerated. No comprehensive coverage or extreme-tail study was run.
- No author-code comparison, Figure 1 slope reproduction, empirical example,
  Cochrane input, page integration, Overmind run, release or deployment.
- No network, commit, push, `.gitignore` edit, workbook edit or registry edit.

| Ingredient | Static vs dynamic disclosure |
| --- | --- |
| Model, c formula and Noma omission | Static mathematics read from the supplied paper |
| Synthetic effect/variance inputs | Explicit fixture values; no empirical findings represented |
| Seeds, n, alpha, replication counts, tolerances | Static reproducible test design |
| ML fits, W, c, p-values and intervals | Computed from each input |
| R reference CSV | Generated by the included R script |
| Simulation counts and numerical differences | Computed; retained in checks.json |
| Reference to author's R availability | Coordinator-supplied statement, not checked here |
