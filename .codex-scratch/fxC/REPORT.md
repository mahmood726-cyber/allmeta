# fxC confirmed-fault repair report

Scope: H011, H013, H014, H021, H022 only. All five reproduced on the initially clean checkout, branch `claude/project-thread-p2bqz2-hunt-fix-C`. Findings and input scripts in the hunt1 checkout were read only. No network access, commit, push or deployment was requested or performed. TEMP/TMP were set to this checkout's `.codex-scratch/fxC/tmp` for R, Node and browser runs.

## Evidence and hardcode disclosure

| Component | Static vs dynamic | Disclosure |
|---|---|---|
| Regression inputs | Static | Synthetic numerical diagnostic cases supplied by the findings, plus explicitly synthetic boundary/tie/scale checks; no real study identifiers or findings. |
| Reference JSON | Static, independently generated | `hub/shared/tests/unit/fxc-ipd-reference.R`, R 4.6.0: survival::coxph (Efron), independent ML/REML profile-score roots, exact H-squared identity, stats::cor.test Kendall inference, centered OLS and weighted lm. |
| Production estimates | Dynamic | Computed from supplied effects/variances/patients. No reference numbers embedded in production code. |
| Test comparisons | Static reference vs dynamic engine | 1e-6 deterministic and 1e-4 iterative, using normalized units for large-scale values. |

Reference generation: `& 'C:/Program Files/R/R-4.6.0/bin/Rscript.exe' hub/shared/tests/unit/fxc-ipd-reference.R`. Benign Windows locale and coxph tolerance warnings were emitted; the script completed. The H022 first case preserves the finding's exact literals rather than recomputing its last SE by reciprocal (which differs by one ulp).

The first eight unit tests were written and observed failing before any implementation edit (`failing-tests.txt`). The caller-refusal test was added and observed failing before its guard (`failing-caller.txt`). Final exact-input tests were also replayed against an unmodified HEAD snapshot: 9/9 fail (`baseline-exact-tests.txt`), then 9/9 pass on the changed page (`fixed-tests.txt`). `before.json` and `after.json` contain full numerical outputs, including additional consumers and controls.

All faults originate in inline engines in `IPD-Meta-Pro/ipd-meta-pro.html`. No shared external engine file was changed. Matching development functions were patched in the corresponding `dev/modules` files; their older unrelated algorithms and variance/tail conventions were preserved.

## H011 — Cox wrapper substitutes a null result

Root cause: fewer than five rows bypassed Cox fitting and returned beta=0/HR=1/SE=1/p=1. Failed or nonfinite lower-level fits were also replaced with finite defaults or a different crude fit.

Fix: identifiable small samples now use the existing Efron engine. Empty, unidentifiable and thrown fits return an explicit `error` without numerical estimates. The flexible-survival caller stops and notifies on refusal.

Files: live HTML; `dev/modules/02_09_survival-analysis.js`; five-line refusal guard in `dev/modules/02_18_network-meta-analysis.js`; shared new unit/reference/browser files listed below.

| Quantity | Before | After | Independent reference |
|---|---:|---:|---:|
| beta | 0 | -0.9406136421072088 | -0.9406136421072088 |
| hr | 1 | 0.3903882032022076 | 0.3903882032022076 |
| se | 1 | 1.2402583526701532 | 1.2402583526701532 |
| p | 1 | 0.4482107339824777 | 0.4482107339824774 |
| lower | 0.14086349409321727 | 0.034338938177158676 | 0.034338938177158766 |
| upper | 7.099071384231346 | 4.438196324335457 | 4.438196324335445 |

Tests: identifiable four-event and tied four-row cases; six-row null and ten-row tied controls; empty/no-event/constant-covariate refusal; injected engine exception; flexible-survival refusal propagation. The tied four-row HR changes from 1 to 0.5. The six-row genuine null retains HR=1 with its actual SE=0.8164965809, and the ten-row tied HR remains 1.8770145580.

Other users: same-page cause-specific hazards, `timeVaryingCox`, `runAnalysisOnSubset` (sensitivity), flexible-survival panel. Returned Cox summaries change wherever those callers receive these exact inputs. Only the wrapper and flexible-panel refusal presentation were exercised here; the validity of time-varying/counting-process modeling, sensitivity presentation and cause-specific modeling was not audited. The wrapper's pre-existing `aic: 0` and flexible-model AIC/BIC calculations were NOT validated or repaired; this work makes no model-fit claim about them. No other page's code or numbers changed.

## H013 — large-unit ML never enters the optimizer

Root cause: `change = threshold + 1` was smaller than the loop's scale-relative convergence floor before the first update. Both ML and REML use this helper.

Fix: initialize change to Infinity so convergence is tested after an actual update. Files: live HTML; `dev/modules/02_08_meta-analysis.js` first-step initialization. No optimizer redesign.

| Quantity | Before | After | Independent reference |
|---|---:|---:|---:|
| tau2 | 653333333333333400000 | 369144682680904200000 | 3.6914468268090314e+20 |
| pooled | 829493087.5576037 | 1366292303.340896 | 1366292303.3409002 |
| se | 15258487864.233831 | 11736635327.253597 | 11736635327.253582 |

Other affected result, explicitly checked: REML on the same large-unit input:

| Quantity | Before | After | Independent reference |
|---|---:|---:|---:|
| tau2 | 653333333333333400000 | 604933503582276200000 | 6.04933503582276e+20 |
| pooled | 829493087.5576037 | 888976464.8153368 | 888976464.8153348 |
| se | 15258487864.233831 | 14719056866.848787 | 14719056866.848787 |

Tests: ML and REML at scales 1, 1e10 and 1e-4 against separate profile-score roots. Unit-scale and small-scale tau2/mean/SE are unchanged (full outputs saved). Same-page main analysis, diagnostics/omission curves and webR comparison calls use these pooling methods. No other page loads this inline helper. Arbitrary-input global convergence, max-iteration handling and other estimators' behavior outside these checks were NOT established.

## H014 — H-squared capped at 1e10

Root cause: reconstructing H2 as 1/(1-I2/100) with a 1e-10 denominator floor both lost precision near I2=100% and imposed a cap.

Fix: use the direct definition 1+tau2/vTilde. Files: live HTML and `dev/modules/02_08_meta-analysis.js` H2 expression.

| Quantity | Before | After | Independent reference |
|---|---:|---:|---:|
| H2 | 10000000000 | 500000000000.00006 | 500000000000 |
| tau2 | 0.499999999999 | 0.499999999999 | 0.499999999999 |
| pooled | 0.5 | 0.5 | 0.5 |
| SE | 0.5 | 0.5 | 0.5 |

Tests: exact DL fixture, invariant tau2/pooled/SE, browser heterogeneity text at 1280/390 px. Other users: every same-page random-effects method using `_buildRandomResult`, including ML and REML; H2 can change while pooled effects remain identical. No other page's numbers change. Cases where floating-point overflow makes H2 nonrepresentable, and the development module's pre-existing absolute variance floor, were NOT repaired or certified.

## H021 — Begg residual variance

Root cause: residual standardization used sqrt(vi), omitting the pooled-mean variance. The same routine also lacked Kendall tau-b/tie-corrected asymptotic inference.

Fix: use sqrt(vi - 1/sum(1/vi)), tau-b and tie-adjusted score variance. Undefined correlation returns an error and nonfinite statistics, which the main panel renders as Not estimable. Files: live HTML; `dev/modules/02_12_publication-bias.js`.

| Quantity | Before | After | Independent reference |
|---|---:|---:|---:|
| tau | -0.3333333333333333 | 0 | 0 |
| z | -0.6793662204867574 | 0 | 0 |
| p | 0.4969058475647682 | 1 | 1 |

Other checked inputs (same variance vector [1,4,9,16] for the first five), with p-value changes:

| Effects | Before p | After p | R p |
|---|---:|---:|---:|
| [1, -2, -3, -3] | 0.4969058475647682 | 1 | 1 |
| [2, -1, -3, -3] | 0.1742313882480252 | 0.4969058475647682 | 0.496905847564768 |
| [-2, 0, -3, -3] | 0.4969058475647682 | 1 | 1 |
| [-2, 1, -3, -3] | 1 | 0.4969058475647682 | 0.496905847564768 |
| [-1, 3, -3, -3] | 0.4969058475647682 | 1 | 1 |
| [-1, -1, 1, 2, 2] | 0.05004352124870501 | 0.026888454103745733 | 0.02688845410374578 |

Last row uses variances [1,1,4,9,9] and tests tied residuals/variances. Equal-variance rank correlation is explicitly refused. Other user: the same page's publication-bias panel. No shared rank-test engine was modified, so H002 and other pages' implementations remain outside this repair. Exact Kendall p-values and exhaustive tie configurations were NOT checked.

## H022 — Egger cancellation at nearly equal SEs

Root cause: raw weighted cross-products canceled in the regression denominator; uncentered predictions also amplified residual error.

Fix: center predictor and response, form centered weighted covariance and residuals, and transform intercept covariance back to the original origin. Singular inputs return an explicit error. Files: live HTML; `dev/modules/02_06_stats.js`; error propagation in `dev/modules/02_12_publication-bias.js`.

| Quantity | Before | After | Independent reference |
|---|---:|---:|---:|
| intercept | -59999999.833333336 | -80000000.33333334 | -80000000.33333334 |
| se | 26457513.77208376 | 23094011.344935313 | 23094011.344935317 |
| t | -2.267786775061284 | -3.464101542968971 | -3.4641015429689705 |
| p | 0.2643943522085083 | 0.17891237855622621 | 0.17891237855622646 |

Tests: exact supplied first input plus reciprocal-precision fixtures at offsets 6e7, 9e7 and 1e9, ordinary weighted regression vs lm, and equal-precision refusal. The latter additional fixtures are independently generated and are not claimed bit-identical to every hunt1 auxiliary case. Before/after outputs are saved. In particular, 9e7 and 1e9 go from nonfinite values to finite reference-matching results. The ordinary weighted regression agrees with R before and after. Live `Stats.linearRegression` has only the Egger caller; obsolete development code contains other users. No other live page's numbers change. General multi-predictor regression and other raw-cross-product routines were NOT audited.

## Copies and similar code deliberately NOT fixed

- Historical extracted diagnostics: `IPD-Meta-Pro/dev/tests/temp_js.js`, `temp_js_check.js`, `temp_network_probe.js`, `temp_syntax_check.js`. They retain copies of older regressions/rank tests/wrappers. They are not the served page or patched development modules.
- `IPD-Meta-Pro/legacy/unreachable-kmeans-block.txt` has a wrapper caller, not a repaired statistical engine.
- Other raw-cross-product routines in the live HTML and `dev/modules/02_18_network-meta-analysis.js` were found by repository-wide git grep. They have different callers/contracts and were not replaced wholesale.
- Similar expressions in `Pairwiseai/_archive/app_fixed.js`, `_archive/app_test.js`, `expert_upgrade_additions.js`; dosehtml v18.2/v18.3 pages and their e156 asset copies; `nma-dose-response-app/app.js`, `Submission/app.js`, `backup_2026_01_13/app.js`, `beyond_r_comprehensive.js`, `beyond_r_part2.js`, `rsm_editorial_revisions.js`, `rsm_editorial_v2.js` were not numerically investigated or changed.
- `heterogeneity/tau2-more-panel.js` and `shared/copas-core.js` also contain threshold+1 initializations, but no matching IPD large-unit loop guard was found there. `gosh/estimators.js` already initializes change to Infinity. No claim is made that these unrelated routines are faulty or fixed.
- The development modules predate other live-page repairs (including variance floors, weighted residual-variance and tail evaluation conventions). Only the requested defect expressions/branches were updated there; they are not certified as interchangeable with the entire current live engine.

## Verification status

- New tests/references: `hub/shared/tests/unit/fxc-ipd-regressions.test.mjs`, `fxc-ipd-reference.R`, `fxc-ipd-reference.json`; browser: `hub/shared/tests/fxc-ipd-regressions.spec.mjs`.
- Targeted unit tests: 9/9 pass. Broad affected-unit selection: 251 tests, initially 246 pass, four failures and one skip. The line-ending failure was corrected by preserving CRLF and its five-test file passes. Remaining three failures reproduce on baseline: CART continuous subgroup interaction fixture, and CSV source-pattern checks for citation-chaser and cumulative-subgroup. No unrelated production fixes were made. Logs: `affected-unit-tests.txt`, `baseline-unrelated.txt`, `fragility-after.txt`.
- Final affected-engine regression run: 43/43 pass (`engine-final.txt`), including all nine new tests and existing B12, proportional-hazards and fragility checks. Five changed development modules pass `node --check`.
- Browser runs: all 63 selected IPD tests were run. The initial run had 59 passes, two overly strict exact-equality assertions for H2 (Chromium differed by one ulp), and two missing-netmeta failures. After applying the specified normalized tolerance, focused 1280/390 px regressions pass 2/2 (`browser-focused.txt`); the final bounded run excluding only Net Heat passes 61/61 (`browser-final.txt`). The two Net Heat tests remain unverified: offline webR reports no package called netmeta. No network/package install attempted. `browser-tests.txt` preserves the full first-run output.
- Browser configuration `.codex-scratch/fxC/browser.config.cjs` uses ALM_BASE_URL=http://127.0.0.1:8137, starts this checkout's server, compares served page bytes to disk, and blocks external requests through an unavailable localhost proxy. Existing display specs and new numerical display checks cover 1280/390 px. The initial runner finished its tests but hung during server cleanup; after the bounded rerun, only the verified owned Python server (matching command, port and cwd) was terminated. Both runners then exited. No global browser or driver cleanup was used.
- `git diff --check` passes after preserving original line endings and EOF conventions. No BOM introduced.
- No Overmind run, release, full-portfolio verification, external data validation, or claim of complete advanced-module statistical correctness.

## Commands and cleanup

```powershell
node --test hub/shared/tests/unit/fxc-ipd-regressions.test.mjs
node --test hub/shared/tests/unit/fxc-ipd-regressions.test.mjs hub/shared/tests/unit/b12-ipd-review.test.mjs hub/shared/tests/unit/bt5-ipd-proportional-hazards.test.mjs hub/shared/tests/unit/rbug-refpkg-ipd-fragility.test.mjs
# Broader unit selection: git grep -l -e IPD-Meta-Pro -e lane-harness -- hub/shared/tests/unit/*.test.mjs, plus the new test; node --test --test-concurrency=2.
$env:ALM_BASE_URL='http://127.0.0.1:8137'
$env:NODE_OPTIONS='--require=./.codex-scratch/fxC/resolve-playwright.cjs'
node hub/shared/tests/node_modules/@playwright/test/cli.js test --config .codex-scratch/fxC/browser.config.cjs
# Final pass reused the owned local server and excluded only the already-recorded offline Net Heat failures:
node hub/shared/tests/node_modules/@playwright/test/cli.js test --config .codex-scratch/fxC/browser.config.cjs --grep-invert 'Net Heat' --output .codex-scratch/fxC/browser-final-results
git diff --check
```

Cleanup: the owned local server is stopped and the generated root debug.log was removed. The temporary `hub/shared/tests/node_modules` junction REMAINS: automatic approval review rejected both the validated nonrecursive Directory.Delete operation and the separate native PowerShell Remove-Item operation, reporting only "blocked by policy". No permission escalation is available in this session. The F:/allmeta/hub/shared/tests/node_modules target was not deleted or modified by cleanup. No files were staged or committed; scratch evidence is intentionally untracked.
