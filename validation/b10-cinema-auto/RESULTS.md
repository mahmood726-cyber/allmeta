# B10 CINeMA auto-domains: results

Date 2026-12-23. Branch `claude/beyond-r-b10-cinema-auto`. **Draft; the rules were checked against the papers, but nothing here claims agreement with the CINeMA web app output.**

## What was built
`shared/cinema-auto.js` computes imprecision, heterogeneity and incoherence per comparison from the user's contrasts and a user-set range of equivalence. NMA numbers (network fit, τ², node-splits, design-by-treatment) come from the repository's existing engine in `nma-inconsistency/index.html`, reused through `shared/cinema-nma-engine.js` (a generated verbatim slice; `tests/b10_cinema_auto.test.cjs` fails if it drifts). `cinema/index.html` gets one optional panel; domains stay overridable and each computed cell carries a reasoning sentence.

## Status of the rules (read first)
The rules were verified against the primary papers (Nikolakopoulou 2020 PLoS Med; Papakonstantinou 2020 *Campbell Systematic Reviews* 16:e1080, doi 10.1002/cl2.1080). The first implementation (zone counting; incoherence cut-offs 0.10 / 0.01; no closed loop → not assessable) was **contradicted** in three places and has been replaced; see `RULE_VERIFICATION.md` for the quoted sentences and a verdict per rule. Rules the papers do not specify (PI degrees of freedom, τ² estimator, ties, asymmetric reverse orientation) are kept as stated conventions in `AlmCinemaAuto.UNVERIFIED`. Figures 3 and 4 of the papers were not available as text, so rules pinned only by the text and worked examples (the reading of "crossings" and of "common areas") are marked as inferred. **The earlier citation "Papakonstantinou 2020 F1000Res 9:829" was wrong; the software paper is Campbell Syst Rev 2020;16:e1080.** No concordance with the web app output was tested.

## Proof
1. **Rule tests (fail-first).** `tests/b10_cinema_auto.test.cjs`, 13 tests, 0 failing. After verification against the papers the rule tests were rewritten first (6 failed against the old code), then `shared/cinema-auto.js` was changed. They include the worked examples printed in the two papers (statins: rosuvastatin/pravastatin none, simvastatin/pravastatin major, placebo/simvastatin some; antihypertensives: 1.12–1.57 none, beta blockers heterogeneity some, ACE inhibitor vs beta blocker incoherence some), the three PLoS incoherence scenarios, p cut-offs, asymmetric ranges and a network with no closed loop.
2. **Fixture networks, full domain table:** `domain-tables.md` (and `.json`), produced by `make-tables.cjs`: Baker2009 COPD (two-arm subset, 29 studies, 15 comparisons), Linde2015 depression (two-arm subset, 50 studies, 36 comparisons), Senn2013 HbA1c (26 studies, 45 comparisons), and the 4-treatment netmeta fixture (9 studies, 6 comparisons). Ranges are illustrative inputs (0.8–1.25 for log ORs, ±0.2 for HbA1c MD), not clinical recommendations. The tables were regenerated with the corrected rules; the full table of 102 comparisons is in the file.
3. **R reference values (reused, none invented).** `tests/fixtures/b4-nma-inconsistency-reference.json` (netmeta 3.6.1, FE and DL): our network estimates and SEs, DL τ², every netsplit direct/indirect p (SIDE) and the decomp.design global p agree to 1e-9, and ratings from the R p-values equal ratings from our values. These R numbers cover the NMA estimates, τ² and the p-values the incoherence rule uses. **There is no R reference in the repo for prediction intervals or for the CINeMA ratings themselves.**
4. **Independent re-derivation of one network's intervals** (4-treatment fixture, FE and DL): a second implementation in the test file (graph Laplacian with grounded Gauss-Jordan solve, Simpson-integrated t density with a Stirling lgamma; no code shared with the engine or `qt`), with τ² taken from the netmeta reference. CIs match to 1e-9 and PIs to 1e-6 (the Simpson quantile limits PIs). This checks arithmetic, not CINeMA's conventions. The module's own `qt` was also checked against table values (df 1, 2, 5, 10, 30, 120).
5. **Browser check** `ui-check.mjs` (Chrome, 390 px and 1280 px): compute fills 4 existing rows in place and adds 2; status is announced in a `role="status"` region; reasoning text present; a manual edit removes the "computed" tag; no console errors. A pre-existing 402 px overflow at 390 px (the Export JSON button) was fixed by letting the button row wrap; `scrollWidth` is 390. `cinema/tests`: pytest passes (static smoke tests in `test_auto_smoke.py`).

## How a user compares with the CINeMA web app (not done here)
1. Export the same contrasts (treatment pair, effect, SE, study) and open the network in the CINeMA web app (CINeMA needs its own input; record the file used).
2. In the web app set the same range of equivalence and the same effect scale, use random effects, and note which τ² estimator it reports.
3. Run Compute here with the same range (ratio box ticked for log scale), same τ² estimator, same data.
4. Compare, per comparison: NMA estimate and CI; PI; zones; the three ratings; for incoherence also whether SIDE or the global test was used.
5. Record every disagreement with the web app's value beside ours. Disagreements in zone counts point to the PI df/τ² choice; in incoherence to the cut-offs or the SIDE rule. Only then can a concordance figure be reported.

## Honest limits
- Rules checked against the papers' text and worked examples; not compared with the CINeMA web app output, so no concordance figure exists.
- Only three of six domains; within-study bias, reporting bias and indirectness remain manual (CINeMA also derives some of those from study-level contributions, which are not implemented).
- Two-arm and multi-arm inputs go through the existing engine, but REML τ² with multi-arm studies differs from netmeta's (documented on the nma-inconsistency page).
- The range of equivalence applies as entered to each "a vs b" orientation; effects must be on one common scale.
- Prediction interval df and τ² estimator are assumptions (the papers give the formula but not these); heavy shrinkage with few studies makes PIs wide, so heterogeneity can read "some" when τ² is tiny (t quantile vs z in the CI).

## Suggested paper wording
"We implemented the CINeMA rules for imprecision, heterogeneity and incoherence as published (Nikolakopoulou 2020; Papakonstantinou 2020, Tables 4-5) on top of an NMA engine validated against netmeta (network estimates, τ² and node-split p-values to 1e-9), and checked them against the worked examples in those papers. Conventions the papers leave open (prediction-interval degrees of freedom and τ² estimator, ties) are stated; we did not compare the output with the CINeMA web application."
## pc2 R comparison (2026-12-23) - netmeta 3.6.1, R 4.6.0

Scripts: `pc2_export.cjs` (networks to CSV), `pc2_netmeta.R` (netmeta numbers), `pc2_rate.cjs`, `pc2_cross.cjs`, `pc2_ties.cjs` (comparisons). Inputs are the four fixture networks of `make-tables.cjs` (Baker2009 two-arm subset, Linde2015 two-arm subset, Senn2013, the 4-treatment fixture): **102 comparisons**. Only Senn2013 has a multi-arm study (1 study). Real published networks / the repo's fixture; ranges are the illustrative ones in `domain-tables.md`.

**What was run.** `netmeta(..., common = FALSE, random = TRUE, method.tau = REML | DL | ML)` and `tau.preset = 0` (FE) (netmeta 3.6.1 does **not** accept `PM` - "must be DL, ML, or REML" - so the page's PM option has no netmeta counterpart); `netsplit()` (direct / indirect random-effects estimates, p); `decomp.design(net, tau.preset = net$tau)$Q.inc.random.preset` for the global test (the plain `Q.inc.random` re-estimates tau within designs and is not what the page computes); prediction intervals from netmeta's own `prediction = TRUE`.

**Numbers (page vs netmeta, max absolute difference over comparisons).**
- DL and FE, all four networks: tau2, estimates, SEs, CIs, PIs, SIDE p, global p agree to <= 3e-13.
- REML, ML on the three two-arm networks: estimates <= 6.2e-9, SEs <= 1.9e-8, SIDE p <= 9.1e-8, global p identical to 6 digits (REML: Baker 0.103238, Linde 0.081794, fixture 0.215228). tau2 equal to 6 decimals.
- **REML and ML on Senn2013 (one multi-arm study) do NOT agree**: tau2 0.099917 (page) vs 0.101117 (netmeta) REML, 0.056386 vs 0.056804 ML; estimates differ by up to 8.8e-4 (REML) / 5.6e-4 (ML), SEs up to 2.5e-3, SIDE p up to 3.2e-3, global p 0.8799 vs 0.8829 (REML). This is the multi-arm REML caveat already listed in "Honest limits", now quantified; DL on the same network agrees to 4e-14.

**Prediction-interval degrees of freedom (UNVERIFIED #1).** netmeta's PI is `est +/- qt(0.975, df.Q) * sqrt(se^2 + tau2)` (verified: `prediction = TRUE` output equals that formula to 0 on all four networks; the studies-2 version differs by 2.9e-3 to 2.2e-2). `df.Q` is the network Q degrees of freedom (comparisons minus treatments + 1 and so on), not studies - 2: Baker 24 vs page 27, Linde 42 vs 48, Senn 18 vs 24, fixture 6 vs 7. netmeta also gives no PI when df.Q < 2 and still draws a t-based PI (wider than the CI) when tau2 = 0, where the page sets PI = CI. **The page's default (df = studies - 2) does not match netmeta; df = df.Q does.** Effect on the rating: heterogeneity rated by the page default vs by netmeta's native PI agrees on 99 of 102 comparisons; the 3 disagreements are all page "No" vs netmeta-native "Some": Baker Fluticasone vs Placebo, Baker Placebo vs Salmeterol, Senn rosi vs sulf. Imprecision and incoherence do not use the PI. (Whether the CINeMA web app uses df.Q is unknown; I could not run it.) I did not change the default: it is a stated convention, not a coding error, and the choice belongs to the author after seeing the web app. Suggest at least making `piDf = df.Q` selectable on the page, or switching the default.

**tau2 estimator (UNVERIFIED #1).** netmeta's default `method.tau` is REML (`gs("method.tau")`), same as the page default; page REML = netmeta REML on two-arm networks (above), not on multi-arm ones.

**Ties (UNVERIFIED #2/#3).** netmeta has no CINeMA rule, so the tie convention cannot be settled with it. In the 6,120 interval ends checked (CI and PI, all networks, estimators and df choices) none lies within 1e-9 of 0, lo or hi (smallest gap 3.8e-5), and no estimate is exactly 0, so the conventions are never exercised on these data: they stay unverified, not wrong.

**Agreement per domain** (page rating vs the page's own rating rules applied to netmeta's numbers, same estimator and same PI df on both sides; n = 102):

| estimator, PI df | imprecision | heterogeneity | incoherence |
|---|---|---|---|
| REML, studies-2 / df.Q / z | 102 / 102 | 102 / 102 | 102 / 102 |
| DL, FE (any df) | 102 / 102 | 102 / 102 | 102 / 102 |
| ML, df = df.Q or z | 102 / 102 | 102 / 102 | 102 / 102 |
| ML, studies-2 | 102 / 102 | **101 / 102** | 102 / 102 |

The one disagreement (ML, studies-2): Senn plac vs sulf, heterogeneity page "Some" vs netmeta-based "Major", caused by the multi-arm ML tau2 gap above. Page default vs netmeta-native choices (REML; df.Q; t-based PI even at tau2 = 0): imprecision 102/102, incoherence 102/102, heterogeneity 99/102 (list above). Caveat: this isolates numerical differences (estimates, CIs, PIs, p-values), because the rating rules are the page's own applied to R inputs; no independent implementation of the CINeMA rules exists (no CRAN package for CINeMA was found in the CRAN metadata), so the rules themselves are still checked only against the papers.

**Not run:** the CINeMA web app (cinema.ispm.unibe.ch) cannot be driven from this environment, so there is no concordance figure with it and I make no guess at its output. Not run either: PM (netmeta lacks it), multi-arm REML beyond the one Senn study, networks with a disconnected component.

**Verdict: claim WEAKENS (partly holds).** Holds: NMA estimates, CIs, SIDE and global p-values, DL/FE everything, and the incoherence and imprecision ratings (102/102 with the REML default). Weakens: the PI df default disagrees with netmeta (3/102 heterogeneity ratings), and REML/ML tau2 and downstream numbers disagree with netmeta on multi-arm networks. Nothing failed outright. Existing `tests/b10_cinema_auto.test.cjs` run on this Windows checkout (core.autocrlf = true): 12 pass, **1 fail** - 'engine copy is a verbatim, current slice': the on-disk `shared/cinema-nma-engine.js` and `nma-inconsistency/index.html` have CRLF endings from the checkout, while `build-engine.cjs` emits an LF header, so the byte comparison differs. It is a line-ending artefact of this checkout (no source or R-comparison code was changed) and I did not verify it passes on an LF checkout.
