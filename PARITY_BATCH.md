# P13 GOSH -- parity batch 2 (and batch-1 review fixes)

Lane p13v, branch lane/cx-p13b2 (base 030341fd). Batch 2 was drafted by Codex (commit 52c83343, kept verbatim as its
own commit) and then reviewed line by line, rewritten where wrong and validated by Claude against R 4.6.0 / metafor
5.2.1 through the page in Chrome, Firefox and WebKit. Prereg: F:\claude-temp\lanes\p13v-work\prereg (commit fead46b,
before any comparison). Evidence: F:\claude-temp\lanes\p13v-work (r/, cmp2/, runs/).

## Features
| Audit row | R | Page |
|---|---|---|
| 35 | `plot.gosh.rma(xhist=TRUE)` | histogram of every subset estimate (same fits as the summary panel) |
| 36 | `plot.gosh.rma(yhist=TRUE)` | histogram of every subset I² (bars horizontal, as R) |
| 38 | `plot.gosh.rma(breaks=)` -> `hist(breaks=)` | per axis: blank/Sturges = `pretty(range(x), nclass.Sturges(x), min.n=1)`; one number = suggested cell count; >= 2 numbers = breakpoints (sorted, as R). Right-closed, lowest included, 1e-7 fuzz, density `counts/(n*diff(breaks))` |
| 40 | `plot.gosh.rma(hh=)` | one or two shares (estimate height, I² width), 0 < hh < 1, default 0.3; panel : scatter = hh : (1-hh) as R's `layout()` |

Exports: JSON snapshot (parsed yi/sei, model, draws, settings, every subset membership and value, bins) and an R script
that refits the same subsets with metafor, re-bins them with `hist()`, `stopifnot()`s that every bin count equals the
page's, then draws `plot.gosh.rma` with the same breaks and hh. Numbers are exact hexadecimal R literals; no user text
(labels) enters the script.

## What Codex's draft got wrong (fixed in later commits)
1. Wrapped the validation panel's `buildScript`, appending histogram code (pdf()/hist()) to an existing export -- an
   existing output changed, and "Verify in R" would have run it. Removed.
2. Default breaks were equal-width over the range with a Sturges count, not R's `pretty()` breaks (so the default
   histogram never matched R). Replaced by a port of R_pretty + seq.int.
3. `hh` was invented as `400*hh` CSS px with 0.1..2 allowed; R's hh is a layout share in [0,1], one or two values.
4. Unsorted breakpoints were refused; R sorts them. A single number was refused; R treats it as a cell count.
5. Density computed as (c/n)/w instead of R's c/(n*w) (last-bit differences); fuzz median as a/2+b/2.
6. The R download re-parsed the textarea by splitting on commas (wrong for CSV-imported or edited rows) and wrote
   decimal literals; now uses the page's parsed studies as exact hex literals.
7. Every histogram refresh re-ran the summary panel (side effect, and a full refit per setting); now captured once
   per input set without rendering.
8. Its claims "79 pass, 1 TODO_R" were true of its own tests, but those tests encoded the wrong defaults above.

## Batch-1 review P2s (summary.js)
- Displayed text now equals R 4.6.0 `formatC(format="f", digits=4)`: exact value cut after 19 decimals, then
  half-to-even (R battery 12,018/12,018; `toFixed` gave 0.0313 for 0.03125 where R prints 0.0312).
- The sampled-mode note no longer claims the exact panel summarises every subset (it covers 16-30 studies and reports
  estimate/I²/Q/τ² summaries only). A silent input change (code sets `src.value`, no event, no run) marks the table
  stale within 1 s. Each download button states the exact CSV byte size before anything is generated.

## Validation (prereg fead46b + deviation 3aca79b)
Through the page, R 4.6.0 / metafor 5.2.1 references (r/b2ref.R, r/fmt.R), 82 corpus configurations x FE/DL plus a
ties corpus; 210,317 checks per browser (summary statistic 6,192, displayed text 6,192, refusal agreement 1,640,
number of bins 2,924, breaks 21,426 + exact 21,426, counts 18,502, density 18,502, drawn bars 2,924, pretty() breaks
105,912 exact, hh 6, plot.gosh.rma traced bins 3, JSON/R downloads 17+17, table structure 172, subset count 1,462).
Chrome 158.0.8127.88, Firefox 142.0.1 and WebKit 26.0: 210,317/210,317 each, 0 page errors. Largest difference 6.4e-14 (relative).
Eight planted defects rejected in each browser. Existing outputs unchanged vs 030341fd (Chrome 158: cards, plot,
notes, errors, _almLastGosh, lifecycle notices, validation R script 6/6; in-page replay 876,760/876,760 both).

## Limitations: before -> after
| Limitation | Verdict |
|---|---|
| No x/y marginal histograms (rows 35, 36) | REMOVED |
| No histogram breaks (row 38) | REMOVED: Sturges, cell count, explicit edges, per axis |
| No histogram height (row 40) | REMOVED: hh one or two values |
| Summary text rounding differs from R on ties | REMOVED |
| Summary note claimed exact panel summarises every subset | REMOVED (text corrected) |
| Stale summary after silent input change | REMOVED |
| Large CSV downloads without size | REMOVED |
| Named "Scott"/"FD" breaks and function breaks | REMAINS: FD needs R `signif()`; no exact port yet |
| Kernel density line / adjust (37), highlighted-study split (39), border/lwd (41) | REMAINS: next batch |
| Histograms are separate panels, not R's composite layout aligned to the scatter | REMAINS by design (scatter must not change) |
| At most 10,000 bins drawn | REMAINS (browser workload; R has no limit) |
| k > 15 uses the page's own sampling (sizes uniform 2..k, fixed seed), so histograms there are not metafor's | REMAINS (changing it changes displayed numbers; rows 19-22) |
| Exact streamed mode (k 16-30) keeps no per-subset values, so no histogram/downloads there (row 34) | REMAINS (large) |
| k < 3 and k > 100 refused; FE/DL only | REMAINS for k bounds (rows 23-24). Other estimators: REMOVED for k 3-15 in the optional panel "All subsets with another τ² estimator" (gosh/estimators.js: REML, ML, PM, EB, HE, SJ, HS, HSk; exact enumeration only; main scatter stays FE/DL; hub/shared/tests/unit/b1-gosh-estimators.test.mjs) |

## Advantages over R (tested; R evidence in p13v-work/r/r3.out, R 4.6.0 / metafor 5.2.1)
1. Uncovered breakpoints: R `plot(g, breaks=list(c(0.2,0.6),"Sturges"))` stops with "some 'x' not counted; maybe
   'breaks' do not span range of 'x'". The page says how many subset values fall outside, how many below/above, and
   the range to cover, clears the old histogram and disables exports (test "advantage over R: uncovered breaks...",
   which failed on Codex's draft).
2. hh at the boundary: R accepts hh = 0 or 1 and then fails mid-draw ("outer margins too large (figure region too
   small)"); the page refuses before drawing with the allowed range (test "hh is the plot.gosh.rma share...").
3. Reproducible, self-checking export: the downloaded R script refits the subsets, re-bins and stopifnot()s every
   bin count; all 17 scripts downloaded through WebKit ran in R and printed "bin counts match the page" (17/17).
R layout trace confirms hh: hh=0.3 -> widths c(0.7,0.3), heights c(0.3,0.7); hh=c(0.3,0.2) -> widths c(0.8,0.2).
