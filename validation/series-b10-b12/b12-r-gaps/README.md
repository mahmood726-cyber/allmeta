# Traffic-light and flow pages against robvis 0.3.1 and PRISMA2020 1.1.5 (25 Dec 2026)

CRAN sources (github.com/cran), run in the repository's webR. `DiagrammeR::grViz` is replaced by a stub that
returns the Graphviz source, so box texts are PRISMA2020's own; its layout was not drawn. No native R.

| Check | Result |
|---|---|
| RoB 2 fills, cochrane and colourblind | page equals robvis (#02C100/#E2DF07/#BF0000; #fee8c8/#fdbb84/#e34a33) |
| ROBINS-I fills, both schemes, four levels | page equals robvis |
| Symbols | + - x ! as `scale_shape_manual` in rob_traffic_light.R (read from source) |
| Removal split labels, other-methods labels, "New studies included in review" | page wording follows prisma2020_labels.txt |

Left different on purpose:
- Symbols are white on the dark fills (robvis draws them black): contrast 6.5:1 against 3.2:1 on #BF0000.
- Default last box stays "Studies included in review", the PRISMA 2020 template wording for a new review;
  PRISMA2020 prints "New studies included in review" even with `previous = FALSE`. The page offers it as a tick box.
- RoB 2 cells: the page reads l / s / h and the usual words, not any word's first letter as robvis does.
- The page still has no "previous studies" column (updated reviews).
