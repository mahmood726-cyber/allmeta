# R/page differences and formula adjudication

**Five candidate page defects; no fixes made here (D01 has since been repaired on main).** These are grouped by affected page/implementation, not by every differing output field. Raw disagreements caused by R numerics, documented choices, invalid internal calls, and unavailable oracles are separate below.

All numeric values below come from the recorded runs. The generic inputs are `runs/inputs.json` (regenerated, not committed); native count inputs are `runs/rare-events-glmm-inputs.json` (regenerated, not committed). Full raw and adjudicated differences, including nonfinite values and every R failure, are in `runs/all-differences.json` (regenerated, not committed).

## Round 2 — deterministic synthetic boundary checks

Focused follow-up (29 Dec 2026): `node --test hub/shared/tests/unit/dose-response-sparse-one-stage-r.test.mjs`
checks sparse one-stage fixed-effect four-knot splines on 3 synthetic cases against R 4.6.0,
`dosresmeta` 2.2.0 + `Hmisc` 5.3.0 (independent covariance; coefficient, vcov, log-likelihood,
prediction and prediction SE absolute tolerance 1e-6). All agree; each study alone is underdetermined
and both engines refuse two-stage fitting. Reference/generator: `dose-response-ma/validate/sparse-one-stage-spline.{json,R}`.
Deliberately adding 0.01 to a returned coefficient (`node hub/shared/tests/unit/dose-response-sparse-one-stage-r.test.mjs --mutate`) fails all 3 checks.
This adds a narrow spline/one-stage check to the historical audit limits; it does not resolve D06 or cover random effects/FP.

328 configurations across 30 pages. Dispositions: agreement: 183, documented choice: 88, oracle unavailable: 32, R numerics: 18, page defect: 7.

Every raw mismatch, refusal, formula comparison and unavailable oracle is retained in [round2-ledger.jsonl](round2-ledger.jsonl). Candidate engine defects below require source/UI follow-up before a user-visible defect is asserted; no page code was changed. The pages were run as they were at commit d091fe82b; later repairs are named where known. Unresolved specialized likelihood discrepancies are labelled oracle unavailable, not silently resolved in favour of R.

Formula adjudication uses positive-sum DL C (no catastrophic subtraction), scaled PM Q-root, and a scalar profile ML/REML likelihood including the zero boundary. k=2 REML has tau2=max(0,((y2−y1)^2−v1−v2)/2). UWLS uses the fixed-effect weighted mean and residual Q/(k−1) overdispersion. Generic effects are independently reconstructed from count inputs in R.

### New candidate engine defects

| Page | Input / method | Field | Page | R | Independent formula |
|---|---|---|---:|---:|---:|
| dose-response-ma | tiny / REML | se | 1.76381863053e-05 | 1.76383420738e-05 | 1.76383419867e-05 |
| dose-response-ma | tiny / REML | tau2 | 8.33316848425e-10 | 8.33333333333e-10 | 8.33333324123e-10 |
| dose-response-ma | huge10 / REML | se | 57735.0269218 | Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. | 176383.419867 |
| dose-response-ma | huge10 / REML | tau2 | 1.00000001 | Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. | 83333332412.3 |
| dose-response-ma | huge150 / REML | se | 5.7735026919e+74 | 1.76383420738e+75 | 1.76383419867e+75 |
| dose-response-ma | huge150 / REML | tau2 | 0.001 | 8.33333333333e+150 | 8.33333324123e+150 |
| dose-response-ma | dominant / REML | se | 4.99968404708 | 4.99974999375 | 4.99974999375 |
| dose-response-ma | dominant / REML | tau2 | 49.4986812731 | 49.5 | 49.5 |
| gosh | dominant / DL | mu | Analysis refused: effect/SE arithmetic is outside the preview's supported numerical range. | 4.96644295302 | 4.95 |
| multilevel-ma | dominant / REML | mu | 0.251965566024 | 4.95 | 4.95 |
| multilevel-ma | dominant / REML | se | 0.160826346544 | 4.99974999375 | 4.99974999375 |
| multilevel-ma | dominant / REML | tau2 | 0.026533670883 | 49.5 | 49.5 |
| prediction-interval-ma | dominant_three / HTS | mu | NaN | 2.34836064747 | 2.35971002119 |
| prediction-interval-ma | dominant_three / HTS | se | Infinity | 4.61441412872 | 3.42284989493 |
| prediction-interval-ma | dominant_three / HTS | tau2 | Infinity | 62.8888888889 | 34.1666666667 |

### D06 - dose-response-ma

AlmDoseResponse.fitDR, two-stage linear REML, independent covariance, reference dose 0 and one contrast at dose 1 per study.

The independent-covariance two-stage linear model has one dose-1 slope per study, so it reduces exactly to univariate REML on the supplied effects and variances. With equal variances, tau2=max(0, sample_variance(y)-v). With two studies, tau2=max(0,((y2-y1)^2-v1-v2)/2). The executed fitDR returns materially different uncertainty/heterogeneity at the tiny, huge and dominant boundaries; the table retains both raw R and formula values.

Reproduce with `node validation/r-coverage/runs/round2-node.cjs dose-response-ma <output-directory>`. Exact vectors, normalized outputs and R warnings are regenerated by the root run_all.py command; the compact ledger records their input hashes.

### D07 - gosh

Actual inline pool(rows, RE), DL full-set/subset kernel; subset enumeration/displays not covered.

The actual inline DL pooling kernel refuses y=[0,10], v=[1e-20,1] when its subtraction-based C denominator cancels. Positive cross-products or the two-study DL formula give tau2=49.5 and mean=4.95. The refusal is fail-closed; it is a candidate numerical-range limitation, not a fabricated displayed estimate. Subset enumeration was not claimed as covered. Since repaired on main (#2297): run on main at 9751351ec, the same input gives tau2=49.5 and mean=4.95.

Reproduce with `node validation/r-coverage/runs/round2-node.cjs gosh <output-directory>`. Exact vectors, normalized outputs and R warnings are regenerated by the root run_all.py command; the compact ledger records their input hashes.

### D08 - multilevel-ma

AlmMultilevelREML.fit, one observation per independent cluster; sum of variance components compared because components cannot be separated.

With one effect per independent cluster, the two variance components are not separately identifiable, but their sum is the ordinary univariate REML tau2. For y=[0,10], v=[1e-20,1], that sum is 49.5; the mean is 4.95. The engine returns a much smaller variance sum and uncertainty. This is a total-variance error, not a disagreement about how to split unidentifiable components.

Reproduce with `node validation/r-coverage/runs/round2-node.cjs multilevel-ma <output-directory>`. Exact vectors, normalized outputs and R warnings are regenerated by the root run_all.py command; the compact ledger records their input hashes.

### D09 - prediction-interval-ma

AlmPima.pima(method=HTS), DL mean/model SE/tau2; k-2 prediction interval convention not compared to generic R default.

The HTS engine was additionally called with three studies to satisfy its k>=3 guard: y=[0,10,-3], v=[1e-20,1,2]. Positive-sum DL gives tau2=34.1666666667, mean=2.35971002119, SE=3.42284989493. The page returns nonfinite values. Raw metafor can also lose precision at this weight ratio; the independent stable formula adjudicates, not the default package output. Since repaired on main (#2297): run on main at 9751351ec, the same input gives tau2=34.1667, mean=2.35971 and SE=3.42285.

Reproduce with `node validation/r-coverage/runs/round2-node.cjs prediction-interval-ma <output-directory>`. Exact vectors, normalized outputs and R warnings are regenerated by the root run_all.py command; the compact ledger records their input hashes.

### Every round-two disagreement / refusal

| Page | Input / method | Raw fields | Formula fields | Disposition / evidence |
|---|---|---|---|---|
| rve-meta | one / CORR | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. RVE: m<=p; insufficient clusters for inference non-conformable arguments |
| rve-meta | missing_effect / CORR | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. RVE: invalid row or predictor count  |
| rve-meta | missing_variance / CORR | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. RVE: invalid row or predictor count  |
| rve-meta | dominant / CORR | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. RVE: non-finite weights infinite or missing values in 'x' |
| multivariate-ma | one / REML | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. multivariate MA requires k>=2 studies (between-study covariance G is unidentifiable with k<2)  |
| multivariate-ma | huge10 / REML | unavailable | none | oracle unavailable; R refusal/failure retained; no agreement claimed.  Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. |
| multivariate-ma | missing_effect / REML | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. Outcomes must be finite and covariance matrices conformable.  |
| multivariate-ma | missing_variance / REML | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. Outcomes must be finite and covariance matrices conformable.  |
| prediction-model-ma | missing_effect / DL | mu, se, tau2 | mu, se, tau2 | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.   |
| prediction-model-ma | missing_variance / DL | mu, se, tau2 | mu, se, tau2 | documented choice; Direct engine missing-input contract differs from R complete-case omission; UI parsing/guards not covered, not a demonstrated page defect.   |
| prediction-model-ma | dominant / DL | mu, se, tau2 | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| fragility | tiny / DL | mu | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| fragility | all_zero / DL | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.  Processing terminated since k = 0. |
| fragility | all_one / DL | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.  Processing terminated since k = 0. |
| fragility | large1000 / DL | unavailable | none | oracle unavailable; Page engine exceeded deterministic 20-second execution deadline; no result credited. Script execution timed out after 20000ms  |
| fragility | missing_effect / DL | mu, lo, hi | mu, lo, hi | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.   |
| beta-binomial-ma | one / BB | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. At least 2 studies are needed: with one study the overdispersion rho is not identified.  |
| beta-binomial-ma | tiny / BB | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. s0: events_T = 39999900000 is larger than 10,000,000, the largest arm this page fits. Lapack routine dgesv: system is exactly singular: U[1,1] = 0 |
| beta-binomial-ma | all_zero / BB | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. No events in any arm of any study: the data carry no information on the odds ratio.  |
| beta-binomial-ma | all_one / BB | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. Every treatment participant had the event: the maximum-likelihood log odds ratio is plus infinity (separation).  |
| beta-binomial-ma | large1000 / BB | unavailable | none | oracle unavailable; R refusal/failure retained; no agreement claimed.  Lapack routine dgesv: system is exactly singular: U[1,1] = 0 |
| beta-binomial-ma | missing_effect / BB | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. s0: events_T is not a number. Counts missing |
| beta-binomial-ma | dominant / BB | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. s0: events_T = 200000000000 is larger than 10,000,000, the largest arm this page fits.  |
| rate-glmm | ordinary / IRLN | se, tau2 | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| rate-glmm | two / IRLN | se, tau2 | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| rate-glmm | tiny / IRLN | unavailable | none | oracle unavailable; Page engine exceeded deterministic 20-second execution deadline; no result credited. Script execution timed out after 20000ms Downdated VtV is not positive definite |
| rate-glmm | zero_cell / IRLN | mu, se, tau2 | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| rate-glmm | all_zero / IRLN | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. No events in any study: the rate cannot be estimated. Response is constant |
| rate-glmm | identical / IRLN | unavailable | none | oracle unavailable; R refusal/failure retained; no agreement claimed.  Response is constant |
| rate-glmm | large1000 / IRLN | unavailable | none | oracle unavailable; Page engine exceeded deterministic 20-second execution deadline; no result credited. Script execution timed out after 20000ms  |
| rate-glmm | missing_effect / IRLN | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. Study 1: events must be a whole number of 0 or more.  |
| rate-glmm | dominant / IRLN | unavailable | none | oracle unavailable; Page engine exceeded deterministic 20-second execution deadline; no result credited. Script execution timed out after 20000ms Downdated VtV is not positive definite |
| cross-design | missing_effect / DL | mu, se, tau2 | mu, se, tau2 | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.   |
| cross-design | missing_variance / DL | mu, se, tau2 | mu, se, tau2 | documented choice; Direct engine missing-input contract differs from R complete-case omission; UI parsing/guards not covered, not a demonstrated page defect.   |
| cross-design | dominant / DL | mu, se, tau2 | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| dose-response-ma | tiny / REML | se, tau2 | se, tau2 | page defect; Independent stable pooling formula disagrees with the executed engine. Candidate limited to this configuration.   |
| dose-response-ma | huge10 / REML | unavailable | se, tau2 | page defect; Raw R is not decisive: independent stable formula identifies an engine discrepancy.  Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. |
| dose-response-ma | huge150 / REML | se, tau2 | se, tau2 | page defect; Independent stable pooling formula disagrees with the executed engine. Candidate limited to this configuration.   |
| dose-response-ma | missing_effect / REML | mu, se, tau2 | mu, se, tau2 | documented choice; Direct engine missing-input contract differs from R complete-case omission; UI parsing/guards not covered, not a demonstrated page defect.   |
| dose-response-ma | dominant / REML | se, tau2 | se, tau2 | page defect; Independent stable pooling formula disagrees with the executed engine. Candidate limited to this configuration.   |
| gosh | missing_effect / DL | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. Analysis refused: effect/SE arithmetic is outside the preview's supported numerical range.  |
| gosh | missing_variance / DL | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. Analysis refused: effect/SE arithmetic is outside the preview's supported numerical range.  |
| gosh | dominant / DL | unavailable | none | page defect; Candidate engine range/refusal limitation on finite valid input; independent formula yields a finite pool. UI reachability not established. Analysis refused: effect/SE arithmetic is outside the preview's supported numerical range.  |
| meta-regression | one / FE-regression | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. engine returned no fit  |
| meta-regression | identical / FE-regression | slope | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| meta-regression | missing_effect / FE-regression | mu, slope | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.   |
| meta-regression | missing_variance / FE-regression | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. engine returned no fit  |
| proportion-ma | tiny / DL | mu | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| proportion-ma | missing_effect / DL | mu, se, tau2 | mu, se, tau2 | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.   |
| multilevel-ma | huge10 / REML | unavailable | none | oracle unavailable; R refusal/failure retained; no agreement claimed.  Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. |
| multilevel-ma | large1000 / REML | unavailable | none | oracle unavailable; Page engine exceeded deterministic 20-second execution deadline; no result credited. Script execution timed out after 20000ms  |
| multilevel-ma | missing_effect / REML | mu, se, tau2 | mu, se, tau2 | documented choice; Direct engine missing-input contract differs from R complete-case omission; UI parsing/guards not covered, not a demonstrated page defect.   |
| multilevel-ma | missing_variance / REML | mu, se, tau2 | mu, se, tau2 | documented choice; Direct engine missing-input contract differs from R complete-case omission; UI parsing/guards not covered, not a demonstrated page defect.   |
| multilevel-ma | dominant / REML | mu, se, tau2 | mu, se, tau2 | page defect; Independent stable pooling formula disagrees with the executed engine. Candidate limited to this configuration.   |
| everything-model | one / ML | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. need ≥ 2 valid rows  |
| everything-model | huge150 / ML | unavailable | none | oracle unavailable; R refusal/failure retained; no agreement claimed.  Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. |
| everything-model | missing_effect / ML | tau2 | none | documented choice; Direct engine missing-input contract differs from R complete-case omission; UI parsing/guards not covered, not a demonstrated page defect.   |
| everything-model | missing_variance / ML | tau2 | none | documented choice; Direct engine missing-input contract differs from R complete-case omission; UI parsing/guards not covered, not a demonstrated page defect.   |
| gosh-metareg | one / DL-regression | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. engine returned no fit  |
| gosh-metareg | two / DL-regression | unavailable | none | oracle unavailable; R refusal/failure retained; no agreement claimed.  Number of parameters to be estimated is larger than the number of observations. |
| gosh-metareg | identical / DL-regression | slope | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| gosh-metareg | missing_effect / DL-regression | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. engine returned no fit  |
| gosh-metareg | missing_variance / DL-regression | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. engine returned no fit  |
| gosh-metareg | dominant / DL-regression | unavailable | none | oracle unavailable; R refusal/failure retained; no agreement claimed.  Number of parameters to be estimated is larger than the number of observations. |
| crossed-ma | one / REML | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. Random-effects term "study" has one level only: its variance cannot be estimated.  |
| crossed-ma | huge10 / REML | unavailable | none | oracle unavailable; R refusal/failure retained; no agreement claimed.  Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. |
| crossed-ma | missing_effect / REML | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. Row 2: the effect size is not a number.  |
| crossed-ma | missing_variance / REML | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. Row 2: the sampling variance must be greater than 0.  |
| heterogeneity | ordinary / PM | tau2, mu, se | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| heterogeneity | one / PM | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.   |
| heterogeneity | two / PM | tau2, se | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| heterogeneity | tiny / PM | tau2, se | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| heterogeneity | large1000 / PM | tau2, mu, se | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| heterogeneity | missing_effect / PM | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. REML needs finite effects and strictly positive finite variances  |
| heterogeneity | missing_variance / PM | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. REML needs finite effects and strictly positive finite variances  |
| correlation-ma | missing_effect / DL | mu, se, tau2 | mu, se, tau2 | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.   |
| correlation-ma | missing_variance / DL | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. Inverse-variance weights exceed the supported numerical range  |
| correlation-ma | dominant / DL | mu, se, tau2 | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| multiplicative-ma | one / UWLS | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. engine returned no fit  |
| multiplicative-ma | missing_effect / UWLS | mu, se | mu, se | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.   |
| multiplicative-ma | missing_variance / UWLS | mu, se | mu, se | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.   |
| multivariate-outcomes | one / REML | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. Outcome a is reported by 1 study; at least 2 are needed to estimate its between-study variance and its prediction interval. Remove the outcome or add studies.  |
| multivariate-outcomes | huge10 / REML | se | none | oracle unavailable; Raw numerical disagreement retained; no independent matched formula established for these fields. Unresolved, not a page pass.   |
| multivariate-outcomes | huge150 / REML | se | none | oracle unavailable; Raw numerical disagreement retained; no independent matched formula established for these fields. Unresolved, not a page pass.   |
| multivariate-outcomes | large1000 / REML | unavailable | none | oracle unavailable; R refusal/failure retained; no agreement claimed.  R execution exceeded the per-case deadline |
| multivariate-outcomes | missing_variance / REML | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. Study "synthetic-1": the within-study covariance between a and a is missing; supply it or use an unknown-correlation mode.  |
| multivariate-outcomes | dominant / REML | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. The REML fit did not converge (gradient norm 4.70e+9 in standardised units), so no estimates are reported. Optimizer (nlminb) did not achieve convergence (convergence = 1). |
| spec-collapse | missing_effect / DL | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. Cannot read properties of null (reading 'b1')  |
| spec-collapse | missing_variance / DL | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. Inverse-variance weights exceed the supported numerical range  |
| spec-collapse | dominant / DL | mu, se | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| prediction-interval-ma | one / HTS | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. At least 3 studies are needed for this method.  |
| prediction-interval-ma | two / HTS | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. At least 3 studies are needed for this method.  |
| prediction-interval-ma | missing_effect / HTS | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. study 2: the estimate is not a finite number  |
| prediction-interval-ma | missing_variance / HTS | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. study 2: the standard error must be above 0  |
| prediction-interval-ma | dominant / HTS | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. At least 3 studies are needed for this method.  |
| prediction-interval-ma | dominant_three / HTS | mu, se, tau2 | mu, se, tau2 | page defect; Candidate engine range/refusal limitation on finite valid input; independent formula yields a finite pool. UI reachability not established.   |
| exact-rare-events | ordinary / EXACT | unavailable | none | oracle unavailable; Page engine exceeded deterministic 20-second execution deadline; no result credited. Script execution timed out after 20000ms  |
| exact-rare-events | one / EXACT | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. R gmeta stops with one study (its code drops the matrix dimension); give at least two studies incorrect number of dimensions |
| exact-rare-events | two / EXACT | unavailable | none | oracle unavailable; Page engine exceeded deterministic 20-second execution deadline; no result credited. Script execution timed out after 20000ms  |
| exact-rare-events | tiny / EXACT | unavailable | none | oracle unavailable; Page engine exceeded deterministic 20-second execution deadline; no result credited. Script execution timed out after 20000ms Negative parameter |
| exact-rare-events | zero_cell / EXACT | unavailable | none | oracle unavailable; Page engine exceeded deterministic 20-second execution deadline; no result credited. Script execution timed out after 20000ms  |
| exact-rare-events | all_zero / EXACT | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.  object 'combined.cd.adj' not found |
| exact-rare-events | all_one / EXACT | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. function cannot be evaluated at initial parameters non-finite value supplied by optim |
| exact-rare-events | identical / EXACT | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. function cannot be evaluated at initial parameters non-finite value supplied by optim |
| exact-rare-events | large1000 / EXACT | unavailable | none | oracle unavailable; Page engine exceeded deterministic 20-second execution deadline; no result credited. Script execution timed out after 20000ms R execution exceeded the per-case deadline |
| exact-rare-events | missing_effect / EXACT | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. counts must be whole numbers, 0 or more Negative parameter |
| exact-rare-events | dominant / EXACT | unavailable | none | oracle unavailable; Page engine exceeded deterministic 20-second execution deadline; no result credited. Script execution timed out after 20000ms Negative parameter |
| mh-peto | all_zero / MH | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. engine returned no fit  |
| mh-peto | all_one / MH | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. engine returned no fit  |
| mh-peto | missing_effect / MH | mu, se | none | documented choice; Direct engine missing-input contract differs from R complete-case omission; UI parsing/guards not covered, not a demonstrated page defect.   |
| quantile-ma | one / DL | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. need ≥2 studies  |
| quantile-ma | dominant / DL | mu, se, tau2 | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| missing-outcome-ma | one / DL | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.   |
| missing-outcome-ma | tiny / DL | mu | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| missing-outcome-ma | all_zero / DL | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.  Processing terminated since k = 0. |
| missing-outcome-ma | all_one / DL | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.  Processing terminated since k = 0. |
| missing-outcome-ma | missing_effect / DL | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. s0: events (experimental) must be a whole number of 0 or more  |
| influence | huge10 / REML | unavailable | none | oracle unavailable; R refusal/failure retained; no agreement claimed.  Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. |
| influence | missing_effect / REML | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. REML needs finite effects and strictly positive finite variances  |
| influence | missing_variance / REML | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. REML needs finite effects and strictly positive finite variances  |
| vibration-of-effects | one / DL | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.   |
| vibration-of-effects | missing_effect / DL | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.   |
| vibration-of-effects | missing_variance / DL | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.   |
| vibration-of-effects | dominant / DL | mu, se, tau2 | none | R numerics; Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.   |
| dta-sroc | ordinary / reml | unavailable | mu | documented choice; Independent Reitsma score refinement differs from the ported mada single-start stopping rule (sqrt(epsilon), 100 iterations, shared/dta-bivariate.js). No higher-precision default is claimed; raw/default and formula differences remain visible.   |
| dta-sroc | one / reml | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. dta-bivariate: the bivariate model needs k >= 4 studies (got k=1); the between-study covariance is not identifiable below k=4.  |
| dta-sroc | two / reml | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. dta-bivariate: the bivariate model needs k >= 4 studies (got k=2); the between-study covariance is not identifiable below k=4.  |
| dta-sroc | missing_effect / reml | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. a study has a zero cell and no continuity correction applies to it, so its logit sensitivity or false-positive rate is infinite (mada refuses this fit too). Use the correction rule 'all' or 'single'. missing value where TRUE/FALSE needed |
| dta-sroc | dominant / reml | mu, mu2 | mu, mu2 | documented choice; Independent Reitsma score refinement differs from the ported mada single-start stopping rule (sqrt(epsilon), 100 iterations, shared/dta-bivariate.js). No higher-precision default is claimed; raw/default and formula differences remain visible.   |
| dta-glmm | ordinary / GLMM | mu, mu2 | none | oracle unavailable; Raw numerical disagreement retained; no independent matched formula established for these fields. Unresolved, not a page pass.   |
| dta-glmm | one / GLMM | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. At least two studies with diseased participants and two with non-diseased participants are needed. grouping factors must have > 1 sampled level |
| dta-glmm | two / GLMM | mu, mu2 | none | oracle unavailable; Raw numerical disagreement retained; no independent matched formula established for these fields. Unresolved, not a page pass.   |
| dta-glmm | tiny / GLMM | unavailable | none | oracle unavailable; Page engine exceeded deterministic 20-second execution deadline; no result credited. Script execution timed out after 20000ms (maxstephalfit) PIRLS step-halvings failed to reduce deviance in pwrssUpdate |
| dta-glmm | zero_cell / GLMM | mu, mu2 | none | oracle unavailable; Raw numerical disagreement retained; no independent matched formula established for these fields. Unresolved, not a page pass.   |
| dta-glmm | all_zero / GLMM | unavailable | none | oracle unavailable; Page engine exceeded deterministic 20-second execution deadline; no result credited. Script execution timed out after 20000ms  |
| dta-glmm | all_one / GLMM | mu, mu2 | none | oracle unavailable; Raw numerical disagreement retained; no independent matched formula established for these fields. Unresolved, not a page pass.   |
| dta-glmm | identical / GLMM | unavailable | none | oracle unavailable; R refusal/failure retained; no agreement claimed.  pwrssUpdate did not converge in (maxit) iterations |
| dta-glmm | large1000 / GLMM | unavailable | none | oracle unavailable; Page engine exceeded deterministic 20-second execution deadline; no result credited. Script execution timed out after 20000ms  |
| dta-glmm | missing_effect / GLMM | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. Study 1: TP must be a whole number of 0 or more.  |
| dta-glmm | dominant / GLMM | unavailable | none | oracle unavailable; Page engine exceeded deterministic 20-second execution deadline; no result credited. Script execution timed out after 20000ms pwrssUpdate did not converge in (maxit) iterations |
| hsroc | ordinary / reml | unavailable | mu | documented choice; Independent Reitsma score refinement differs from the ported mada single-start stopping rule (sqrt(epsilon), 100 iterations, shared/dta-bivariate.js). No higher-precision default is claimed; raw/default and formula differences remain visible.   |
| hsroc | one / reml | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. dta-bivariate: the bivariate model needs k >= 4 studies (got k=1); the between-study covariance is not identifiable below k=4.  |
| hsroc | two / reml | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. dta-bivariate: the bivariate model needs k >= 4 studies (got k=2); the between-study covariance is not identifiable below k=4.  |
| hsroc | missing_effect / reml | unavailable | none | documented choice; Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised. a study has a zero cell and no continuity correction applies to it, so its logit sensitivity or false-positive rate is infinite (mada refuses this fit too). Use the correction rule 'all' or 'single'. missing value where TRUE/FALSE needed |
| hsroc | dominant / reml | mu, mu2 | mu, mu2 | documented choice; Independent Reitsma score refinement differs from the ported mada single-start stopping rule (sqrt(epsilon), 100 iterations, shared/dta-bivariate.js). No higher-precision default is claimed; raw/default and formula differences remain visible.   |

## First-round adjudication (preserved second-check text)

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

## D03 — forest-plot: valid huge variances abort the full analysis

`AlmForestPooling.analyze([{est:-2e75,se:1e75},{est:0,se:1e75},{est:4e75,se:1e75}], {method:"DL",ci:"classic",pi:"V"})` in the actual forest page. PM/REML and HK variants also record the refusal.

The page throws `Q-profile search could not bracket the confidence bound`, preventing the pool from being returned. In equal variances, Q(tau2)=sum((yi−mean(yi))^2)/(v+tau2), so each variance bound is max(0,sumSquares/qchisq(prob,k−1)−v).

Independent R evaluation gives lower=1.53012695303e+150, upper=3.67646975249e+152. The current bracketing loop stops at 1.60693804426e+60, far below those finite bounds. See `shared/heterogeneity-ci.js:86` and `runs/formula-checks.json` (regenerated, not committed). **The formula/R bound is finite and correct; this is a page numerical-range limitation.** It fails closed, not by publishing a fabricated interval. It is a candidate defect because a secondary interval search blocks an otherwise finite primary analysis; it is not a documented estimator choice.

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
