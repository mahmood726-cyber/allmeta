# nmi: sensitivity to the target value and extrapolation warning (23 Dec 2026)

Module `shared/nmi-sensitivity.js` (new; `shared/nmi.js` unchanged), panel on `nmi/index.html`. Tests:
`tests/b10_nmi_sensitivity.test.cjs` (12, written first; it failed on the missing module), `tests/b10_nmi_sensitivity_page.test.cjs`
(5 page checks). **R was not run for this feature (no R here).** The claim is a capability the authors' R scripts do not
offer (one target value per run), not parity with any R implementation. The engine underneath is the one already
validated against the authors' code (`hub/shared/tests/unit/nmi-*.test.mjs`, unchanged and still passing).

## What it adds

1. **Curve.** The interpolated effect and CI of every treatment against the reference, and the best treatment, at a grid of
   target values (default: observed range widened by half its width each side, 60 steps). Each grid point is a direct
   `AlmNMI.fit` call: the test compares `est`, `se`, `lo`, `hi` of every contrast at 41 points with `===` (no tolerance), and
   the effects against the reference and the best treatment with the fit's own `d`.
2. **Tipping value.** The target values where the best treatment changes ("best" = largest effect against the reference, or
   smallest when lower is better; by point estimate). Found by bisection on the identity of the best treatment (200 grid
   cells, then halving to 1e-12). The network estimate is not linear in x* (the interpolated SEs, hence the weights, move with
   x*), so no closed form is assumed. Check by a second method sharing no code: an Illinois regula-falsi root of
   d_from - d_to inside the same bracket agrees with the bisection to 1e-8 (test tolerance; the difference of the two effects at
   the bisected value is 6e-13 on the demo), and the best treatment is `from` 1e-6 below and `to` 1e-6 above the tip.
   A network whose best treatment never changes reports no tip; the direction switch changes which treatment leads.
3. **Extrapolation warning.** The range is the min and max of all studies' modifier values. A target outside it is flagged with
   the side, the distance, and the distance as a percentage of the observed width (50% when the target is 0.3 beyond a range of
   width 0.6; the boundary itself counts as observed). A range of width 0 gives "no spread" and no percentage rather than a
   division by zero. Studies whose own two levels do not bracket x* are listed separately (the page already warned about that).

Demo network on the page: C is best at every target inside the observed range [0, 1] (effect against A 0.52 [0.20, 0.84] at
x* = 0, 1.30 [0.95, 1.65] at 0.5, 2.08 [1.46, 2.71] at 1); the two tipping values (A to B at x* = -0.391, B to C at -0.247) both lie
outside the observed range and the page says so. Moving the target does not change the decision on this data.

## Does the warning mean anything? Seeded simulation (3000 replicates per scenario, seeds 20261221 / 20261222)

Network A-B x3, A-C x3, each study reporting two disjoint subgroups at its own levels (xa in [0.05, 0.35], xb in [0.65, 0.95],
SE 0.15 to 0.30), so the observed range is about [0.05, 0.95]. Truth is a common surface a + b x (straight) or a + b x +- 0.5 x^2
(B bends up, C down, so B vs C bends by 1.0 x^2). Coverage of the 95% interval of the page's default estimate (independent
covariance, fixed effect) for A vs B and for B vs C; Monte Carlo SE about 0.4 percentage points.

| target x* | mean % of range extrapolated | warning raised | straight truth A-B / B-C | bent truth A-B / B-C |
|---|---|---|---|---|
| 0.5 (inside) | 0 | 0% | 0.947 / 0.948 | 0.927 / 0.896 |
| 1.0 | 11.6 | 100% | 0.953 / 0.948 | 0.931 / 0.907 |
| 1.2 | 36.2 | 100% | 0.955 / 0.950 | 0.858 / 0.765 |
| 1.4 | 60.9 | 100% | 0.957 / 0.949 | 0.752 / 0.573 |

Reading, including what does not support the warning:

- **Undercoverage outside the range is real but conditional on the line bending.** With a bent truth coverage falls from
  0.93 / 0.90 inside to 0.75 / 0.57 at 61% of the range beyond it. With a straight truth coverage is nominal everywhere
  (0.95 at 61% beyond): extrapolation then only costs precision (the interval widens). The warning cannot distinguish the
  two; it flags the dependence on linearity, not a bias. (With each study's two points the curvature is not estimable, so the
  data cannot tell either.)
- **The warning is early and blunt.** At 12% beyond the range the bent-truth coverage is no worse than inside (0.93 / 0.91), yet
  the warning is raised; it fires for every target outside the range, however small the excursion. The percentage, not the
  flag, carries the information: the loss appears from roughly a third of the range beyond it in this setup.
- **Undercoverage is not only outside.** With the bent truth the interval is already below nominal inside the range (0.93 /
  0.90), because each study's straight line between its own two subgroups is wrong whenever the effect is curved. No warning
  is raised for that, and none can be computed from two points per study.
- The tests assert only the pattern seen (monotone fall with distance, large gap at 61% beyond, nominal under a straight truth,
  flagged replicates cover less than unflagged ones), with margins; the numbers above are from the seeded run and are specific to
  this design (modifier on [0, 1], curvature 0.5, six studies). Different curvature, more points per study, or a random-effects
  model would move them.

## Limits

- One effect modifier only (a vector target would need a surface); the page already reads one modifier with two subgroups per study.
- "Best" is by point estimate. Near a tipping value the two treatments are not distinguishable and the bands overlap; the page
  says so. No probability of being best is given (that would need the joint posterior or a sampling model, not offered).
- Two tipping values inside one grid cell (of 200) are not seen; raise `steps`.
- The tipping value is for the target alone, taking the studies as fixed. The uncertainty of the studies' own effects is in the
  bands, not in the tipping value; no interval for the tipping value is given.
- The observed range uses the study-level modifier values the table reports (the subgroup levels), the same quantity the
  interpolation is anchored on. A population mean outside every study's subgroup levels but inside their span is not flagged.
- Not checked against any other software; no R was run.

## Suggested wording for the paper

"Beyond the reference scripts, which evaluate the network at a single target value, the page draws each treatment's
interpolated effect and interval across the whole modifier range, reports the target values at which the best treatment
changes, and warns when the target lies outside the range of modifier values the studies reported, stating the share of the
range extrapolated. The curve points are the engine's own estimates, the tipping value was confirmed by an independent root
finder, and a seeded simulation (3000 replicates) showed what the warning does and does not mean: when the effect is truly
linear in the modifier the interval keeps nominal coverage beyond the observed range (0.95 at 61% of the range beyond), and when
it bends coverage falls (0.75 and 0.57 for A vs B and B vs C at 61% beyond, from 0.93 and 0.90 inside). The warning is therefore
a flag for reliance on linearity, which two subgroups per study cannot test, not a measure of bias. This feature has not been
compared with any other implementation."

## pc2 comparison with the authors' R code, 40 targets (23 Dec 2026)

Reference: github.com/oharari/Network-Meta-Interpolation, "Code and Data" (`NMI_Functions.R`, example CSVs), downloaded as a tarball, read first, run in a throwaway folder outside the repository (R 4.6.0). Only the interpolation functions are evaluated (`GLMLOGIT`, `BLUP_impute`, `sigma_hat_vec_to_mat`, `NMI_interpolation`); the authors' network step is an OpenBUGS model and OpenBUGS is not installed on pc2, so the page's network step is compared with netmeta and weighted least squares on the reference's interpolated contrasts, as before.

- Targets: 20 per example (the 7 and 6 already stored, plus 13 and 14 seeded uniform draws on [-0.1, 1.1], so several lie outside the range of the data), 40 cases in all, two and three effect modifiers.
- Result: interpolated treatment effect equal to the reference to a relative 9.1e-16, its standard error to 3.5e-13; the network step to 3.5e-13 against base-R weighted least squares and 3.5e-13 against netmeta (240 netmeta fits); BLUP imputation exact (0 difference). The page-versus-R curve therefore equals the reference to far better than the 1e-9 criterion.
- Not checked here: the tipping value and the best-treatment change are page features with no counterpart in the authors' code, so they are not compared with R; they rest on the page's own unit tests.
- Fixture `nmi-authors-example-r-validation.json` and its generator now hold the 40 cases; the test asserts 40.
