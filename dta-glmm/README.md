# Diagnostic accuracy: bivariate binomial model (dta-glmm)

Meta-analysis of diagnostic test accuracy with the bivariate binomial-normal generalised linear
mixed model of Chu and Cole (2006): the exact binomial likelihood inside each study, a bivariate
normal distribution of logit sensitivity and logit specificity between studies. No continuity
correction; zero cells, perfect sensitivity and studies that report one group only are kept.
In R: `lme4::glmer(cbind(true, n - true) ~ 0 + sens + spec + (0 + sens + spec | study), binomial)`.

The pages `dta-sroc` and `hsroc` use the normal approximation (Reitsma) and are not changed.

The copula panel requires a main analysis matching the current data and options. Editing
inputs or rerunning the main analysis (including selecting an example) cancels any pending fit
and invalidates its result and R download. Fits run in a dedicated Web Worker, with a Cancel
fit button and a 30-second limit; worker failure or timeout returns no estimates. Workers must
be available; there is no synchronous fallback. The engine also checks elapsed time between
likelihood evaluations (30 seconds by default, configurable through `fit`'s `maxTimeMs` option).

Its beta-margin initialization replaces variance factors at or above 1 with
0.8. The mathematical parameter range remains (0, 1), but fitting skips trial points with
either beta variance factor below 1e-4 (beta shape sum above 9999). A final solution within
1% of that numerical bound is rejected without estimates. This conservative resource and
precision guard avoids costly beta quantile evaluation at near-zero variance; it does not
return a variance floored at that bound. This guard does not apply to fixed-parameter likelihood evaluation.
Fits requiring smaller variance factors are unsupported. Its starts can differ from CopulaREMADA's
unadjusted method-of-moments starts. The copula Node suite checks 192 saved likelihood points
and every fourth saved fit (24 of 96), not a complete 96-fit/SE audit.
The saved-fit comparison allows an absolute NLL tolerance of 1e-6 above R's saved
`nlm` result, not equality to 1e-9. This is the one-sided bound
`page NLL - saved R NLL <= 1e-6`: lower page NLLs are allowed, so it is not
an absolute agreement guarantee. Parameter and SE comparisons apply only where
R reports convergence code 1 and the absolute NLL difference is at most 1e-6.
For MK2016/logit-normal/Gaussian, the original page NLL was 117.74265054037946
versus the saved R value 117.74265060224243 (absolute difference about 6.19e-8).

Deterministic copula starts vary the marginal means and dispersion as well as
Kendall tau before refining the best result. This reduces sensitivity to local
minima but does not guarantee a global optimum. Beta quantiles are inverted in
log space with a bracket and convergence checks, including very small tails;
exhausting the iteration limit raises an error instead of returning an unchecked value.

Frank conditional quantiles use log-sum-exp (and `expm1`/`log1p` near independence)
to avoid cancellation at strong dependence. The earlier OGT Frank likelihood gains were
numerical artifacts, not evidence of improvement over R. Independent base R evaluation and
optimization of the same 15 x 15 likelihood gives NLL 51.32260511 for beta margins
(Kendall tau about 0.84141, Hessian SE about 0.50952) and NLL 51.25207098 for logit-normal
margins (tau about 0.94359, SE about 0.28145). Regression tests check both fitted results
and likelihoods at the former, inaccurate optima. These Hessian SEs are those of the package's 15-node rule
(`fit.seRule15`). After each fit the page recomputes the likelihood and Hessian with 30 and 60 nodes; when they
do not agree (the OGT and AUDIT-C data sets do not) the table shows the estimates as an approximate fit, with a
visible warning, and withholds the SEs, AIC and BIC (`fit.se`, `fit.AIC`, `fit.BIC` are null). **Download R comparator** calls the package's
original conditional quantile and `nlm`; it does not include this numerical stabilization,
so its Frank results at strong dependence may differ.

Copula fitting is rejected when no study observes both outcomes: separate marginal
observations cannot identify dependence. Constant observed proportions can also prevent
initialization under either margin; switching to logit-normal margins is not a general remedy.
When a study reports only one outcome, its likelihood uses that marginal alone:
the exact beta-binomial probability for beta margins, or one-dimensional 15-node
Gauss-Legendre quadrature for logit-normal margins. These contributions are independent
of Kendall tau; paired studies retain the 15 x 15 copula rule. The downloaded R script
calls the original package and does not include this marginal-integration correction,
so results for data containing one-outcome studies may differ even at identical parameters,
before optimization. The button, panel note and downloaded script identify this as a
comparator, not a reproduction of the corrected page analysis.

- Engine: `shared/dta-glmm.js` (`AlmDtaGlmm`): Laplace approximation (as glmer) or adaptive
  Gauss-Hermite quadrature on a grid (which glmer cannot use for this model); Newton's method
  on numerical derivatives of each study's log-likelihood to a gradient below 1e-9.
- Input: `study, TP, FN, FP, TN`.
- Output: summary sensitivity and specificity, diagnostic odds ratio, likelihood ratios,
  between-study variances and correlation, confidence and prediction regions, summary ROC curve
  (Rutter-Gatsonis form), study table with Wilson intervals; CSV, R script and JSON downloads.

## Checked against R

`validate/dta-glmm-reference.R` (lme4 2.0-1, R 4.5.1) on seven data sets: `AuditC`, `Dementia`,
`IAQ`, `SAQ`, `skin_tests` (mada), `dat.kearon1998` (metadat; 32 studies with counts, two of them
with one group only) and a sparse test set with zero cells. Saved in
`validate/dta-glmm-reference.json`: glmer as printed (with its warnings), the optimum of lme4's
objective with the inner tolerance tightened, and the same marginal likelihood written out in
plain R (no lme4) with its own Newton optimum.

`hub/shared/tests/unit/dta-glmm-lme4.test.mjs` (13 tests):

- the likelihood equals the independent R code to 1e-11 at the same parameters, for 1, 5 and 9
  quadrature points per dimension;
- the Laplace optimum equals the independent R optimum: logit estimates within 2e-8, standard
  errors 1e-7, variances 3e-8 (six data sets); the 5 x 5 quadrature optimum likewise (two sets);
- glmer as printed: logit estimates within 2e-3, variances within 0.3%. glmer stops before the
  optimum: the page's log-likelihood is higher by up to 9e-4 on lme4's own objective.

Browser checks: `hub/shared/tests/dta-glmm.spec.mjs` (8 tests) and `dta-glmm-a11y.spec.mjs` (axe).

## Additional models

The copula panel reads and validates the current main input on each fit. Editing inputs,
selecting an example or rerunning the main analysis clears its previous result and R download.
Copula fitting retains the package's 15 x 15 rule for comparison. Before reporting uncertainty,
it checks the likelihood and Hessian at those estimates against 30 x 30 and 60 x 60 rules,
stopping at the first failed check. The absolute negative-log-likelihood difference must be
below 1e-5, scaled Hessian differences below 1e-3, and available SE differences below 0.5%
plus 1e-6. A failed check returns `quadrature.converged: false` and a warning, with null SEs,
Hessian, AIC and BIC. The page labels the retained estimates and log-likelihood as approximate;
the downloaded R comparison script carries the warning too. This is a bounded local accuracy
check, not an adaptive refit or a guarantee of a global optimum. A failed fit needs refitting
with finer quadrature before inference or model comparison. Agreement with the R package's
15-node approximation alone does not establish integration accuracy.

The latent-class panel has separate cross-classified input (`label,y11,y10,y01,y00`);
named count columns may be reordered, but duplicate or missing columns are refused.
Numeric aliases (`11,10,01,00`) are also accepted; an entirely numeric header must
start with `label` or `study` to distinguish it from a headerless data row.

The default latent all-studies mode uses log-sum-exp and doubles Gauss-Legendre quadrature from
200 nodes up to 3,200. Successive fits must agree in negative log-likelihood (absolute
difference below 1e-5), estimates (1e-4 times their magnitude or 1, whichever is larger),
scaled Hessian entries (1e-3), and available SEs (0.5% plus 1e-6). If these checks fail
at the node limit, no fit or SEs are reported. The optional R-compatibility mode retains
30 nodes and underflow-based study dropping; it does not check quadrature convergence.
Neither mode guarantees identification or a global optimum.
All SEs are withheld when the Hessian is nonfinite or fails a positive-definiteness
check after subtracting 1e-6 times its largest diagonal entry from every diagonal.
Boundary checks also withhold all SEs, including for a logit-normal SD below 1e-3
or a beta variance factor within 1e-6 of 0 or 1. Quadrature convergence alone does
not establish identification; the panel warns separately about invalid covariance.

The R fit-comparison tests explicitly pass `{ mode: "r" }`; their 30-node agreement
and reproduced underflow dropping describe compatibility mode, not the default.
Default-mode checks separately test all-studies likelihoods and quadrature refinement.
For the saved R fits, the page's log-likelihood is no lower only in compatibility mode;
this is a fixture comparison, not a guarantee for arbitrary data. Log-likelihoods from the two modes are not directly comparable
when compatibility mode drops studies or uses a materially different quadrature approximation.

For the saved 59-study Pap counts in `validate/latent-class-reference.json`, with
logit-normal random prevalence (`select.random = 1`), the distinction is:

| Fit | Quadrature nodes | Log-likelihood |
| --- | ---: | ---: |
| Default all-studies | 400 | -20939.430758 |
| Saved R compatibility | 30 | -9792.930593 |

The default converges at 400 nodes and retains all 59 studies. Compatibility mode
drops five studies through underflow; its higher objective is not evidence of a
better fit to all studies. These are fixture results, not general performance guarantees.

Eight original latent tests are in `hub/shared/tests/unit/dta-latent-class.test.mjs`.
`dta-latent-quadrature.test.mjs` adds two regressions, including a numerical stress case
made by multiplying the saved Pap counts by ten (not a new clinical dataset).
`dta-panel-inputs.test.mjs` adds offline Chromium regressions for headers, copula
input freshness and quadrature warnings. The browser heading test also requires a successful
fit and result table. `dta-copula-review1184.test.mjs` covers quadrature instability and
equal-length count arrays.

## What R gets wrong or refuses (documented by the tests)

1. **`IAQ` (mada):** glmer warns "Model failed to converge with max|grad| = 0.027" and returns
   standard errors of 0.0026 for both logit sensitivity and logit specificity. The independent R
   code and the page give 0.282 and 0.349. The point estimates agree to 1e-3, so the fit is
   close and it is the covariance matrix glmer falls back on that is wrong. A user who reads
   past the warning gets confidence intervals about 100 times too narrow.
2. **Studies with one group only** (`dat.kearon1998`): glmer stops with "number of observations <
   number of random effects" unless `check.nobs.vs.nRE = "ignore"` is set. The page fits them and
   the downloaded R script sets the option.
3. **Boundary fits** (sparse set, correlation 1; glmer reports a singular fit): its standard errors differ from the Hessian
   of the likelihood by up to 18%; the page agrees with the independent R code.
4. glmer cannot integrate the two random effects more exactly than Laplace; the page offers
   5 x 5, 9 x 9 and 15 x 15 points.

## Not covered

Covariates (bivariate meta-regression), several thresholds per study, comparison of two tests,
likelihood-ratio tests of the variance components.

Series plan: the sibling pages dta-sroc and hsroc are in P03, which is already submitted, so this
page fits no open bundle; it is flagged for a decision (flagship paper or a follow-up DTA paper).

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Diagnostic Test Accuracy
- **Data shape:** standalone (no `ma-studies` bus integration).
- **Purpose:** Exact binomial-normal GLMM for sensitivity and specificity (Chu and Cole; lme4 glmer).

## Reproducibility

- The R script and the saved R results this page is checked against are in `validate/`; the tests that compare the page with them are listed above.
- **Download R script** in the main GLMM analysis fits that model to the current data.
  **Download R comparator** in the copula panel runs the original package without the
  panel's likelihood corrections, as disclosed above and in the script.
- This section was edited by hand: the page has no "Cite as" or "Verify in R" button.

<!-- ALM-AUTO-README-END -->
