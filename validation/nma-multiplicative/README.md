# Multiplicative consistency NMA validation

## What was built

`shared/nma-multiplicative.js` is a pure UMD module exposing
`AlmNmaMultiplicative` in browsers and `module.exports` in Node. It implements
the supplied method description for Biometrical Journal, DOI
`10.1002/bimj.70202`. No authors' implementation or paper dataset was used.
The full paper was not fetched; the interpretation below follows the facts
supplied with this task. All validation data are explicitly invented in
`oracle.R`, with arm means and positive arm variances as the ingredients.
No external data, Cochrane data, or network access was used.

The existing `shared/nma-multiarm-v1.js` is reused, unchanged, for study audits,
baseline-coordinate assembly, GLS, generalized DL, and exact-covariance REML.
Small new routines provide dispersion, normal quantiles, Cholesky log
determinants, Gaussian AIC, and output formatting. Its private RE covariance
builder is not exported, so the diagonal tau2 / within-study off-diagonal
tau2/2 addition is implemented locally. There is no new page or UI.

NOT beyond R: the ME model is a by-hand variance inflation of a common-effect fit; in R it is lm(y ~ X - 1, weights = 1/se^2) with the residual variance as phi, or netmeta common-effect with variances scaled by phi. The value here is convenience (one call, multi-arm GLS, RE-vs-ME AIC comparison in the module; no page uses it yet)

The weighted `lm` statement concerns two-arm data; correlated multi-arm data
require GLS. The default additionally applies the paper's floor of one.
The returned comparison can be used by a caller's page; UI integration is
outside this module's scope.

## Method and decisions

For `m` independent contrasts and `n` treatments, `p = n - 1` and
`df = m - p`. A study with `a` arms contributes `a - 1` independent contrasts,
not its full pair count. The convention is `est = t2 - t1`.

- CE uses `d = solve(X' V^-1 X) X' V^-1 y` and
  `cov = solve(X' V^-1 X)`. `Q = (y-Xd)' V^-1 (y-Xd)`.
- ME has the same point estimates, `phiRaw = Q/df`, and by default
  `phi = max(1, phiRaw)`. Its entire covariance, including off-diagonals,
  is `phi * cov_CE`; the observational covariance is `phi * V`.
- Generalized `I2 = max(0, (Q-df)/Q)`, with zero when `Q=0`. The returned
  value is clipped below one at floating-point precision. For `Q>df`,
  `phi = 1/(1-I2)` up to numerical precision. The equivalence
  `phi = 1 iff tau2_DL = 0` applies to the default floor and DL, not
  untruncated dispersion or arbitrary REML estimates.
- RE uses `V + tau2*R`, with diagonal entries of `R` equal to one and
  within-study off-diagonal entries equal to one half. DL is the default:
  `tau2 = max(0, (Q-df)/trace(P R))`, where
  `P = V^-1 - V^-1 X cov_CE X' V^-1`.
- Optional `tauMethod: 'REML'` delegates to the existing module's
  `likelihood: 'exact'` estimator. This retains the multi-arm sampling
  covariance. It does not request that engine's alternative netmeta
  likelihood convention. The reported AIC still uses the ordinary Gaussian
  likelihood at the REML estimate, not a restricted likelihood.
- All intervals are normal intervals at `opts.level` (default 0.95):
  `estimate +/- qnorm((1+level)/2)*SE`. ME interval widths are the CE widths
  multiplied by `sqrt(phi)`. No Student t quantiles are used.
- Saturated networks (`df <= 0`) throw `RangeError`: phi is not estimable.
  Disconnected networks, unknown references, non-finite effects, and
  non-positive or non-finite SEs also throw `RangeError`.
- `floor: false` is exploratory and explicitly warned about. It can deflate
  variances. If `Q=0`, it throws because `phi=0` makes the Gaussian
  likelihood singular. Floored zero-residual fits return CE with phi=1.

For covariance `S` and the corresponding GLS residual `r`, the likelihood is

```text
logL = -0.5 * [m*log(2*pi) + logdet(S) + r' S^-1 r]
AIC = 2*k - 2*logL
```

Both ME and RE use `k = p + 1`, including at their boundary. CE uses `k=p`
because its sampling covariance is fixed. Consequently when phi=1 and
tau2=0, ME and RE have equal AIC and delta=0; each AIC is CE's AIC plus two.
The comparison is

```text
delta = AIC_ME - AIC_RE
      = logdet(phi*V) + r_ME' (phi*V)^-1 r_ME
        - logdet(V + tau2*R) - r_RE' (V + tau2*R)^-1 r_RE
```

Negative delta favors ME. `abs(delta) <= 3` is comparable; values above 3
through 9 are clear; values above 9 are extreme. A comparable result returns
`preferred: 'comparable'` regardless of sign. These are the supplied rule of
thumb, not a significance test. The dispersion and tau2 estimates are
plug-in moment/REML estimates, not jointly fitted ML parameters.

## API and input contract

```js
var nma = require('./shared/nma-multiplicative.js');
var result = nma.fit(rows, {
  ref: 'A', floor: true, tauMethod: 'DL', level: 0.95
});
```

Load `nma-multiarm-v1.js` before this module in browsers. Rows are
`{study, t1, t2, est, se}`. Treatment labels must be nonempty strings;
study identifiers must be nonempty strings or finite numbers. Identifiers
are compared as strings. Duplicate comparisons in one study are refused.
Input rows are copied and canonically sorted, never modified.

`treatments` is sorted, including the reference. `d`, `se`, `ci`, and both
axes of `cov` use that order. The reference has estimate, SE, covariance
row/column, and interval `[0,0]` equal to zero. If omitted, the reference is
the first sorted treatment. `contrasts` contains each unordered pair once,
with `{t1,t2,est,se,ci}` and `est = d[t2]-d[t1]`. `ci` is `[lower,upper]`.
Changing the reference transforms coefficients/covariances; pair effects,
pair SEs, Q, phi, tau2, and AIC remain invariant within numerical tolerance.

The return also includes `phi`, `phiRaw`, `Q`, `df`, `I2`, `tau2`, `aic`,
`warnings`, `nContrasts` (independent contrasts), `nStudies`, `level`,
`tauMethod`, and `ce` and `re` comparison objects. Each comparison object has
`treatments`, `ref`, `d`, `se`, `ci`, `cov`, and `contrasts` in the same layout.
`aic` contains `me`, `re`, `ce`, `delta`, `preferred`, and `strength`.
Pure helper exports are `dispersion(Q,df,floor)`, `compareAic(delta)`, and
`normalQuantile(p)`; `fit` is also pure.

Multi-arm studies must supply the full pairwise clique, allowing recovery
of covariance from SEs. The supplied pairwise variances are used as

```text
V_ii = se(base, i)^2
V_ij = [se(base, i)^2 + se(base, j)^2 - se(i, j)^2] / 2
```

Effects must be coherent to relative tolerance `1e-10` times the largest
absolute study effect (with a `1e-100` numerical scale floor). Internally
inconsistent rounded effects are refused even when the existing module's
looser audit would accept them. That engine otherwise projects effects with
covariance-dependent weights and extra residual Q; using that projection
would not represent the fixed independent `y` specified for this likelihood.
This restriction is tested. SE rounding follows the existing variance
audit; accepted variance disclosures generate a warning. Covariances must
be positive definite; ill-conditioned/out-of-range computations fail closed.

The new source parses as ES5. The unchanged dependency itself uses
`Array.prototype.fill`, `Number.isFinite`, and `Number.EPSILON`; legacy ES5
hosts need these polyfills. No globals are patched by this module. Browser
UMD loading was exercised in a Node VM, not in a legacy browser.

## Verification

Commands run from the worktree root (local R installation, no downloads):

```powershell
# Primary oracle: base R only, including its own JSON writer.
& $Rscript --vanilla validation/nma-multiplicative/oracle.R
# Same primary calculations plus installed netmeta CE cross-checks.
& $Rscript --vanilla validation/nma-multiplicative/oracle.R --netmeta
node --test hub/shared/tests/unit/nma-multiplicative.test.mjs
# Local scratch: ES5 parser check, error summary, and actual source mutation.
node --expose-internals .codex-scratch/nma-multiplicative-verify.cjs
```

Set `$Rscript` to the local Rscript executable. Tested with R 4.6.0, Node
24.15.0, and installed netmeta reporting version 3.6.1. The primary oracle
uses only base-distribution R functions (`lm`, `summary.lm`, `solve`,
`determinant`, `optimize`, `uniroot`, `qnorm`); it has no contributed-package
dependency. netmeta is called only with `--netmeta`, for two invented
multi-arm fixtures, after the primary calculations. Regenerate with that
flag before running the full suite, which requires the second-oracle fields.

The seven fixtures are a two-arm triangle, a larger loop network with
repeated comparisons, a repeated-comparison star, a three-arm study plus
two-arm studies, a four-arm study plus two-arm studies, a floor-binding
network, and a strongly heterogeneous network. All ingredients are fixed
before checking any result; no effects, thresholds, or results were tuned
to a desired preference or to paper counts. Even strong heterogeneity need
not produce a clear AIC preference.

The R GLS oracle builds covariance directly from the invented arm variances,
independently of JS pairwise-SE reconstruction. The five two-arm fixtures
also check `summary.lm`'s `sigma^2 = Q/df`, coefficients, and unscaled
covariance. A separate base-R-only run reproduced the primary fields of the
combined oracle exactly. The committed-target reference file contains both
primary and second-oracle fields; no commit was made.

| Check | Comparison | Absolute tolerance | Passing tests |
|---|---|---:|---:|
| CE, ME, DL RE, Q, dispersion, covariance, all-pair estimates/SEs/CIs, AIC | JS vs base R GLS; weighted lm on two-arm fixtures | 1e-8 | 7 |
| Exploratory untruncated fit and AIC | JS vs base R | 1e-8 | 7 |
| Point equality, full covariance scaling, I2 relation, DL boundary | Algebra on seven fixtures | 1e-8; exact boundary checks | 7 |
| All references, reversed order, mixed direction flips, no mutation | Transformed fits and pairwise invariants | 1e-8; exact canonical permutation result | 7 |
| REML estimate, fit, AIC, reference invariance | Existing exact engine and independent R profile/score | 1e-6 | 7 |
| Multi-arm CE and hand-scaled ME SE | netmeta CE vs JS; `SE_ME=SE_CE*sqrt(phi)` | 1e-8 | 2 |
| Floor behavior, AIC thresholds, quantiles, refusals, zero residuals, labels, browser UMD, wrong-df detector | API contracts | Quantile checks 1e-11 or tighter; otherwise as asserted | 11 |
| **Total** | `node:test` | No skipped tests | **48** |

Additional checks: Acorn (bundled with the tested Node, exposed only in
scratch) parsed the new module with `ecmaVersion: 5`; the existing dependency
has no diff. All files were written as UTF-8 without BOM.

Measured maximum absolute differences on these fixtures:

| Comparison | Largest observed difference |
|---|---:|
| JS vs base R, CE/ME/DL results and AIC | 1.14e-13 |
| JS vs independent R REML results and AIC | 8.68e-8 (tau2) |
| JS CE estimates/SEs vs netmeta, both multi-arm fixtures | 3.67e-15 |
| JS ME SEs vs netmeta CE SEs multiplied by sqrt(phi) | 3.34e-16 |

There was no netmeta discrepancy above 1e-8. netmeta defines `TE` as
`treat1 - treat2`, so its call explicitly exchanges the input treatment
columns to match this module's `t2 - t1` convention. Independent R GLS vs
netmeta maximum CE estimate differences were 1.23e-15 (three-arm) and
3.79e-15 (four-arm); maximum CE SE differences were 5.56e-17 and 2.23e-16.
REML's optimizer difference is reported with its separate 1e-6 tolerance;
it is not claimed to pass 1e-8.

The scratch script ran the original module against the strong-fixture R
dispersion contract, then changed the actual source from `df = m-(n-1)`
to `df = m` in an isolated VM. The original passed; the broken variant
failed that same assertion as intended: expected phi 197.46718269936883,
original 197.46718269936886, broken 131.6447884662459. The script exits
successfully only when this expected failure is detected. The permanent
suite also checks that the wrong-df calculation fails its oracle assertion.
No broken variant is shipped as the module.

The first Node invocation preceded completion of reference generation and
failed with missing `reference.json`; the complete subsequent run passed
48/48. Local R emitted locale-setting startup warnings; both oracle runs
completed, and the primary outputs matched exactly.

## Static versus dynamic disclosure

| Item | Static or computed | Source and role |
|---|---|---|
| Seven invented study recipes | Static test inputs | Explicit arm labels, means, variances in `oracle.R`; not empirical data |
| `reference.json` | Computed, stored snapshot | Base R GLS/lm, handwritten Gaussian likelihood; optional separate netmeta CE fields |
| Treatment ordering / study baseline | Deterministic from inputs | Sorted labels; existing baseline-coordinate assembly |
| Q, df, phi, I2, tau2, coefficients, covariances, CIs, AIC | Computed per fit | Supplied rows, options, and stated formulas; no stored research results |
| Floor, default level, AIC thresholds, R off-diagonal 1/2 | Static method/default constants | Supplied task specification |
| Quantile coefficients, consistency tolerance, numerical guards | Static implementation constants | Numerical approximation and explicit supported-input contract |
| Error maxima and test counts above | Recorded verification outputs | Local oracle runs, Node suite, scratch verification report |

## Limitations and Not verified

- The paper's empirical evidence is two-arm only, according to the supplied
  description. Multi-arm behavior here is the stated GLS extension, checked
  on invented inputs, not a reproduction of empirical multi-arm findings.
- There is one heterogeneity parameter, a consistency model, and a Gaussian
  approximation to the supplied effect estimates. There is no inconsistency
  model, effect-modifier adjustment, or estimation of input SEs.
- These are plug-in AIC comparisons. The paper itself warns that differences
  in fit depend on effect modifiers; a preference is not proof that either
  model adequately describes the studies.
- Sparse baseline-only multi-arm input and rounded incoherent effect
  cliques are unsupported. Other covariance structures and arbitrary
  correlated-arm models are not validated.
- Extreme conditioning, very large networks, tail quantiles outside the
  checked levels, and historical ES5 browsers were not independently
  validated. This is dense matrix computation intended for small networks.
- netmeta RE/REML parity is not claimed; netmeta is used only for CE here.
  REML is checked at 1e-6, not 1e-8.
- The nmadb database is not reachable and no paper data were supplied. The
  empirical results are not reproduced here, including the paper's reported
  24/31 OR, 20/25 RR, and 8/12 MD counts favoring ME. Those numbers are quoted
  only as task-supplied, unverified results and were never validation targets.
- Full-text interpretation, empirical coverage, downstream UI behavior,
  deployment, and an Overmind release verdict are not verified. This work
  was not committed, pushed, deployed, or represented as release-certified.

## Independent review findings (second Codex pass, read-only)

Re-derivation of CE, ME, RE, Q, phi, DL tau2, AIC and dAIC on three new fixtures
(repeated comparisons; a complete three-arm study; two three-arm studies sharing a
treatment) agreed with the module to 3.6e-15. Findings, with what was done:

- **Fixed:** an array with a hole (`[, {...}]`) threw a TypeError; it is now a RangeError naming the row.
- **Limits, not fixed (documented):** (a) with effects near 1e14 the invariance to the reference and the equivalence `phi = 1 iff tau2_DL = 0` fail at rounding level (Q 5.6015625 / 5.60009765625 / 5.62109375 for references A/B/C where 5.6 is exact), with no warning; the README's invariance and equivalence statements hold for effects and SEs of ordinary magnitude only. (b) The dependency `nma-multiarm-v1.js` can refuse a valid multi-arm study with a spurious negative-arm-variance error at SEs near 1e-8 (its strict `< 0` check meets a roundoff of about 1e-32); that file is not edited here and the finding is left for its owner.
- **By design:** `I2` is clipped at 0 (for Q below df the formula (Q-df)/Q is negative; the module returns 0, and says so above).
- The reviewer could not run R in its read-only sandbox, so its independent check used a NumPy calculation, not base R.

