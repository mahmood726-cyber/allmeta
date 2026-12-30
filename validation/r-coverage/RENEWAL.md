# R coverage renewal review — 2026-12-29

**Real page faults: none found in the changed cases reproduced here.** All 18 changed first-round cases were executed with the real current Node engines and the d091fe8 engines, and matched local R scripts were run. All 17 changed round-two cases were attempted with the current engine and local R. Numeric comparisons use 1e-6 relative to the reference, or 1e-12 at exact zero. One round-two engine timed out locally: exact-rare-events/zero_cell; its Ubuntu agreement is **not reproduced by the methods tried**. No numerical agreement is inferred from that timeout.

Re-run on **2026-12-29 at c32b31b98fa2e38934f5ce2491cff749c6099b40 in R 4.6.0**. Git confirms that this execution commit differs from e9fe806d9 only in .github/workflows/r-coverage.yml. The review checkout actually starts at 04fd64764 (one later merge, unrelated nma-pro presentation changes); it was preserved. No network, production edits, commits, pushes, or .gitignore changes.

The old first-round raw files are unavailable. Old generic dispositions were reconstructed from the committed differences-round1.md table; omitted records are agreement. The resulting counter exactly matches all nine old summary counts over 387 unique (page, case, method, knha) keys. This establishes disposition parity, not recovery of missing historical raw bytes. Old numerical values used below are from ledger passages or explicitly labelled local execution of old Git sources. All 328 round-two keys and input hashes are compared directly from the two compact ledgers.

## Counts

| Generic disposition | Old | New |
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

387 generic records in both runs; 18 changed keys. In addition, 17 of 328 round-two records changed; none added or removed. The joint dominant bivariate record changes from candidate precision defect to page supported by independent formula in the new raw ledger. This is separate from the 387 generic comparisons. The old five narrative candidate groups are retained as historical findings; the new raw ledger has zero candidate-labelled records. Historical D05 UM.RS multiple-maxima narrative is not the generic CM.EL/UM.FS sweep and is not freshly reproduced by this review.

| Round-two disposition | Old | New |
|---|---:|---:|
| agreement | 183 | 186 |
| documented choice | 88 | 88 |
| oracle unavailable | 32 | 34 |
| R numerics | 18 | 20 |
| page defect | 7 | 0 |

## Every changed generic case

| Page | Case | Method/config | Old | New | Cause |
|---|---|---|---|---|---|
| analyse-my-data | huge150 | REML z | agree_on_exposed_fields | R_could_not_run_raw | R numerical platform/build sensitivity: same R 4.6.0/metafor 5.2-1; Ubuntu/OpenBLAS versus Windows LAPACK. Local Windows reproduces old raw-R success/failure and current page matches stable formula. No relevant point-estimator change explains this disposition. |
| analyse-my-data | all_zero | DL z | agree_on_exposed_fields | page_refused_R_returned | Page guard: b5c70a3db (double-zero refusal), 648a7575a (all-event OR refusal). Old engine returns corrected OR; current engine refuses; local R still returns the corrected pool. |
| analyse-my-data | all_zero | DL HK | agree_on_exposed_fields | page_refused_R_returned | Page guard: b5c70a3db (double-zero refusal), 648a7575a (all-event OR refusal). Old engine returns corrected OR; current engine refuses; local R still returns the corrected pool. |
| analyse-my-data | all_zero | PM z | agree_on_exposed_fields | page_refused_R_returned | Page guard: b5c70a3db (double-zero refusal), 648a7575a (all-event OR refusal). Old engine returns corrected OR; current engine refuses; local R still returns the corrected pool. |
| analyse-my-data | all_zero | REML z | agree_on_exposed_fields | page_refused_R_returned | Page guard: b5c70a3db (double-zero refusal), 648a7575a (all-event OR refusal). Old engine returns corrected OR; current engine refuses; local R still returns the corrected pool. |
| analyse-my-data | all_one | DL z | agree_on_exposed_fields | page_refused_R_returned | Page guard: b5c70a3db (double-zero refusal), 648a7575a (all-event OR refusal). Old engine returns corrected OR; current engine refuses; local R still returns the corrected pool. |
| analyse-my-data | all_one | DL HK | agree_on_exposed_fields | page_refused_R_returned | Page guard: b5c70a3db (double-zero refusal), 648a7575a (all-event OR refusal). Old engine returns corrected OR; current engine refuses; local R still returns the corrected pool. |
| analyse-my-data | all_one | PM z | agree_on_exposed_fields | page_refused_R_returned | Page guard: b5c70a3db (double-zero refusal), 648a7575a (all-event OR refusal). Old engine returns corrected OR; current engine refuses; local R still returns the corrected pool. |
| analyse-my-data | all_one | REML z | agree_on_exposed_fields | page_refused_R_returned | Page guard: b5c70a3db (double-zero refusal), 648a7575a (all-event OR refusal). Old engine returns corrected OR; current engine refuses; local R still returns the corrected pool. |
| HTA | huge150 | REML z | agree_on_exposed_fields | R_could_not_run_raw | R numerical platform/build sensitivity: same R 4.6.0/metafor 5.2-1; Ubuntu/OpenBLAS versus Windows LAPACK. Local Windows reproduces old raw-R success/failure and current page matches stable formula. No relevant point-estimator change explains this disposition. |
| HTA | dominant | DL z | candidate_defect | agree_on_exposed_fields | 8f330b803: positive cross-product DL denominator replaces cancellation. Old/current Node reproduce the change; stable base-R formula supports current page. |
| review-dashboard | huge150 | REML z | agree_on_exposed_fields | R_could_not_run_raw | R numerical platform/build sensitivity: same R 4.6.0/metafor 5.2-1; Ubuntu/OpenBLAS versus Windows LAPACK. Local Windows reproduces old raw-R success/failure and current page matches stable formula. No relevant point-estimator change explains this disposition. |
| forest-plot | huge150 | DL z | candidate_range_refusal | agree_on_exposed_fields | 6082537ec: shared/heterogeneity-ci.js searches in scaled variance units; all four old refusals now return finite pools. REML additionally has a raw Ubuntu R convergence failure; local Windows R succeeds. |
| forest-plot | huge150 | DL HK | candidate_range_refusal | agree_on_exposed_fields | 6082537ec: shared/heterogeneity-ci.js searches in scaled variance units; all four old refusals now return finite pools. REML additionally has a raw Ubuntu R convergence failure; local Windows R succeeds. |
| forest-plot | huge150 | PM z | candidate_range_refusal | agree_on_exposed_fields | 6082537ec: shared/heterogeneity-ci.js searches in scaled variance units; all four old refusals now return finite pools. REML additionally has a raw Ubuntu R convergence failure; local Windows R succeeds. |
| forest-plot | huge150 | REML z | candidate_range_refusal | R_could_not_run_raw | 6082537ec: shared/heterogeneity-ci.js searches in scaled variance units; all four old refusals now return finite pools. REML additionally has a raw Ubuntu R convergence failure; local Windows R succeeds. |
| multi-outcome-ma | huge150 | REML z | agree_on_exposed_fields | R_could_not_run_raw | R numerical platform/build sensitivity: same R 4.6.0/metafor 5.2-1; Ubuntu/OpenBLAS versus Windows LAPACK. Local Windows reproduces old raw-R success/failure and current page matches stable formula. No relevant point-estimator change explains this disposition. |
| nma-inconsistency | dominant_three | DL z | candidate_defect | agree_on_exposed_fields | 6082537ec: inline generalized DL denominator cancellation repaired. Node old tau2=0; current tau2=34.16666666665264; independent R formula tau2=34.166666666666664. |

## Every changed round-two case

| Page | Case | Method | Old | New | Cause |
|---|---|---|---|---|---|
| multivariate-ma | huge150 | REML | agreement | oracle unavailable | R numerical platform/build sensitivity: same R 4.6.0/metafor 5.2-1; Ubuntu/OpenBLAS versus Windows LAPACK. Local Windows reproduces old raw-R success/failure and current page matches stable formula. No relevant point-estimator change explains this disposition. |
| dose-response-ma | tiny | REML | page defect | agreement | 3391664c2: dose-response scale/inference repair or multilevel intercept-only stable REML reduction. Current Node agrees with local R/stable formula; raw R huge10 still refuses. |
| dose-response-ma | huge10 | REML | page defect | oracle unavailable | 3391664c2: dose-response scale/inference repair or multilevel intercept-only stable REML reduction. Current Node agrees with local R/stable formula; raw R huge10 still refuses. |
| dose-response-ma | huge150 | REML | page defect | oracle unavailable | 3391664c2 repairs page scaling; raw Ubuntu R huge150 additionally fails. Local Windows R succeeds; current page agrees with stable formula. |
| dose-response-ma | dominant | REML | page defect | agreement | 3391664c2: dose-response scale/inference repair or multilevel intercept-only stable REML reduction. Current Node agrees with local R/stable formula; raw R huge10 still refuses. |
| gosh | dominant | DL | page defect | R numerics | 8f330b803 (with dd2258f03 boundary guard follow-up): stable DL denominator. Current page agrees with independent formula; raw metafor still loses precision at extreme weight ratios. |
| multilevel-ma | huge150 | REML | agreement | oracle unavailable | R numerical platform/build sensitivity: same R 4.6.0/metafor 5.2-1; Ubuntu/OpenBLAS versus Windows LAPACK. Local Windows reproduces old raw-R success/failure and current page matches stable formula. No relevant point-estimator change explains this disposition. |
| multilevel-ma | large1000 | REML | oracle unavailable | agreement | Old Node 20-second timeout; 3391664c2 adds an intercept-only univariate path. Current local Node finishes and agrees with local R. |
| multilevel-ma | dominant | REML | page defect | agreement | 3391664c2: dose-response scale/inference repair or multilevel intercept-only stable REML reduction. Current Node agrees with local R/stable formula; raw R huge10 still refuses. |
| everything-model | huge10 | ML | agreement | oracle unavailable | R numerical platform/build sensitivity: same R 4.6.0/metafor 5.2-1; Ubuntu/OpenBLAS versus Windows LAPACK. Local Windows reproduces old raw-R success/failure and current page matches stable formula. No relevant point-estimator change explains this disposition. |
| everything-model | huge150 | ML | oracle unavailable | agreement | R numerical platform/build sensitivity: same R 4.6.0/metafor 5.2-1; Ubuntu/OpenBLAS versus Windows LAPACK. Local Windows reproduces old raw-R success/failure and current page matches stable formula. No relevant point-estimator change explains this disposition. |
| crossed-ma | huge150 | REML | agreement | oracle unavailable | R numerical platform/build sensitivity: same R 4.6.0/metafor 5.2-1; Ubuntu/OpenBLAS versus Windows LAPACK. Local Windows reproduces old raw-R success/failure and current page matches stable formula. No relevant point-estimator change explains this disposition. |
| prediction-interval-ma | dominant_three | HTS | page defect | R numerics | 8f330b803 (with dd2258f03 boundary guard follow-up): stable DL denominator. Current page agrees with independent formula; raw metafor still loses precision at extreme weight ratios. |
| exact-rare-events | ordinary | EXACT | oracle unavailable | agreement | No changes to page/engine since d091fe8. Old Node 20-second deadline expired; Ubuntu completed the same engine. Local ordinary/two agree with R; zero_cell still times out (not reproduced by the methods tried). This is timing/platform variation, not missing gmeta. |
| exact-rare-events | two | EXACT | oracle unavailable | agreement | No changes to page/engine since d091fe8. Old Node 20-second deadline expired; Ubuntu completed the same engine. Local ordinary/two agree with R; zero_cell still times out (not reproduced by the methods tried). This is timing/platform variation, not missing gmeta. |
| exact-rare-events | zero_cell | EXACT | oracle unavailable | agreement | No changes to page/engine since d091fe8. Old Node 20-second deadline expired; Ubuntu completed the same engine. Local ordinary/two agree with R; zero_cell still times out (not reproduced by the methods tried). This is timing/platform variation, not missing gmeta. |
| influence | huge150 | REML | agreement | oracle unavailable | R numerical platform/build sensitivity: same R 4.6.0/metafor 5.2-1; Ubuntu/OpenBLAS versus Windows LAPACK. Local Windows reproduces old raw-R success/failure and current page matches stable formula. No relevant point-estimator change explains this disposition. |

## Exact errors for all 24 R-could-not-run records

**0 package-load failures; 23 method/data fitting refusals; 1 execution timeout.** If environment includes runtime deadlines, the broader split is 1 environment/runtime and 23 method refusals. Ten of the 23 refusals are Fisher-scoring nonconvergence at extreme variances; platform sensitivity does not turn these into a missing-package error. Nineteen had R_could_not_run_raw already. The five new ones are huge150/REML on analyse-my-data, HTA, review-dashboard, forest-plot and multi-outcome-ma; raw R ran for all five historically (forest had a page range refusal).

| Page | Case / method | Exact recorded error | R ran successfully in old report? | Class |
|---|---|---|---|---|
| analyse-my-data | huge10 / REML | Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. | No — old R_could_not_run_raw | Method/data refusal |
| analyse-my-data | huge150 / REML | Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. | Yes — agree_on_exposed_fields | Method/data refusal |
| HTA | huge10 / REML | Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. | No — old R_could_not_run_raw | Method/data refusal |
| HTA | huge150 / REML | Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. | Yes — agree_on_exposed_fields | Method/data refusal |
| review-dashboard | huge10 / REML | Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. | No — old R_could_not_run_raw | Method/data refusal |
| review-dashboard | huge150 / REML | Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. | Yes — agree_on_exposed_fields | Method/data refusal |
| forest-plot | huge10 / REML | Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. | No — old R_could_not_run_raw | Method/data refusal |
| forest-plot | huge150 / REML | Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. | Yes — candidate_range_refusal | Method/data refusal |
| pubbias-tests | one / begg | not enough finite observations | No — old R_could_not_run_raw | Method/data refusal |
| pubbias-tests | one / trimfill | Stopped because k = 1. | No — old R_could_not_run_raw | Method/data refusal |
| pubbias-tests | two / trimfill | Number of parameters to be estimated is larger than the number of observations. | No — old R_could_not_run_raw | Method/data refusal |
| pubbias-tests | dominant / trimfill | Number of parameters to be estimated is larger than the number of observations. | No — old R_could_not_run_raw | Method/data refusal |
| pubbias-tests | all_zero / begg | not enough finite observations | No — old R_could_not_run_raw | Method/data refusal |
| pubbias-tests | all_one / begg | not enough finite observations | No — old R_could_not_run_raw | Method/data refusal |
| nma-meta-reg | two / REML | Number of parameters to be estimated is larger than the number of observations. | No — old R_could_not_run_raw | Method/data refusal |
| rare-events-glmm | ordinary_binary / CM.EL | Cannot fit ML model. Optimizer (nlminb) did not achieve convergence (convergence = 1). | No — old R_could_not_run_raw | Method/data refusal |
| rare-events-glmm | two_binary / CM.EL | Cannot fit ML model (set 'verbose=TRUE' to obtain further details). | No — old R_could_not_run_raw | Method/data refusal |
| rare-events-glmm | identical_binary / CM.EL | Cannot fit ML model (set 'verbose=TRUE' to obtain further details). | No — old R_could_not_run_raw | Method/data refusal |
| rare-events-glmm | large1000_binary / CM.EL | R execution exceeded the per-case deadline | No — old R_could_not_run_raw | Execution timeout |
| rare-events-glmm | missing_binary / CM.EL | Cannot fit ML model (set 'verbose=TRUE' to obtain further details). | No — old R_could_not_run_raw | Method/data refusal |
| rare-events-glmm | tiny_binary / UM.FS | Cannot fit ML model (set 'verbose=TRUE' to obtain further details). | No — old R_could_not_run_raw | Method/data refusal |
| rare-events-glmm | dominant_binary / UM.FS | Cannot fit ML model (set 'verbose=TRUE' to obtain further details). | No — old R_could_not_run_raw | Method/data refusal |
| multi-outcome-ma | huge10 / REML | Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. | No — old R_could_not_run_raw | Method/data refusal |
| multi-outcome-ma | huge150 / REML | Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies. | Yes — agree_on_exposed_fields | Method/data refusal |

## Environment and nondeterminism

Old: Windows 11 x64 build 26200, R 4.6.0 ucrt, x86_64-w64-mingw32, LAPACK 3.12.1. New: Ubuntu 26.04.1 LTS, x86_64-pc-linux-gnu, R 4.6.0, OpenBLAS 0.3.32, LAPACK 3.12.0. Both sessions attach metafor 5.2-1, metadat 1.6-0, Matrix 1.7-5 and numDeriv 2016.8-1.1. New session also lists jsonlite 2.1.0 (old 2.0.0), compiler/tools/grid 4.6.0, mathjaxr 2.0-0, nlme 3.1-169, digest 0.6.39 and lattice 0.22-9.

| Package | Old recorded version | New recorded version | New loaded? |
|---|---|---|---|
| metafor | 5.2.1 | 5.2.1 | True |
| meta | 8.5.0 | 9.0.0 | True |
| mada | 0.5.12 | 0.5.12 | True |
| netmeta | 3.6.1 | 3.9.0 | True |
| jsonlite | 2.0.0 | 2.1.0 | True |
| metasens | 1.5.3 | 1.5.3 | True |
| lme4 | 2.0.1 | 2.1.0 | True |
| mvtnorm | 1.4.1 | 1.5.0 | True |
| dosresmeta | 2.2.0 | 2.2.0 | True |
| robumeta | 2.1 | 2.1 | True |
| clubSandwich | 0.7.0 | 0.7.1 | True |
| gmeta | 2.3.1 | 2.3.1 | True |
| numDeriv | 2016.8.1.1 | 2016.8.1.1 | True |

Local requireNamespace preflight loaded all 13 packages; local versions match the old recorded environment. Local Node is v24.15.0; new workflow Node is v20.20.2; old recorded Node is v24.15.0. Package versions changed for meta/netmeta/jsonlite/lme4/mvtnorm/clubSandwich, but none explains the five new generic failures: those calls use metafor::rma with the same version and algorithm settings.

The R reference uses fixed threshold=1e-12/maxiter=2000 even for variances around 1e150. Local raw REML succeeds where Ubuntu raw REML does not; scaled R and page results agree. Everything-model ML shows the reverse at huge150 and a corresponding huge10 difference. This supports platform/build floating-point convergence sensitivity; it does not isolate BLAS as the sole causal component. Round-two R sets seed 20261229; the relevant pooling calls make no random draws. No seed-driven drift was established. Timeouts are wall-clock limits and can change with CPU/runtime/load.

## Reproduction evidence

The following tables contain the recorded synthetic input, current engine result, local R result/formula and evaluated tolerance for each changed case. Large vectors use their explicit case ID and input SHA in the compact ledger; complete local inputs/outputs remain in .codex-scratch/fxRC. Node uses the actual page engine files/inline source, without reimplementing statistical estimators. This is engine execution, not new browser E2E coverage.

### analyse-my-data / huge150 / REML z

Input: `{"id":"huge150","y":[-2e+75,0,4e+75],"v":[1e+150,1e+150,1e+150],"classes":["huge_variances","mixed_sign"]}`

Old engine (executed from d091fe8): `{"mu":6.666666666666666e+74,"se":1.7638342073763939e+75,"lo":-2.790384857277925e+75,"hi":4.123718190611258e+75,"tau2":8.333333333333336e+150,"I2":89.28571428571429,"Q":18.666666666666664,"piLo":-1.3889051998824722e+76,"piHi":1.5222385332158054e+76}`; error: `None`.

Current page error: `None`. Local raw R: `{"k":3,"mu":6.666666666666663e+74,"se":1.763834207376393e+75,"tau2":8.33333333333333e+150,"I2":89.28571428571428,"Q":18.666666666666664,"lo":-2.7903848544908165e+75,"hi":4.123718187824149e+75,"p":0.7054569861112734,"piLo":-1.3889051998825104e+76,"piHi":1.5222385332158436e+76}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| mu | 6.666666666666666e+74 | 6.666666666666662e+74 | 6.666666666666662e+68 | True |
| se | 1.7638342073763939e+75 | 1.7638342073763929e+75 | 1.763834207376393e+69 | True |
| lo | -2.790384857277925e+75 | -2.790384854490816e+75 | 2.790384854490816e+69 | True |
| hi | 4.123718190611258e+75 | 4.123718187824149e+75 | 4.1237181878241485e+69 | True |
| tau2 | 8.333333333333336e+150 | 8.33333333333333e+150 | 8.33333333333333e+144 | True |
| I2 | 89.28571428571429 | 89.28571428571429 | 8.928571428571429e-05 | True |
| Q | 18.666666666666664 | 18.666666666666664 | 1.8666666666666662e-05 | True |
| piLo | -1.3889051998824722e+76 | -1.3889051998825106e+76 | 1.3889051998825106e+70 | True |
| piHi | 1.5222385332158054e+76 | 1.5222385332158436e+76 | 1.5222385332158435e+70 | True |

### analyse-my-data / all_zero / DL z

Input: `{"id":"all_zero","type":"binary","rows":[[0,20,0,20],[0,30,0,30],[0,40,0,40]],"classes":["zero_cells","all_zero_or_one"]}`

Old engine (executed from d091fe8): `{"mu":0,"se":1.1648663583479275,"lo":-2.2830961110049195,"hi":2.2830961110049195,"tau2":0,"I2":0,"Q":0,"piLo":-5.012015416538892,"piHi":5.012015416538892}`; error: `None`.

Current page error: `All studies have no events in either arm, or only events in both: no pooled relative effect can be estimated.`. Local raw R: `{"k":3,"mu":0,"se":1.1648663583479275,"tau2":0,"I2":0,"Q":0,"lo":-2.283096109164266,"hi":2.283096109164266,"p":1,"piLo":-5.012015416539025,"piHi":5.012015416539025}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| (refusal) | no value | R returned the corrected pool above | not applicable | not agreement |

### analyse-my-data / all_zero / DL HK

Input: `{"id":"all_zero","type":"binary","rows":[[0,20,0,20],[0,30,0,30],[0,40,0,40]],"classes":["zero_cells","all_zero_or_one"]}`

Old engine (executed from d091fe8): `{"mu":0,"se":0,"lo":0,"hi":0,"tau2":0,"I2":0,"Q":0,"piLo":0,"piHi":0}`; error: `None`.

Current page error: `All studies have no events in either arm, or only events in both: no pooled relative effect can be estimated.`. Local raw R: `{"k":3,"mu":0,"se":0,"tau2":0,"I2":0,"Q":0,"lo":0,"hi":0,"p":"NaN","piLo":0,"piHi":0}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| (refusal) | no value | R returned the corrected pool above | not applicable | not agreement |

### analyse-my-data / all_zero / PM z

Input: `{"id":"all_zero","type":"binary","rows":[[0,20,0,20],[0,30,0,30],[0,40,0,40]],"classes":["zero_cells","all_zero_or_one"]}`

Old engine (executed from d091fe8): `{"mu":0,"se":1.1648663583479275,"lo":-2.2830961110049195,"hi":2.2830961110049195,"tau2":0,"I2":0,"Q":0,"piLo":-5.012015416538892,"piHi":5.012015416538892}`; error: `None`.

Current page error: `All studies have no events in either arm, or only events in both: no pooled relative effect can be estimated.`. Local raw R: `{"k":3,"mu":0,"se":1.1648663583479275,"tau2":0,"I2":0,"Q":0,"lo":-2.283096109164266,"hi":2.283096109164266,"p":1,"piLo":-5.012015416539025,"piHi":5.012015416539025}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| (refusal) | no value | R returned the corrected pool above | not applicable | not agreement |

### analyse-my-data / all_zero / REML z

Input: `{"id":"all_zero","type":"binary","rows":[[0,20,0,20],[0,30,0,30],[0,40,0,40]],"classes":["zero_cells","all_zero_or_one"]}`

Old engine (executed from d091fe8): `{"mu":0,"se":1.1648663583479275,"lo":-2.2830961110049195,"hi":2.2830961110049195,"tau2":0,"I2":0,"Q":0,"piLo":-5.012015416538892,"piHi":5.012015416538892}`; error: `None`.

Current page error: `All studies have no events in either arm, or only events in both: no pooled relative effect can be estimated.`. Local raw R: `{"k":3,"mu":0,"se":1.1648663583479275,"tau2":0,"I2":0,"Q":0,"lo":-2.283096109164266,"hi":2.283096109164266,"p":1,"piLo":-5.012015416539025,"piHi":5.012015416539025}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| (refusal) | no value | R returned the corrected pool above | not applicable | not agreement |

### analyse-my-data / all_one / DL z

Input: `{"id":"all_one","type":"binary","rows":[[20,20,20,20],[30,30,30,30],[40,40,40,40]],"classes":["zero_cells","all_zero_or_one"]}`

Old engine (executed from d091fe8): `{"mu":0,"se":1.1648663583479275,"lo":-2.2830961110049195,"hi":2.2830961110049195,"tau2":0,"I2":0,"Q":0,"piLo":-5.012015416538892,"piHi":5.012015416538892}`; error: `None`.

Current page error: `All studies have no events in either arm, or only events in both: no pooled relative effect can be estimated.`. Local raw R: `{"k":3,"mu":0,"se":1.1648663583479275,"tau2":0,"I2":0,"Q":0,"lo":-2.283096109164266,"hi":2.283096109164266,"p":1,"piLo":-5.012015416539025,"piHi":5.012015416539025}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| (refusal) | no value | R returned the corrected pool above | not applicable | not agreement |

### analyse-my-data / all_one / DL HK

Input: `{"id":"all_one","type":"binary","rows":[[20,20,20,20],[30,30,30,30],[40,40,40,40]],"classes":["zero_cells","all_zero_or_one"]}`

Old engine (executed from d091fe8): `{"mu":0,"se":0,"lo":0,"hi":0,"tau2":0,"I2":0,"Q":0,"piLo":0,"piHi":0}`; error: `None`.

Current page error: `All studies have no events in either arm, or only events in both: no pooled relative effect can be estimated.`. Local raw R: `{"k":3,"mu":0,"se":0,"tau2":0,"I2":0,"Q":0,"lo":0,"hi":0,"p":"NaN","piLo":0,"piHi":0}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| (refusal) | no value | R returned the corrected pool above | not applicable | not agreement |

### analyse-my-data / all_one / PM z

Input: `{"id":"all_one","type":"binary","rows":[[20,20,20,20],[30,30,30,30],[40,40,40,40]],"classes":["zero_cells","all_zero_or_one"]}`

Old engine (executed from d091fe8): `{"mu":0,"se":1.1648663583479275,"lo":-2.2830961110049195,"hi":2.2830961110049195,"tau2":0,"I2":0,"Q":0,"piLo":-5.012015416538892,"piHi":5.012015416538892}`; error: `None`.

Current page error: `All studies have no events in either arm, or only events in both: no pooled relative effect can be estimated.`. Local raw R: `{"k":3,"mu":0,"se":1.1648663583479275,"tau2":0,"I2":0,"Q":0,"lo":-2.283096109164266,"hi":2.283096109164266,"p":1,"piLo":-5.012015416539025,"piHi":5.012015416539025}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| (refusal) | no value | R returned the corrected pool above | not applicable | not agreement |

### analyse-my-data / all_one / REML z

Input: `{"id":"all_one","type":"binary","rows":[[20,20,20,20],[30,30,30,30],[40,40,40,40]],"classes":["zero_cells","all_zero_or_one"]}`

Old engine (executed from d091fe8): `{"mu":0,"se":1.1648663583479275,"lo":-2.2830961110049195,"hi":2.2830961110049195,"tau2":0,"I2":0,"Q":0,"piLo":-5.012015416538892,"piHi":5.012015416538892}`; error: `None`.

Current page error: `All studies have no events in either arm, or only events in both: no pooled relative effect can be estimated.`. Local raw R: `{"k":3,"mu":0,"se":1.1648663583479275,"tau2":0,"I2":0,"Q":0,"lo":-2.283096109164266,"hi":2.283096109164266,"p":1,"piLo":-5.012015416539025,"piHi":5.012015416539025}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| (refusal) | no value | R returned the corrected pool above | not applicable | not agreement |

### HTA / huge150 / REML z

Input: `{"id":"huge150","y":[-2e+75,0,4e+75],"v":[1e+150,1e+150,1e+150],"classes":["huge_variances","mixed_sign"]}`

Old engine (executed from d091fe8): `{"mu":6.666666666666666e+74,"se":1.7638342073763939e+75,"lo":-2.790384857277925e+75,"hi":4.123718190611258e+75,"p":0.7054569861112735,"tau2":8.333333333333336e+150,"I2":89.28571428571429,"Q":18.666666666666668,"p_Q":8.8426988659883e-05,"piLo":-1.388905199882474e+76,"piHi":1.5222385332158073e+76}`; error: `None`.

Current page error: `None`. Local raw R: `{"k":3,"mu":6.666666666666663e+74,"se":1.763834207376393e+75,"tau2":8.33333333333333e+150,"I2":89.28571428571428,"Q":18.666666666666664,"lo":-2.7903848544908165e+75,"hi":4.123718187824149e+75,"p":0.7054569861112734,"piLo":-1.3889051998825104e+76,"piHi":1.5222385332158436e+76}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| mu | 6.666666666666666e+74 | 6.666666666666662e+74 | 6.666666666666662e+68 | True |
| se | 1.7638342073763939e+75 | 1.7638342073763929e+75 | 1.763834207376393e+69 | True |
| lo | -2.790384857277925e+75 | -2.790384854490816e+75 | 2.790384854490816e+69 | True |
| hi | 4.123718190611258e+75 | 4.123718187824149e+75 | 4.1237181878241485e+69 | True |
| p | 0.7054569861112735 | 0.7054569861112735 | 7.054569861112734e-07 | True |
| tau2 | 8.333333333333336e+150 | 8.33333333333333e+150 | 8.33333333333333e+144 | True |
| I2 | 89.28571428571429 | 89.28571428571429 | 8.928571428571429e-05 | True |
| Q | 18.666666666666668 | 18.666666666666664 | 1.8666666666666662e-05 | True |
| piLo | -1.388905199882474e+76 | -1.3889051998825106e+76 | 1.3889051998825106e+70 | True |
| piHi | 1.5222385332158073e+76 | 1.5222385332158436e+76 | 1.5222385332158435e+70 | True |

### HTA / dominant / DL z

Input: `{"id":"dominant","y":[0,10],"v":[1e-20,1],"classes":["two_studies","dominant_weight"]}`

Old engine (executed from d091fe8): `{"mu":"NaN","se":"Infinity","lo":"NaN","hi":"NaN","p":"NaN","tau2":"Infinity","I2":99,"Q":100,"p_Q":1.5239706048320995e-23}`; error: `None`.

Current page error: `None`. Local raw R: `{"k":2,"mu":4.966442953020135,"se":6.103140351298748,"tau2":74,"I2":98.66666666666667,"Q":75,"lo":-6.995492328118544,"hi":16.928378234158814,"p":0.4157870112361746,"piLo":-129.0513876925014,"piHi":138.98427359854168}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| mu | 4.95 | 4.950000000000001 | 4.950000000000001e-06 | True |
| se | 4.999749993749687 | 4.999749993749687 | 4.999749993749687e-06 | True |
| lo | -4.849329927354057 | -4.849329919453744 | 4.849329919453744e-06 | True |
| hi | 14.749329927354058 | 14.749329919453746 | 1.4749329919453746e-05 | True |
| p | 0.32214992315509106 | 0.3221499231550907 | 3.221499231550907e-07 | True |
| tau2 | 49.5 | 49.49999999999999 | 4.949999999999999e-05 | True |
| I2 | 99 | 99 | 9.9e-05 | True |
| Q | 100 | 99.99999999999999 | 9.999999999999998e-05 | True |

### review-dashboard / huge150 / REML z

Input: `{"id":"huge150","y":[-2e+75,0,4e+75],"v":[1e+150,1e+150,1e+150],"classes":["huge_variances","mixed_sign"]}`

Old engine (executed from d091fe8): `{"mu":6.666666666666666e+74,"se":1.7638342073763939e+75,"lo":-2.790384857277925e+75,"hi":4.123718190611258e+75,"tau2":8.333333333333336e+150,"I2":89.28571428571429,"Q":18.666666666666664,"piLo":-1.3889051998824722e+76,"piHi":1.5222385332158054e+76}`; error: `None`.

Current page error: `None`. Local raw R: `{"k":3,"mu":6.666666666666663e+74,"se":1.763834207376393e+75,"tau2":8.33333333333333e+150,"I2":89.28571428571428,"Q":18.666666666666664,"lo":-2.7903848544908165e+75,"hi":4.123718187824149e+75,"p":0.7054569861112734,"piLo":-1.3889051998825104e+76,"piHi":1.5222385332158436e+76}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| mu | 6.666666666666666e+74 | 6.666666666666662e+74 | 6.666666666666662e+68 | True |
| se | 1.7638342073763939e+75 | 1.7638342073763929e+75 | 1.763834207376393e+69 | True |
| lo | -2.790384857277925e+75 | -2.790384854490816e+75 | 2.790384854490816e+69 | True |
| hi | 4.123718190611258e+75 | 4.123718187824149e+75 | 4.1237181878241485e+69 | True |
| tau2 | 8.333333333333336e+150 | 8.33333333333333e+150 | 8.33333333333333e+144 | True |
| I2 | 89.28571428571429 | 89.28571428571429 | 8.928571428571429e-05 | True |
| Q | 18.666666666666664 | 18.666666666666664 | 1.8666666666666662e-05 | True |
| piLo | -1.3889051998824722e+76 | -1.3889051998825106e+76 | 1.3889051998825106e+70 | True |
| piHi | 1.5222385332158054e+76 | 1.5222385332158436e+76 | 1.5222385332158435e+70 | True |

### forest-plot / huge150 / DL z

Input: `{"id":"huge150","y":[-2e+75,0,4e+75],"v":[1e+150,1e+150,1e+150],"classes":["huge_variances","mixed_sign"]}`

Old engine (executed from d091fe8): `{}`; error: `Q-profile search could not bracket the confidence bound`.

Current page error: `None`. Local raw R: `{"k":3,"mu":6.666666666666663e+74,"se":1.7638342073763933e+75,"tau2":8.333333333333333e+150,"I2":89.28571428571428,"Q":18.666666666666664,"lo":-2.790384854490817e+75,"hi":4.12371818782415e+75,"p":0.7054569861112735,"piLo":-1.3889051998825107e+76,"piHi":1.522238533215844e+76}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| mu | 6.666666666666666e+74 | 6.666666666666666e+74 | 6.666666666666666e+68 | True |
| se | 1.7638342073763935e+75 | 1.7638342073763937e+75 | 1.7638342073763936e+69 | True |
| lo | -2.7903848544908173e+75 | -2.790384854490817e+75 | 2.790384854490817e+69 | True |
| hi | 4.1237181878241506e+75 | 4.1237181878241506e+75 | 4.12371818782415e+69 | True |
| p | 0.7054569861112732 | 0.7054569861112734 | 7.054569861112733e-07 | True |
| tau2 | 8.333333333333331e+150 | 8.333333333333333e+150 | 8.333333333333332e+144 | True |
| I2 | 89.28571428571428 | 89.28571428571428 | 8.928571428571427e-05 | True |
| Q | 18.66666666666667 | 18.666666666666664 | 1.8666666666666662e-05 | True |
| piLo | -1.3889051998824718e+76 | -1.3889051998825107e+76 | 1.3889051998825106e+70 | True |
| piHi | 1.522238533215805e+76 | 1.522238533215844e+76 | 1.5222385332158438e+70 | True |

### forest-plot / huge150 / DL HK

Input: `{"id":"huge150","y":[-2e+75,0,4e+75],"v":[1e+150,1e+150,1e+150],"classes":["huge_variances","mixed_sign"]}`

Old engine (executed from d091fe8): `{}`; error: `Q-profile search could not bracket the confidence bound`.

Current page error: `None`. Local raw R: `{"k":3,"mu":6.666666666666663e+74,"se":1.7638342073763933e+75,"tau2":8.333333333333333e+150,"I2":89.28571428571428,"Q":18.666666666666664,"lo":-6.922499400526854e+75,"hi":8.255832733860187e+75,"p":0.7418011102528389,"piLo":-1.3889051998825107e+76,"piHi":1.522238533215844e+76}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| mu | 6.666666666666666e+74 | 6.666666666666666e+74 | 6.666666666666666e+68 | True |
| se | 1.7638342073763937e+75 | 1.7638342073763937e+75 | 1.7638342073763936e+69 | True |
| lo | -6.922499400526649e+75 | -6.922499400526851e+75 | 6.922499400526851e+69 | True |
| hi | 8.255832733859983e+75 | 8.255832733860185e+75 | 8.255832733860185e+69 | True |
| p | 0.7418011102528386 | 0.7418011102528389 | 7.418011102528388e-07 | True |
| tau2 | 8.333333333333331e+150 | 8.333333333333333e+150 | 8.333333333333332e+144 | True |
| I2 | 89.28571428571428 | 89.28571428571428 | 8.928571428571427e-05 | True |
| Q | 18.66666666666667 | 18.666666666666664 | 1.8666666666666662e-05 | True |
| piLo | -1.3889051998824718e+76 | -1.3889051998825107e+76 | 1.3889051998825106e+70 | True |
| piHi | 1.522238533215805e+76 | 1.522238533215844e+76 | 1.5222385332158438e+70 | True |

### forest-plot / huge150 / PM z

Input: `{"id":"huge150","y":[-2e+75,0,4e+75],"v":[1e+150,1e+150,1e+150],"classes":["huge_variances","mixed_sign"]}`

Old engine (executed from d091fe8): `{}`; error: `Q-profile search could not bracket the confidence bound`.

Current page error: `None`. Local raw R: `{"k":3,"mu":6.666666666666667e+74,"se":1.7638342073763939e+75,"tau2":8.333333333333334e+150,"I2":89.28571428571429,"Q":18.666666666666664,"lo":-2.7903848544908177e+75,"hi":4.123718187824151e+75,"p":0.7054569861112734,"piLo":-1.388905199882511e+76,"piHi":1.5222385332158443e+76}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| mu | 6.666666666666666e+74 | 6.666666666666663e+74 | 6.666666666666663e+68 | True |
| se | 1.7638342073763935e+75 | 1.7638342073763935e+75 | 1.7638342073763933e+69 | True |
| lo | -2.7903848544908173e+75 | -2.790384854490817e+75 | 2.790384854490817e+69 | True |
| hi | 4.1237181878241506e+75 | 4.12371818782415e+75 | 4.123718187824149e+69 | True |
| p | 0.7054569861112732 | 0.7054569861112735 | 7.054569861112734e-07 | True |
| tau2 | 8.33333333333333e+150 | 8.333333333333333e+150 | 8.333333333333332e+144 | True |
| I2 | 89.28571428571428 | 89.28571428571428 | 8.928571428571427e-05 | True |
| Q | 18.66666666666667 | 18.666666666666664 | 1.8666666666666662e-05 | True |
| piLo | -1.3889051998824718e+76 | -1.3889051998825107e+76 | 1.3889051998825106e+70 | True |
| piHi | 1.522238533215805e+76 | 1.522238533215844e+76 | 1.5222385332158438e+70 | True |

### forest-plot / huge150 / REML z

Input: `{"id":"huge150","y":[-2e+75,0,4e+75],"v":[1e+150,1e+150,1e+150],"classes":["huge_variances","mixed_sign"]}`

Old engine (executed from d091fe8): `{}`; error: `Q-profile search could not bracket the confidence bound`.

Current page error: `None`. Local raw R: `{"k":3,"mu":6.666666666666663e+74,"se":1.763834207376393e+75,"tau2":8.33333333333333e+150,"I2":89.28571428571428,"Q":18.666666666666664,"lo":-2.7903848544908165e+75,"hi":4.123718187824149e+75,"p":0.7054569861112734,"piLo":-1.3889051998825104e+76,"piHi":1.5222385332158436e+76}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| mu | 6.666666666666666e+74 | 6.666666666666662e+74 | 6.666666666666662e+68 | True |
| se | 1.7638342073763939e+75 | 1.7638342073763929e+75 | 1.763834207376393e+69 | True |
| lo | -2.790384854490818e+75 | -2.790384854490816e+75 | 2.790384854490816e+69 | True |
| hi | 4.123718187824151e+75 | 4.123718187824149e+75 | 4.1237181878241485e+69 | True |
| p | 0.7054569861112733 | 0.7054569861112735 | 7.054569861112734e-07 | True |
| tau2 | 8.333333333333336e+150 | 8.33333333333333e+150 | 8.33333333333333e+144 | True |
| I2 | 89.28571428571429 | 89.28571428571429 | 8.928571428571429e-05 | True |
| Q | 18.66666666666667 | 18.666666666666664 | 1.8666666666666662e-05 | True |
| piLo | -1.3889051998824722e+76 | -1.3889051998825106e+76 | 1.3889051998825106e+70 | True |
| piHi | 1.5222385332158054e+76 | 1.5222385332158436e+76 | 1.5222385332158435e+70 | True |

### multi-outcome-ma / huge150 / REML z

Input: `{"id":"huge150","y":[-2e+75,0,4e+75],"v":[1e+150,1e+150,1e+150],"classes":["huge_variances","mixed_sign"]}`

Old engine (executed from d091fe8): `{"mu":6.666666666666666e+74,"se":1.7638342073763937e+75,"lo":-2.7903848544908177e+75,"hi":4.1237181878241506e+75,"tau2":8.333333333333334e+150}`; error: `None`.

Current page error: `None`. Local raw R: `{"k":3,"mu":6.666666666666663e+74,"se":1.763834207376393e+75,"tau2":8.33333333333333e+150,"I2":89.28571428571428,"Q":18.666666666666664,"lo":-2.7903848544908165e+75,"hi":4.123718187824149e+75,"p":0.7054569861112734,"piLo":-1.3889051998825104e+76,"piHi":1.5222385332158436e+76}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| mu | 6.666666666666666e+74 | 6.666666666666662e+74 | 6.666666666666662e+68 | True |
| se | 1.7638342073763937e+75 | 1.7638342073763929e+75 | 1.763834207376393e+69 | True |
| lo | -2.7903848544908177e+75 | -2.790384854490816e+75 | 2.790384854490816e+69 | True |
| hi | 4.1237181878241506e+75 | 4.123718187824149e+75 | 4.1237181878241485e+69 | True |
| tau2 | 8.333333333333334e+150 | 8.33333333333333e+150 | 8.33333333333333e+144 | True |

### nma-inconsistency / dominant_three / DL z

Input: `{"id":"dominant_three","y":[0,10,-3],"v":[1e-20,1,2],"classes":["dominant_weight","mixed_sign"],"pages":["nma-inconsistency","nma-meta-reg"]}`

Old engine (executed from d091fe8): `{"mu":8.5e-20,"se":1e-10,"tau2":0}`; error: `None`.

Current page error: `None`. Local raw R: `{"k":3,"mu":2.3483606474731653,"se":4.6144141287227916,"tau2":62.888888888888886,"I2":97.92387543252596,"Q":96.33333333333333,"lo":-6.6957248545762775,"hi":11.392446149522609,"p":0.6108093625008936,"piLo":-37.1287317669103,"piHi":41.82545306185663}`.

| Field | Current page | Local R stable/formula reference | Tolerance | Within tolerance? |
|---|---:|---:|---:|---|
| mu | 2.3597100211942252 | 2.3597100211942155 | 2.359710021194215e-06 | True |
| se | 3.422849894927786 | 3.4228498949284694 | 3.4228498949284692e-06 | True |
| tau2 | 34.16666666665264 | 34.166666666666664 | 3.4166666666666666e-05 | True |

## Round-two local reproductions

| Page / case | Page value(s) or error | Local R raw | Independent R formula | Comparison |
|---|---|---|---|---|
| crossed-ma / huge150 | {"mu":6.666666666666665e+74,"se":1.7638342073763935e+75,"tau2":8.333333333333333e+150} | {"mu":6.666666666666663e+74,"se":1.763834207376393e+75,"tau2":8.33333333333333e+150} | {"mu":6.666666666666666e+74,"se":1.7638341986732369e+75,"tau2":8.33333324122778e+150} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |
| dose-response-ma / tiny | {"mu":6.666666666666667e-06,"se":1.763834207376394e-05,"tau2":8.333333333333338e-10} | {"mu":6.666666666666666e-06,"se":1.763834207376394e-05,"tau2":8.333333333333338e-10} | {"mu":6.666666666666667e-06,"se":1.7638341986732372e-05,"tau2":8.333333241227784e-10} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |
| dose-response-ma / huge10 | {"mu":66666.66666666663,"se":176383.42073763927,"tau2":83333333333.33328} | {"error":"Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies."} | {"mu":66666.66666666666,"se":176383.4198673237,"tau2":83333332412.27782} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |
| dose-response-ma / huge150 | {"mu":6.666666666666667e+74,"se":1.7638342073763939e+75,"tau2":8.333333333333336e+150} | {"mu":6.666666666666663e+74,"se":1.763834207376393e+75,"tau2":8.33333333333333e+150} | {"mu":6.666666666666666e+74,"se":1.7638341986732369e+75,"tau2":8.33333324122778e+150} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |
| dose-response-ma / dominant | {"mu":4.949999999999998,"se":4.999749993749686,"tau2":49.5} | {"mu":4.949999999999999,"se":4.999749993749687,"tau2":49.50000000000001} | {"mu":4.95,"se":4.9997499937496865,"tau2":49.5} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |
| everything-model / huge10 | {"mu":66666.66666666667,"se":144016.4599646191,"tau2":52222222222.22221} | {"mu":66666.66666666666,"se":144016.4599646191,"tau2":52222222222.22222} | {"mu":66666.66666666666,"se":144016.45995840157,"tau2":52222222216.84965} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |
| everything-model / huge150 | {"mu":6.666666666666666e+74,"se":1.440164599646191e+75,"tau2":5.222222222222221e+150} | {"error":"Fisher scoring algorithm did not converge. See 'help(rma)' for possible remedies."} | {"mu":6.666666666666666e+74,"se":1.4401645995840156e+75,"tau2":5.222222221684964e+150} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |
| exact-rare-events / ordinary | {"mu":-0.509168000528071} | {"mu":-0.509168000531792} | {} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |
| exact-rare-events / two | {"mu":0.6615669908211337} | {"mu":0.6615669908211357} | {} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |
| exact-rare-events / zero_cell | Script execution timed out after 20000ms | {"mu":-0.5804469792303588} | {} | not reproduced by the methods tried (20 s Node timeout) |
| gosh / dominant | {"mu":4.95,"se":4.999749993749687,"tau2":49.5} | {"mu":4.966442953020135,"se":6.103140351298748,"tau2":74} | {"mu":4.950000000000001,"se":4.999749993749687,"tau2":49.49999999999999} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |
| influence / huge150 | {"mu":6.666666666666666e+74,"se":1.7638342073763939e+75,"tau2":8.333333333333336e+150} | {"mu":6.666666666666663e+74,"se":1.763834207376393e+75,"tau2":8.33333333333333e+150} | {"mu":6.666666666666666e+74,"se":1.7638341986732369e+75,"tau2":8.33333324122778e+150} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |
| multilevel-ma / huge150 | {"mu":6.666666666666666e+74,"se":1.7638342073762932e+75,"tau2":8.33333333333227e+150} | {"mu":6.666666666666663e+74,"se":1.763834207376393e+75,"tau2":8.33333333333333e+150} | {"mu":6.666666666666666e+74,"se":1.7638341986732369e+75,"tau2":8.33333324122778e+150} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |
| multilevel-ma / large1000 | {"mu":-0.0003770281017977939,"se":0.010186480137295248,"tau2":0.03760828051239508} | {"mu":-0.00037702810180144895,"se":0.010186480137293404,"tau2":0.03760828051235816} | {"mu":-0.0003770281018212939,"se":0.01018648013827477,"tau2":0.0376082805316316} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |
| multilevel-ma / dominant | {"mu":4.949999999999999,"se":4.9997499937496865,"tau2":49.49999999999998} | {"mu":4.949999999999999,"se":4.999749993749687,"tau2":49.50000000000001} | {"mu":4.95,"se":4.9997499937496865,"tau2":49.5} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |
| multivariate-ma / huge150 | {"mu":6.666666666666666e+74,"se":1.7638342073763935e+75,"tau2":8.333333333333331e+150} | {"mu":6.666666666666663e+74,"se":1.763834207376393e+75,"tau2":8.33333333333333e+150} | {"mu":6.666666666666666e+74,"se":1.7638341986732369e+75,"tau2":8.33333324122778e+150} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |
| prediction-interval-ma / dominant_three | {"mu":2.359710021194216,"se":3.4228498949284694,"tau2":34.166666666666664} | {"mu":2.3483606474731653,"se":4.6144141287227916,"tau2":62.888888888888886} | {"mu":2.3597100211942155,"se":3.4228498949284694,"tau2":34.166666666666664} | All exposed finite fields within 1e-6 relative / 1e-12 at zero |

## Renewal and verification

The artifact reports initially fail full verification: raw comparison dispositions do not match reported counts. Its first-round summary/provenance/baseline remained historical even though its round-two ledger was new. The exact requested python -I invocation fails earlier with ModuleNotFoundError: report_checks, because isolated Python omits the script directory from sys.path. This is a pre-existing script packaging issue; verification checks are not weakened.

The proposal copies reviewed report data and the actual raw manifest, refreshes first-round dispositions/counts/numeric class cells, records the execution commit separately from source-equivalent main, preserves historical prose and records old/new changes here. Current first-round finite paired page/class cells are 84 versus 85; the lost cell is analyse-my-data/all_zero_or_one. Historical inventory/ranking and before/after coverage remain labelled lower bounds, not regenerated current-main coverage research. Three new index entries were copied from raw/inventory.json with no run credit (172 to 175 mapped pages). The report renderer preserves five first-round historical candidate groups (all have source repair notes); generic current candidate dispositions remain zero. The manifest covers its stated evidence.json/runs JSON scope, not R-session.txt/log text.

Production checked-against-r/index.html stays unchanged under the read-only constraint. Its replacement JSON island is generated into a scratch preview; publishing requires a later authorized change to that production file. The new date/commit and old/new table are in report prose, with all changes retained here.

Final validation results and the exact changed-file inventory follow below. Baseline tests: 7 passed, 3 skipped. The requested comparison checkout ra is at 68a5af631 and has no validation/r-coverage directory: the same pytest command there reports path not found/no tests. It cannot serve as a pristine-main comparator for these tests; the clean fxRC baseline is the available comparison.

| Component | Static input | Dynamically executed or derived |
|---|---|---|
| Cases | Deliberate recorded synthetic fixtures, never clinical study data | Node page engines and local R |
| Old dispositions | Committed first-round ledger; default agreement constrained by exact old counts | Per-key diff for all 387 generic and 328 round-two records |
| Historical inventory | Original evidence lower bound and ranking | Preserved explicitly; not relabelled as fresh |
| New reports | Reviewed historical prose and current compact ledger | Counts, CSV, deterministic Markdown and public JSON projection |
| Provenance | Recorded Git IDs / raw SHA256 manifest | Git source equivalence and full verifier checks |

## Final validation and file inventory

- Baseline: `PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 python -I -m pytest validation/r-coverage` → **7 passed, 3 skipped**, 10.89 s.
- After renewal, same command with `R_COVERAGE_TEST_RAW_DIR` pointing at the supplied raw artifact → **10 passed**, 16.63 s. This exercises full raw success plus tamper and unmanifested-file rejection.
- Full verification → **PASS**, 880 checks, zero skipped. Report-only → **PASS_REPORTS_ONLY**, 361 checks, 517 explicitly skipped raw checks. The full result is recorded in verification.json.
- Exact compact round-two ledger reproduced from artifact raw; all summary fields match after excluding execution-location metadata (`audited_commit`, local Node version, raw-output description). No missing computational dependency blocked report reproduction.
- Public builder `--check --page <scratch-preview>` → PASS. Offline Chrome preview at 390px and 1280px → PASS: 155 published entries, all totals, re-run date, filters, fixed NMA history, dose-response current outcomes, no horizontal overflow and no page errors. The shared forced-colors CSS request was blocked; forced-colors rendering was not covered.
- Initial preview harness attempts encountered an absent Playwright bundled browser, an exact-label selector issue and an asynchronous toggle assertion; installed Chrome, the existing select ID and waiting for toggle content resolved them without production edits.
- `ra` at 68a5af631 has no validation/r-coverage directory; pristine-main test comparison there is unavailable. Its test invocation failed with “file or directory not found”. No files there were changed.

First-round finite numeric coverage is **85 → 84**; round-two numeric coverage is **203 → 204**, leaving combined numeric page/class cells at **288**. Inventory is **172 → 175**, with no additional run credit. Historical candidate groups in the generated summary are **9 → 5** (five first-round narratives retained with repair notes, zero current round-two candidates). Current generic candidate_defect/candidate_range_refusal are both **0**. Those historical-group and current-disposition counts are different quantities.

| Committed path under validation/r-coverage | Why it changes |
|---|---|
| COVERAGE.md | Deterministic rebuild from renewed inputs and new round-two summary; current versus historical scope separated. |
| DIFFERENCES.md | Deterministic rebuild; new round-two outcomes, old/new generic counts and historical first-round repair notes. |
| README.md | Renewal scope, artifact mismatch, isolated-Python invocation and production-preview limitation. |
| coverage-round1.md | New date/commit and count comparison before explicitly historical narrative; three new inventory pages disclosed. |
| coverage.csv | New round-two numeric/attempt cells; analyse-my-data all-zero/one numeric cell removed; three inventoried but untested pages added. |
| differences-round1.md | Current generic count table before historical findings; source-backed repair notes, historical raw caveat. |
| inventory-metadata.json | Records the three raw-inventory additions and mixed snapshot ranking scope. |
| inventory.json | Adds assumption-sliders, checked-against-r and review-checker from the artifact inventory; no R credit. |
| provenance.json | Actual executed source hashes and source-equivalent e9fe806d9; actual execution c32b31b98 recorded separately. |
| raw-manifest.json | Exact new raw artifact file set, sizes and SHA256, including both rounds. |
| round1-baseline.json | New raw dispositions, difference counts, 84 numeric class cells, date/provenance, and three untested inventory states; historical coverage lower bounds retained. |
| round2-ledger.jsonl | All 328 artifact cases copied unchanged, including 17 changed dispositions and their numeric/error evidence. |
| round2-summary.json | Artifact round-two counts, environment and source provenance; no candidate page labels in this run. |
| runs/R-session.txt | Actual Ubuntu R/metafor session (trailing whitespace normalized in this report copy only); old Windows session retained in scratch old-reports. |
| summary.json | Deterministic combined summary: 175 mapped indexes, 715 generic configurations, current statuses and historical candidate distinction. |
| verification.json | Fresh full verification result for the new report/raw pairing; previous historical PASS replaced only after actual success. |

New file: `RENEWAL.md` — New analysis: all changed keys, causes/commits, 24 exact R errors, numeric reproductions, validation and limitations.

Unchanged production: all page engines, checked-against-r/index.html, workflow, test code and .gitignore. No staging, commit, push or network access. Artifact raw bytes remain unchanged and pass their exact manifest. Scratch is not tracked.

## Remaining limits / not done

- Direct `python -I validation/r-coverage/verify.py ...` still fails to import report_checks; the verifier source was not changed. Normal invocation and the README isolated launcher both verify this proposal.
- The production public JSON island was not replaced under the explicit read-only constraint. Preview: `.codex-scratch/fxRC/checked-against-r-preview.html`. Existing public-page tests have historical-snapshot assumptions that must change with a later production renewal; they were inspected, not altered or claimed passing against the new data.
- No original old raw bundle was recovered. Old generic dispositions come from committed prose constrained by exact counts; old engine numerical reproductions are labelled as such.
- Exact-rare-events/zero_cell Ubuntu agreement is not reproduced by the methods tried: local Node reaches its 20-second deadline while local R returns mu=-0.5804469792303588. No fault or numerical agreement is inferred.
- The old D05 UM.RS multiple-maxima supplemental calculation and D04 joint dominant fit were not locally rerun in this review. Their source repair commit and new recorded joint result are distinguished from the fully reproduced six old generic candidate records.
- The first-round rank/coverage history was not re-inventoried as fresh research; three added index entries come directly from the supplied raw inventory. No new seed effect was established; BLAS/compiler/platform attribution is supported but the exact numerical-library component was not isolated.
