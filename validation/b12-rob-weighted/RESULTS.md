# B12 — risk of bias linked to the meta-analysis weights

Module `shared/rob-weighted.js`; page `rob-traffic-light/index.html`; tests `tests/b12_rob_weighted.test.cjs` (12) and `rob-traffic-light/tests/test_weighted_wiring.py`. **R was not run (none available).** Nothing here is compared with robvis, RevMan or GRADEpro output.

## What it does
1. **Weighted summary bar/table.** Share of random-effects weight (w = 1/(v + tau²), tau² from the all-studies fit, DL or REML) at Low / Some concerns / High / Unclear / not rated, per domain and overall. The page's old "weighted summary" bar was a study *count*; it is now labelled "share of studies" and switches to weight shares when effects are pasted.
2. **RoB-stratified sensitivity.** Pooled estimate: all / excluding High-overall / Low-only, with the shift, a flag if significance or direction changes, and a random-effects subgroup Q-between (Low vs Some vs High; separate tau² per subgroup; chi-square df = groups − 1).
3. **GRADE risk-of-bias *suggestion*** (no / serious / very serious concerns): High-risk weight share against editable thresholds (defaults 25% / 50%, **our defaults, not Cochrane or GRADE numbers**), escalated one level if excluding High-risk studies changes the conclusion and the share is ≥ 10%. Optional "High + Some" share. Advisory text only; never written to GRADE.
- **Hand-off to grade-sof: skipped.** `shared/grade-push.js` / the `ma-pooled-v1` bus carry only a pooled estimate (point, CI, k), with no field for a domain suggestion; carrying it would mean changing `ma-pooled-v1` and `grade-sof/`, which this PR was told not to touch. The page has a "Copy suggestion text" button instead.

## Proof 1 — correctness (fail-first)
The test file was run before the module existed (failed: module not found), then after (12/12 pass). Reference is a second implementation inside the test: DL closed form, REML by bisection on the restricted score equation, and hand-computed shares and Q-between. Agreement: tau², mu, se ≤ 1e-7; weights ≤ 1e-6 relative; shares and Q-between to 1e-9/1e-6; subgroup p equals exp(−Q/2) for df 2. The chi-square tail is checked against 0.05 at the 3.8415 / 5.9915 / 7.8147 critical values. Limit: the reference shares the same formulas and fixture, so it catches coding errors, not a wrong method choice. REML here is checked to the same 1e-7 as ma-core's own metafor parity.

## Proof 2 — demonstration
**Real data with RoB: none in the repo.** `bcg.cjs` runs the BCG trials with *design* (rct → Low, observational → High) standing in for risk. That is **not** a RoB assessment, only a pipeline check: High share 12.2% (DL), all-studies log RR −0.714, excluding the 2 observational studies −0.833 (shift −0.119, same conclusion), Q-between 7.55 (p = 0.006). Suggestion: no serious concerns.

**Seeded simulation** (`sim.cjs`, seed 20261223, 2000 reps per row; true effect 0.30; 30% High / 30% Some / 40% Low; se 0.08–0.33; bias *b* added to High-risk studies; DL). Selected rows (full table in `sim-results.json`; percentages of reps with ≥ 2 studies left after exclusion):

| k | tau | bias | mean High share | exclusion changes conclusion | suggestion ≥ serious | Q-between p<.05 |
|---|---|---|---|---|---|---|
| 6 | 0 | 0 | 28.8% | 14.0% | 52.4% | 3.5% |
| 6 | 0 | 0.4 | 28.1% | 13.1% | 54.3% | 43.9% |
| 10 | 0 | 0 | 30.2% | 4.6% | 59.0% | 3.4% |
| 10 | 0 | 0.4 | 29.8% | 3.9% | 60.1% | 65.0% |
| 10 | 0.2 | 0 | 30.3% | 14.9% | 62.3% | 13.7% |
| 20 | 0 | 0.4 | 29.5% | 0.0% | 63.5% | 92.4% |
| 20 | 0.2 | 0 | 29.9% | 3.1% | 65.2% | 13.0% |

**Honest findings (negatives included):**
- The "exclusion changes the conclusion" flag does **not** track bias: it fires about as often with no bias as with bias 0.4 (k=6: 14.0% vs 13.1%). It mostly reflects lost precision and heterogeneity (higher with tau 0.2). It is a prompt to look, not evidence of bias.
- The share rule fires in 52–68% of simulated reviews, because the simulation puts about 30% of studies at High. It measures **exposure** to High-risk studies, not bias. In practice it only discriminates between reviews with few and many High-risk studies. The thresholds are untested defaults.
- Q-between is the only component that responds to bias (power rises with k and bias: 3.5% to 92.4%). At tau = 0.2 its false-positive rate is 13–16% at nominal 5% (separate estimated tau² per subgroup, few studies), so it is anti-conservative under heterogeneity. A Knapp-Hartung or common-tau² version was not implemented.
- Nothing here validates the suggestion against expert GRADE ratings. That would need a set of reviews with published RoB judgements.

## Proof 3 — what the competitors do (from memory; **UNVERIFIED**, not checked against current versions)
- **robvis (R):** draws traffic-light and summary plots from a RoB table. I believe `rob_summary(weighted = TRUE)` can use a user-supplied weight column, but the user must compute the weights elsewhere. It does no pooling, no sensitivity analysis and no GRADE step.
- **RevMan:** RoB figures; sensitivity and subgroup analyses by hand-subsetting the data tables, with a subgroup test shown in the forest plot. I believe it offers no weight-by-RoB bar and no GRADE suggestion.
- **GRADEpro GDT:** the RoB domain is a manual choice with free-text reasons. I believe it does not read weights or RoB tables.

Step-count comparison for "weights → sensitivity → GRADE suggestion" (my estimate of the typical path, not a measured one): R/RevMan/GRADEpro ≈ 7 hand-offs (enter RoB table; compute pooled weights in metafor; join weights to ratings and draw the weighted bar; re-pool excluding High; re-pool Low-only; run the subgroup test; transcribe the shares into GRADEpro and decide) across 3 tools. This page: **1 paste (+ optional threshold edits), 0 transfers, 1 page.** The claim is the single in-page linkage only, not new statistics.

## Suggested paper wording
"We added a single in-browser step that joins study-level risk-of-bias ratings to random-effects pooling weights, reports the share of weight at each risk level, repeats the pooled analysis excluding High-risk and keeping only Low-risk studies with a random-effects subgroup test, and proposes (never sets) a GRADE risk-of-bias rating from user-editable thresholds. In simulation the exclusion flag and the weight-share rule did not distinguish biased from unbiased evidence; only the subgroup test did, and it was anti-conservative under heterogeneity. The suggestion is a prompt for reviewer judgement. Thresholds are untested defaults."

## Limits
Overall rating from the Overall column or the worst domain; no RoB 2 algorithm is applied. Effects need an analysis-scale SE (no derivation from CIs). Weights use the all-studies tau²; subsets refit. DL/REML only, no HKSJ. No CI for the weight shares. Matching is by label text. Simulation covers one scenario family (bias added to High-risk studies only).
