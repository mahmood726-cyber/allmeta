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
- Extreme conditioning, networks beyond the two 50-treatment / 220-study
  fixtures in round 2, tail quantiles outside the checked levels, and
  historical ES5 browsers are not independently validated. This is dense
  matrix computation, not a scalability guarantee.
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

## Bug-hunt round 2

Local execution on 2027-01-01; no network, external datasets, Cochrane data,
commits, pushes, or edits to `shared/nma-multiarm-v1.js`. All study and
treatment IDs below are invented fixture labels, not empirical records.
The existing suite passed **49/49 before edits** (the earlier table's 48
predates the sparse-row regression). The final suite passes **294/294**,
with zero failures, skips, or todos.

`oracle.R --netmeta` now also sources `round2.R`, producing
`reference-round2.json`: **17 named fixtures plus 200 seeded small networks**.
Together with the original seven this is **224 base R oracle cases**;
the original two installed-netmeta CE cross-checks also pass. The new
oracle uses Cholesky whitening and column-scaled QR, including a residual
orthogonal basis for the DL denominator. It does not use the JavaScript
normal-equation inverse, study assembler, or fitted outputs. Gaussian
log-likelihood is independently evaluated using `determinant` and `solve`.
Repeated-pair results are additionally checked with scalar closed forms.
Seed: `20270101`; the first 20 random networks include multi-arm studies.

### Findings and changes

**F1 — P2, fixed: separate Q calculations could violate the DL boundary.**

- Input: `random_2` from the R fixture file, effects multiplied by
  `sqrt(df/Q_R)`, then a consistent treatment offset of
  `index(t2)-index(t1)` added to each effect. The regression also exercises
  all 200 random fixtures with offsets 0, 1, 10, and 100.
- Expected: by GLS projection, consistent offsets do not change residuals,
  and the rescaling gives Q=df mathematically. More generally, the same Q
  must drive both `max(1,Q/df)` and `max(0,(Q-df)/C)`, C>0, so their floor
  decisions agree even if the calculated Q rounds slightly off the boundary.
- Before: this example reported Q=df=10, phi=1, but
  tau2=1.1140656428447535e-16. The module subtracts fitted contributions
  sequentially; the dependency sums the fitted value before subtracting.
  These two Q calculations straddled df. There were **72 counterexamples
  among 800 boundary-scaled variants**, versus none among the 200 unmodified
  random networks.
- Change: retain the dependency's independently stabilized DL denominator,
  but calculate tau2 with the module's reported Q. No rounding threshold,
  snapping, covariance modification, or dependency change was introduced.
- Tests: `round 2 boundary regression: one residual Q drives both phi and DL`
  covers the 800 variants; all 200 random fits also assert the equivalence
  and agree with R. **Zero counterexamples after the fix.** The saved
  pre-edit source was actually executed again to confirm the 72 failures.

**L1 — P1 numerical accuracy limit, remains: effects near 1e14.**

- Input: three unit-SE studies AB=1e14, AC=2e14, BC=1e14+4.
- Expected by hand: the cycle discrepancy is 4, hence Q=16/3,
  df=1, tau2=13/3. Since V=R=I, `1+tau2=phi` and ME and RE are identical,
  so dAIC=0 for every reference.
- Observed after F1 (the same underlying cancellation remains): reference A
  gives Q=5.333984375 and dAIC=0.007277554009520237; references B and C give
  Q=5.33349609375 and dAIC=0. The expected Q is 5.333333333333333.
- No solver change: the dependency's normal-equation GLS loses small
  residual information in large coefficients, and recomputing GLS on a
  scaled covariance can round differently. F1 restores the *within-fit*
  floored DL equivalence, not accuracy or reference invariance here.
  There is still no automatic warning/refusal for this effect-magnitude
  limit. The scratch review re-executed all three references and recorded
  the discrepancy; this is not represented as a passing accuracy test.

**L2 — P2 dependency limit, remains: tiny multi-arm SEs at a zero arm variance.**

- Input: a coherent three-arm clique with SEs AB=AC=1e-8,
  BC=`sqrt(2)*1e-8`, plus an ordinary AB study.
- Expected by hand: arm variances (0,1e-16,1e-16) and a positive-definite
  baseline covariance. The zero arm variance is valid; no contrast SE is zero.
- Observed: `RangeError: study 'multi': its standard errors imply a negative
  variance for arm 'A'`. Floating-point squaring/arm reconstruction produces
  a tiny negative value, and the dependency uses a strict `< 0` audit.
- No change to the dependency or its tolerance. A permanent refusal test
  pins the current behavior and message. This limit is distinct from the
  accepted SE=1e-6 mixed-scale fixtures.

**L3 — P2 input limitation, unchanged: ordinary SE rounding can imply a
negative arm variance even when underlying unrounded variances are valid.**

- Two-decimal input: SEs (.02,.02,.03) for (AB,AC,BC) imply
  vA=(.0004+.0004-.0009)/2=-.00005. Valid underlying variances
  (1e-7,.0004,.0004) round to these SEs.
- Three-decimal input: (.012,.014,.019) implies vA=-.0000105.
  Valid underlying variances (1e-8,.00015,.00020) round to these SEs.
- Expected and observed: both are refused with the same plain-text
  negative-arm-variance RangeError as L2. The existing audit does not apply
  its rounding allowance to a negative reconstructed arm variance. No
  tolerance was loosened and no variance was truncated. Both fixtures are
  permanent refusal tests. Users need more precise SEs or valid arm-level
  inputs upstream; this API still requires all pairwise SEs.

**L4 — documented numerical refusal, unchanged: precision linked through a
weakly determined contrast.**

- Input: AB=1, SE=1; BC=1, SE=1e-6; AC=2, SE=1e6 (three studies).
- Expected by hand: dB=1, dC=2, Q=0, phi=1, tau2=0; Gaussian ME/RE AIC
  would be `6+3*log(2*pi)`. A solver unable to preserve this covariance
  must refuse rather than silently lose the tiny BC variance.
- Observed: a RangeError containing `ill-conditioned covariance/design
  matrix; insufficient numerical precision`. The dependency's condition
  screen refuses the fit. Regression checks its type and message.

### Coverage and independently checked expectations

| Requested area | Fixtures and result |
|---|---|
| Zero and extreme variances | SE=0 refused. Four mixed-scale fixtures, with SEs 1e-6, 1, and 1e6 across two-arm or multi-arm networks, agree with R, both with phi=1 and phi>1. These SE endpoints span **24**, not 12, orders in weights; the intermediate SE also exercises each 12-order range. L4 is explicitly refused. |
| Exactly zero residuals | Zero-effect three-treatment triangle: Q=0, df=1, phi=1, I2=0, finite AIC, delta=0. `floor:false` singularity refusal remains covered by the original suite. |
| Connectivity | Two disconnected components refused; connected components joined only by a complete three-arm study accepted and matched to R; adding an isolated pair to that network refused. A single isolated study is saturated and refused for zero df; repeated isolated-pair studies are valid meta-analysis. Unknown reference refused. |
| Repeated comparisons | Twelve AB studies: weighted mean, covariance, Q, phi=Q/11, DL and RE mean/SE, and exact Gaussian delta all match scalar R formulas. Q=238.1417993381329, phi=21.64925448528481, tau2 about 2.13863282320436, delta about +3.991005721758. Adding one BC connector preserves AB Q and phi and gives dC-dB=.7. |
| Multi-arm | One combined fixture has complete 3-, 4-, and 5-arm cliques, multiple shared treatments, deliberately unsorted arm orders, and ordinary studies. CE/ME/RE coefficients, all covariances, all pair SEs/CIs, and AIC match R. The 3- and 4-arm studies share exactly A and B. |
| Coherence | With maximum study effect 2, a nonbaseline edge perturbation of 1e-10 is within the 2e-10 threshold and accepted; 3e-10 is refused. Constant shifts of all multi-arm edges break coherence and are properly refused. Rounded SE cases are L2/L3. |
| Floor and REML | AB effects (-1,0,1), all SE=1: exact Q=df=2, phi=1, tau2=0. Effects (-.5,0,.5): Q=.5, df=2, `floor:false` phi=.25. REML fixture (effects 0,0,20; SEs .1,.1,10): phi=1.9999000049997504 but REML tau2=0, independently verified by R. DL is positive there, as expected. |
| Scaling and duplication | Multiplying all SEs by 3 divides Q by 9. Duplicating every study with new IDs doubles Q and CE information, while df becomes 2m-p: **phi does not generally double**; it is `max(1,2Q/(2m-p))`. Full duplicated RE tau2, SEs and AIC match the independently duplicated R ingredients. |
| Other transformations | Row permutations and mixed direction reversals within multi-arm studies give exactly the same canonical fit. Frozen rows and array succeed without mutation. Adding .75 to all two-arm effects produces a finite fit matching separately changed R ingredients; no contrast-shift invariance is asserted. |
| CI/output/error contract | 90% and 99% intervals for every model and pair use R normal quantiles, not t quantiles. Pair count is n(n-1)/2; numeric outputs are finite. Exercised refusals are RangeErrors with readable plain text. |
| AIC re-derivation | The first 20 random networks compare all three logL values and delta to direct R Gaussian densities at 1e-10 absolute tolerance. A separate repeated-pair scalar delta independently checks the two-treatment case. No likelihood/AIC defect found. |

For the repeated-pair check, with `w=1/v`, the independent formulas are
`mu=sum(w*y)/sum(w)`, `Q=sum(w*(y-mu)^2)`,
`C=sum(w)-sum(w^2)/sum(w)`, and `tau2=max(0,(Q-k+1)/C)`.
RE uses `wr=1/(v+tau2)` and its own weighted mean. Equal parameter counts
cancel from delta, leaving
`sum(log(phi*v))+Q/phi-sum(log(v+tau2))-sum(wr*(y-muRE)^2)`.

### Large networks, numerical errors, and execution

Both large fixtures have **50 treatments, 220 studies (200 two-arm and 20
three-arm), 240 independent contrasts, and df=191**. One uses constant
arm-level error variance; the other uses errors proportional to arm SE.
The ingredients were generated from those mechanisms, not tuned to AIC.

| Fixture | Q | phi | DL tau2 | ME minus RE AIC | Label | Measured JS fit time |
|---|---:|---:|---:|---:|---|---:|
| `large` | 1095.7877405541585 | 5.737108589288788 | 1.4842911828454366 | +44.19546896043454 | RE, extreme | 1035.94 ms |
| `large_me` | 1783.1347550414366 | 9.335784057808569 | 2.40148989429967 | -81.33418596379818 | ME, extreme | 686.67 ms |

These are single wall-clock measurements of `fit`, excluding JSON loading
and assertions, during the final scratch review (the test suite was running
concurrently). They are environment-specific timings, not performance
guarantees. The suite also prints its own large-fit timings.

All 217 round-2 fits meet 1e-8 relative comparisons; estimates and AIC allow
an additional 1e-12 absolute tolerance near zero, while SEs and covariance
entries use only a 1e-30 absolute zero allowance. Maximum measured relative
error in nonzero SE/covariance entries: **3.62e-15**. Among the 20 direct
density checks, maximum absolute logL error was **7.11e-15** and maximum
AIC/delta error **1.43e-14**. Maximum absolute AIC errors on the two large
fixtures were **6.83e-13** and **1.37e-12**, respectively.

Commands, from the worktree root:

```powershell
& $Rscript --vanilla validation/nma-multiplicative/oracle.R --netmeta
node --test hub/shared/tests/unit/nma-multiplicative.test.mjs
```

R 4.6.0 and installed netmeta 3.6.1 ran successfully. The initial new R
script had a missing closing brace, fixed before any reference was used;
completed regeneration and Node runs pass. R emitted the same nonfatal
locale startup warnings as the first round. No package installation or
download occurred. The dependency SHA256 before and after is
`C7A02E1B53FB718BAB6C7CF7375563E86F8403FE492C8E30DCDEC2A499FDE12E`.

| Item | Static or computed | Source |
|---|---|---|
| Study recipes, random seed, test tolerances | Static specifications | `round2.R` and unit tests; invented validation inputs only |
| Expected estimates, covariances, Q, phi, tau2, likelihoods, AIC | Computed and stored | Base R QR/direct density and scalar formulas in `reference-round2.json` |
| Boundary expectation, negative-arm calculations, huge-effect Q | Derived by hand | Algebra shown above; not copied from module results |
| Before/after counts, errors, timings | Measured | Actual original-source execution, final Node suite, scratch review |
| Numerical method/default constants | Static | Unchanged except using one shared Q in DL and ME |

No release certification, deployment, or empirical generalization is claimed.
