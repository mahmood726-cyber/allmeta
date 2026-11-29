# Median-to-Mean Converter

Converts median, IQR, and range summaries to estimated means and SDs (Wan 2014 mean and SD, Luo 2018 mean, Shi 2020 SD for the five-number summary; for the IQR summary the Shi row repeats Wan's SD) for inclusion in meta-analysis.

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/median-to-mean/

Workflow additions (P24): paste or upload one CSV summary with `n,a,q1,m,q3,b`
and optional `scenario`. Omit unused quantiles to infer C1/C2/C3. CSV uses a header
and one row; comma, tab and semicolon separators and quoted numeric cells are
accepted. Decimal commas are refused with a message, never converted silently.
Invalid CSV leaves the previous analysis intact and says so. Manual missing,
non-finite or unordered required fields clear the table and plot.

Download analysis JSON/CSV includes all full-precision result rows, analysed
inputs, settings, workflow version, available build metadata and SHA-256. The hash
covers UTF-8 `JSON.stringify(payload)` (compact JSON in property order); CSV embeds
that same payload in each row. A checksum detects changes, not authenticity or
statistical correctness. Export requires Web Crypto (localhost or HTTPS); it fails
visibly if unavailable. Edits take effect after Estimate. Invalid analyses cannot
be exported as results.

The existing Download R script recomputes the published formulas in base R and
calls `metaBLUE::Luo.mean` and `metaBLUE::Wan.std` when installed. Missing packages
remain NOT CHECKED. No package installation is performed. The new CSV line/field
checks, tied-quantile warning and complete export bundle are workflow advantages;
the equivalent behavior in metaBLUE 1.0.0 is **TO_CHECK_IN_R**, not established here.

Boundaries retained: C1/C2/C3 summaries; no BLUE, tertiles/quintiles/deciles,
Box-Cox, Shi log-normal or SE estimator. Shi's C3 SD repeats Wan; C2 has no separate
Shi row. Estimates depend on distributional assumptions; summary data cannot
recover an arbitrary underlying distribution. Tied quantiles can reflect rounding.
The plot shows mean +/- SD, not confidence intervals. No new computed statistic
was added. See `../PARITY_BATCH.md` for the limitation audit and test results.
