# Validation protocol: RoBMA-PSMA publication-bias ensemble (`shared/robma-psma.js`)

Pre-registration. The commit that first adds this file is the registration. Later changes go in
"Amendments" (A1, A2, ...) with the reason and the checks they affect; the text above it is not edited.

## What is validated

The 36-model RoBMA-PSMA ensemble added to `robma/index.html` as an option, with the published default
priors on the Cohen's d scale (Bartos, Maier, Quintana & Wagenmakers 2022, AMPPS 5(3),
doi:10.1177/25152459221109259; Maier, Bartos & Wagenmakers 2023, Psychol Methods 28(1):107-122,
doi:10.1037/met0000405; RoBMA-PSMA specification as printed by the RoBMA tutorial vignette, which states the
3.6.1 defaults on the d scale): mu ~ N(0, 1); tau ~ InvGamma(1, 0.15); six weight functions (two-sided .05;
two-sided .05/.10; one-sided .05; one-sided .025/.05; one-sided .05/.5; one-sided .025/.05/.5) with cumulative
unit-Dirichlet priors on the weights; PET b ~ Cauchy+(0, 1); PEESE g ~ Cauchy+(0, 5); prior probability 1/2 for
effect, 1/2 for heterogeneity, 1/2 for bias split 1/4 over the weight functions and 1/4 over PET/PEESE.

The existing 4-model effect x heterogeneity core (`shared/robma.js`) is NOT changed and stays the page default;
its existing tests are run before and after and their counts reported.

## References (no RoBMA run)

RoBMA itself needs a system JAGS install, which is not available on any node and is not installed. RoBMA is
therefore NOT run and no claim is made about agreement with, or advantage over, RoBMA. References:

- (a) EXACT REFERENCE, `robma/tests/oracle-psma.R` (R 4.6.0, cubature 2.1.4.1 on desktop-iljmsi3): written
  independently of the JS engine. Every model's marginal likelihood is written as the integral of the likelihood
  over the unit cube by the prior-quantile map theta = F^-1(v) (qnorm, the InvGamma(1, b) quantile
  b / -log(v), the half-Cauchy quantile s tan(pi v / 2), the cumulative-Dirichlet weights by u_m = v^(1/(J-m))),
  so no truncation is involved. The cube is split at the posterior mode +/- 8 posterior SDs (found by R's own
  `optim`/`optimHess`) into up to 3^d boxes and each box is integrated by `cubature::hcubature` (relTol 1e-8).
  mu is integrated numerically in every model (the engine integrates it in closed form where it can).
  Per-model posterior means of mu by the same integration.
- (b) `metafor::selmodel(type = "stepfun")` (metafor 5.2.1), ML fits of the six step functions (one-sided:
  `alternative = "greater"`; two-sided: `alternative = "two.sided"`), as a likelihood-correctness check.
- (c) The existing `pet-peese` page's weighted-least-squares `wls()` for the PET / PEESE regressions.

## Corpus

Real (metadat 1.6.0, GPL >= 2; data values embedded in the fixture with source named):
1. `dat.lehmann2018` (yi, vi; SMD; k = 81)
2. `dat.bangertdrowns2004` (yi, vi; SMD; k = 48)
3. `dat.baskerville2012` (smd, se; SMD; k = 23)
4. `dat.raudenbush1985` (yi, vi; SMD; k = 19)
5. `dat.hackshaw1998` (yi = log OR, vi; converted to the d scale by sqrt(3)/pi for effects and SEs; k = 37)

Synthetic (generated in `oracle-psma.R` with `set.seed(20261204)`; values stored in the fixture):
6. S1 no selection: mu = 0.3, tau = 0.1, k = 20, se ~ U(0.08, 0.4)
7. S2 planted one-sided selection: mu = 0, tau = 0.1, k = 30, non-significant (one-sided p > .05) studies kept
   with probability 0.2
8. S3 null and homogeneous, no selection: k = 15
9. S4 planted small-study effect: y = 0.1 + 1.5 se + N(0, se^2), k = 25
10. S5 every study significant (planted empty intervals): k = 12
11. S6 minimal: k = 3

Development set (used for engine tuning; NOT counted in any validation figure): the page's default example
(k = 8) and one synthetic dev case (seed 1). Engine numerical settings (quadrature levels, parameterisation)
may be tuned only on the development set before the corpus run.

## Quantities, tolerances, denominators

Per corpus dataset (11 datasets):
- 36 per-model log marginal likelihoods: |app - ref| <= 0.01.
- 36 posterior model probabilities: |app - ref| <= 0.005.
- 3 inclusion log Bayes factors (effect, heterogeneity, bias): |app - ref| <= 0.02.
- model-averaged mu (all 36 models) and conditional mu (effect-present models): |app - ref| <= 0.005.
=> 77 checks per dataset, 847 Bayesian checks in total.

Error-estimate coverage (reported separately, the basis of a beats-R claim): for each of the 396 models,
whether |app - ref| <= app's reported error estimate + 1e-6.

ML step-function checks, per dataset and weight function (66 fits): if metafor's data have an interval with no
p-value the app must refuse (1 check); otherwise (i) app log-likelihood evaluated at metafor's MLE equals
metafor's logLik within 1e-6, (ii) app MLE logLik >= metafor logLik - 1e-6, (iii) |mu| and |tau2| differences
<= 1e-3, (iv) each weight within 1e-2 relative.
PET/PEESE: fixed-effect intercept and slope from the engine's likelihood maximisation vs `wls()` of the
pet-peese page, |difference| <= 1e-6, 4 checks per dataset (44).

## Failure classes

- app defect: the engine disagrees with a reference that is right.
- R limitation: the reference errors, is non-finite, or returns an estimate where no finite MLE exists.
- specification ambiguity: the published specification admits two readings and the two codes chose different
  ones (each such case named).

## Planted defects (`robma/tests/planted-defects.test.cjs`)

Applied in memory to the engine source; each must make the fixture comparison fail:
1. one-sided p-values computed two-sided (sides flag ignored),
2. selection normalising constant A_i dropped,
3. PEESE prior scale 5 replaced by 1,
4. PET regressor se replaced by se^2,
5. heterogeneity prior scale 0.15 replaced by 0.075,
6. bias prior split 1/24 and 1/8 replaced by equal 1/36 model weights.

## What counts as "beats R"

Only claims with a `robma/tests/beats-r-*.test.cjs`:
- deterministic marginal likelihoods: identical bits on repeat runs, each with an error estimate that covers the
  actual error against the exact reference (coverage counted as above; claimed only if coverage is 100%);
- refusal where a weight is unidentified (an interval with no observed p-value) where `metafor::selmodel` returns
  a number, shown on the corpus cases where that happens.
No claim against RoBMA (not run).

## Amendments

A1 (before the corpus run). The reference's cubature settings are relTol 1e-6 and maxEval 3e6 per box
(registered text: relTol 1e-8). Reason: on the development set the 5-dimensional models took up to 100 s at
k = 8 and the corpus has k up to 81. Effect: only the reference's own accuracy; its per-model cubature
error estimate is recorded in the fixture (`cubRelErr`), and a check whose reference error estimate exceeds
a tenth of the check's tolerance is to be reported as such rather than silently passed or failed.

A2 (before the corpus run). `oracle-psma.R` takes an optional third argument (comma-separated dataset names) so
the corpus can be split over parallel R processes; the parts are merged into one fixture without change to any
value. Effect: none on any check.

A3 (before the corpus run). Engine settings fixed on the development set (no corpus data seen): models with
heterogeneity are integrated by an outer trapezoid rule over the normal score of tau with inner AGHQ; models
without heterogeneity and without an effect use the same outer rule over their first bias coordinate; the
remaining models use AGHQ. Every prior is mapped to a standard normal (theta = F^-1(Phi(z))). Development-set
result: worst per-model |log ML difference| 5.2e-4 (dev-synthetic), every per-model error estimate covering its
actual error. Effect: none on the registered checks.

A4 (after the first corpus run, 4 Dec 2026). First run against the committed fixture: Bayesian 828/847, ML
261/289, error-estimate coverage 371/396. Every Bayesian failure and 25 of the 28 ML failures were in the two
weight functions with a .5 cut-point on lehmann2018 and bangertdrowns2004. Root cause: each dataset has one
study with yi = 0, i.e. a one-sided p-value of exactly .5; the engine put it in (.5, 1] (strict z > threshold)
while metafor, the reference and the page's own interval labels use (lo, hi]. Class: app defect. Fix: z >=
threshold (`intervalIndex`), with a regression test (`robma/tests/psma-engine.test.cjs`). No other code changed.
Second run (after the fix): Bayesian 847/847, ML 286/289 (3 failures: metafor errors "Optimizer (optim) did not
achieve convergence", class R limitation), coverage 387/396. Both runs are reported.

A5 (after the second run). The 9 models whose app error estimate did not cover |app - ref| are recomputed by
the reference at a tighter cubature tolerance (`oracle-psma.R ... recheck`, relTol 1e-9 for the 2-3 dimensional
models, 1e-7 for the 5-dimensional one; maxEval 5e7), because for 7 of them (PET/PEESE) a third, independent
computation (mu integrated numerically by nested trapezoid rules in JS) agreed with the app to 1e-8 and
disagreed with the reference by up to 1.7e-4, beyond the reference's own error estimate (~1e-6). The rechecked
values are stored in `robma/tests/fixtures/oracle-psma-recheck.json`; the original fixture is not edited. Both
coverage figures (against the original and the rechecked reference) are reported; the registered 100% criterion
is judged on the rechecked reference and this is stated as a post-run amendment.

A6 (after A5). The tighter cubature recheck moved the reference onto the app for 5 of the 9 models (lehmann2018 and
bangertdrowns2004 e1h1 PET, hackshaw1998 e1h0 PEESE, S4 e1h0 PET; all within 3e-9 of the app afterwards). For the
other models R's nested `integrate()` over the original parameters (`oracle-psma-nested.R`, fixture
`oracle-psma-nested.json`) was added as a fourth computation: hackshaw1998 e1h0 PET, S6 e1h0 PET, S6 e1h1 PET and
S5 e0h0 one-sided (.025, .05) agree with the app within 2e-9 to 6e-8 and disagree with both cubature runs (class
R limitation: hcubature under-reported its error). hackshaw1998 e1h1 one-sided (.025, .05, .5) (5-dimensional) is
an app miss: the recheck reference (7.2921670, relative error 6e-6) is stable and the app (7.2888059) is off by
3.36e-3 against its own estimate of 3.32e-3. Coverage is therefore 395/396 against the best references (387/396
against the original fixture), and the registered beats-R claim "every error estimate covers its actual error"
is NOT MET and NOT MADE. The engine was not re-tuned on corpus data to change this. Determinism (identical bits on
repeat runs) is kept as an ordinary test, not as a beats-R claim, because RoBMA (the MCMC competitor) was not run.

A7 (correction to A3, recorded after the fact). Between the A3 commit and the first corpus comparison the engine
settings were changed again, on development data only (a synthetic k = 80 case generated in JS with a fixed seed,
no corpus data): models with an effect and no heterogeneity also use the outer trapezoid rule over their first
weight coordinate; inner remainders of up to two dimensions are nested trapezoid rules (AGHQ only for 3-dimensional
inners); outer tolerance 1e-4, truncation at 18 log units below the maximum; a cheaper 1-D Newton mode search; and
one model per call (`psmaStart/psmaStep/psmaFinish`) for the page. The fixture was committed (8c1bd041) before the
first comparison run against it, with these settings in place. A3's description of the settings is therefore
incomplete; the code at 8c1bd041 is the registered engine for the first run.
