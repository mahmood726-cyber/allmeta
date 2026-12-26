# P23 POTH parity batch

Scope: app-local input/output usability, no new estimators or changed statistical computations. No network, installations, commits, pushes, resets, checkouts or cleans. Protected shared files are read-only and unchanged. No outside-worktree project/workbook access: the task's explicit scope overrides the general session-start instruction. Reviewer owns verification and commit. Package `poth_0.3-0` was not executed; package comparisons below are **TO_CHECK_IN_R**.

## A. Limitation inventory and disposition

Inspected the original complete `poth/index.html`, searched limitation/not offered/not supported/only/cannot and related negative/restrictive language, and enumerated `poth/*.md` / `poth/README*`. There were no Markdown or README files in the app folder. Locations below refer to original lines and recognizable text so later insertions do not invalidate the inventory. Not every restriction should be removed: mathematical requirements and honest interpretation warnings remain.

| Original location / restriction | Disposition | Reason or change |
|---|---|---|
| Lines 8, 66: low POTH makes “ranked best” uninformative; should not be claimed | REMAINS | Interpretation guard, not a missing UI feature. No comparative-effect evidence added. |
| Lines 69–74: SUCRA / P-score input, one score per line; fraction/percentage ranges; at least two treatments; centring | REMAINS for score requirements; REMOVED for manual-entry-only workflow | CSV paste and UTF-8 file upload added. Existing numerical parser and percent conversion unchanged. |
| Line 79: subsets require recomputed SUCRAs, not slicing full-network scores | REMAINS | Subset re-ranking requires additional statistical work; rows 21–22 are explicitly deferred. |
| Line 87: validation limited to networks netmeta can rank; centred formula differs from R for off-centre means | REMAINS | Historical validation claim retained, not revalidated here. Package script explicitly discloses the formula difference and makes no parity assertion. |
| Lines 93–95: whole numeric token required; invalid entries stop computation, no dropping/clamping | REMAINS | Fail-closed validation protects treatment count and results. |
| Lines 102–106: name is everything after separator; decimal commas ambiguous | REMAINS in original parser; REMOVED as an unaddressed CSV ambiguity | Explicit CSV import handles quoting and refuses decimal-comma ambiguity with line/field guidance. Original paste behavior is preserved. |
| Lines 109–110: unrepresentably small values refused | REMAINS | Prevent silent underflow to zero. |
| Lines 118–135: decimal-comma refusal only in specific whole-list case, otherwise note | REMAINS | Preserve previously accepted numbered-treatment inputs and every existing calculation. CSV path has its own documented stricter format. |
| Lines 139–145: mark every percentage or none; auto-detect whole-list percent scale | REMAINS | Avoid silently mixing scales. CSV normalized data pass the same validation. |
| Lines 148–155: range and duplicate-treatment restrictions | REMAINS | Data integrity checks; no estimator change. |
| Lines 161–164: cannot establish a leader is ahead; relative effects and intervals needed | REMAINS | Scores alone cannot establish comparative clinical benefit. |
| Lines 172–182: not computed for malformed rows or insufficient treatments | REMAINS | Fail-closed behavior; exports are disabled for invalid/stale results. |
| Result mean warning, cap warning, rounding/order/ties disclosure | REMAINS | Explain the existing calculation; all original result HTML is snapshot-protected. |
| No CSV/JSON reproducibility export controls | REMOVED | Both formats contain original/normalized input, all engine results, settings, versions, reference constants, warnings and checksum. CSV stores field/JSON-value records to preserve nested data and precision. |
| Existing R download uses base R rather than poth package | REMOVED for package replay availability | Separate package script calls `poth::poth(x = scores)` using normalized scores, checks the package version and reports session information. Existing base-R parity check is unchanged. Off-centre parity remains explicitly unclaimed. |
| Import/export controls and errors absent from accessible flow | REMOVED for these new controls | Native labelled controls, keyboard-accessible details/buttons, live status, disabled invalid exports. Existing live result region retained. No claim of a complete accessibility audit. |

New explicit scope limits: CSV import requires two columns (`score,treatment`, optional header), refuses multiline fields and decimal commas, and is not a matrix importer. Numeric treatment names in ambiguous headerless CSV require a header or quoted name. Export checksum requires Web Crypto (localhost/HTTPS); failure is visible, never silently omitted. SHA-256 detects content changes; it is not an authenticity signature. A local undeployed build can carry the existing zero SHA; exports retain it rather than invent provenance. The package replay requires a separately installed target version and does not install anything.

### Class-a audit rows: listed, not implemented

| Row | Feature | Disposition |
|---|---|---|
| 7 | R uncentred POTH beside page POTH | REMAINS: would introduce a new computed result. |
| 8 | Rank-probability matrix input | REMAINS: no new statistical input path; existing shared helper untouched. |
| 9 | Rankogram ranking matrix input | REMAINS: matrix interpretation deferred. |
| 10 | MCMC samples / rankMCMC | REMAINS: sample parser and tie convention require validation. |
| 11 | Relative effects and SE matrices | REMAINS: P-score derivation out of scope. |
| 12 | Fitted network / study contrasts | REMAINS: no new fitted-model integration. |
| 13 | small.values direction | REMAINS: depends on effects/sample input. |
| 14 | Common/random pooling | REMAINS: depends on fitted network input. |
| 15 | Ranking matrix in summary | REMAINS: depends on matrix/sample input. |
| 16 | Leave-one-out table | REMAINS: needs supported non-vector data and new calculations. |
| 17 | Leave-one-out signed-bar plot | REMAINS: depends on row 16. |
| 18 | Best-k cumulative table | REMAINS: vector re-ranking is not supplied. |
| 19 | Best-k sort option | REMAINS: changes cumulative calculations. |
| 20 | Best-k plot | REMAINS: depends on row 18. |
| 21 | Subset by treatment names | REMAINS: needs recomputation within subset. |
| 22 | Subset by top/bottom k | REMAINS: needs subset ranking semantics and calculations. |

## B. User-facing advantages and R comparison

| Advantage delivered | Same input in poth 0.3-0 |
|---|---|
| CSV paste/file import with quoted treatment names, original CSV preservation and specific line/field refusals for malformed quotes, extra fields, missing fields, invalid score tokens and decimal commas | **TO_CHECK_IN_R**: CSV text is not the vector/matrix API in the supplied audit. R users would ordinarily import and validate upstream; exact package behavior on these malformed inputs was not executed. No claim that R lacks its own numerical checks. |
| One-click CSV/JSON reproducibility bundle with full precision, inputs, settings, app/build versions and verifiable SHA-256; stale/invalid results cannot be exported | **TO_CHECK_IN_R**: the supplied API audit does not establish an equivalent one-click bundle. R can implement serialization/checksumming in a separate workflow; package-native behavior remains unverified. |
| Downloadable version-guarded package replay script alongside existing page-formula base-R check; formula-convention warning is visible before download | **TO_CHECK_IN_R**: supplied source evidence says R's uncentred formula can differ on off-centre vectors. Script generation is tested; package execution is not. |

These are workflow advantages over using the package API directly, not a claim of superior statistical coverage.

## Static versus dynamic hardcode disclosure

| Item | Kind | Evidence / transformation |
|---|---|---|
| Default example and all statistical formulas | Existing static fixture / engine | Original page and unchanged `shared/poth.js`; original result HTML captured before implementation. |
| Results and treatment rows | Dynamic | Existing `parse` then unchanged `AlmPOTH.poth`; exports copy results, not recompute an estimator. |
| App export schema/version and package target | Static identifiers | `p23-transfer-1`, schema 1 and requested package 0.3-0; no invented deployed commit. |
| Build version/SHA | Dynamic read of existing build metadata | `AlmBuildInfo`; unknown/zero values remain explicit. |
| Display precision/bands, median/network count and DOI | Existing static page settings/reference | Copied from original page, not new research findings or independently revalidated claims. |
| SHA-256 | Dynamic | UTF-8 bytes of `JSON.stringify(payload)`; independently checked using Node crypto. |
| Regression HTML fixture | Static test artifact | Captured from the original live page script in a Node VM, not used by production code. |

## C. Tests and execution record

Environment preflight: current worktree; original git status clean; Node v24.15.0, Python 3.13.13, pytest 9.0.3. Existing folder had Python tests, not `.cjs` tests. Added Node `node:test` / strict-assert tests following the adjacent P23 Node contract style; no dependencies installed. All new file content is UTF-8 without BOM.

Tests-first run before implementation: `node --test poth/tests/parity-batch.cjs` exited 1: **5 tests, 1 passed, 4 failed, 0 skipped**. Passed: original default HTML snapshot. Expected failures: CSV import success, CSV refusals, export payload/checksum/script, labelled controls/export invalidation (missing implementation/controls). The first inline baseline-capture attempt failed due Windows command quoting; replaced by a temporary file-based recorder, which succeeded and was removed after capture. The fixture is not regenerated during tests.

Final verification (completed; no skipped tests):

| Command | Observed output | Exit |
|---|---|---|
| `node --test poth/tests/parity-batch.cjs hub/shared/tests/unit/p23-lim-poth-contract.test.mjs` | `tests 22; pass 22; fail 0; skipped 0` | 0 |
| `python -m pytest poth/tests -q --basetemp=.pytest_cache/poth-batch-tmp` | `32 passed in 616.37s (0:10:16)` | 0 |

The Node total comprises six new app tests and sixteen existing engine contracts. The original five app tests were written and run red before implementation; the quoted-name punctuation case was added during review. The Python total includes the existing folder tests and the new real-browser upload/download test. The browser test reads actual JSON, CSV and R downloads, checks their shared checksum, verifies original CSV preservation, refuses malformed input, disables stale exports, restores the default example and asserts no page JavaScript errors. It blocks non-local browser requests. The test server uses `127.0.0.1:8000` with explicit socket cleanup.

Default-number preservation: `poth/tests/default-result.html` was captured from the original inline page script before implementation. The regression compares the entire result HTML byte-for-byte, including POTH, every score, mean, treatment count, gauge position, bar widths and reference scale. The header/footer numbers were not edited. The statistical engine, original numeric parser, band calculation and result renderer are unchanged.

Intermediate results are not hidden: an additional partial-implementation Node run reported 3 passed / 2 failed, then 4 passed / 1 failed after controls were wired; the engine-plus-app run at that stage reported 20 passed / 1 failed. The remaining failure was decimal-comma diagnostic precedence (a semicolon header was rejected before the bad score line). That was fixed without changing statistical calculations. The first Python attempt stopped at collection with one error (`ModuleNotFoundError: No module named 'test_lim_fixes'`); the new test's fixture import was corrected to the repository-qualified module. No browser assertions ran in that attempt.

One final edit-tool call failed with `fs sandbox helper did not stop after its response`, after partially applying the patch. Its planned test command did not start. The partial state was inspected, the remaining edits were completed with idempotent local UTF-8-without-BOM writes, and the successful final commands above ran afterward. No unresolved test failures remain.

Second-pass review: package target/version labels, formula-convention warning, input scale, full-precision serialization, checksum coverage and inherited reference constants were checked against local source. No new statistical estimator, research identifier, study date or research result was introduced. The source citation and historical validation claim were not independently revalidated.

Not done: execution against `poth_0.3-0`, external source checks, WebR/network verification, full accessibility certification, Overmind/release certification, commit or push. The existing base-R comparison is covered by the passing folder tests; it is not evidence of package parity. All package comparisons and generated package replay remain **TO_CHECK_IN_R**. No release/submission status is claimed.
