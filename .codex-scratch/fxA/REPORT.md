# H005 / H006 / H007 local repair report

Checkout: `S:/cx-review-2026-12-26/fxA`; branch `claude/project-thread-p2bqz2-hunt-fix-A`.
Baseline HEAD: `55917301337d9a5f55930390ce257ca658211502`.
Read-only hunt evidence: `../hunt1/.codex-scratch/hunt1/FINDINGS.md`, H005–H007; `pairwise-ui.cjs`, `pairwise-ui-reference.R/.json`, `analyse-dominant-browser.cjs`, `probe1-reference.R/.json`, and `browser.cjs`. The exact fault inputs were reproduced through this checkout’s actual UI before editing production code. The unrelated analyse-my-data branch of the H007 reproduction script was not run.

## Scope and independent evidence

Production edits are confined to `Pairwiseai/app.js` and `Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html`. The latter is the hub destination through `main-screen.html`. `fast.html` is the sole HTML consumer of the changed external app.js (source inventory: `copies.json`). No shared engine file was changed: `shared/ma-core.js` already uses a positive-term DL coefficient when raw subtraction cancels. Pairwise’s local DL and typical-variance copies bypassed that implementation.

New reviewable tests/reference files:

- `hub/shared/tests/unit/pairwise-h005-h007.test.mjs`
- `hub/shared/tests/unit/pairwise-h005-h007-reference.R`
- `hub/shared/tests/unit/pairwise-h005-h007-reference.json`
- `hub/shared/tests/pairwise-h005-h007.spec.mjs`

The R script uses independent closed forms and R’s qnorm, not the JS engine or hunt results. It ran in R 4.6.0 before the failing tests. Expected values are stored in the reference JSON. Absolute tolerances: 1e-6 deterministic; 1e-4 EB iteration. All new inputs are diagnostic fixtures, not claims about clinical studies; there are no new NCT IDs, PMIDs, DOIs, study dates or empirical findings.

| Item | Static versus dynamic disclosure |
|---|---|
| Exact diagnostic input rows | Static, explicitly diagnostic; copied from H005–H007 |
| Expected numbers | Independently computed closed forms in the R script; stored JSON, not tuned to JS |
| Production estimates | Dynamic from user input; no fixture-specific branch or precomputed answer |
| Numerical limits | Existing EB Q tolerance retained; 1100 finite bracket-expansion guard refuses failure; DL threshold follows existing shared-core technique |
| Report numbers | Read from before-after.json and actual after-ui.json |

## H005 — EB bracket cap and false fallback

Exact input: yi=[-100,0,100], vi=[1,1,1], EB, Wald, HKSJ off.
Root cause: the upper bracket stopped at 1280 without enclosing the Q(tau2)=k−1 root. The UI still pooled it and said “Fell back to DL estimate” even though it had not done so.
Fix: expand the bracket until it encloses the root, with finite checks and a bounded expansion guard. Invalid/nonconverged primary fits now raise an explicit refusal; pooling also rejects a nonconverged fit object. No replacement estimator is silently substituted.
Files: both production files; EB tests, fit-validity tests and both-page browser checks in the new test files above.

| Quantity | Before | After | Independent R / closed form |
|---|---:|---:|---:|
| tau2 | 1280 | 9999.000015258789 | 9999 |
| theta | 0 | 0 | 0 |
| se | 20.66397831977183 | 57.73502696301091 | 57.73502691896257 |
| ci_lower | -40.50065360353327 | -113.1585743865307 | -113.1585734076171 |
| ci_upper | 40.50065360353327 | 113.1585743865307 | 113.1585734076171 |

Convergence changes false → true on this input; the invented DL-fallback message is gone. Same engine-number changes apply to fast.html through app.js, independently recorded in before-after.json and after-ui.json. No other shared-core consumer changes.
Tests: initially failed for both copies (unit-before.txt); final EB unit and browser assertions pass. Not checked: arbitrary extreme-scale EB inputs, every optional panel, or alternate legacy copies listed below.

## H006 — blank treatment event count invented as zero

Exact binary OR/DL/Wald rows: `missing,,100,10,100`; `second,20,100,10,100`; `third,30,100,10,100`.
Root cause: getStudyData changed failed numeric parsing to zero; binary validity allowed that invented event count. runAnalysis filtered invalid rows without requiring the user to correct/remove them.
Fix: blank/malformed/nonfinite numeric cells remain NaN; integer columns require an integer; binary event counts must be nonnegative. Explicit zero stays valid. runAnalysis refuses any invalid row, names its row number, clears the prior primary result, and displays a warning. This intentionally does not silently compute the two-complete-study result.
Files: both production files (getStudyData, data summary, runAnalysis); missing-value/explicit-zero/negative/fractional/malformed-cell unit tests; both-page browser tests, including a prior valid run followed by refusal.

| Quantity | Before (invented zero) | After | Independent comparator |
|---|---:|---|---|
| Incomplete row | valid; events_t=0 | invalid; missing retained | Missing event has no defined OR |
| Primary k | 3 | no fit | 2 only if user explicitly removes row 1 |
| Pooled log OR | 0.39948358227237357 | no result | complete rows only: 1.092495552419971 |
| SE | 0.7150214471255928 | no result | complete rows only: 0.2879561418604534 |
| tau2 | 1.0530590137534361 | no result | complete rows only: 0 |
| 95% CI | [-1.001932713321692, 1.800899877866439] | no result | complete rows only: [0.5281118852463762, 1.656879219593566] |

The data summary counts only the two valid rows / 400 participants and explicitly says analysis is blocked. No pooled result is emitted. Both the primary bundle and fast.html were tested at 1280 and 390 pixels; screenshots show the complete warning. Parsing is shared by table data types, so strict finite/integer parsing also applies to their numeric columns; exhaustive tests of those other input layouts were not done.
Tests: initially failed for both copies; final unit/browser tests pass. Not checked/fixed: separate CSV-import handlers (some retain their own parseInt/zero coercion), other import formats, or every old export panel. This repair specifically covers the supplied study-table UI reproduction.

## H007 — cancelling DL coefficient and silent fixed-effect substitution

Exact input: yi=[0,10], vi=[1e-20,1], DL, Wald, HKSJ off.
Root cause: C=sum(w)−sum(w²)/sum(w) cancels to zero; DL reports Infinity as converged, then calculatePooledEstimate replaces nonfinite tau2 with zero. The independent typical-variance subtraction also cancels, printing I2=0.
Fix: use a shared local coefficient helper in DL and I2, summing positive cross terms when cancellation/weight-square overflow is detected. Nonfinite/unresolvable coefficients and invalid/nonconverged pooled fits are refused. The same helper is present in both maintained copies. Primary validity is checked before downstream work.
Files: both production files (pairwiseDLCoefficient, estimateTau2_DL, calculatePooledEstimate, calculateI2Metafor, runAnalysis), plus the reference/unit/browser files above.

| Quantity | Before | After | Independent R / closed form |
|---|---:|---:|---:|
| C | 0 | 2 | 2 |
| tau2 | Infinity | 49.5 | 49.5 |
| theta | 1e-19 | 4.95 | 4.95 |
| se | 1e-10 | 4.999749993749687 | 4.999749993749687 |
| ci_lower | -1.959963999e-10 | -4.849329996749613 | -4.849329919453745 |
| ci_upper | 1.959964001e-10 | 14.74932999674961 | 14.74932991945375 |
| I2 | 0 | 99 | 99 |

Other affected users: fast.html has the same engine-number changes. Internal DL consumers (e.g. cumulative analysis and DL-started estimators) use the stable coefficient too; the affected unit suite checks existing reference results. Ordinary [0,2]/[1,1] and homogeneous [0,0]/[1,1] pools remain unchanged in the recorded before/after snapshots.
Related explicit compatibility case: a one-study cumulative prefix formerly produced tau2=NaN and relied on the silent FE substitution. It now returns tau2=0 with the note “One study: heterogeneity not estimable”; its pooled effect=2 and SE=2 for [2]/[4] remain unchanged. A new closed-form regression test and the existing cumulative rma reference test cover this. The primary UI still requires at least two studies.
Tests: original H007 and invalid-fit tests failed in both copies; final tests pass, including reversed study order. Not checked: every ill-conditioned multi-study input, downstream clinical interpretation for these artificial extreme fixtures, or all higher-level estimator sensitivities.

## Verification and limits

- Before production changes: exact UI reproductions saved as pairwise-ui.json and dominant-before.json; new unit tests: 8 fail / 2 pass (unit-before.txt); new browser tests: 4 fail (browser-new-before.txt). Existing affected browser specs: 16 pass (browser-before.txt).
- Final affected unit suite: 208 pass / 0 fail (affected-unit-final.txt). New focused tests: 12 pass / 0 fail after the stored singleton reference was added (unit-final.txt).
- Existing browser specs: rbug-dmmv-pages.spec.mjs, rbug-msem-b-pairwiseai-metareg.spec.mjs, rbug-msem-c-pairwiseai-threelevel.spec.mjs; all 16 pass after production changes (browser-after-3.txt and browser-final.txt).
- New browser spec: both bundle and fast pages, 1280 and 390 px, all 4 pass (browser-verified.txt). Intermediate harness errors were corrected: the result field is het, return to Data before editing, and set the existing visited flag to prevent the first-run tutorial intercepting clicks. No numerical function was replaced in browser tests.
- Screenshots in verified-browser-results; primary bundle screenshots at both widths visually inspected. This verifies warning visibility, not a complete responsive-layout/accessibility audit.
- Server: python -m http.server 8765 --bind 127.0.0.1 --directory S:/cx-review-2026-12-26/fxA. ALM_BASE_URL=http://127.0.0.1:8765. Root index response compared byte-for-text with this checkout. Browser remote requests blocked by routing and/or an unreachable loopback proxy with localhost bypass. No external network used.
- TEMP and TMP pointed to .codex-scratch/fxA/tmp on S:. Offline Playwright dependencies came through the requested temporary junction. No install, push, commit, deployment, portfolio status promotion or external workbook edit.
- git diff --check passes; production diff is confined to the two files named above. R printed locale startup warnings but completed the reference script successfully.
- Encoding check: both production files decode as UTF-8. app.js already had a UTF-8 BOM at HEAD and retains it; no BOM was added. The bundle and new reference/test/report files use UTF-8 without BOM. The initial blanket no-BOM assertion failed on this pre-existing app.js BOM; baseline comparison confirmed it was unchanged.
- No claim of a full repository test run, Overmind certification, arbitrary-input numerical robustness, or correctness of every legacy panel.

## Copies explicitly not fixed

The following tracked files contain named DL/EB engine copies or variants and were left unchanged. They are not covered by a claim that H005–H007 are fixed everywhere. Truthcert1 already delegates EB to its PM routine but retains its own DL/I2 code. The six obsolete top-level Pairwise pages are replaced by redirects during Pages packaging via scripts/redirect_old_pairwise.sh; their source copies remain in this checkout. No deployment was performed.

- `Pairwiseai/TruthCert-PairwisePro-v1.0-dist.html`
- `Pairwiseai/TruthCert-PairwisePro-v1.0-min.html`
- `Pairwiseai/TruthCert-PairwisePro-v1.0-optimized.html`
- `Pairwiseai/_archive/TruthCert-PairwisePro-v1.0-bundle.backup-20260118-215949.html`
- `Pairwiseai/_archive/TruthCert-PairwisePro-v1.0-bundle.backup-20260118.html`
- `Pairwiseai/_archive/TruthCert-PairwisePro-v1.0-bundle.backup-pre-features.html`
- `Pairwiseai/_archive/app_beautified.js`
- `Pairwiseai/_archive/app_fixed.js`
- `Pairwiseai/_archive/app_test.js`
- `Pairwiseai/app.min.js`
- `Pairwiseai/e156-submission/assets/Main screen.html`
- `Pairwiseai/e156-submission/assets/TruthCert-PairwisePro-v1.0-bundle.backup-20260118-215949.html`
- `Pairwiseai/e156-submission/assets/TruthCert-PairwisePro-v1.0-bundle.backup-20260118.html`
- `Pairwiseai/e156-submission/assets/TruthCert-PairwisePro-v1.0-bundle.backup-pre-features.html`
- `Pairwiseai/e156-submission/assets/TruthCert-PairwisePro-v1.0-bundle.html`
- `Pairwiseai/e156-submission/assets/TruthCert-PairwisePro-v1.0-dist.html`
- `Pairwiseai/e156-submission/assets/TruthCert-PairwisePro-v1.0-min.html`
- `Pairwiseai/e156-submission/assets/TruthCert-PairwisePro-v1.0-optimized.html`
- `Pairwiseai/e156-submission/assets/pairwise-pro-v2_2_evalue (5).html`
- `Pairwiseai/pairwise-pro-v2_2_evalue (5).html`
- `Truthcert1/app.min.js`
- `dosehtml/archive/pairwise-pro-v2_2_evalue (5).html`

Additional out-of-scope observation: fast.html still uses app.js’s older MD display path, which exponentiates MD. after-ui.json records its displayed numbers; the corrected raw pooled numbers do not certify that old display. The primary bundle uses its separate corrected formatter. This pre-existing display issue was not changed as part of H005–H007.

## Reproduction commands

Run from the checkout root with TEMP/TMP on S: and the local server running:

```powershell
& 'C:/Program Files/R/R-4.6.0/bin/Rscript.exe' hub/shared/tests/unit/pairwise-h005-h007-reference.R
node --test hub/shared/tests/unit/pairwise-h005-h007.test.mjs hub/shared/tests/unit/pairwiseai-r-validation.test.mjs hub/shared/tests/unit/pairwiseai-r-validation-rref.test.mjs hub/shared/tests/unit/pairwise-metareg-constant-covariate.test.mjs hub/shared/tests/unit/relpkg-power-fix-pairwiseai-ois.test.mjs hub/shared/tests/unit/rbug-dmmv-fix-pairwise-nnh-and-exports.test.mjs
$env:ALM_BASE_URL='http://127.0.0.1:8765'
node hub/shared/tests/node_modules/@playwright/test/cli.js test -c .codex-scratch/fxA/browser.config.mjs pairwise-h005-h007 rbug-dmmv-pages rbug-msem-b-pairwiseai-metareg rbug-msem-c-pairwiseai-threelevel
```

Cleanup completed: stopped this checkout's local Python server; removed the temporary `hub/shared/tests/node_modules` junction; confirmed `F:/allmeta/hub/shared/tests/node_modules` still exists; removed the Chromium-created root `debug.log`. No files were staged or committed. `.codex-scratch` remains local and untracked.
