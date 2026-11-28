# P13 GOSH — parity batch 2

Scope: audit class-a rows **35, 36, 38, 40**, using existing FE/DL preview fits. No estimator or sampling changes. Batch 1 summaries/downloads are reused, not reimplemented. All edits are worktree-local; no installs, network, commits or pushes. R/browser review is still required; this is not a certification of metafor 5.2-1 parity.

## Selected features and algorithms

Documentation citations below are references for the reviewer, not claims that online documentation was fetched during this offline task. Version-specific behavior requiring execution is marked TODO_R.

| Audit row | Feature / R counterpart | Implemented algorithm and exact scope |
|---|---|---|
| 35 | Estimate marginal histogram, `plot.gosh.rma(xhist=TRUE)` | Use every captured `estimate`, including singleton fits and repeated sampled memberships. Independently toggle x histogram. Density in bin j is `count_j / (N * (b[j+1]-b[j]))`, so bar areas sum to 1. Separate panel, not R's composite scatter layout. [plot.gosh.rma](https://wviechtb.github.io/metafor/reference/plot.gosh.rma.html), [hist](https://stat.ethz.ch/R-manual/R-devel/library/graphics/html/hist.html). |
| 36 | Heterogeneity marginal histogram, `plot.gosh.rma(yhist=TRUE)` | Same algorithm for existing I2 values. Independently toggle y histogram. Other heterogeneity axes and orientation matching R are deferred. Same citations as row 35. |
| 38 | Histogram breakpoints, `plot.gosh.rma(breaks=...)` / `hist(breaks=...)` | Explicit increasing numeric edges, separately for x/y. Bins `[b0,b1], (b1,b2], ...`; `right=TRUE, include.lowest=TRUE`. Boundary tolerance `1e-7 * median(widths)` for more than five breakpoints; range of observations for two/three breakpoints; minimum width otherwise. Binary search per value. All observations must be covered. Counts/densities use original, unmodified widths. Near-edge behavior remains TODO_R against 5.2-1. R `pretty` and named break algorithms are not implemented. Blank fields generate `ceil(log2(N)+1)` equal-width bins capped at 50; constant observations expanded by `max(0.5, abs(value)*0.05)` on each side. Explicit resulting edges are exported, so this app-specific default is reproducible. [hist details](https://stat.ethz.ch/R-manual/R-devel/library/graphics/html/hist.html). |
| 40 | Histogram panel height, `plot.gosh.rma(hh=...)` | Positive relative height control: rendered SVG height `400 * hh` CSS px, allowed `0.1 <= hh <= 2`, default `.25`. R export uses device height `max(1,400*hh/72)` inches. This is a standalone-panel adaptation; R's layout units/defaults and composite layout equivalence are **TODO_R**, not asserted identical. [plot.gosh.rma hh](https://wviechtb.github.io/metafor/reference/plot.gosh.rma.html). |

All user-visible dynamic content uses textContent or numeric SVG attributes. User labels/text are not interpolated into HTML or executable R. The panel reports sampled-preview scope explicitly and never represents the streamed exact panel as its source.

## User-facing advantages, with tests

1. **Reproducible marginal snapshot**: JSON contains original input text, model, requested draws, sampling flag, actual subset memberships/results, explicit x/y edges, counts/densities, toggles, height, schema and implementation version. Missing build metadata is null, never invented. The R download includes inputs and actual memberships for independent rma fits and the exact captured plotting values; it does not pretend JavaScript RNG matches R. `plot.gosh.rma` draws an existing GOSH object; obtaining this combined JSON provenance bundle requires additional R code. Exact package behavior on equivalent inputs: **TO_CHECK_IN_R**. Tested snapshot completeness and refusal after a programmatic input change.
2. **Specific coverage refusal**: for values `[0,1,2]` and breaks `[0,1]`, visibly reports “Breakpoints exclude 1 of 3 subset values”, clears old graphics, disables downloads, and offers an actionable correction. R `hist` refuses incomplete coverage; the exact message and `plot.gosh.rma` propagation in 5.2-1 are **TO_CHECK_IN_R**. Advantage is contextual count plus stale-output protection, not a claim that R lacks validation. A DOM-contract test exercises the visible message and disabled export.
3. Inspectable count/density arrays and an explicit warning about overlapping subsets needing care in interpretation; no inference from histogram heights is performed.

Existing validation R-script generation is extended when marginal results are current. A separate downloadable R script is always available after refresh. Neither export installs packages. Changing any input/settings clears results; before download the current key is also checked for programmatic edits.

## Static versus dynamic disclosure

| Item | Static / dynamic | Why |
|---|---|---|
| Subset effects, I2, memberships | Dynamic: existing page capture via batch 1 summary refresh | No simulated research outputs |
| Bins/counts/densities | Dynamic, computed from captured rows | Hand-derived arithmetic tests only |
| Numeric test observations | Static synthetic unit-test examples | Not presented as study data or R-generated reference results |
| Default 50-bin cap, 200-bin explicit cap; 400 px reference; hh range | Static UI workload/layout choices | Disclosed in panel; not claimed as R defaults |
| Schema/implementation identifiers | Static | Reproducible format identification |
| R version reference | Static target `5.2-1` | Not an assertion that R was run |

## Limitations inventory and verdicts

Searched `gosh/index.html`, `gosh/README.md`, and every root-level `gosh/*.md` for `not offered`, `not supported`, `limitation`, `not implemented`, `only`, `cannot`, and inspected the surrounding input/footer text. No current “not offered” list was found. The old retrofit audit describes an earlier app and contains superseded claims; it is historical, not current evidence.

| Existing text/constraint | Verdict |
|---|---|
| “Random sampling only”; fixed seed; uniform sizes 2..k; default 5,000 and maximum 100,000 | REMAINS: changing sample generation/limits would change existing results and is a separate batch (19–22). Histogram status/export disclose it. |
| Full enumeration for k <= 15; streamed exact mode above 15 | REMAINS: histogram consumes the preview's retained memberships; streamed exact does not retain all values. |
| Validator comment: only when result exists; refuses k < 3 / k > 100 | REMAINS: two-study and large-input engine changes are separate rows 23–24. |
| “Plot cannot be displayed ... invalid ... plotting area” | REMAINS by design: prevents invalid coordinates. New marginal errors are local and do not change original plot. |
| Comments: only rotation transform; commit imports only after all valid; bind only current results | REMAINS by design: implementation/safety comments, not missing capabilities. |
| Comment about Verify in R previously showing only an alert | REMAINS as historical comment; not a current restriction. |
| RETROFIT_AUDIT “textarea only; no CSV file input”; “only glossary.js linked” | REMAINS in historical audit: already superseded by existing CSV/tooltips wiring, not newly removed in this batch. |
| README FE/DL study-inclusion extras and no p-values | REMAINS by design: descriptive overlapping subsets; no inferential claims added. |
| Missing x/y marginal histograms (audit 35–36) | REMOVED for preview I2/estimate values, with independent toggles and count inspection. |
| No explicit histogram breaks (audit 38) | REMOVED for numeric edge vectors; named algorithms, R pretty rounding and exact metafor argument-shape parity REMAIN pending oracle/another batch. |
| No histogram height control (audit 40) | REMOVED for new standalone panels; exact R composite layout REMAINS pending oracle. |

KDE/adjust, highlighted-study splitting, histogram styling, additional estimators, weights, fixed tau2, raw effect-size inputs, log-axis repair, million-subset density rendering and failed-fit retention remain outside this coherent batch. The original summary/scatter numerical algorithms are untouched.

## Validation log

Preflight: current directory is the requested worktree; git status initially clean; existing `gosh/tests/*.test.cjs` and `summary.js` inspected; node test runner available. No package installation. No local AGENTS.md files under gosh/root were found; user-provided instructions applied.

Tests first, before implementation: `node --test gosh/tests/parity-b2.test.cjs` → **0 pass, 10 fail, 1 skip**, exit 1. Failures: missing mount/script and missing `parity-b2.js`. Skipped test explicitly named `TODO_R` for rendered layout/default-break checks.

Final output, `node --test gosh/tests/parity-b2.test.cjs` (exit 0):

```text
tests 11
suites 0
pass 10
fail 0
cancelled 0
skipped 1
todo 0
duration_ms 4531.8036
```

Final output, `node --test gosh/tests/*.test.cjs` (exit 0; all six test files, existing plus new):

```text
tests 80
suites 0
pass 79
fail 0
cancelled 0
skipped 1
todo 0
duration_ms 27643.7558
```

Existing tests account for 69 passes; new tests for 10 passes and one explicit TODO_R skip. Existing FE/DL fixture comparison, exact enumeration, lifecycle/refusal, and summary/export tests passed. `node --check gosh/parity-b2.js` and `git diff --check` both exit 0 (Git emits only LF/CRLF normalization warnings). An intermediate run overlapped completion of the mount edit: 9 pass / 1 fail / 1 skip (mount missing); the sequential final run above verifies the completed files.

Real browser and R oracle checks are intentionally assigned to the reviewer; the new DOM-contract tests execute rendering, event handlers, visible refusals and exports, but do not prove pixel layout or R parity. No R runtime was invoked. No identifier, date, or empirical statistical claims were added. Existing reference fixtures were not modified.

Execution deviation: the initial session-start command read the pre-existing ProjectIndex/workbook outside the worktree, following the earlier session-start instruction before recognizing the later worktree-only constraint. Neither was written; all implementation, test and documentation writes stayed inside this worktree. No network access or installs occurred.

Review checklist: run explicit-edge histograms in metafor 5.2-1; check small-bin fuzz cases; check hh semantics and argument shape for separate x/y breaks; inspect narrow viewport and print/export layout; run existing offline replay. Do not mark TODO_R as passing without executing R.
