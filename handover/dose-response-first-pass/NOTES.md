# After-release dose-response optimum patch

Base: `774dc2cd75f2d485f9bb48d776bf7e815c88b1d3`, detached scratch worktree. No push; original checkout's tracked files unchanged. Direct worktree creation could not write the shared Git metadata, so a local shared clone inside scratch owns the requested `dose-patch/wt` worktree.

REML/ML uses `check` when its likelihood gain exceeds 0.001. The warning and v4 export retain the original `stop` coefficients, covariance, likelihood, diagnostics and predictions. All live R quantities and tolerances use `stop`. Two small correlated starts are added for four or more terms, fixing sim_os RCS5 ML without changing fractional-polynomial check behavior. Refusals remain refusals; failed/lower searches retain the default.

## Results

Baseline reproduced: 394 successful REML/ML fits match stored dosresmeta 2.2.0 within repository tolerances; 99 gaps >0.001, 46 >1, 71 coefficient gaps >0.1 SE, 8 converged among the 99. Quick misses two maxima; original check misses sim_os RCS5 one-stage ML by 0.0122344. No polished likelihood loss beyond 1e-8 rounding tolerance. Max default/R discrepancy: 2.64206e-5 SE and 2.54796e-7 log-likelihood.

Final: 99 improved, 295 retained; zero lower page likelihoods and zero coefficient moves away from the best found maximum. Check reaches every best-known likelihood within 1e-6. Retained subthreshold gaps reach 0.000819516; this implements the requested threshold, not an assertion of exact equality for every retained fit. A global maximum is not guaranteed.

| Fit | Gain/default | Gain/R stop | Gain/earlier refined R |
|---|---:|---:|---:|
| alcohol_esoph quadratic 2stage ML | 3.311517 | 3.311517 | 0.000000 |
| coffee_mort RCS3 2stage ML | 0.072378 | 0.072378 | 0.072378 |
| oc_breast RCS5 1stage REML | 19.090729 | 19.090729 | 0.004256 |
| oc_breast RCS5 1stage ML | 23.722300 | 23.722300 | 4.619251 |
| sim_os RCS5 1stage REML | 1.129145 | 1.129145 | 0.084729 |
| sim_os RCS5 1stage ML | 1.417341 | 1.417341 | 0.012266 |

`fit-gains.csv` contains all 394 full-precision comparisons, raw likelihoods and timings. Earlier refined R means the supplied g8 multistart references, not a guaranteed global maximum. Slowest final Node default+check pair: 4397.033 ms (milk_mort RCS5 one-stage REML). Slowest requested Chromium page fit: 1414.800 ms (oc_breast RCS5 REML). Baseline check maximum here: 5484.038 ms; the earlier 309 ms was not reproduced.

## Validation

- Chromium/Chrome 159: 174/174 passed, including 724 stored combinations, accessibility, exports and live WebR. The nine new/updated convergence tests passed; six execute the adapter's script in installed R 4.6.0/dosresmeta 2.2.0, checking coefficients/predictions at 1e-6 SE and Wald statistics at 1e-5 relative. They assert numeric maxima, original warning values and actual JSON downloads. Native `Rscript` plus dosresmeta 2.2.0 is required; `RSCRIPT` overrides its executable.
- Node: 385/386 passed. The remaining failure is unchanged in the untouched head: alcohol_esoph FP(-1,3), one-stage REML, 1.56e-4 SE discrepancy versus a 1e-5 SE assertion. See `../STUCK_FAILURES.md`; no assertion/reference was weakened. Therefore the whole suite is not green.
- UTF-8/no BOM, JS/inline syntax, diff whitespace and forward-index/reverse-worktree patch application checks passed. Final page/warning screenshots inspected.

Commands and evidence remain in `../`: `node run-tests.cjs all`, `node run-tests.cjs unit`, `node replay.cjs`, `python audit.py`; logs, browser fit JSON, fresh R scripts, screenshots and replay data. Browser requests were served from exact worktree files through Playwright at http://127.0.0.1:8000 because another review owned that port. No external resources fetched. No push.

## Files and delivery

- `dose-response-ma/index.html`
- `dose-response-ma/validate/adapter.js`
- `hub/shared/tests/dose-response-exact-covariance.spec.mjs`
- `hub/shared/tests/rbug-dose-response-converge-note.spec.mjs`
- `shared/dose-response.js`

 5 files changed, 197 insertions(+), 116 deletions(-). Patch size: 44528 bytes.

Requested output directory `S:\cx-review-2026-12-26\out` denied writes. Deliverables are preserved here; copy the patch, this note and CSV to that directory outside this restricted session. Remaining technical work: resolve the pre-existing FP parity failure before claiming all tests pass.

| Item | Static/dynamic | Disclosure |
|---|---|---|
| Corpus/references | Static | Existing package data and supplied R references; sim_os is explicitly simulated validation data |
| Threshold/starts | Static | Requested 0.001 threshold; deterministic covariance starts, no dataset-name branches |
| Findings/exports | Dynamic | Actual engine, Chromium and R calculations; no fabricated research values |
| Failure guards | Test-only injection | Explicit thrown/lower-fit faults; never presented as research output |
