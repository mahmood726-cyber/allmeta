# Clean-room joint ranking module

`shared/nma-hammock.js` provides dependency-free analysis of posterior treatment-effect samples, SVG hammock-style ranking displays, and HTML data tables. It is UMD with ES5 syntax, available as CommonJS, AMD, or the browser global `AlmNmaHammock`. Analysis and rendering need no DOM, fonts, network access, or R installation.

The implementation uses only the method paraphrase supplied with this task. The authors' code, GitHub repository, Streamlit app, packages, paper text and figures were not fetched, inspected, executed, or copied. The task identifies the paper as arXiv 2610.27191 v1 by Liang Zhen, Beliveau and Schonlau, and its licence as arXiv's non-exclusive licence, **not CC BY**; those bibliographic and licensing details were not independently checked.

The authors' own web app and R/Python packages exist, as stated in the task. This is **not beyond R/Python**: its value is dependency-free in-browser rendering that can sit next to other NMA outputs. The authors' implementations were not examined or compared.

## API and indexing

```js
var H = require('../../shared/nma-hammock.js'); // from this validation directory
// Synthetic arithmetic example, not clinical posterior data.
var a = H.analyse([[0, 1, 2], [0, 2, 1], [0, -1, 2], [0, -10, -1]], {
  treatments: ['A', 'B', 'C'], reference: 'A', lowerIsBetter: true,
  topHierarchies: 3,
  metrics: ['Median', 'EV', 'SUCRA', 'Mean', 'PBV'],
  returnMatrices: false
});
var svg = H.render(a, {variant: 'rank', highlight: 'frequency'});
var table = H.tableHTML(a);
var focused = a.topK({k: 1, metric: 'EV'});
var relative = a.subset({treatments: ['B', 'C']});
```

Input rows are samples; input columns are treatments. Include the reference column (normally all zero). `reference` is informational: a zero-based input column index or a name. It neither inserts nor removes a column, and does not require zero values. Names default to `t1`, `t2`, etc. Effects must be finite numbers; rows must be dense, rectangular arrays. Names must be unique strings.

All output treatment indices follow `analysis.treatments`, sorted by decreasing SUCRA. `inputTreatments` retains input order. Ranks in matrices are one-based; array indices are zero-based.

| Field | Meaning |
| --- | --- |
| `sampleCount`, `axisCount` | Number of samples and number of ranks/treatments |
| `marginals[t][r]`, `marginalCounts[t][r]` | Rank probability and integer count for treatment `t`, rank `r + 1` |
| `sucra`, `pbv`, `ev`, `meanRank`, `medianRank` | Arrays aligned to `treatments`; EV is the posterior mean of the supplied effect scale |
| `jointRank[r][t1][t2]` | Probability of `t1` at rank `r + 1` and `t2` at rank `r + 2` |
| `jointTreat[t][r1][r2]` | Probability of rank `r1 + 1` for treatment `t` and rank `r2 + 1` for the next SUCRA-ordered treatment |
| `jointRankCounts`, `jointTreatCounts` | Matching integer counts |
| `hierarchyFreq` | List of `{hierarchy: [names], count, probability, level}` in descending count order |
| `distinctHierarchies` | Total number of observed complete hierarchies, without truncation |
| `hierarchyLevels` | Aggregate `{level, count, probability}` for `1,2,3,4,5,'>5'` |
| `metricHierarchies` | Groups `{names, label, hierarchy, count, probability}`; final group is `Others`, with `hierarchy: null` |
| `warnings`, `tiedSamples` | Input exact-tie diagnostics |
| `rankMatrix`, `treatmentMatrix` | Present only with `returnMatrices: true`; ranks in output treatment order, and treatment names in rank order, respectively |

`analyse(..., {k, metric})` additionally returns `topKReduction`; `{subset: [names]}` additionally returns `subsetReduction`. The methods `a.topK({k, metric})` and `a.subset({treatments: [names]})` can be called later without retaining posterior rows. A subset name array is also accepted directly by `a.subset`.

Top-k chooses the first `k` treatments in the specified metric hierarchy, retains their **full-model SUCRA display order**, and groups every other treatment as `Others` at each of the original `T` rank positions. Repeated `Others` positions remain present. Equal reduced sequences merge by summing integer counts. `1 <= k < T`. Each reduced entry includes `categoryIds`, and the result includes `othersId`, so a real treatment called `Others` cannot collide with the aggregate. SVG/table output marks the aggregate `Others (group)`. Top-k marginal columns still sum to one; the aggregate's row sums to `T - k` because it can occur at multiple ranks. Top-k returns rank marginals, adjacent rank joints and hierarchy counts; it has no single rank for the repeated aggregate, so treatment-axis rendering and metric highlighting of this reduction are rejected with `RangeError`. Rank-axis rendering supports `none` and `frequency` highlights.

Subset reduction removes omitted treatments' positions, then recomputes ranks, SUCRA, medians, metric groups, and both sets of adjacent joints using the remaining relative order. EV retains each included treatment's original posterior mean effect. Included treatments are sorted by subset SUCRA. Original-input warnings are carried forward; ties are not re-counted on the subset because posterior rows are not retained.

Invalid dimensions, nonfinite/nonnumeric effects, ragged or sparse rows, duplicate names, out-of-range `k`, and unknown, duplicate or fewer-than-two subset names raise `RangeError` with a plain message. Invalid metric/reference/render options are also rejected. Returned arrays are ordinary mutable arrays; callers should treat an analysis as read-only while using its reduction methods.

## Decisions

- Exact effect ties receive unique ranks by input treatment order. A sample with several tied pairs contributes only once to `tiedSamples`; a warning reports the count.
- `lowerIsBetter` defaults to `true` and must be boolean. No effect scale conversion is performed.
- Mean rank and SUCRA imply the same hierarchy. Median-rank ties use mean rank. PBV ties compare probabilities at rank 2, then rank 3, and so on. Any remaining metric or display-order tie uses input order. Equal-frequency hierarchies use lexicographic input indices (reduced category indices for top-k). Consequently exact ties can change display/metric tie order after a column permutation; non-tied distributions remain invariant by treatment identity.
- Supported metric names are exactly `Median`, `EV`, `SUCRA`, `Mean`, `PBV`. The default order is that list. Shared hierarchies join names with `/`. Categories sort by observed count, then requested metric order; `Others` is always last. Unobserved implied hierarchies remain in the summary with count zero and produce no ribbon.
- Frequency highlighting defaults to the first three hierarchies. Level bookkeeping uses position in the frequency list, not dense ranks for tied frequencies.
- No minimum visible ribbon width, probability threshold, or probability rounding is applied to geometry. Zero-probability categories have no bar. Labels round percentages for readability; tables retain numerical values.
- The first eight highlight colours use the **Okabe-Ito palette** (blue, vermilion, bluish green, reddish purple, orange, sky blue, yellow, black). More than eight highlights use lighter tints; perceptual distinguishability of those tints is not guaranteed. Grey denotes residual joint mass. Every highlighted segment has a text identifier and percentage; a matching full hierarchy label gives its sequence. Meaning does not depend on colour alone.
- XML/HTML escapes `&`, `<`, `>`, quotes and apostrophes. XML-invalid controls and lone UTF-16 surrogates are replaced by U+FFFD only in rendered labels. Internal labels retain their identities, including `__proto__`, `constructor`, and a literal `Others`.
- Histograms and hierarchy counts are integers. Hierarchies use compact dot-separated integer keys in native `Map`, with a null-prototype dictionary fallback for ES5 hosts. Posterior matrices are neither returned nor retained by default. EV accumulation uses exact signed binary integer bins before converting the mean back to binary64, preserving small cancellation residuals without overflowing on finite extreme effects. This is not a guarantee of correctly rounded division; the independent extreme-value check below observed at most two ULPs of error.

## Geometry contract and necessary separation of ports and ribbons

`render` supports `variant: 'rank' | 'treatment'` and `highlight: 'none' | 'frequency' | 'metrics'`. Default probability scale `height` is 300 SVG units, category `gap` is 20, and minimum `axisSpacing` is 230. Spacing grows when conservative text bounds require it, including when an explicit spacing is supplied. The canvas also grows for the last axis, hierarchy labels, warnings and geometry note. `height` excludes category gaps and is not the outer SVG height. All edges connect adjacent axes only. Dimension inputs whose derived geometry is nonfinite raise `RangeError`.

For horizontal run `dx`, centreline rise `dy`, and probability `p`, the vertical parallelogram end extent is

```text
extent = p * height * sqrt(dx*dx + dy*dy) / dx
perpendicular width = extent * dx / sqrt(dx*dx + dy*dy) = p * height
```

There is an incompatibility in demanding both this perpendicular width and a vertical ribbon end of `p * height` on the same sloped parallelogram. This implementation makes the separation explicit: thin rectangular **ports at the bars** partition their heights exactly into probability shares, while **inset parallelograms** encode probability by perpendicular width. Ribbons are not edge-attached vertical partitions and can extend beyond their corresponding ports or overlap other ribbons. This is a documented geometric interpretation, not a claim that both incompatible conditions hold on a single boundary. The SVG description also explains the separation.

Highlighted complete hierarchies subtract their integer counts from adjacent joints; the remaining joint mass is grey. Their ribbons have the same perpendicular width along every adjacent segment. Full sequences come from the hierarchy count map, not products of pairwise joint probabilities. Frequency identifiers are `H1`, `H2`, etc.; metric identifiers are `M1`, `M2`, etc., with full grouped metric names and hierarchy sequences printed below the plot. Path labels try several positions along their segment to avoid other path/bar labels, with leader lines when offset is needed. This bounded heuristic does not guarantee readability for arbitrary labels or arbitrarily many highlights. Direct bar labels, path labels, `<title>`, `<desc>`, and `tableHTML` provide textual access. Tables include all rank probabilities, metrics, complete hierarchy counts and both available adjacent-joint distributions; complete tables can be large when many distinct hierarchies occur.

## Independent oracle and verification

From the repository root, using installed local tools only:

```powershell
& 'C:/Program Files/R/R-4.6.0/bin/Rscript.exe' validation/nma-hammock/oracle.R
node --test hub/shared/tests/unit/nma-hammock.test.mjs
```

`oracle.R` uses base R only: `set.seed`, `rnorm`, Cholesky multiplication, `rank(..., ties.method='first')`, `order`, `table`, `tabulate`, medians, and direct indicator means. It does not source JS or use MASS, igraph, or any author package. Covariance is a positive-definite synthetic AR(1) construction with coefficient 0.4, and means run from -0.4 to 0.7. After generation the first treatment's effect is subtracted from every column, so the stored reference column is exactly zero. These are **synthetic validation fixtures**, not a fitted NMA posterior or clinical evidence.

`reference.json` stores the actual samples and independently computed expected results, with 17 significant digits. JS tests do not use R's RNG. Fixture seeds are 1501–1506, treatment counts are 2, 3, 4, 5, 6, 8, and sample counts are 41, 64, 91, 128, 151, 257: **six fixtures, 732 samples**. Both ranking directions are represented. Each fixture also has a metric-selected top-k reduction and a relative-order subset reduction.

The pre-review unit suite passed **31 tests, zero failures** (the expanded review suite is reported below). It compares **9,648 numerical entries** against R, using absolute tolerance **1e-12**. This includes marginals/counts, adjacent joints in both orientations, hierarchy frequencies, SUCRA/PBV/EV/mean/median ranks, grouped metric hierarchies, top-k and subset results. Largest observed absolute difference: **1.1102230246251565e-16**. Shapes, names, grouping and ordering are compared exactly. R 4.6.0 emitted locale-startup warnings; generation and comparisons completed successfully. A second independent generation to scratch reproduced `reference.json` byte-for-byte.

Additional contracts cover the hand-calculated four-sample fixture (including EV disagreement), row/column marginal sums, both sides of joint partitions, hierarchy mass, SUCRA mean 0.5, direction reversal, reference metadata and re-referencing, relabelling and column permutations, input immutability, exact ties, PBV/median tie-breaks, zero probabilities, absent implied hierarchies, hostile names, UMD modes, ES5 parsing with Node's bundled Acorn, and malformed-input rejection. The local strict XML checker validates all six variant/highlight combinations. Polygon-coordinate perpendicular widths and bar/port geometry are checked within **1e-9 SVG units**, including highlighted paths and repeated-`Others` reductions.

The pre-review measured unit run analysed **20,000 × 8 in 306.4 ms** (13,745 distinct hierarchies) and **40,000 × 12 in 625.3 ms** (39,996 distinct hierarchies), using Node 24.15.0 on this machine. Test limits are 2.5 and 8 seconds respectively. A separate exhaustive permutation fixture verifies all **8! = 40,320** distinct hierarchies without truncation (433.4 ms in that run). These timings are historical local observations, not performance guarantees. The same performance gates also passed after the review fixes. Probability-sum assertions use compensated summation to avoid accumulation error across tens of thousands of small probabilities.

The scratch script `.codex-scratch/nma-hammock-browser.py` also passed **seven offline browser integration cases** using installed Edge through Playwright: all six variant/highlight combinations plus hostile treatment labels and fallback tables. Both the browser's `DOMParser` and independent lxml parsing accepted all six SVGs. The browser checked axis counts, label clipping, path-label collisions with each other and bar labels, escaped hostile labels, and four fallback tables. Page network access was disabled, all requests were blocked, and zero page requests were observed. Bundled Playwright Chromium was unavailable; no browser was downloaded. Screenshots of rank/frequency and treatment/metrics were visually inspected after correcting label overlap. Scratch results and images are in `.codex-scratch/nma-hammock-browser/`.

### Fail-first demonstration

Scratch script `.codex-scratch/nma-hammock-fail-first.cjs` loads an isolated module copy in a VM and optionally replaces the width correction with `extent = p * height`.

```powershell
node .codex-scratch/nma-hammock-fail-first.cjs
node .codex-scratch/nma-hammock-fail-first.cjs --broken
```

Observed once: baseline exited 0 with eight polygon checks passing; the deliberately broken variant exited 1 at the perpendicular-width assertion (**66.48734849953388 actual versus 75 expected**). Log: `.codex-scratch/nma-hammock-fail-first.log`. Production code was not mutated. No output was tuned to a target result.

## Review findings

Independent adversarial review of the committed `claude/nma-hammock` implementation, performed offline. No paper, author source, author package, network request, commit, push or deployment was used. Existing tests were run as a baseline, but new expectations were independently derived in `review-oracle.mjs`: pairwise indicators produce ranks, direct sample indicators produce marginals and joints, cumulative rank probabilities produce SUCRA, and row filtering produces reductions. None of the original six R fixtures is used by this new oracle.

### P1 — cancellation corrupts EV and its implied hierarchy (fixed)

- **Input:** rows `[[0, MAX_VALUE, 0], [0, 1, 0.25], [0, -MAX_VALUE, 0.5]]`, names `Reference/Cancellation/Comparator`, `lowerIsBetter: false`.
- **Expected:** EVs in input order are `[0, 1/3, 1/4]`; the EV hierarchy is `Cancellation > Comparator > Reference`.
- **Observed:** the committed scaled compensated sum returned `[0, 0, 1/4]`, implying `Comparator > Reference > Cancellation`. With a residual of `1e-200`, scaling underflow also erased a representable mean of `1e-200 / 3`. Row order could change the result.
- **Fix:** replace only the effect accumulator with signed base-2^20 integer bins in units of the smallest binary64 value. Addition/cancellation occurs before conversion and division; no BigInt, new runtime dependency or retained sample matrix is needed. Regressions include all six row permutations, both residual signs, subnormal residuals and same-sign maximum values. A separate Python `Fraction` check of 3,000 seeded extreme-value cases observed a maximum error of two ULPs against exact rational means.

### P2 — long names overlap and are clipped (fixed for reviewed layouts)

- **Input:** the new 73-row, 12-treatment fixtures in both ranking directions, plus a 12-treatment single-row fixture, using long names containing wide `W` glyphs and hostile names.
- **Expected:** complete axis, bar, path and hierarchy text remains within the SVG and does not collide with other text.
- **Observed:** native browser font bounds found clipping in **16/72** rendered cases and text collisions in **18/72**. Both rank and treatment axes were affected. Fixed 230-unit spacing, a fixed right margin and unmeasured full hierarchy labels caused the failures.
- **Fix:** conservative character-width estimates expand axis spacing and canvas bounds. Axis headings are included in path-label obstacles; exhausted path-label searches use space below the plot. After repair, **0/72** cases clip and **0/72** have text collisions in installed Chrome. Full and native-resolution detail PNGs were inspected. Wide plots need horizontal scrolling or zooming; fitting the entire 12-treatment SVG into a narrow viewport makes text small. Arbitrary fonts, scripts, custom compact gaps and unlimited highlights are not certified by these cases.

### P2 — accepted finite dimensions emit nonfinite geometry (fixed)

- **Input:** `height: 1e308`, `gap: 1e308`, or `axisSpacing: 1e308` on a three-treatment analysis.
- **Expected:** finite coordinates or a clear failure before returning SVG.
- **Observed:** each option passed input validation but generated `Infinity`/`NaN` during geometry arithmetic.
- **Fix:** reject nonfinite derived polygon coordinates and canvas dimensions with `RangeError`. All three cases are regression tests; ordinary probability widths are unchanged.

### P2 — vertical-width interpretation remains a perceptual risk (mitigated)

- **Input:** sloped inset ribbons alongside vertical probability bars and coloured ports.
- **Expected:** readers can distinguish perpendicular ribbon width from vertical port height and do not infer a conventional edge-attached stacked flow plot.
- **Observed/judgment:** the coordinates are mathematically consistent with the documented separation. Nevertheless, the detached ends and crossing polygons invite a vertical-width or stacked-flow reading, which overstates a sloped ribbon's probability. The original `<desc>` did mention perpendicular width and overlap, but the caveat was invisible to sighted readers and did not explicitly prohibit measuring the vertical ends.
- **Fix:** retain the geometry contract; strengthen `<desc>` to say “right angles”, “detached”, and “not stacked bar partitions”, and add a visible geometry note. This mitigates, rather than eliminates, the interpretation risk. No user-comprehension study was performed.

### Verification and clean areas

- Baseline: **31/31** original tests passed. Expanded regressions run against an isolated copy of the committed module: **38 passed, 6 failed**. Repaired module: **44/44 passed**. The baseline copy and failure log are scratch artifacts; production was not reverted to run this check.
- New oracle: **9 fixtures, 167 rows, 132,815 numerical comparisons** across marginals/counts, both adjacent-joint orientations, complete hierarchy frequencies/levels, SUCRA/PBV/EV/mean/median rank, grouped metric hierarchies, top-k at 1/middle/T−1 for every metric, and three subset selections (including omission of the reference). Names/grouping/order are checked as well. Inputs include exact ties, both directions, T=2 and T=12, N=1, zero reference columns, finite extremes, `__proto__`, `constructor`, `<script>`, `&`, and both quote types. Apart from EV cancellation, these calculations were clean.
- Geometry/XML: **72 SVGs**, **3,874 polygons**, **1,867 bars**, **7,748 ports**, including **697 highlighted segments**. Independent lxml and Chromium DOMParser checks passed. Cross-product distances from polygon coordinates equal probability × height within 1e-9 SVG units; highlighted widths match complete-hierarchy counts, and aggregate ribbons reconstruct every adjacent joint. Bar heights, contiguous port partitions and both bar endpoints agree. No `NaN`, `Infinity`, `undefined`, `null`, injected script element or malformed escaping was found in these outputs.
- Palette/non-colour cues: highlighted fills match the first eight documented Okabe-Ito colours. Every highlighted segment retains an H/M identifier and percentage; complete sequence labels and titles provide a colour-independent mapping. Yellow on white and translucent crossings are visually weaker, and direct text does not make dense overlapping paths effortless to trace. More-than-eight tints, colour-vision simulations, contrast certification and assistive-technology behaviour were not tested.
- Browser: installed Chrome **159.0.8154.113**, controlled by the already-installed Python Playwright (Node `require('playwright')` was unavailable). Offline browser context, aborted request routing, **zero page requests**. PNGs and text-bound reports are under `.codex-scratch/hammock-adversarial/`. This is a module-level rendering contract, not full-application integration or an Overmind ship gate.

Reproduce from the repository root with installed local dependencies only:

```powershell
node --test hub/shared/tests/unit/nma-hammock.test.mjs
node validation/nma-hammock/review-render.mjs
python validation/nma-hammock/review-browser.py
```

The browser checker uses installed Chrome, Edge or Playwright Chromium, or accepts `--browser-executable`; it never downloads a browser. `review-render.mjs` writes only to `.codex-scratch/hammock-adversarial/` by default. The exact-rational supplementary check is `.codex-scratch/hammock-adversarial/ev-fraction.py`; its output and the fail-first log are local review evidence, not repository fixtures.

| Review item | Static or dynamic | Disclosure |
| --- | --- | --- |
| Nine deterministic fixtures and 3,000-case RNG seed | Static synthetic validation inputs | New arithmetic cases; no clinical data or paper results |
| Expected rankings, frequencies, reductions and metric groups | Dynamic | Independently recomputed from sample indicators/CDFs |
| EV cancellation expectations / supplementary rational means | Algebraic / dynamic | Exact cancellation identities / Python Fraction over actual binary64 inputs |
| Text width estimates and binary-bin radix | Static implementation constants | Presentation bounds / exact-addition arithmetic; not research outputs |
| Test totals, geometry counts and browser failures | Measured | Generated local logs and browser/coordinate reports |

## Static versus dynamic disclosure

| Item | Static or dynamic | Source and purpose |
| --- | --- | --- |
| Ranking formulas, tie rules, metric names | Static algorithm decisions | User-supplied method plus explicitly documented tie decisions |
| Palette, gaps, spacing, default height and top count | Static presentation defaults | Okabe-Ito colours and local layout choices; no inferred clinical meaning |
| Hand fixture and seeded Gaussian samples | Static validation inputs | Clearly labelled synthetic arithmetic/R fixtures; never presented as clinical findings |
| R expected values in `reference.json` | Generated then stored | Independent base-R computation from the stored/generated fixture samples |
| Marginals, joints, rankings, frequencies, reductions | Dynamic | Computed from caller-provided samples or their integer hierarchy counts |
| Ribbon widths, bar heights and labels | Dynamic | Computed from the analysis probabilities; no minimum-width substitution |
| Timings and comparison counts above | Measured validation record | Local test output; not runtime or clinical constants |

## Not verified

- The paper's thrombolytic example (28 studies, eight treatments, 19,998 posterior samples, Figures 5–8) requires the gemtc MCMC posterior and is **not reproducible here**. No samples were invented to match its percentages, and no comparison with those reported results is claimed.
- No Cochrane data, clinical dataset, author code, app, package, figure, or protected wording was used. Compatibility with those implementations is unverified.
- Monte Carlo error in ribbon widths is not shown. There are no convergence diagnostics, treatment-effect uncertainty intervals, or treatment-effect magnitude displays. This plot shows the **joint ranking distribution only**, conditional on the supplied samples; it does not establish that a treatment is clinically better.
- Readability is not guaranteed for many categories, extremely small probabilities, long labels, or a large number of highlighted hierarchies. Insets deliberately separate quantitative ribbon widths from bar partitions; overlapping ribbons remain possible.
- Real legacy-browser execution and screen-reader behavior are not certified. ES5 syntax and a no-Map VM are tested locally.
- No full-application integration, Overmind ship certification, commit, push, deployment, or remote verification was performed. This task is limited to the module and local validation artifacts.
