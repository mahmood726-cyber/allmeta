# P27 gsdesign - parity workflow batch

## Scope and outcome

This batch improves the browser workflow around the existing gsDesign/rpact-compatible engine. It does **not** establish that the web app is statistically more capable than either R package. No estimator, statistical algorithm, engine setting, random-number generator, or displayed computed value was intentionally changed. The default regression fixture was captured from the original page before implementation.

Only this worktree was used. No installation, network access, commit, push, reset, checkout or clean was performed. The session-start index/workbook paths were not read or updated because the task expressly restricted work to this directory. No submission or release status is claimed. No shared file or rcheck.js was edited.

## A. Limitation inventory and disposition

Inventory scope: the original `gsdesign/index.html`, top-level `gsdesign/*.md`, and `gsdesign/README*`. The directory contained index.html, rcheck.js and tests; there were **no matching top-level Markdown or README files**. The original page contained no literal `not offered` or `not supported` statement. The table includes semantic constraints as well as keyword matches, including relevant comments and error messages. Line numbers below refer to the original page; control/function names remain useful after edits.

| Original location / statement | Disposition | Reason or implementation |
| --- | --- | --- |
| No settings paste or file import controls | REMOVED | `workflow.js` and the settings panel accept a documented field,value CSV by paste or file. Quoted comma lists are accepted. All records are checked before any field changes. Valid numeric scalar spellings are normalized before assignment to native number controls; their numeric values are unchanged. |
| `numList` silently dropped empty cells and split decimal-comma forms | REMOVED for detectable malformed forms | Empty cells and nonnumeric tokens report field, physical line and value position. Mixed semicolon/decimal-comma lists and scalar decimal commas are refused explicitly. Intrinsically ambiguous comma-only lists remain documented as comma-separated values. |
| Active numeric parameters used parseFloat, which accepts a numeric prefix | REMOVED | Complete finite-number syntax is checked before invoking the unchanged computation. Invalid selectors are refused too. Existing valid inputs retain their values. |
| `readFracs` generic validity errors | REMOVED | Count remains checked; order and final-fraction errors now identify the offending value position. Existing engine tolerance for the final fraction is preserved. |
| No complete result CSV/JSON with provenance | REMOVED | Exports include design field values, effective settings, complete engine design and boundary rows, successful simulation inputs/settings/design/all returned rows, displayed notes, versions and SHA-256. No recomputation occurs during export. |
| No R-script export | REMOVED already before this batch | Existing Download R script refits the displayed design with gsDesign and compares displayed quantities. Retained unchanged and exercised after CSV import. It is not a new feature claimed by this batch. |
| Weak context for boundary thresholds and binding futility | REMOVED | A separate live warning explains stopping-rule obligations. A single-look design explains that it has no interim stopping opportunity. No statistical quantities are added. |
| Simulation failures appeared only in a table | REMOVED | Failures also update the existing aria-live simulation note. New CSV/import/export status is a labelled live status region. Visible focus styling was added. Visual/screen-reader QA remains outstanding. |
| Header `Runs offline; nothing leaves the browser` | REMOVED as an overbroad claim | Copy now distinguishes local design/simulation from the optional WebR runtime download. No WebR/network call was made during this work. |
| Inputs K=1-10 (readK / line 221 cannot bypass K) | REMAINS | UI capacity unchanged. Raising the cap would require performance and numerical validation unavailable here. Refusal rather than silent truncation is intentional. |
| Alpha and power input ranges; exactly K increasing fractions ending at 1 | REMAINS | Existing supported domain is preserved; checks prevent invalid computation. |
| Four efficacy/futility spending choices; test.type 1-4 (footer) | REMAINS | No new families or test types were implemented. |
| Lines 247-249: O'Brien-Fleming and Pocock have no parameter on this page | REMAINS | The page continues passing its existing value of 1. Exposing generalized OBF rho could change computed numbers and needs separate validation. |
| Line 128: Monte Carlo simulation is not checked in R, different RNGs | REMAINS | Existing R export covers boundaries only. Exported simulation settings/results support inspection, not draw-for-draw R reproduction. R simulation-script generation was not added. |
| Line 128: gsDesign absent from pinned WebR repository; browser reports NOT CHECKED | REMAINS | Package/runtime availability cannot be fixed within the no-install/no-network scope. Existing external-R script remains available. No MATCH claim is made here. |
| Lines 151 / 320: simulation one-sided only | REMAINS | Engine-supported simulation domain unchanged. Two-sided boundaries still compute; their simulation is refused. |
| Line 151: normal approximation, two means groups, 1:1 allocation; futility as non-binding stopping rules | REMAINS | These are model assumptions, not import/UI defects. No unsupported simulation mode or allocation option was exposed. |
| Lines 351 / 367-369: planned N is not an adaptive cap; only inverse-normal combination is calibrated after data-driven re-estimation; pooled statistic not calibrated / error not controlled | REMAINS | Essential statistical warning and conditional-stage-size labels retained. No calibration or estimation changes. |
| Lines 243 / 257: `Cannot compute this design`; line 348: `Cannot simulate this design` | REMAINS | Fail-closed errors are safeguards. Engine errors, including numerical failures, are shown rather than replaced by output. No new convergence diagnostic or statistic is invented. |
| Simulation requires a valid current design; re-estimation requires at least two looks; valid CP/stage limits/seed/iterations | REMAINS | Existing mathematical/domain prerequisites and resource bounds. Improved field messages do not relax them. |
| Comments: editing simulation inputs withdraws simulation `only`; design edits withdraw boundaries, simulation and R output | REMAINS | Dependency-aware stale-result protection. Exports now follow the same invalidation and also reject an export if results change while hashing. |
| Malformed URL encoding cannot be read; browser may refuse address update | REMAINS | Environment/encoding failures still reported. No unverified link is presented as saved. |
| Footer: fixed integration grid r=18 and current numerical method | REMAINS | Statistical settings remain unchanged. No grid/tolerance controls were introduced. |
| Missing chart-specific or additional diagnostic views | REMAINS | The batch adds data exports, not new statistical displays. Existing plotted coordinates are covered by the default baseline. |

New workflow boundaries are explicit: settings CSV is a small field/value schema, not participant-level data; files/pastes are bounded; multiline quoted cells are refused; omitted fields keep their values; cross-field design validity is checked when Compute is pressed. SHA-256 requires browser crypto support (localhost/HTTPS where necessary). A checksum is integrity metadata, not statistical validation or a signature. Local builds with an unpopulated shared build SHA are explicitly labelled unidentified; the workflow version is separately recorded. CSV results use path/json_value rows rather than a conventional wide table to retain arrays and types. Non-finite values are named strings (NaN/Infinity/-Infinity), never silently changed to null. These limitations **REMAIN**, with visible explanations.

## B. User-facing advantages and honest R comparisons

| Workflow advantage implemented | Concrete example | What R does on the same input |
| --- | --- | --- |
| Atomic settings import with line/field errors, missing-cell refusal and decimal-comma refusal | `field,value` followed by `K,3` then `unknown,1` refuses CSV line 3 and leaves K unchanged; `0,,2` identifies Mean differences, line 1, value 2. | **TO_CHECK_IN_R**. Neither package was executed. Their behavior depends on the R import/parser code supplied by the analyst; no claim is made that the packages accept bad input. |
| Complete one-click provenance exports tied to successful computation | JSON and CSV carry design and simulation inputs, effective settings, all returned result fields, app/workflow versions and a reproducible SHA-256 over the serialized payload. Editing inputs withdraws dependent results. | **TO_CHECK_IN_R**. No package-provided equivalent or error behavior was measured. The browser provides this packaging without requiring the user to write an R export/checksum wrapper. |
| Contextual warnings and announced errors beside the workflow | Binding futility explains why stopping matters; a single look explains no interim opportunity; a simulation error reaches a live region. | **TO_CHECK_IN_R**. No claim about R warning text or absence of warnings is verified. |

Existing R-script generation is preserved, including honest NOT CHECKED behavior and actual-version reporting when the script is run elsewhere. Exporting an R script is not evidence that it was executed here.

## C. Tests-first and verification

Preflight: the original git status was clean. App sources, existing folder test commands, shared engine/build-info interfaces and the existing Python engine tests were inspected. Node is installed. System Chrome exists, but playwright-core was absent from checked local dependency locations and the existing browser tests reported missing prerequisites. R packages were not installed or run.

`page-harness.cjs` executes the actual page scripts and unchanged engine with a minimal offline DOM, including event handlers and rendered text/SVG attributes. It is an equivalent script/DOM interaction contract, **not** a browser layout, screen-reader, file-picker or native download test. It intentionally never loads WebR. The fixture in `default-before.json` captures original input values and every existing rendered result text and plotted coordinate for the default design plus its default seeded simulation. It is regression evidence, not a fresh R oracle. `capture-before.js` refuses to overwrite it.

Tests were written before workflow.js or index.html were changed. The initial seven tests were run against the original page:

```text
node --test gsdesign/tests/parity.test.cjs
 tests 7
 pass 1
 fail 6
 skipped 0
 exit 1
```

The passing test was the complete default snapshot. Expected failures were missing strict parser/module, missing paste UI, decimal-comma messaging, complete exports, and file import. Additional regression tests were then added for stale asynchronous imports, R-script state, non-finite values/checksum changes, template export safety and warnings.

First implementation verification:

```text
node --test gsdesign/tests/parity.test.cjs gsdesign/tests/limits.test.cjs gsdesign/tests/rpath.test.cjs
 tests 31
 pass 11
 fail 1
 skipped 19
 exit 1
```

The single failure was a wrong new test expectation (`NaN` rather than the engine's existing `-Infinity` for an absent futility bound). Source/output inspection corrected the expectation; no engine value was changed. The final rerun and Python checks are recorded below when complete.

An intermediate full rerun passed: 33 tests, 14 passed, 0 failed, 19 skipped, exit 0 (36093.5249 ms). Final review added a test for numeric CSV spellings such as +4 and 5., which native number controls can reject. The focused pre-fix run (`node --test --test-name-pattern="CSV numeric syntax" gsdesign/tests/parity.test.cjs`) had 1 test, 0 passed, 1 failed (exit 1). Normalizing validated scalar cells fixed this import issue without changing numeric values. A verification-helper Python syntax error was corrected before that helper could execute or change files. Final verification below is the third full post-implementation test run:

```text
node --test --test-reporter=tap gsdesign/tests/parity.test.cjs gsdesign/tests/limits.test.cjs gsdesign/tests/rpath.test.cjs
 tests 34
 pass 15
 fail 0
 skipped 19
 cancelled 0
 exit 0
 duration_ms 29076.2736

python -m pytest -p no:cacheprovider tests/test_gsdesign.py -q
 ............ [100%]
 12 passed in 56.31s
 exit 0
```

All 14 new tests passed; the existing folder tests contributed one engine test passed, 14 browser tests skipped and five R-path tests skipped. Skips are not passes. Browser layout, native upload/download behavior, screen-reader interaction, and actual R execution remain unverified. The default fixture test passed both before and after changes, with exact comparison rather than a numerical tolerance.

Final source review: protected/shared files and rcheck.js are unchanged; the sole tracked edit is gsdesign/index.html, with new workflow/test/report files confined to the requested scope. The engine options sent for the default example, rendering arithmetic, seeded simulation and numerical core are unchanged. Non-finite engine values are preserved explicitly in exports. No trial identifiers, study dates or new statistical claims were introduced. Package version labels are reference targets, never runtime verification. UTF-8/BOM checks, local script resolution, unique DOM IDs and git diff --check passed. The report's punctuation is ASCII to avoid the host shell's legacy pipe encoding; existing page Unicode was preserved.


## Static versus dynamic hardcode disclosure

| Item | Static or dynamic | Evidence / boundary |
| --- | --- | --- |
| Field schema, allowed selectors/ranges, import size limit, workflow version, warning prose | Static UI contract | workflow.js and index.html; no research result constants added |
| gsDesign 3.11.0 / rpact 4.4.0 labels | Static reference targets | Task and existing local source context; not runtime package detection or fresh validation |
| App/build identity | Read dynamically from existing AlmBuildInfo | Shared placeholder commit is explicitly reported as unavailable; no invented SHA |
| All analysis and simulation output | Dynamic | Existing shared/gsdesign.js results; no estimator or calculation edits |
| Exported inputs/effective settings | Dynamic saved snapshots | Stored only when computation succeeds; dependent simulation snapshot withdrawn on edits |
| SHA-256 | Dynamic integrity transformation | Hash of UTF-8 JSON.stringify(payload); verified independently with node:crypto |
| Default regression fixture | Static pre-change captured evidence | Generated from original page and seed before edits; exact equality test, not fabricated R output |
| R comparison behavior | Unverified | TO_CHECK_IN_R throughout; R execution not done |

## Supplied class-a statistical/UI audit gaps

All rows below **REMAIN outside implementation scope**. This is an inventory of the supplied audit, not fresh verification of R APIs or evidence that the app now supports them. Exposing an existing but unvalidated engine option is also deferred. No statistical feature listed here was implemented. Complete exports do include already returned engine fields (not new calculations), so rows 44 and 112 are partially addressed for machine-readable access; their requested on-page displays remain absent.

| Audit row | Feature remaining |
| --- | --- |
| 24 | Test type 5, binding H0 lower spending |
| 25 | Test type 6, non-binding H0 lower spending |
| 27 | Classic Wang-Tsiatis, OF and Pocock bounds (distinct from current spending types) |
| 28 | Generalized LD OBF rho control |
| 29 | Exponential spending |
| 30 | Piecewise-linear and step spending |
| 31 | Two-parameter spending families |
| 32 | Pointwise/user-defined alpha and beta spending |
| 33 | t-distribution spending |
| 34 | Truncated, trimmed and gapped spending |
| 35 | Xi-Gallo conditional-error spending |
| 36 | Spending-function table/summary |
| 37 | Sample size per look from fixed N or effect size |
| 38 | Updating bounds when information/timing changes |
| 39 | Separate spending and information times |
| 40 | Per-look bound skipping |
| 41 | Overrun |
| 42 | Integration grid/tolerance controls |
| 43 | Arbitrary-bound/effect crossing probabilities |
| 44 | On-page H0/futility probabilities and beta spending (existing engine fields now exported) |
| 45 | B-value/effect/CP bound summary |
| 46 | HR/RR at bounds |
| 47 | Two-sided lower bound in the table (existing design object exported; table unchanged) |
| 48 | Interim conditional power |
| 49 | Conditional power at each bound |
| 50 | Predictive power |
| 51 | Later-Z prediction interval |
| 52 | Posterior after interim |
| 53 | Success probability and conditional POS |
| 54 | Normal prior grid |
| 55 | Interim Z density |
| 56 | Two-stage CP-adapted N/combination statistic options |
| 57 | Power of two-stage adaptive design |
| 58 | Sequential p-value |
| 59 | Integer N/event rounding |
| 60 | Fixed two-sample normal N/power |
| 61 | Two-sample binomial N/power |
| 62 | Binomial test/CI/variance |
| 63 | Binomial simulation/power table |
| 64 | One-sample exact binomial N |
| 65 | Exact binomial group-sequential design/OC/plot |
| 66 | Truncated binomial SPRT/plot |
| 67 | Schoenfeld events and z/HR/N conversions |
| 68 | Bounds from stage error rates |
| 69 | Power plot |
| 70 | Effect-at-bound plot |
| 71 | Conditional-power-at-bound plot |
| 72 | Spending-function plot |
| 73 | Expected sample size plot |
| 74 | B-value plot |
| 75 | Adapted sample size plot |
| 86 | Haybittle-Peto design |
| 88 | Optimum Wang-Tsiatis design |
| 89 | Early-efficacy and per-stage stopping switches |
| 91 | User futility bounds |
| 92 | Other futility scales/conversions |
| 93 | Alternative direction |
| 94 | More than ten looks |
| 97 | Additional design characteristics |
| 98 | Power/ASN across theta |
| 99 | Stage probabilities from a decision matrix |
| 100 | Multiple-design comparison/plots |
| 101 | Means sample size |
| 102 | Means analytic power |
| 103 | Rates sample size/power |
| 105 | Simulation allocation ratio |
| 106 | Nonzero H0 margin |
| 107 | Re-estimation SD |
| 108 | Unequal SDs |
| 109 | t-statistic simulation |
| 110 | One-group/ratio-of-means simulation |
| 111 | Stage-specific planned N/min/max controls |
| 112 | On-page achieved CP, stage futility and counts (existing returned fields now exported) |
| 113 | Trial-level simulation data |
| 114 | Rates simulation |
| 115 | Simulation plots |
| 116 | Performance score |
| 120 | Data-based stage decisions |
| 125 | Observed information rates |
| 126 | Piecewise-exponential distribution |
| 127 | Pi/lambda/median/HR conversions |
| 128 | Long/wide participant dataset read/write (settings CSV is a different scope) |
| 129 | Dataset plot |
| 130 | Native R-style ParameterSet summary (existing page summary is unchanged) |

## Reviewer handoff

No claim of release readiness, Overmind PASS or fresh gsDesign/rpact parity is made. The reviewer should run browser tests with existing dependencies and R comparisons where the pinned packages are available; check actual file downloads, keyboard focus and screen-reader behavior. No installs or network access were attempted to bypass those missing prerequisites. Statistical gaps and the simulation R-script gap remain explicit.
