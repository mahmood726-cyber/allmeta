# B12 pages against robvis and PRISMA2020 (24 Dec 2026)

Reference code: robvis 0.3.1 and PRISMA2020 1.1.5, CRAN sources (github.com/cran mirrors), run in webR 4.5.1
(ggplot2, tidyr, scales, dplyr, stringr from the repo's bundle). robvis: `rob_traffic_light()` and `rob_summary()`
sourced unchanged. PRISMA2020: `PRISMA_data()` and `PRISMA_flowdiagram()` sourced unchanged, with only
`DiagrammeR::grViz` replaced by a stub that returns the Graphviz source (DiagrammeR/rsvg are not in webR), so the
box texts are the package's own; layout and drawing were not run. No native R was used. Re-run natively before citing.

Inputs: the B12-7 four trials (A low low low low low | some; B low some low low low | some; C high some low low some | high;
D low low some low low | some) and the screening counts 2,019 / 17 / 2,002 / 1,619 / 383 / 283 / 100.

Run: `node compare.cjs` (page against the pinned R outputs in robvis_output.txt and prisma2020_labels.txt).

| Check | Result |
|---|---|
| Symbols per cell (Low +, Some concerns -, High x), 24 cells | equal the robvis source (`scale_shape_manual(values = c(h = 120, s = 45, l = 43))` in rob_traffic_light.R, read, not captured by the R run: its shape output is NULL) |
| Judgement per cell and order Low/Some/High | equal robvis |
| Summary bar fractions, weighted (all weights 1) and unweighted, 11 segments | equal robvis |
| Colours | DIFFER: page #14a550/#f8c100/#e03b3b, robvis cochrane #02C100/#E2DF07/#BF0000. Page said "matches the robvis convention": claim corrected (PR "rob-traffic-light: do not say the colours match robvis") |
| Counts in flow boxes | equal PRISMA2020 once thousands separators are drawn (page printed 2019, PRISMA2020 prints 2,019; fixed in PR "prisma-flow: thousands separators") |
| Box labels: Records screened/excluded, Reports sought/not retrieved/assessed/excluded | equal |

Differences left as they are (stated, not faults):
- PRISMA2020 splits "removed before screening" into duplicates, automation tools and other reasons; the page takes one total plus free text.
- PRISMA2020 draws the second column (previous studies, other methods: websites, organisations, citation searching); the page draws the databases-and-registers column only.
- PRISMA2020 labels the last box "New studies included in review"; the page says "Studies included in review" (no previous-version box).
- PRISMA2020 does not check the counts; the page warns when they do not reconcile (tested above 2,100 vs 2,002 and 400 vs 383).
- robvis ROBINS-I draws four levels (Low, Moderate, Serious, Critical, symbols + - x !); the page has three (Moderate is read as Some concerns, Serious and Critical as High). A ROBINS-I plot from the page is not the robvis ROBINS-I plot.
- robvis ROB2 reads only the first letter of each cell (l, s, h); "x" is High there and Unclear on the page, "-" is Some concerns there and High on the page; the page names these in its parse notes.
