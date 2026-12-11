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

Under the table (B8): the Shi et al. (2023) skewness test that metafor::conv.fivenum runs
before estimating (T, critical value; when significant the page says that conv.fivenum's
default would not estimate the study), and the log-normal mean and SD of Shi et al. (2020b),
as conv.fivenum(dist = "lnorm"). Both need n >= 5, as in conv.fivenum; the log-normal
model needs positive quantiles. Both are in the exports and the R script checks them
against metafor::conv.fivenum when metafor is installed.

Boundaries retained: no BLUE, tertiles/quintiles/deciles or SE estimator. Shi's C3 SD repeats Wan; C2 has no separate
Shi row. Estimates depend on distributional assumptions; summary data cannot
recover an arbitrary underlying distribution. Tied quantiles can reflect rounding.
The plot shows mean +/- SD, not confidence intervals. The optional Box-Cox outputs are separate from that plot. See `../PARITY_BATCH.md` for the limitation audit and test results.
