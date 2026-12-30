# Median-to-Mean Converter

Converts median, IQR, and range summaries to estimated means and SDs (Wan 2014 mean and SD, Luo 2018 mean, Shi 2020 SD for the five-number summary; for the IQR summary the Shi row repeats Wan's SD) for inclusion in meta-analysis.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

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
The estmeansd methods conv.fivenum calls are in `fivenum-estmeansd.js`, following the estmeansd 1.0.1 /
metaBLUE 1.0.0 source: `qe` (McGrath et al. 2020 quantile estimation: normal, log-normal, gamma, Weibull and
beta, each fitted by one `optim(method = "L-BFGS-B")` from estmeansd's Luo/Wan starts within estmeansd's bounds,
using R's own L-BFGS-B ported in `../shared/copas-core.js`; a family whose optim() fails has no fit, as in R;
smallest objective selected; negative quantiles fit the normal only; the Weibull shape start is estmeansd's nlminb
root, or its fallback `(mean/SD)^1.086` where that nlminb warns, as in R -- see `fivenum-weibull-start.js`), `bc`
(McGrath et al. 2020 Box-Cox: estmeansd's deterministic `avoid.mc = TRUE` branch, the exact moments of the fitted
Box-Cox normal. metafor's conv.fivenum uses estmeansd's default instead, the sample mean and SD of n + 1000 simulated
draws. That is a different approximation, not the same value plus simulation noise: for skewed data they differ a
lot, e.g. min 0.0122 / median 1.22 / max 1190, n = 100 gives avoid.mc 19.476 / 272.909 and the default 16.629 /
95.895 on pc2) and `mln` (Cai et al. 2021, as estmeansd implements it: lambda by
`optimize(c(0, 10), tol = 0.001, maximum = TRUE)` of the Luo/Wan plug-in likelihood without Jacobian, then R's
Nelder-Mead location/scale at that lambda, ported, so the page stops where estmeansd stops (pc2: ~1e-12); mean and
SD are the exact expectation of estmeansd's 10,000-draw truncated Monte Carlo, so R's own answer carries Monte Carlo
error around the page's. A degenerate fit -- lambda within 1e-3 of the search bound 10, or a scale below 1e-4 of the
location -- is flagged in the row and the status line: R's answer there depends on where Nelder-Mead stops).
conv.fivenum's rules apply (same method for mean and SD; skewness test off except for `qe` rows with a negative
value; `bc`/`mln` refuse non-positive values; an estmeansd failure gives NA). Tied quantiles are estimated with a
warning, as estmeansd does; `mln` then fails where R's Nelder-Mead cannot start (as in R). Checked in
`tests/estmeansd-methods.test.cjs` against a base-R port of estmeansd (`tests/fixtures/estmeansd-ref.R`, which also
runs metafor's own conv.fivenum control flow) and in `tests/estmeansd-pc2-reference.test.cjs` against real
estmeansd 1.0.1 numbers from pc2; `tests/estmeansd-pc2-check.R` re-checks the fixture against estmeansd and metafor
where they are installed. R's qbeta() "not accurate" warning (estmeansd then drops beta) is emulated; pc2 confirmed it
on the min 0.0122 / median 1.22 / max 1190 row. Reading not yet confirmed on pc2: the log-normal bounds when a
quantile is 0. Not implemented: metaBLUE `blue`.

## How uncertain is the converted mean? (B8, `uncertainty.js`, `uncertainty-panel.js`)
Converters give a point estimate; pooling then often uses SD/sqrt(n) as its standard error, as if the study had reported a mean. The optional panel "How uncertain is the converted mean?" fits the Box-Cox power-normal model to the current quantiles, draws seeded bootstrap samples of size n from it, converts each summary again (Luo/Wan or Box-Cox, your choice) and returns the spread of those converted means as the standard error, with the bootstrap bias, the bias-corrected mean, a per-study audit line, and a JSON download (inputs, seed, B, results). Same inputs give the same numbers.

Simulation (`benchmark/beyond-r/median-to-mean/run.cjs`, results in `results.json`; seeded, R type-7 quantiles, 300 datasets per setting, B = 200): lognormal (sigma 0.5 and 1), exponential and gamma(2) data; n = 15, 50, 200; min/median/max, Q1/median/Q3 and five-number summaries (36 settings). Coverage of the 95% interval for the population mean:
- Luo mean with SD/sqrt(n): median 0.77, worst 0.01 (lognormal sigma 1, n = 200, Q1/median/Q3, where Luo's mean is biased by -0.48); at least 0.85 in 12 of 36 settings.
- Luo mean with the bootstrap SE: barely better (bias, not variance, is the problem for quartile summaries).
- Luo mean after bootstrap bias correction, with the bootstrap SE: 0.85 or better in most min/median/max and five-number settings at n >= 50, still poor for quartiles of skewed data.
- Box-Cox mean with the bootstrap SE: median 0.92, range 0.74 to 0.95; at least 0.85 in 33 of 36 settings; worst case n = 15 with quartiles. At n = 200 its RMSE is about two thirds of Luo's; at n = 15 it is about 16% larger.
What this does and does not show: the data come from families close to the power-normal model, which favours Box-Cox; real data may be further from it. The interval is conditional on the fitted shape and cannot detect a wrong one. Bootstrap standard errors are about 5 to 30% larger than SD/sqrt(n) at n = 200 for min/median/max summaries.
Prior art: R's `estmeansd` (1.0.0 and later) provides `get_SE()`, a parametric-bootstrap standard error for its Box-Cox, quantile-estimation and MLN means. The Box-Cox option here is the same idea; it has not yet been compared with `get_SE()`. What this panel adds is the same treatment for the Luo/Wan converter, the bootstrap bias and running in the browser.
R check: `tests/uncertainty-r-check.R` (run in real WebR by `tests/uncertainty-r-check.cjs`, `ALM_WEBR=1`) re-simulates in base R, with R's own RNG, the bootstrap SE of one summary from the page's fitted model, and one benchmark cell's naive coverage; they agree within 3 combined Monte Carlo standard errors (SE 0.707 vs 0.735 with MC error about 0.02; coverage 0.742 vs 0.742). The bootstrap SE of a Luo mean from min/median/max is heavy-tailed (a sample maximum), so it varies by several percent between seeds; the page reports a Monte Carlo error beside the SE (rough: kurtosis-based, it underestimates for heavy tails at small B, e.g. 0.069 at B = 200 against 0.137 at B = 3200 for the example above, so raise B when it matters). The Luo/Wan and Box-Cox point estimates are the page's existing R-validated ones; metafor's `conv.fivenum` gives no standard error for the converted mean; estmeansd's `get_SE()` does for its own means (see Prior art), and that direct comparison has not been made here. Not added: metaBLUE's `blue`, and newer estimators I could not read in full (none were found that are both newer than estmeansd 1.0.1 and verifiable here).
