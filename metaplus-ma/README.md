# Robust meta-analysis (metaplus-ma)

Random-effects meta-analysis and meta-regression with a **t-distribution** or a **two-component normal
mixture** for the between-study effects (CRAN `metaplus`, Beath 2014; Lee and Thompson 2008), so that one
extreme study does not drive the summary. Maximum likelihood; profile-likelihood interval and
likelihood-ratio p value for the location and for every moderator coefficient; AIC/BIC; posterior outlier
probability of each study when mixture components are separated; seeded parametric-bootstrap test of the
robust model against the normal one (`testOutliersMeta`). Observed and simulated LR statistics use
a dimensionless numerical-zero cutoff of 1e-8, independent of absolute log-likelihood and measurement units.

- Engine: `shared/metaplus.js` (`AlmMetaplus`). The t likelihood is evaluated through its scale mixture of
  normals (adaptive Gauss-Kronrod over log w). The search screens several starts and polishes selected
  candidates with NM + BFGS, retaining the best fit found; this is not a guarantee of a global maximum.
  Fitting, constrained profiles, and bootstrap refits normalize outcomes and standard errors by their
  largest absolute value before optimization. Coefficients, variances, confidence regions, and
  log-likelihoods (including the density Jacobian) are returned in the input measurement units.
  Normal fits optimize all three starts and independently compare the exact zero-variance WLS fit,
  including constrained profile and null fits. Mixture fits, profiles, and bootstrap fits include narrow-component
  starts at each observation and polish every retained start. Mixture bootstrap fits use the same full
  search as observed fits. Profiles generate starts under the coefficient
  constraint. Mixture fits also compare the exact normal submodel and use coincident components on numerical ties.
  The t search includes sampling-error-based narrow scales at the normal fit and at each observation,
  before comparing the normal boundary. Constrained t fits generate these starts with the coefficient held
  fixed; t bootstrap fits use the same multistart procedure as observed fits.
  T confidence sets also retain accepted screening candidates even when only the best two candidates are polished.
  T and mixture confidence sets retain separate profile regions around accepted candidates found by the multistart fit,
  including equally supported modes. The table and forest plot show disconnected regions separately.
  JSON `intervals` and CSV `confidence_set` retain those regions; `lb`/`ub` and CSV `lower`/`upper`
  are their outer envelope (CSV `interval_kind=envelope` for disconnected sets), not acceptance of the gaps.
  A finite multistart search cannot guarantee that every mode or confidence region has been found.
  The normal-model zero-heterogeneity message appears only for a fitted variance of exactly zero,
  independent of measurement units.
  The wider mixture component is labelled the outlier one only when the component variances differ beyond
  numerical tolerance (1e-6 relative to the larger component variance or the smallest sampling variance).
  Otherwise the mixing probability and study classifications are not identifiable: the page explains this,
  markers carry no outlier classification, CSV probabilities are blank, and JSON outlier probabilities and
  the unidentifiable logit parameter are null. This numerical check is not a test of statistical separation.
- Input: `study, yi, sei` plus any numeric moderator columns.
- In the t model, `tau2` is the **squared t scale**, not the between-study variance. For positive scale,
  variance is `tau2 * df / (df - 2)` only when `df > 2`; it is not finite for `df <= 2`, and the
  population mean does not exist for `df <= 1`. The coefficient is labelled **location** throughout
  the t results and exports. At the normal boundary (`vinv = 0`), variance is `tau2`.
  Known numerical limitation: for small positive `vinv` near the normal boundary, the t integral can
  underestimate the density or return a nonfinite log-density. The exact `vinv = 0` boundary is evaluated
  analytically; accuracy for small positive `vinv` is not established by the saved-reference checks.
- JSON includes `moderatorNames` and a `moderators` array per study in that same column order, so the
  entered regression can be reconstructed. Both arrays are empty for intercept-only fits.
- The R export prints profile intervals at the completed analysis's selected confidence level via
  `confint(fit$profile, level = ...)`, after the explicitly labelled default 95% package summary.

## Checked against R

`validate/metaplus-reference.R` (+ `metaplus-load.R`, `metaplus-cases.R`) runs the real CRAN metaplus 1.0-10
(bbmle 1.0.26 and metafor 4.8-0 from CRAN source, in webR) on 11 data sets x 3 random-effect types = 33 fits,
including its profile z values: `validate/metaplus-reference.json` (built by `build-reference.mjs`).
`hub/shared/tests/unit/metaplus-r.test.mjs` and `hub/shared/tests/metaplus-ma.spec.mjs` compare:

- log-likelihood never below R's and equal to R's where R reaches its maximum;
- estimate, profile interval, LRT p value, AIC/BIC, outlier probabilities where R reaches the same maximum.

R faults found: (1) metaplus starts once and stops below the maximum in 6 of 33 fits, two of them by only 6e-6 (mixture: normand
logLik -42.08 vs -39.87, mod1 gap 0.31, molloy 0.044; t: mod2 0.012); (2) the same happens in its profile
and null fits, giving intervals too narrow and p values too small (bcg mixture: p 0.00086 vs 0.00168);
(3) its intervals come from a spline over a coarse grid and miss the 95% level by up to 0.05 in deviance;
(4) the t likelihood integrates only m +- 12 se around y - mu, so a study more than 12 se from the mean
gets a log-likelihood that is too low (e.g. 20 se: -210.0 instead of -189.4).

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** standalone (no `ma-studies` bus integration).
- **Purpose:** t and mixture random effects, outlier probabilities (metaplus).

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the allmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->
