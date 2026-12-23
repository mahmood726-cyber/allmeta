# B12 — risk of bias linked to the meta-analysis weights

Module `shared/rob-weighted.js`; page `rob-traffic-light/index.html`; tests `tests/b12_rob_weighted.test.cjs` (24) and `rob-traffic-light/tests/test_weighted_wiring.py`. **R was not run (none available).** Nothing here is compared with robvis, RevMan or GRADEpro output.

## What it does
1. **Weighted summary bar/table.** Share of random-effects weight (w = 1/(v + tau²), tau² from the all-studies fit, DL or REML) at Low / Some concerns / High / Unclear / not rated, per domain and overall. The page's old "weighted summary" bar was a study *count*; it is now labelled "share of studies" and switches to weight shares when effects are pasted.
2. **RoB-stratified sensitivity.** Pooled estimate: all / excluding High-overall / Low-only, with the shift, a flag if significance or direction changes, and a random-effects subgroup Q-between (Low vs Some vs High; separate tau² per subgroup; chi-square df = groups − 1).
3. **High-risk vs reference contrast** (`biasContrast`): random-effects meta-regression, y = a + d·High + u + e, **one common tau²** (DL-regression moment estimator or REML), Knapp-Hartung variance (q = RSS/(n−2), floored at 1 by default) and a t interval on n−2 df. Reference = all other studies (default, more power) or Low-risk only. Replaces the "exclusion changes the conclusion" flag.
4. **Prompt for the GRADE risk-of-bias judgement** (not a rating): fires when High-risk studies differ from the reference by at least *X* (default 0.2 on the analysis scale) **and** p < alpha (default 0.05). *X*, alpha, reference set and the exposure context thresholds are editable on the page; they are this tool's defaults, **not Cochrane or GRADE numbers**. The share of weight at High is shown as exposure context and no longer drives anything. The page labels the result **"Prompt for judgement, low power"** and quotes the calibration below next to it. Advisory text only; never written to GRADE.
- **Hand-off to grade-sof: skipped.** `shared/grade-push.js` / the `ma-pooled-v1` bus carry only a pooled estimate (point, CI, k), with no field for a domain suggestion; carrying it would mean changing `ma-pooled-v1` and `grade-sof/`, which this PR was told not to touch. The page has a "Copy suggestion text" button instead.

## Proof 1 — correctness (fail-first)
The test file was run before the module existed (failed: module not found), then after (12/12 pass). Reference is a second implementation inside the test: DL closed form, REML by bisection on the restricted score equation, and hand-computed shares and Q-between. Agreement: tau², mu, se ≤ 1e-7; weights ≤ 1e-6 relative; shares and Q-between to 1e-9/1e-6; subgroup p equals exp(−Q/2) for df 2. The chi-square tail is checked against 0.05 at the 3.8415 / 5.9915 / 7.8147 critical values. Limit: the reference shares the same formulas and fixture, so it catches coding errors, not a wrong method choice. REML here is checked to the same 1e-7 as ma-core's own metafor parity.

## Proof 2 — demonstration
**Real data with RoB: none in the repo.** `bcg.cjs` runs the BCG trials with *design* (rct → Low, observational → High) standing in for risk. That is **not** a RoB assessment, only a pipeline check: High share 12.2% (DL), all-studies log RR −0.714, excluding the 2 observational studies −0.833 (shift −0.119, same conclusion), Q-between 7.64 (p = 0.006). Prompt: no supported High-vs-reference difference (see the real-data check below).

**Seeded calibration** (`sim.cjs`, seed 20261223; 10 000 replicates per no-bias cell, 5 000 per bias cell; k = 6, 10, 20, 30; tau = 0, 0.1, 0.2, 0.4; true effect 0.30; 30% High / 30% Some / 40% Low; se 0.08–0.33; bias 0, 0.2, 0.4 added to High-risk studies only; DL). Rates are over **all** replicates (a replicate where the contrast cannot be estimated counts as "not flagged"). Full numbers: `sim-results.json`. Monte-Carlo error about ±0.5 points at 5%.

**Table 1 — flag rate by rule, no bias vs bias 0.4** (the question the first round raised):

| Rule | no bias, k=6/10/20, tau 0 | bias 0.4, k=6/10/20, tau 0 | no bias, k=6/10/20, tau 0.2 | bias 0.4, k=6/10/20, tau 0.2 | worst no-bias rate, k≤20, tau≤0.4 |
|---|---|---|---|---|---|
| Old: High share ≥ 25% (exposure) | 52.6 / 57.4 / 62.9% | 54.7 / 59.5 / 64.1% | 55.5 / 60.2 / 66.3% | 55.2 / 59.3 / 66.5% | 67.2% |
| Old: excluding High changes the conclusion | 13.9 / 4.0 / 0.1% | 14.3 / 4.1 / 0.0% | 22.3 / 15.1 / 3.1% | 26.0 / 18.6 / 3.6% | 25.6% |
| Old: Q-between p<.05 (separate tau² per subgroup) | 3.7 / 3.7 / 3.2% | 43.6 / 64.9 / 92.8% | 15.4 / 14.3 / 11.6% | 40.2 / 50.0 / 73.3% | 29.5% |
| High vs Low, z test (no Knapp-Hartung) | 3.0 / 3.9 / 4.1% | 38.0 / 64.5 / 94.3% | 8.3 / 9.0 / 8.3% | 27.9 / 42.6 / 70.9% | 12.7% |
| High vs rest, KH, no floor | 3.3 / 3.7 / 2.0% | 38.6 / 70.5 / 96.2% | 5.0 / 5.5 / 5.7% | 21.1 / 39.8 / 75.8% | 5.7% |
| High vs Low only, KH + floor | 0.1 / 0.8 / 1.9% | 8.1 / 43.7 / 90.5% | 0.7 / 3.6 / 5.3% | 6.4 / 24.6 / 61.5% | 5.3% |
| High vs rest, KH + floor, p<.10 and abs(d)≥0.2 | 2.0 / 4.3 / 2.6% | 44.2 / 77.1 / 97.6% | 6.6 / 8.8 / 9.3% | 29.0 / 51.5 / 83.9% | 9.6% |
| **Shipped: High vs rest, KH + floor, p<.05 and abs(d)≥0.2** | 0.2 / 1.8 / 1.6% | 26.1 / 65.6 / 95.9% | 2.4 / 4.6 / 5.2% | 16.9 / 37.3 / 74.2% | 5.2% |

**Table 2 — the shipped rule: type I error (no bias) and power, by k and tau** (flag rate, %):

| k | tau | no bias (type I) | bias 0.2 | bias 0.4 | contrast estimable |
|---|---|---|---|---|---|
| 6 | 0 | 0.2 | 4.4 | 26.1 | 88.1% |
| 6 | 0.1 | 0.9 | 5.7 | 23.1 | 87.9% |
| 6 | 0.2 | 2.4 | 5.9 | 16.9 | 88.6% |
| 6 | 0.4 | 4.0 | 5.4 | 9.5 | 88.3% |
| 10 | 0 | 1.8 | 19.2 | 65.6 | 97.5% |
| 10 | 0.1 | 3.3 | 18.9 | 55.7 | 97.1% |
| 10 | 0.2 | 4.6 | 13.9 | 37.3 | 97.4% |
| 10 | 0.4 | 4.3 | 7.6 | 17.7 | 97.0% |
| 20 | 0 | 1.6 | 42.7 | 95.9 | 100% |
| 20 | 0.1 | 3.3 | 38.9 | 91.3 | 99.9% |
| 20 | 0.2 | 5.2 | 26.5 | 74.2 | 100% |
| 20 | 0.4 | 4.8 | 12.5 | 36.4 | 99.9% |
| 30 | 0 | 0.6 | 49.2 | 99.0 | 100% |
| 30 | 0.1 | 1.8 | 47.6 | 98.1 | 100% |
| 30 | 0.2 | 4.2 | 38.5 | 90.7 | 100% |
| 30 | 0.4 | 4.3 | 16.6 | 53.6 | 100% |

**Findings (negatives included):**
- The old **"exclusion changes the conclusion" flag does not track bias**: 14.3% with bias 0.4 vs 13.9% with none (k=6, tau 0); at tau 0.2, 22–26% in both. It is loss of precision plus heterogeneity. **Removed from the rule** (still reported as a note).
- The old **weight-share rule fires in 53–67% of simulated reviews whether or not there is bias**, because about 30% of simulated studies are High. It measures exposure. **Removed from the rule**, shown as context.
- The old **Q-between** tracks bias but its false-positive rate is 11.6–15.4% at tau 0.2 (worst 29.5% across the grid), a z test for the contrast has up to 12.7%. The **Knapp-Hartung t contrast with one common tau² fixes this**: worst no-bias rate 5.7% without the floor and **5.2% with it** over k 6–30, tau 0–0.4.
- The floor (scale ≥ 1) costs power at small k (k=6, bias 0.4, tau 0: 38.6% → 26.1%) and was kept because with 3–4 studies a tiny residual scale otherwise produces p ≈ 0.02 from df = 1 or 2. Reference "all other studies" has clearly more power than "Low-risk only" (k=10, tau 0, bias 0.4: 65.6% vs 43.7%) because only 40% of studies are Low.
- At k = 6 the contrast cannot be estimated in about 12% of reviews (no High study, or fewer than 3 studies in the contrast).
- The minimum difference *X* = 0.2 adds almost nothing under this scenario (type I changes by ≤ 0.3 points); it matters for real reviews where a very precise set of studies gives a tiny but "significant" difference.

**Verdict (stated up front because it decides the page wording).** Criterion used: false-alarm rate ≤ 10% **and** useful power, defined as ≥ 80% for a bias of 0.4 (larger than the true effect of 0.3) at every k ≤ 20 and tau ≤ 0.2. **False alarms: met** (≤ 5.2% everywhere). **Useful power: not met** — worst cell 16.9% (k=6, tau 0.2); 55.7% at k=10, tau 0.1; 74.2% at k=20, tau 0.2; reached (≥ 90%) only at k ≥ 20 with tau ≤ 0.1 or k = 30 with tau ≤ 0.2; for a bias of 0.2 the best at k = 20 is 42.7%. No rule among those tried meets both criteria at k ≤ 20. So the page labels the output **"Prompt for judgement, low power"**, not a rating, and says that no flag is weak evidence of no bias. A flag, by contrast, is informative (≈ 5% false alarms).

**Real data, one check.** BCG with design standing in for risk (not a RoB assessment): old Q-between p = 0.006 (k = 13, 2 "High"), new contrast difference 0.95 (CI −0.21 to 2.11, p = 0.10): no supported difference, so no prompt. That is the anti-conservatism of the old test showing up, on a case with 2 High studies.

**Not tested:** other bias mechanisms (bias in Some-concerns studies, bias correlated with study size/precision, informative missingness of ratings), RoB ratings that are noisy, effect scales with a non-zero null, tau² estimators other than DL/REML, and agreement with expert GRADE ratings (would need reviews with published RoB judgements). The first-round limit stands: results are for one scenario family.

## Proof 3 — what the competitors do (from memory; **UNVERIFIED**, not checked against current versions)
- **robvis (R):** draws traffic-light and summary plots from a RoB table. I believe `rob_summary(weighted = TRUE)` can use a user-supplied weight column, but the user must compute the weights elsewhere. It does no pooling, no sensitivity analysis and no GRADE step.
- **RevMan:** RoB figures; sensitivity and subgroup analyses by hand-subsetting the data tables, with a subgroup test shown in the forest plot. I believe it offers no weight-by-RoB bar and no GRADE suggestion.
- **GRADEpro GDT:** the RoB domain is a manual choice with free-text reasons. I believe it does not read weights or RoB tables.

Step-count comparison for "weights → sensitivity → GRADE suggestion" (my estimate of the typical path, not a measured one): R/RevMan/GRADEpro ≈ 7 hand-offs (enter RoB table; compute pooled weights in metafor; join weights to ratings and draw the weighted bar; re-pool excluding High; re-pool Low-only; run the subgroup test; transcribe the shares into GRADEpro and decide) across 3 tools. This page: **1 paste (+ optional threshold edits), 0 transfers, 1 page.** The claim is the single in-page linkage only, not new statistics.

## Suggested paper wording
"We added a single in-browser step that joins study-level risk-of-bias ratings to random-effects pooling weights, reports the share of weight at each risk level, and estimates the difference between High-risk and other studies by random-effects meta-regression with a common tau² and a Knapp-Hartung t interval. It then prompts (never sets) the reviewer's GRADE risk-of-bias judgement from user-editable thresholds. In simulation (k 6–30, tau 0–0.4) the exposure rule and the 'exclusion changes the conclusion' flag did not distinguish biased from unbiased evidence (53–67% and 14–26% flags with or without bias); a separate-tau² subgroup test was anti-conservative (up to 29.5% false positives). The Knapp-Hartung contrast held false alarms at ≤ 5.2% but had low power at the review sizes typical of GRADE assessments (for a bias of 0.4: 16.9% at k = 6 and 74.2% at k = 20 with tau 0.2; ≥ 90% only at k ≥ 20 with tau ≤ 0.1), so the output is labelled a prompt for judgement, not a rating."

## Limits
Overall rating from the Overall column or the worst domain; no RoB 2 algorithm is applied. Effects need an analysis-scale SE (no derivation from CIs). Weights use the all-studies tau²; subsets refit. DL/REML only for tau² (HKSJ is used in the contrast, not in the pooled estimates). No CI for the weight shares. Matching is by label text. Simulation covers one scenario family (bias added to High-risk studies only).
## pc2 R comparison (2026-12-23) - metafor 5.2.1, robvis 0.3.1, R 4.6.0

Scripts: `pc2_gen.R` (writes datasets), `pc2_page.cjs` (runs `shared/rob-weighted.js`), `pc2_compare.R` (metafor + robvis comparison), `pc2_layout390.mjs` (Playwright). This corrects the "R was not run" line above: it has now been run.

**Datasets (5).** ds1 = the 9 RoB 2 rating rows of `robvis::data_rob2` (**real ratings shipped with robvis; yi/vi are SYNTHETIC**, seeded, +0.25 added to High-overall studies). ds2-ds5 = **fully synthetic** ratings and effects (k = 8, 12, 20, 30; ds4 includes "No information" ratings; ds3 has no Low-overall study). No dataset has real effect sizes with real RoB ratings: none exists in the repo or in the CRAN packages checked.

**Contrast vs `metafor::rma(yi, vi, mods = ~high, test = "knha")`.** DL and REML, reference = "rest" and "low", floor off (`knha`) and floor on (`adhoc`, metafor's scale-floored-at-1 variant). 5 datasets x 2 methods x 2 references x 2 floor settings = 40 cells, 36 estimable (the 4 "low" cells of ds3 are not estimable in either tool: every study is High-overall or Some-concerns, none Low). Compared: delta, se, tau2, t, p, CI lo/hi. **Max absolute difference over all 36 cells = 1.4e-12; DL alone 1.2e-13. Pass (1e-6).**
- Caveat that matters: with metafor's *default* REML convergence (threshold 1e-5) the REML cells differ from the page by up to **8.9e-6** (tau2 diff up to 2.3e-6), i.e. they FAIL 1e-6. With `control = list(threshold = 1e-12, tau2.max = 100, maxiter = 1000)` they agree to 4.6e-13. The page solves the REML equation by bisection to machine precision, so the gap is metafor's stopping rule, not a page fault. Stated for anyone re-running with defaults.

**Weighted bars vs robvis.** Weights w = 1/(v + tau2_all) are put into the Weight column; `rob_summary(tool = "ROB2", overall = TRUE, weighted = TRUE)`; compared with the rendered bar heights (`ggplot_build`, position fill) for 6 columns x 4 categories x 5 datasets x 2 methods (240 cells). **Max |robvis bar - page share| = 1.6e-13 with tight REML convergence (1.6e-6 with metafor default REML weights); DL 1.1e-16. Pass.** tau2 and weights agree with `rma()` to 2.4e-13 / 2.3e-12 (tight). Convention note: robvis draws "No information" as a grey NA bar kept in the denominator, which matches the page's "unclear" category (ds4 checks this). The page's "not rated (na)" category has no robvis equivalent (always 0 here).

**Layout at a true 390 px viewport** (Playwright 1.x, Chromium isMobile + WebKit, 390x844, dsf 2, ds1 pasted into the page): no page-level horizontal scroll (document scrollWidth 390 Chromium, 380 WebKit; no element past the viewport edge outside a scrolling container); no page errors; weighted table renders. The weighted tables sit in `.tbl-wrap` (overflow-x: auto) and are **wider than the screen (scrollWidth 441 vs 318-328 px)**, so the Unclear / Not rated columns and the contrast table's right-hand columns (t, p) are reachable only by horizontal scrolling inside the table. Not a fault, but on a phone the key p column of the contrast is off-screen at first sight. The fixed "allmeta" back button overlaps content in full-page captures only. Screenshots are in the pc2 scratch dir, not committed. Not run: real iOS Safari/Android device (WebKit engine only).

**Verdict: claim HOLDS** (contrast and weighted bars reproduce metafor/robvis; REML to 1e-6 only with tightened metafor convergence). Existing tests: `tests/b12_rob_weighted.test.cjs` 0 fail; `rob-traffic-light/tests` 22 passed. The simulation power/type-I figures above were not re-run.
