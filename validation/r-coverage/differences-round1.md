# R/page differences and formula adjudication

Re-run on **2026-12-29** at commit `c32b31b98fa2e38934f5ce2491cff749c6099b40` in **R 4.6.0**, metafor 5.2-1 (Ubuntu 26.04.1). Page sources match main `e9fe806d96cf62f8b2467d01758d0b089736fc7d`; the execution commit differs only in the workflow. These are recorded comparisons, not a declaration of numerical correctness.

| Generic disposition | Old | Re-run |
|---|---:|---:|
| agree_on_exposed_fields | 253 | 246 |
| page_refused_R_returned | 64 | 72 |
| R_could_not_run_raw | 19 | 24 |
| candidate_defect | 2 | 0 |
| candidate_range_refusal | 4 | 0 |
| documented_stopping_rule | 5 | 5 |
| both_refused | 33 | 33 |
| no_finite_comparable_output | 4 | 4 |
| guarded_internal_difference | 3 | 3 |

The current raw ledger has no candidate-labelled records. The five candidate sections below preserve findings at `d091fe8`; they are historical, with subsequent repairs noted. Round-two old/new changes and all 24 R failures are in [RENEWAL.md](RENEWAL.md). The original raw bundle is unavailable; historical numerical passages refer to that old run, not the new manifest.


Inventory renewal: 175 tracked index pages = 172 historical rows plus assumption-sliders, checked-against-r and review-checker, copied from the new raw inventory. No R execution is credited to these three pages. Historical rank values and new-page rank values belong to different snapshots; the original run selection is retained, not re-ranked.

## Historical first-round narrative at d091fe8

**Five candidate page defects; no fixes made here (D01 has since been repaired on main).** These are grouped by affected page/implementation, not by every differing output field. Raw disagreements caused by R numerics, documented choices, invalid internal calls, and unavailable oracles are separate below.

All numeric values below come from the recorded runs. The generic inputs are `runs/inputs.json` (regenerated, not committed); native count inputs are `runs/rare-events-glmm-inputs.json` (regenerated, not committed). Full raw and adjudicated differences, including nonfinite values and every R failure, are in `runs/all-differences.json` (regenerated, not committed).

## D01 — HTA: dominant-weight DL returns nonfinite estimates

`new MetaAnalysisMethods({method:"DL",autoHKSJ:false}).calculatePooledEffect([{effect:0,se:1e-10},{effect:10,se:1}])` in the actual HTA page.

The page returns tau2=Infinity, mu=NaN, SE=Infinity. The independently evaluated stable formula gives tau2=49.5, mu=4.95, SE=4.99974999375, CI [-4.84932991945, 14.7493299195], p=0.322149923155.

For two studies, DL tau2 = max(0, ((y2−y1)^2−v1−v2)/2). Re-pooling with 1/(vi+tau2) gives the finite values above. `HTA/src/engine/metaMethods.js:239` subtracts sumW2/sumW from sumW and divides by the cancelled denominator. **The page is wrong; the stable base-R formula is right.** Default unscaled R is not accepted as truth when its own diagnostics lose precision. Historical hunt H003 already described this implementation family; this is a reproduction at the audited commit. **Repaired on main since then by #2297**: the page now returns the stable-formula values.

## D02 — nma-inconsistency: dominant-weight generalized DL collapses to FE

Actual parser input (treatment A, treatment B, effect, SE, study):

```csv
B,A,0,1e-10,s0
B,A,10,1,s1
B,A,-3,1.4142135623730951,s2
```

Run `estimateTau2(parse(text), "DL")`, then `fitNMA(parse(text), "A", tau2)`; the browser harness also checks the actual displayed heterogeneity engine.

Page: tau2=0, mu=8.5e-20, SE=1e-10. Stable R/formula: tau2=34.1666666667, mu=2.35971002119, SE=3.42284989493.

For this one-contrast model, C = 2·sum(i<j, wi·wj)/sum(wi), Q = sum(wi·(yi−mu_FE)^2), and tau2 = max(0,(Q−(k−1))/C). The positive-cross-product calculation avoids cancellation. `nma-inconsistency/index.html:403` subtracts large nearly equal traces, then treats the rounded result as zero. **The page is wrong; the stable formula is right.** PM agrees on the pooled fit; default R Q/I2 also suffer cancellation and are separately adjudicated. This is another current reproduction in the historical H003 family.


Repaired on main in #2328, commit `6082537ec`; the 2026-12-29 raw run contains no candidate-labelled record for this page. The numbers above are historical. See [RENEWAL.md](RENEWAL.md) for scope and reproduction limits.

## D03 — forest-plot: valid huge variances abort the full analysis

`AlmForestPooling.analyze([{est:-2e75,se:1e75},{est:0,se:1e75},{est:4e75,se:1e75}], {method:"DL",ci:"classic",pi:"V"})` in the actual forest page. PM/REML and HK variants also record the refusal.

The page throws `Q-profile search could not bracket the confidence bound`, preventing the pool from being returned. In equal variances, Q(tau2)=sum((yi−mean(yi))^2)/(v+tau2), so each variance bound is max(0,sumSquares/qchisq(prob,k−1)−v).

Independent R evaluation gives lower=1.53012695303e+150, upper=3.67646975249e+152. The current bracketing loop stops at 1.60693804426e+60, far below those finite bounds. See `shared/heterogeneity-ci.js:86` and `runs/formula-checks.json` (regenerated, not committed). **The formula/R bound is finite and correct; this is a page numerical-range limitation.** It fails closed, not by publishing a fabricated interval. It is a candidate defect because a secondary interval search blocks an otherwise finite primary analysis; it is not a documented estimator choice.


Repaired on main in #2328, commit `6082537ec`; the 2026-12-29 raw run contains no candidate-labelled record for this page. The numbers above are historical. See [RENEWAL.md](RENEWAL.md) for scope and reproduction limits.

## D04 — multi-outcome-ma: bivariate precision loss under a dominant study

Exact page input is `joint_input` for case `dominant` in `runs/multi-outcome-ma-page.json` (regenerated, not committed). Two studies: outcome vectors `[0,-1e-10]` and `[10,-5]`; within-study covariance diagonals `[1e-20,4e-20]` and `[1,4]`, off-diagonals zero. Call `AlmMultiOutcome.fitBivariate(input)` in the actual page.

For two complete studies, let d=y2−y1 and D=V1+V2. When s=dᵀD⁻¹d>1, the REML optimum is Sigma=(1−1/s)ddᵀ/2. With that Sigma, ordinary GLS supplies the mean and its covariance. This check uses 90-digit Decimal arithmetic, so the dominant weight is not lost.

| Quantity | Page | Default R rma.mv | Independent closed form |
|---|---:|---:|---:|
| mu0 | 4.95293798417 | 4.96145727844 | 4.95294117647 |
| mu1 | -2.47646468901 | -2.5044893575 | -2.47647058829 |
| se0 | 4.99957139613 | 5.02421842935 | 4.99977854181 |
| se1 | 2.49978136414 | 2.53617049979 | 2.49988927085 |
| tau20 | 49.5252672524 | 49.9087155752 | 49.5294117647 |
| tau21 | 12.3812738338 | 12.7173394045 | 12.3823529407 |

**Neither default numerical fit reaches the 1e-6 relative criterion on all fields.** The page is substantially closer than R, but its tau2 and uncertainty still differ from the closed form; record this as a precision candidate, not evidence that R is automatically right. Other identifiable bivariate configurations with formula references agree at the screening tolerance. Ordinary/large-k formula checks use the profile REML objective and analytic score; equal-variance and two-study checks have closed forms. See [runs/joint-formula-checks.py](runs/joint-formula-checks.py) and `runs/joint-comparisons.json` (regenerated, not committed).


Repaired on main in #2328, commit `6082537ec`; the 2026-12-29 raw run contains no candidate-labelled record for this page. The numbers above are historical. See [RENEWAL.md](RENEWAL.md) for scope and reproduction limits.

## D05 — rare-events-glmm: one very large study, two likelihood maxima

The `dominant_binary` / `UM.FS` record is not reproducible. The recorded Windows run gives a log odds ratio of 0.520 (OR 1.68, tau2 0.923); the same page and input in Chromium on Linux gives -0.230 (OR 0.79, tau2 0.259). R could not fit it, so the table below lists it only as unavailable.

With one large study the likelihood can have two maxima. A realistic input, events / patients per arm `2000/20000 v 5000/20000`, `4/30 v 3/30`, `8/40 v 6/40`:

| Fit | log OR | SE | tau2 | Deviance |
|---|---:|---:|---:|---:|
| Page UM.FS | -0.4303 | 0.5059 | 0.3620 | 10.025 |
| R rma.glmm UM.FS | -0.4303 | 0.5059 | 0.3620 | |
| Same model with tau2 = 0 (independent calculation) | -1.0936 | | 0 | 8.968 |
| Page UM.RS | -0.4237 | 0.4333 | 0.3590 | |
| R rma.glmm UM.RS | -1.0936 | 0.0286 | 0 | |

A lower deviance is a higher likelihood, so page and R both stop at the lesser maximum for UM.FS. For UM.RS the page and R choose different maxima. **Candidate defect:** the page should compare its fit with tau2 = 0 and say when two maxima exist.


Repaired on main in #2328, commit `6082537ec`; the 2026-12-29 raw run contains no candidate-labelled record for this page. The numbers above are historical. See [RENEWAL.md](RENEWAL.md) for scope and reproduction limits.

## Differences resolved without a page defect

- **Extreme-weight Q and I2:** raw/scaled metafor projection arithmetic disagrees with direct positive weighted sums. The page Q/I2 for PM/REML is supported by the stable formula. The DL implementation defects above are separate.
- **Exact conditional GLMM zero cell:** page SE=0.863093870704 from the integrated-likelihood information; default metafor SE differs. Differentiating the conditional hypergeometric likelihood under the Gaussian integral reproduces the page result. [formula-checks.R](runs/formula-checks.R) evaluates the score and full observed information at both parameter vectors. The page is right for this fixture.
- **REML zero boundary:** for the generic zero-cell OR input, the restricted-likelihood score at tau2=0 is negative. The page returns exact zero; R returns a tiny positive stopping-tolerance value. For identical multivariate studies, the whitened sample covariance formula likewise supports a zero between-study covariance.
- **Constant moderator response:** the slope is mathematically zero; R returns a floating-point residue. No page defect.
- **Bivariate ordinary/two/tiny/huge/large/missing cases:** default R optimizer tolerances produce raw relative disagreements; the independently evaluated REML formulas support the page at 1e-6. The dominant case is the exception recorded as D04.
- **Publication-bias stopping rules:** trim-and-fill and Thompson-Sharp deliberately retain metafor-style absolute tau2 stopping at 1e-5, with a separate standardized refit and explanatory note. Fresh unit-check outputs are saved. Independent REML score roots show the small residual errors for ordinary, k=1000 and zero-cell inputs; the mathematical optimum is preferred for precision, but the documented default is not counted as a new defect. Default R matches the page on the explicitly rerun ordinary/zero-cell trim-and-fill cases. See runs/pubbias-formula-checks.json and pubbias-default-and-augmented.json.
- **Publication-bias dominant two-study Begg helper:** direct variance subtraction loses a rank and returns NaN. Stable variances vi squared divided by (v1+v2) give two concordant standardized ranks, tau=1 and exact p=1. The actual main UI refuses fewer than five studies and exposes no result; this is recorded as a guarded internal limitation, not a demonstrated UI defect.
- **Forest prediction interval:** pi=V uses the classic model SE even when the mean CI uses HK. Comparing it to a prediction interval built with HK SE creates a convention mismatch. The matched formula agrees.
- **HTA/NMA I2:** these views display the Q-based diagnostic; metafor random-effects I2 is generally tau2-based. The forest harness explicitly compares its separately exposed tau2-based I2. These definitions must not be compared interchangeably.
- **Prediction df:** tested shared engines use t(k−1), not default normal prediction intervals. The R reference explicitly records the matched t interval. No silent default substitution. The unfloored HK option was matched; no blanket HKSJ-floor claim is inferred from other panels.
- **One-study and missing-input policies:** some engines reject where R omits rows or constrains variances; these refusals are preserved, not counted as numerical failures. NMA inconsistency requires at least three contrasts; NMA regression requires a varying, identifiable moderator. Rare-events all-zero/all-one inputs leave no informative conditional studies.
- **Guarded internal helpers:** living-RoB `_poolSnapshot` propagates missing numeric values, but its actual CSV UI refuses those inputs and publishes no result. `fitBivariate` returns an arbitrary covariance for an unidentifiable one-study direct call, but the actual multi-outcome UI refuses it; R fixes tau2=0 with an explicit warning. These are internal-contract limitations, not demonstrated wrong UI results. Both UI refusals are recorded.

## R could not run / oracle limitations

Raw R nonconvergence, singular systems and boundary refusals are preserved per configuration. For huge-unit REML, scaling units supplies an additional reference and is labelled as such. For CM.EL, several default ML fits fail even when the page returns a finite fit. The k>=1000 exact conditional GLMM was attempted and exceeded the per-case deadline; its spawned R child was stopped specifically, without global process cleanup. No R result is invented for it. The publication-bias batch was interrupted after a slow large-k step; its completed trim-and-fill JSON had already been written and was retained. Remaining configurations were completed in bounded subprocesses. The two-study/constant-moderator network regressions are sometimes unidentifiable; both refusals are retained.

## Every recorded disagreement / refusal

One row per differing configuration; full per-field page/R/error/relative-tolerance values are in runs/all-differences.json. A raw mismatch resolved by a formula remains in this ledger. Successful comparisons with no mismatch are in runs/comparisons.json and runs/joint-comparisons.json.

| Page | Case / method | Raw differing fields | Remaining formula differences | Disposition / evidence |
|---|---|---|---|---|
| analyse-my-data | one / DL | none / unavailable | none | page_refused_R_returned;  Need at least 2 usable studies; got 1. |
| analyse-my-data | one / DL HK | none / unavailable | none | page_refused_R_returned;  Need at least 2 usable studies; got 1. |
| analyse-my-data | one / PM | none / unavailable | none | page_refused_R_returned;  Need at least 2 usable studies; got 1. |
| analyse-my-data | one / REML | none / unavailable | none | page_refused_R_returned;  Need at least 2 usable studies; got 1. |
| analyse-my-data | tiny / PM | se, lo, hi, tau2, I2, piLo, piHi | none | agree_on_exposed_fields;   |
| analyse-my-data | huge10 / REML | none / unavailable | none | R_could_not_run_raw;  Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. |
| analyse-my-data | dominant / DL | mu, se, lo, hi, tau2, I2, Q | none | agree_on_exposed_fields; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| analyse-my-data | dominant / DL HK | mu, se, lo, hi, tau2, I2, Q | none | agree_on_exposed_fields; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| analyse-my-data | dominant / PM | I2, Q | none | agree_on_exposed_fields; Raw/scaled metafor Q and I2 lose precision at extreme weight ratios; k=2 formulas adjudicate.; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| analyse-my-data | dominant / REML | I2, Q | none | agree_on_exposed_fields; Raw/scaled metafor Q and I2 lose precision at extreme weight ratios; k=2 formulas adjudicate.; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| analyse-my-data | zero_cell / REML | tau2, I2 | none | agree_on_exposed_fields; Restricted-likelihood score at zero is negative (formula-checks.json); page zero is correct, R tiny positive tau2 is stopping tolerance.  |
| HTA | ordinary / PM | I2 | none | agree_on_exposed_fields;   |
| HTA | ordinary / REML | I2 | none | agree_on_exposed_fields;   |
| HTA | tiny / PM | se, lo, hi, p, tau2, I2, piLo, piHi | none | agree_on_exposed_fields;   |
| HTA | huge10 / REML | none / unavailable | none | R_could_not_run_raw;  Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. |
| HTA | large1000 / PM | I2 | none | agree_on_exposed_fields;   |
| HTA | large1000 / REML | I2 | none | agree_on_exposed_fields;   |
| HTA | missing_effect / DL | none / unavailable | none | page_refused_R_returned;  Study 2: effect must be a valid number |
| HTA | missing_effect / PM | none / unavailable | none | page_refused_R_returned;  Study 2: effect must be a valid number |
| HTA | missing_effect / REML | none / unavailable | none | page_refused_R_returned;  Study 2: effect must be a valid number |
| HTA | missing_variance / DL | none / unavailable | none | page_refused_R_returned;  Study 2: se must be a positive number |
| HTA | missing_variance / PM | none / unavailable | none | page_refused_R_returned;  Study 2: se must be a positive number |
| HTA | missing_variance / REML | none / unavailable | none | page_refused_R_returned;  Study 2: se must be a positive number |
| HTA | dominant / DL | mu, se, lo, hi, p, tau2, I2, Q, p_Q | mu, se, lo, hi, p, tau2 | candidate_defect; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| HTA | dominant / PM | I2, Q, p_Q | none | agree_on_exposed_fields; Raw/scaled metafor Q and I2 lose precision at extreme weight ratios; k=2 formulas adjudicate.; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| HTA | dominant / REML | I2, Q, p_Q | none | agree_on_exposed_fields; Raw/scaled metafor Q and I2 lose precision at extreme weight ratios; k=2 formulas adjudicate.; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| review-dashboard | one / DL | none / unavailable | none | page_refused_R_returned;  no estimate (fewer than two usable studies) |
| review-dashboard | one / DL HK | none / unavailable | none | page_refused_R_returned;  no estimate (fewer than two usable studies) |
| review-dashboard | one / PM | none / unavailable | none | page_refused_R_returned;  no estimate (fewer than two usable studies) |
| review-dashboard | one / REML | none / unavailable | none | page_refused_R_returned;  no estimate (fewer than two usable studies) |
| review-dashboard | tiny / PM | se, lo, hi, tau2, I2, piLo, piHi | none | agree_on_exposed_fields;   |
| review-dashboard | huge10 / REML | none / unavailable | none | R_could_not_run_raw;  Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. |
| review-dashboard | dominant / DL | mu, se, lo, hi, tau2, I2, Q | none | agree_on_exposed_fields; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| review-dashboard | dominant / DL HK | mu, se, lo, hi, tau2, I2, Q | none | agree_on_exposed_fields; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| review-dashboard | dominant / PM | I2, Q | none | agree_on_exposed_fields; Raw/scaled metafor Q and I2 lose precision at extreme weight ratios; k=2 formulas adjudicate.; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| review-dashboard | dominant / REML | I2, Q | none | agree_on_exposed_fields; Raw/scaled metafor Q and I2 lose precision at extreme weight ratios; k=2 formulas adjudicate.; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| review-dashboard | zero_cell / REML | tau2, I2 | none | agree_on_exposed_fields; Restricted-likelihood score at zero is negative (formula-checks.json); page zero is correct, R tiny positive tau2 is stopping tolerance.  |
| forest-plot | ordinary / DL HK | piLo, piHi | none | agree_on_exposed_fields; Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention).  |
| forest-plot | one / DL | none / unavailable | none | page_refused_R_returned;  Random-effects pooling needs at least 2 valid studies. |
| forest-plot | one / DL HK | none / unavailable | none | page_refused_R_returned; Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention). Random-effects pooling needs at least 2 valid studies. |
| forest-plot | one / PM | none / unavailable | none | page_refused_R_returned;  Random-effects pooling needs at least 2 valid studies. |
| forest-plot | one / REML | none / unavailable | none | page_refused_R_returned;  Random-effects pooling needs at least 2 valid studies. |
| forest-plot | tiny / PM | se, lo, hi, p, tau2, I2, piLo, piHi | none | agree_on_exposed_fields;   |
| forest-plot | huge10 / REML | none / unavailable | none | R_could_not_run_raw;  Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. |
| forest-plot | huge150 / DL | none / unavailable | none | candidate_range_refusal; Finite equal-variance Q-profile bounds exceed the hard-coded bracket range; see formula-checks.json and D03. Q-profile search could not bracket the confidence bound |
| forest-plot | huge150 / DL HK | none / unavailable | none | candidate_range_refusal; Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention).; Finite equal-variance Q-profile bounds exceed the hard-coded bracket range; see formula-checks.json and D03. Q-profile search could not bracket the confidence bound |
| forest-plot | huge150 / PM | none / unavailable | none | candidate_range_refusal; Finite equal-variance Q-profile bounds exceed the hard-coded bracket range; see formula-checks.json and D03. Q-profile search could not bracket the confidence bound |
| forest-plot | huge150 / REML | none / unavailable | none | candidate_range_refusal; Finite equal-variance Q-profile bounds exceed the hard-coded bracket range; see formula-checks.json and D03. Q-profile search could not bracket the confidence bound |
| forest-plot | identical / DL HK | piLo, piHi | none | agree_on_exposed_fields; Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention).  |
| forest-plot | large1000 / DL HK | piLo, piHi | none | agree_on_exposed_fields; Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention).  |
| forest-plot | missing_effect / DL | none / unavailable | none | page_refused_R_returned;  Row 2: an estimate and a positive SE are required. |
| forest-plot | missing_effect / DL HK | none / unavailable | none | page_refused_R_returned; Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention). Row 2: an estimate and a positive SE are required. |
| forest-plot | missing_effect / PM | none / unavailable | none | page_refused_R_returned;  Row 2: an estimate and a positive SE are required. |
| forest-plot | missing_effect / REML | none / unavailable | none | page_refused_R_returned;  Row 2: an estimate and a positive SE are required. |
| forest-plot | missing_variance / DL | none / unavailable | none | page_refused_R_returned;  Row 2: an estimate and a positive SE are required. |
| forest-plot | missing_variance / DL HK | none / unavailable | none | page_refused_R_returned; Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention). Row 2: an estimate and a positive SE are required. |
| forest-plot | missing_variance / PM | none / unavailable | none | page_refused_R_returned;  Row 2: an estimate and a positive SE are required. |
| forest-plot | missing_variance / REML | none / unavailable | none | page_refused_R_returned;  Row 2: an estimate and a positive SE are required. |
| forest-plot | dominant / DL | mu, se, lo, hi, p, tau2, I2, Q, p_Q, piLo, piHi | none | agree_on_exposed_fields; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| forest-plot | dominant / DL HK | mu, se, lo, hi, p, tau2, I2, Q, p_Q, piLo, piHi | none | agree_on_exposed_fields; Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention).; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| forest-plot | dominant / PM | I2, Q, p_Q | none | agree_on_exposed_fields; Raw/scaled metafor Q and I2 lose precision at extreme weight ratios; k=2 formulas adjudicate.; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| forest-plot | dominant / REML | I2, Q, p_Q | none | agree_on_exposed_fields; Raw/scaled metafor Q and I2 lose precision at extreme weight ratios; k=2 formulas adjudicate.; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| pubbias-tests | ordinary / trimfill | tau2 | tau2 | documented_stopping_rule; Independent formula in pubbias-formula-checks.json; REML stopping tolerance is documented at index.html:950-954 and 1144-1159. Page unit-check output and note are recorded.; Page deliberately retains metafor default absolute tau2 change threshold 1e-5. The mathematical optimum is the formula reference; neither default stopping result is asserted exact at 1e-6. This is a documented numerical convention, not a new page defect.  |
| pubbias-tests | ordinary / thompson | none / unavailable | tau2, p, stat, slope, mu | documented_stopping_rule; Independent formula in pubbias-formula-checks.json; REML stopping tolerance is documented at index.html:950-954 and 1144-1159. Page unit-check output and note are recorded.; Page deliberately retains metafor default absolute tau2 change threshold 1e-5. The mathematical optimum is the formula reference; neither default stopping result is asserted exact at 1e-6. This is a documented numerical convention, not a new page defect.  |
| pubbias-tests | one / egger | none / unavailable | none | both_refused;  Singular regression design. |
| pubbias-tests | one / begg | none / unavailable | none | R_could_not_run_raw;  not enough finite observations |
| pubbias-tests | one / trimfill | none / unavailable | none | R_could_not_run_raw;  Stopped because k = 1. |
| pubbias-tests | one / thompson | none / unavailable | none | both_refused;  Thompson-Sharp needs at least 3 studies. |
| pubbias-tests | two / trimfill | none / unavailable | none | R_could_not_run_raw;  Number of parameters to be estimated is larger than the number of observations. |
| pubbias-tests | two / thompson | none / unavailable | none | both_refused;  Thompson-Sharp needs at least 3 studies. |
| pubbias-tests | tiny / egger | none / unavailable | none | both_refused;  Singular regression design. |
| pubbias-tests | tiny / begg | none / unavailable | none | no_finite_comparable_output;   |
| pubbias-tests | tiny / trimfill | none / unavailable | none | both_refused;  Constant precision: side regression is singular. |
| pubbias-tests | tiny / thompson | none / unavailable | none | both_refused;  Singular regression design. |
| pubbias-tests | huge10 / egger | none / unavailable | none | both_refused;  Singular regression design. |
| pubbias-tests | huge10 / begg | none / unavailable | none | no_finite_comparable_output;   |
| pubbias-tests | huge10 / trimfill | none / unavailable | none | both_refused;  Constant precision: side regression is singular. |
| pubbias-tests | huge10 / thompson | none / unavailable | none | both_refused;  Singular regression design. |
| pubbias-tests | huge150 / egger | none / unavailable | none | both_refused;  Singular regression design. |
| pubbias-tests | huge150 / begg | none / unavailable | none | no_finite_comparable_output;   |
| pubbias-tests | huge150 / trimfill | none / unavailable | none | both_refused;  Fisher scoring algorithm did not converge. |
| pubbias-tests | huge150 / thompson | none / unavailable | none | both_refused;  Fisher scoring algorithm did not converge. |
| pubbias-tests | identical / egger | none / unavailable | none | both_refused;  Singular regression design. |
| pubbias-tests | identical / begg | none / unavailable | none | no_finite_comparable_output;   |
| pubbias-tests | identical / trimfill | none / unavailable | none | both_refused;  Constant precision: side regression is singular. |
| pubbias-tests | identical / thompson | none / unavailable | none | both_refused;  Singular regression design. |
| pubbias-tests | large1000 / trimfill | se, tau2 | se, tau2 | documented_stopping_rule; Independent formula in pubbias-formula-checks.json; REML stopping tolerance is documented at index.html:950-954 and 1144-1159. Page unit-check output and note are recorded.; Page deliberately retains metafor default absolute tau2 change threshold 1e-5. The mathematical optimum is the formula reference; neither default stopping result is asserted exact at 1e-6. This is a documented numerical convention, not a new page defect.  |
| pubbias-tests | large1000 / thompson | none / unavailable | tau2 | documented_stopping_rule; Independent formula in pubbias-formula-checks.json; REML stopping tolerance is documented at index.html:950-954 and 1144-1159. Page unit-check output and note are recorded.; Page deliberately retains metafor default absolute tau2 change threshold 1e-5. The mathematical optimum is the formula reference; neither default stopping result is asserted exact at 1e-6. This is a documented numerical convention, not a new page defect.  |
| pubbias-tests | missing_effect / egger | none / unavailable | none | page_refused_R_returned;  Input not used. 1 line could not be read; fix it and run again. line 2: "" is not a number. |
| pubbias-tests | missing_effect / begg | none / unavailable | none | page_refused_R_returned;  Input not used. 1 line could not be read; fix it and run again. line 2: "" is not a number. |
| pubbias-tests | missing_effect / trimfill | none / unavailable | none | both_refused;  Input not used. 1 line could not be read; fix it and run again. line 2: "" is not a number. |
| pubbias-tests | missing_effect / thompson | none / unavailable | none | both_refused;  Input not used. 1 line could not be read; fix it and run again. line 2: "" is not a number. |
| pubbias-tests | missing_variance / egger | none / unavailable | none | page_refused_R_returned;  Input not used. 1 line could not be read; fix it and run again. line 2: "" is not a number. |
| pubbias-tests | missing_variance / begg | none / unavailable | none | page_refused_R_returned;  Input not used. 1 line could not be read; fix it and run again. line 2: "" is not a number. |
| pubbias-tests | missing_variance / trimfill | none / unavailable | none | both_refused;  Input not used. 1 line could not be read; fix it and run again. line 2: "" is not a number. |
| pubbias-tests | missing_variance / thompson | none / unavailable | none | both_refused;  Input not used. 1 line could not be read; fix it and run again. line 2: "" is not a number. |
| pubbias-tests | dominant / begg | p, tau | p, tau | guarded_internal_difference; Independent formula in pubbias-formula-checks.json; REML stopping tolerance is documented at index.html:950-954 and 1144-1159. Page unit-check output and note are recorded.; Stable standardized-effect variances give Kendall tau=1, p=1; internal subtraction loses the first rank. Actual main UI refuses k<5 and exposes no result, verified in ui_guard.  |
| pubbias-tests | dominant / trimfill | none / unavailable | none | R_could_not_run_raw;  Number of parameters to be estimated is larger than the number of observations. |
| pubbias-tests | dominant / thompson | none / unavailable | none | both_refused;  Thompson-Sharp needs at least 3 studies. |
| pubbias-tests | zero_cell / trimfill | mu, se, tau2 | mu, se, tau2 | documented_stopping_rule; Independent formula in pubbias-formula-checks.json; REML stopping tolerance is documented at index.html:950-954 and 1144-1159. Page unit-check output and note are recorded.; Page deliberately retains metafor default absolute tau2 change threshold 1e-5. The mathematical optimum is the formula reference; neither default stopping result is asserted exact at 1e-6. This is a documented numerical convention, not a new page defect.  |
| pubbias-tests | all_zero / egger | none / unavailable | none | both_refused;  Singular regression design. |
| pubbias-tests | all_zero / begg | none / unavailable | none | R_could_not_run_raw;  not enough finite observations |
| pubbias-tests | all_zero / trimfill | none / unavailable | none | both_refused;  REML needs observations. |
| pubbias-tests | all_zero / thompson | none / unavailable | none | both_refused;  Thompson-Sharp needs at least 3 studies. |
| pubbias-tests | all_one / egger | none / unavailable | none | both_refused;  Singular regression design. |
| pubbias-tests | all_one / begg | none / unavailable | none | R_could_not_run_raw;  not enough finite observations |
| pubbias-tests | all_one / trimfill | none / unavailable | none | both_refused;  REML needs observations. |
| pubbias-tests | all_one / thompson | none / unavailable | none | both_refused;  Thompson-Sharp needs at least 3 studies. |
| nma-meta-reg | one / FE | none / unavailable | none | page_refused_R_returned;  Invalid reference treatment for interaction. Insufficient variation in observed covariate values for reference treatment. |
| nma-meta-reg | one / REML | none / unavailable | none | page_refused_R_returned;  Invalid reference treatment for interaction. Insufficient variation in observed covariate values for reference treatment. |
| nma-meta-reg | two / REML | none / unavailable | none | R_could_not_run_raw;  Number of parameters to be estimated is larger than the number of observations. |
| nma-meta-reg | identical / FE | slope | none | agree_on_exposed_fields; Constant outcomes imply exactly zero slope; R 4.44e-17 is roundoff.  |
| nma-meta-reg | identical / REML | slope | none | agree_on_exposed_fields; Constant outcomes imply exactly zero slope; R 4.44e-17 is roundoff.  |
| nma-meta-reg | missing_effect / FE | none / unavailable | none | page_refused_R_returned;  Invalid reference treatment for interaction. Insufficient variation in observed covariate values for reference treatment. |
| nma-meta-reg | missing_effect / REML | none / unavailable | none | page_refused_R_returned;  Invalid reference treatment for interaction. Insufficient variation in observed covariate values for reference treatment. |
| nma-meta-reg | missing_variance / FE | none / unavailable | none | page_refused_R_returned;  Invalid reference treatment for interaction. Insufficient variation in observed covariate values for reference treatment. |
| nma-meta-reg | missing_variance / REML | none / unavailable | none | page_refused_R_returned;  Invalid reference treatment for interaction. Insufficient variation in observed covariate values for reference treatment. |
| nma-meta-reg | dominant / FE | none / unavailable | none | both_refused;  numerically unstable GLS covariance |
| nma-meta-reg | dominant / REML | none / unavailable | none | both_refused;  numerically unstable GLS covariance |
| nma-meta-reg | dominant_three / FE | none / unavailable | none | both_refused;  numerically unstable GLS covariance |
| nma-meta-reg | dominant_three / REML | none / unavailable | none | both_refused;  numerically unstable GLS covariance |
| rare-events-glmm | ordinary_binary / CM.EL | none / unavailable | none | R_could_not_run_raw;  Cannot fit ML model. Optimizer (nlminb) did not achieve convergence (convergence = 1). |
| rare-events-glmm | zero_cell / CM.EL | se, lo, hi | none | agree_on_exposed_fields; Independent integrated likelihood information matches page SE; default R Hessian differs.  |
| rare-events-glmm | all_zero / CM.EL | none / unavailable | none | both_refused;  Need at least 2 studies after removing studies with no events (or only events) in both arms; found 0. Removed (no events, or only events, in both arms): s0, s1, s2. |
| rare-events-glmm | all_one / CM.EL | none / unavailable | none | both_refused;  Need at least 2 studies after removing studies with no events (or only events) in both arms; found 0. Removed (no events, or only events, in both arms): s0, s1, s2. |
| rare-events-glmm | one_binary / CM.EL | none / unavailable | none | both_refused;  Need at least 2 studies after removing studies with no events (or only events) in both arms; found 1. |
| rare-events-glmm | two_binary / CM.EL | none / unavailable | none | R_could_not_run_raw;  Cannot fit ML model (set 'verbose=TRUE' to obtain further details). |
| rare-events-glmm | identical_binary / CM.EL | none / unavailable | none | R_could_not_run_raw;  Cannot fit ML model (set 'verbose=TRUE' to obtain further details). |
| rare-events-glmm | large1000_binary / CM.EL | none / unavailable | none | R_could_not_run_raw;  R execution exceeded the per-case deadline |
| rare-events-glmm | missing_binary / CM.EL | none / unavailable | none | R_could_not_run_raw;  Cannot fit ML model (set 'verbose=TRUE' to obtain further details). |
| rare-events-glmm | tiny_binary / UM.FS | none / unavailable | none | R_could_not_run_raw;  Cannot fit ML model (set 'verbose=TRUE' to obtain further details). |
| rare-events-glmm | dominant_binary / UM.FS | none / unavailable | none | R_could_not_run_raw;  Cannot fit ML model (set 'verbose=TRUE' to obtain further details). |
| multi-outcome-ma | one / REML | none / unavailable | none | page_refused_R_returned;  no univariate pool (fewer than two usable observations) |
| multi-outcome-ma | huge10 / REML | none / unavailable | none | R_could_not_run_raw;  Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. |
| multi-outcome-ma | missing_variance / REML | none / unavailable | none | page_refused_R_returned;  REML needs finite effects and strictly positive finite variances |
| nma-inconsistency | ordinary / PM | I2 | none | agree_on_exposed_fields;   |
| nma-inconsistency | one / DL | none / unavailable | none | page_refused_R_returned;  At least 3 valid contrasts are required. |
| nma-inconsistency | one / PM | none / unavailable | none | page_refused_R_returned;  At least 3 valid contrasts are required. |
| nma-inconsistency | one / FE | none / unavailable | none | page_refused_R_returned;  At least 3 valid contrasts are required. |
| nma-inconsistency | two / DL | none / unavailable | none | page_refused_R_returned;  At least 3 valid contrasts are required. |
| nma-inconsistency | two / PM | none / unavailable | none | page_refused_R_returned;  At least 3 valid contrasts are required. |
| nma-inconsistency | two / FE | none / unavailable | none | page_refused_R_returned;  At least 3 valid contrasts are required. |
| nma-inconsistency | tiny / PM | se, tau2, I2 | none | agree_on_exposed_fields;   |
| nma-inconsistency | large1000 / PM | I2 | none | agree_on_exposed_fields;   |
| nma-inconsistency | missing_effect / DL | none / unavailable | none | page_refused_R_returned;  At least 3 valid contrasts are required. |
| nma-inconsistency | missing_effect / PM | none / unavailable | none | page_refused_R_returned;  At least 3 valid contrasts are required. |
| nma-inconsistency | missing_effect / FE | none / unavailable | none | page_refused_R_returned;  At least 3 valid contrasts are required. |
| nma-inconsistency | missing_variance / DL | none / unavailable | none | page_refused_R_returned;  At least 3 valid contrasts are required. |
| nma-inconsistency | missing_variance / PM | none / unavailable | none | page_refused_R_returned;  At least 3 valid contrasts are required. |
| nma-inconsistency | missing_variance / FE | none / unavailable | none | page_refused_R_returned;  At least 3 valid contrasts are required. |
| nma-inconsistency | dominant / DL | none / unavailable | none | page_refused_R_returned; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here. At least 3 valid contrasts are required. |
| nma-inconsistency | dominant / PM | none / unavailable | none | page_refused_R_returned; Raw/scaled metafor Q and I2 lose precision at extreme weight ratios; k=2 formulas adjudicate.; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here. At least 3 valid contrasts are required. |
| nma-inconsistency | dominant / FE | none / unavailable | none | page_refused_R_returned; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here. At least 3 valid contrasts are required. |
| nma-inconsistency | dominant_three / DL | mu, se, tau2, Q, p_Q, I2 | mu, se, tau2 | candidate_defect; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| nma-inconsistency | dominant_three / PM | Q, p_Q, I2 | none | agree_on_exposed_fields; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| nma-inconsistency | dominant_three / FE | Q, p_Q, I2 | none | agree_on_exposed_fields; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| nma-inconsistency | missing_four / PM | I2 | none | agree_on_exposed_fields;   |
| cumulative-subgroup | ordinary / DL HK | piLo, piHi | none | agree_on_exposed_fields; Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention).  |
| cumulative-subgroup | one / DL | none / unavailable | none | page_refused_R_returned;  A cumulative meta-analysis needs at least 2 studies. |
| cumulative-subgroup | one / DL HK | none / unavailable | none | page_refused_R_returned; Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention). A cumulative meta-analysis needs at least 2 studies. |
| cumulative-subgroup | one / PM | none / unavailable | none | page_refused_R_returned;  A cumulative meta-analysis needs at least 2 studies. |
| cumulative-subgroup | tiny / PM | se, lo, hi, p, tau2, I2, piLo, piHi | none | agree_on_exposed_fields;   |
| cumulative-subgroup | identical / DL HK | piLo, piHi | none | agree_on_exposed_fields; Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention).  |
| cumulative-subgroup | large1000 / DL HK | piLo, piHi | none | agree_on_exposed_fields; Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention).  |
| cumulative-subgroup | missing_effect / DL | none / unavailable | none | page_refused_R_returned;  Row 2: the estimate and a positive variance are required. |
| cumulative-subgroup | missing_effect / DL HK | none / unavailable | none | page_refused_R_returned; Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention). Row 2: the estimate and a positive variance are required. |
| cumulative-subgroup | missing_effect / PM | none / unavailable | none | page_refused_R_returned;  Row 2: the estimate and a positive variance are required. |
| cumulative-subgroup | missing_variance / DL | none / unavailable | none | page_refused_R_returned;  Row 2: the estimate and a positive variance are required. |
| cumulative-subgroup | missing_variance / DL HK | none / unavailable | none | page_refused_R_returned; Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention). Row 2: the estimate and a positive variance are required. |
| cumulative-subgroup | missing_variance / PM | none / unavailable | none | page_refused_R_returned;  Row 2: the estimate and a positive variance are required. |
| cumulative-subgroup | dominant / DL | mu, se, lo, hi, p, tau2, I2, Q, p_Q, piLo, piHi | none | agree_on_exposed_fields; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| cumulative-subgroup | dominant / DL HK | mu, se, lo, hi, p, tau2, I2, Q, p_Q, piLo, piHi | none | agree_on_exposed_fields; Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention).; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| cumulative-subgroup | dominant / PM | I2, Q, p_Q | none | agree_on_exposed_fields; Raw/scaled metafor Q and I2 lose precision at extreme weight ratios; k=2 formulas adjudicate.; Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.  |
| living-rob-pool | one / PM | none / unavailable | none | page_refused_R_returned;  fewer than 2 studies available at this snapshot |
| living-rob-pool | tiny / PM | se, lo, hi, tau2, piLo, piHi | none | agree_on_exposed_fields;   |
| living-rob-pool | missing_effect / PM | mu, se, lo, hi, tau2, piLo, piHi | mu, se, lo, hi, tau2, piLo, piHi | guarded_internal_difference; Internal helper accepts invalid numeric rows; actual CSV UI refuses missing values and publishes no result. UI record retained in page-output JSON.  |
| living-rob-pool | missing_variance / PM | mu, se, lo, hi, tau2, piLo, piHi | mu, se, lo, hi, tau2, piLo, piHi | guarded_internal_difference; Internal helper accepts invalid numeric rows; actual CSV UI refuses missing values and publishes no result. UI record retained in page-output JSON.  |
| personalised-te | one / PM | none / unavailable | none | page_refused_R_returned;  need ≥ 2 valid rows |
| personalised-te | tiny / PM | se, lo, hi, tau2 | none | agree_on_exposed_fields;   |
| multi-outcome-ma | ordinary / fitBivariate | lo0, tau20, tau21 | none | page supported by independent formula;   |
| multi-outcome-ma | one / fitBivariate | se0, se1, lo0, lo1, hi0, hi1, tau20, tau21 | none | guarded nonidentifiable internal call;   |
| multi-outcome-ma | two / fitBivariate | mu0, se0, se1, lo0, lo1, hi0, hi1, tau20, tau21 | none | page supported by independent formula;   |
| multi-outcome-ma | tiny / fitBivariate | lo0, tau20, tau21 | none | page supported by independent formula;   |
| multi-outcome-ma | huge10 / fitBivariate | lo0, tau20, tau21 | none | page supported by independent formula;   |
| multi-outcome-ma | huge150 / fitBivariate | lo0, tau20, tau21 | none | page supported by independent formula;   |
| multi-outcome-ma | identical / fitBivariate | tau20, tau21 | none | page supported by independent formula;   |
| multi-outcome-ma | large1000 / fitBivariate | se0, lo0, hi0, tau20, tau21 | none | page supported by independent formula;   |
| multi-outcome-ma | missing_effect / fitBivariate | mu1, se0, se1, lo0, hi0, hi1, tau20, tau21 | none | page supported by independent formula;   |
| multi-outcome-ma | missing_variance / fitBivariate | none / unavailable | none | joint not run / refused before joint call;  Page did not produce a joint input |
| multi-outcome-ma | dominant / fitBivariate | mu0, mu1, se0, se1, lo0, lo1, hi0, hi1, tau20, tau21 | mu1, se0, se1, lo0, lo1, hi0, hi1, tau20, tau21 | candidate precision defect;   |

Reproduce any page case with the complete offline [page runner](runs/page-runner.cjs); its input and method loops are explicit. The R scripts, versions, warnings, recorded inputs and outputs are all under runs/. Browser engines are never replaced with formula implementations: the independent formulas are used only after execution to adjudicate differences.
