# Median-to-Mean Converter

Converts median, IQR, and range summaries to estimated means and SDs (Wan 2014 mean and SD, Luo 2018 mean, Shi 2020 SD for the five-number summary; for the IQR summary the Shi row repeats Wan's SD) for inclusion in meta-analysis.

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/median-to-mean/

Workflow additions (P24): paste or upload one CSV summary with `n,a,q1,m,q3,b`
and optional `scenario`. Omit unused quantiles to infer C1/C2/C3. CSV uses a header
and one row; comma, tab and semicolon separators and quoted numeric cells are
accepted. Decimal commas are refused with a message, never converted silently.
Invalid CSV leaves the previous analysis intact and says so. Manual missing,
non-finite or unordered required fields are flagged and refused, clearing the table
and plot. Non-finite computed estimates are also refused. Ordered ties retain their
diagnostic and estimates. Refused analyses cannot be downloaded as results files.

Download analysis JSON/CSV includes all full-precision result rows, analysed
inputs, settings, workflow version, available build metadata and SHA-256. The hash
covers UTF-8 `JSON.stringify(payload)` (compact JSON in property order); CSV embeds
that same payload in each row. A checksum detects changes, not authenticity or
statistical correctness. Export requires Web Crypto (localhost or HTTPS); it fails
visibly if unavailable. Edits take effect after Estimate. Invalid analyses cannot
be exported as results.

The existing Download R script recomputes the published formulas in base R and
calls `metaBLUE::Luo.mean` and `metaBLUE::Wan.std` when installed. Missing packages
remain NOT CHECKED. No package installation is performed. The metaBLUE 1.0.0 reference
manual (CRAN, 2018-05-29) documents `Luo.mean(X, n, type)` and `Wan.std(X, n, type)`
with X only as "a vector of ordered summary statistics", no Value section, and no
input checks, file input or export (historical manual audit of metaBLUE; the optional Box-Cox panel
was checked by executing estmeansd 1.0.1, see `tests/parity-boxcox-oracle.R`). The field flags, CSV line errors and checksummed
export bundle are workflow additions over that documented interface.

Optional Box-Cox panel (below the original output): uses the current C1/C2/C3
fields only after Run Box-Cox. Estimates the original-scale mean and SD by
quantile symmetry, transformed Luo/Wan estimates, and deterministic integration.
Reference mode: estmeansd 1.0.1, `avoid.mc=TRUE`, `preserve.tail=FALSE`.
Tail trimming is symmetric on the transformed normal scale; lambda below 0.01
uses the reference log-normal approximation. Its separate JSON contains analysed
inputs and full-precision results, including transformed location, scale and
lambda. These parameters are also shown in the optional panel. Editing inputs
invalidates that result.
The original table, plot, exports, and default calculations are unchanged.

Boundaries retained: no BLUE, tertiles/quintiles/deciles,
Shi log-normal or SE estimator. Shi's C3 SD repeats Wan; C2 has no separate
Shi row. Estimates depend on distributional assumptions; summary data cannot
recover an arbitrary underlying distribution. Tied quantiles can reflect rounding.
The plot shows mean +/- SD, not confidence intervals. The optional Box-Cox outputs are separate from that plot. See `../PARITY_BATCH.md` for the limitation audit and test results.

Optional "More methods and many studies (metafor conv.fivenum)" panel (B8, `fivenum-engine.js`,
`fivenum-batch.js`): one study per CSV/TSV line (study, n, min, q1, median, q3, max, optional dist).
Reproduces `metafor::conv.fivenum` 4.8-0: means `luo/wan/shi` (default), `luo2016`, `wan2014`,
`hozo2005`, `walter2007`, `bland2015`; SDs `luo/wan/shi`, `shi2020`, `wan2014`, `hozo2005`,
`walter2007` (range / expected normal range, by a port of R's `integrate()` QUADPACK dqagi),
`bland2015`; `dist = "lnorm"` per study or for all; `test` and `transf`. Every study shows the
Shi et al. (2023) skewness T, critical value and flag. As in R: n < 5 is excluded, a method
that conv.fivenum does not define for a summary gives no estimate (the row says why), and any
lnorm study switches the methods to Luo/Wan/Shi with a warning. Unlike R, an unordered row or a
non-positive log-normal value is refused on that row only (R stops the whole call; the row says
so). Results CSV and an R script that re-runs conv.fivenum on the same data are downloadable.
Checked against R in `tests/fivenum-methods.test.cjs` (fixture `tests/fixtures/fivenum-methods-oracle.R`).
The estmeansd methods conv.fivenum calls are in `fivenum-estmeansd.js`: `qe` (McGrath et al. 2020
quantile estimation: normal, log-normal, gamma, Weibull and beta fitted by least squares on the
quantiles, best fit selected; the chosen distribution is shown), `bc` (McGrath et al. 2020 Box-Cox)
and `mln` (Cai et al. 2021 Box-Cox maximum likelihood), for min/median/max, q1/median/q3 and all
five values, with conv.fivenum's rules (same method for mean and SD; skewness test off except for
`qe` rows with a negative value; `bc`/`mln` refuse non-positive values; an estmeansd failure gives
NA). The page is deterministic: estmeansd's `bc`/`mln` back-transform by Monte Carlo by default, the
page integrates exactly (estmeansd's `avoid.mc = TRUE` result). Checked in
`tests/estmeansd-methods.test.cjs` against an independent base-R reference
(`tests/fixtures/estmeansd-ref.R`, which also runs metafor's own conv.fivenum control flow) and, for
`bc`, against real estmeansd 1.0.1 output; `tests/estmeansd-pc2-check.R` checks the same fixture
against estmeansd and metafor where they are installed. Not implemented: metaBLUE `blue`.
