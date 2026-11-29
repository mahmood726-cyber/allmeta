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

## Limitations: before -> after
See the final lane report; summarised in the table below.
