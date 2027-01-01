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
- Histograms and hierarchy counts are integers. Hierarchies use compact dot-separated integer keys in native `Map`, with a null-prototype dictionary fallback for ES5 hosts. Posterior matrices are neither returned nor retained by default. EV accumulation uses scaling and compensated summation to avoid overflowing on finite extreme effects.

## Geometry contract and necessary separation of ports and ribbons

`render` supports `variant: 'rank' | 'treatment'` and `highlight: 'none' | 'frequency' | 'metrics'`. Default probability scale `height` is 300 SVG units, category `gap` is 20, and `axisSpacing` is 230. `height` excludes category gaps and is not the outer SVG height. All edges connect adjacent axes only.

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

The unit suite passes **31 tests, zero failures**. It compares **9,648 numerical entries** against R, using absolute tolerance **1e-12**. This includes marginals/counts, adjacent joints in both orientations, hierarchy frequencies, SUCRA/PBV/EV/mean/median ranks, grouped metric hierarchies, top-k and subset results. Largest observed absolute difference: **1.1102230246251565e-16**. Shapes, names, grouping and ordering are compared exactly. R 4.6.0 emitted locale-startup warnings; generation and comparisons completed successfully. A second independent generation to scratch reproduced `reference.json` byte-for-byte.

Additional contracts cover the hand-calculated four-sample fixture (including EV disagreement), row/column marginal sums, both sides of joint partitions, hierarchy mass, SUCRA mean 0.5, direction reversal, reference metadata and re-referencing, relabelling and column permutations, input immutability, exact ties, PBV/median tie-breaks, zero probabilities, absent implied hierarchies, hostile names, UMD modes, ES5 parsing with Node's bundled Acorn, and malformed-input rejection. The local strict XML checker validates all six variant/highlight combinations. Polygon-coordinate perpendicular widths and bar/port geometry are checked within **1e-9 SVG units**, including highlighted paths and repeated-`Others` reductions.

The latest measured unit run analysed **20,000 × 8 in 306.4 ms** (13,745 distinct hierarchies) and **40,000 × 12 in 625.3 ms** (39,996 distinct hierarchies), using Node 24.15.0 on this machine. Test limits are 2.5 and 8 seconds respectively. A separate exhaustive permutation fixture verifies all **8! = 40,320** distinct hierarchies without truncation (433.4 ms in that run). These timings are local observations, not performance guarantees. Probability-sum assertions use compensated summation to avoid accumulation error across tens of thousands of small probabilities.

The scratch script `.codex-scratch/nma-hammock-browser.py` also passed **seven offline browser integration cases** using installed Edge through Playwright: all six variant/highlight combinations plus hostile treatment labels and fallback tables. Both the browser's `DOMParser` and independent lxml parsing accepted all six SVGs. The browser checked axis counts, label clipping, path-label collisions with each other and bar labels, escaped hostile labels, and four fallback tables. Page network access was disabled, all requests were blocked, and zero page requests were observed. Bundled Playwright Chromium was unavailable; no browser was downloaded. Screenshots of rank/frequency and treatment/metrics were visually inspected after correcting label overlap. Scratch results and images are in `.codex-scratch/nma-hammock-browser/`.

### Fail-first demonstration

Scratch script `.codex-scratch/nma-hammock-fail-first.cjs` loads an isolated module copy in a VM and optionally replaces the width correction with `extent = p * height`.

```powershell
node .codex-scratch/nma-hammock-fail-first.cjs
node .codex-scratch/nma-hammock-fail-first.cjs --broken
```

Observed once: baseline exited 0 with eight polygon checks passing; the deliberately broken variant exited 1 at the perpendicular-width assertion (**66.48734849953388 actual versus 75 expected**). Log: `.codex-scratch/nma-hammock-fail-first.log`. Production code was not mutated. No output was tuned to a target result.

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
