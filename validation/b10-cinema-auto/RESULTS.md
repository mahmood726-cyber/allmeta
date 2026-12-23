# B10 CINeMA auto-domains: results

Date 2026-12-23. Branch `claude/beyond-r-b10-cinema-auto`. **Draft; nothing here claims agreement with the CINeMA web app.**

## What was built
`shared/cinema-auto.js` computes imprecision, heterogeneity and incoherence per comparison from the user's contrasts and a user-set range of equivalence. NMA numbers (network fit, τ², node-splits, design-by-treatment) come from the repository's existing engine in `nma-inconsistency/index.html`, reused through `shared/cinema-nma-engine.js` (a generated verbatim slice; `tests/b10_cinema_auto.test.cjs` fails if it drifts). `cinema/index.html` gets one optional panel; domains stay overridable and each computed cell carries a reasoning sentence.

## Status of the rules (read first)
The rules are implemented as understood from Nikolakopoulou 2020 and Papakonstantinou 2020. **No browsing was possible, so the thresholds were not checked against the CINeMA manual.** The list is exported as `AlmCinemaAuto.UNVERIFIED` and in `cinema/README.md`. Points most likely to differ: PI degrees of freedom and τ² estimator; tie handling at the range limits; incoherence cut-offs (0.10 / 0.01) and whether the web app also uses the size of the node-split difference; the rule used for comparisons without direct evidence; asymmetric ranges.

## Proof
1. **Rule/zone edge tests (fail-first).** `tests/b10_cinema_auto.test.cjs`, 11 tests, 0 failing. Run before `shared/cinema-auto.js` existed: 0 passed, 1 failed (module not found). They cover hand-built intervals at every boundary (ends exactly on lo/hi, 1e-7 beyond, degenerate interval, left/right/three-zone), 1/2/3-zone imprecision, 0/1/2 extra-zone heterogeneity (including 2→3 = some, 1→3 = major, null PI), p cut-offs at 0.10 and 0.01, and input guards. These pin *our* reading of the rules.
2. **Fixture networks, full domain table:** `domain-tables.md` (and `.json`), produced by `make-tables.cjs`: Baker2009 COPD (two-arm subset, 29 studies, 15 comparisons), Linde2015 depression (two-arm subset, 50 studies, 36 comparisons), Senn2013 HbA1c (26 studies, 45 comparisons), and the 4-treatment netmeta fixture (9 studies, 6 comparisons). Ranges are illustrative inputs (0.8–1.25 for log ORs, ±0.2 for HbA1c MD), not clinical recommendations. Example: Baker2009 has 6 of 15 comparisons indirect-only (rated by the global test) and 4 SIDE p between 0.03 and 0.09 ("some"); none was rated major on incoherence. The full table of 102 comparisons is in the file.
3. **R reference values (reused, none invented).** `tests/fixtures/b4-nma-inconsistency-reference.json` (netmeta 3.6.1, FE and DL): our network estimates and SEs, DL τ², every netsplit direct/indirect p (SIDE) and the decomp.design global p agree to 1e-9, and ratings from the R p-values equal ratings from our values. These R numbers cover the NMA estimates, τ² and the p-values the incoherence rule uses. **There is no R reference in the repo for prediction intervals or for the CINeMA ratings themselves.**
4. **Independent re-derivation of one network's intervals** (4-treatment fixture, FE and DL): a second implementation in the test file (graph Laplacian with grounded Gauss-Jordan solve, Simpson-integrated t density with a Stirling lgamma; no code shared with the engine or `qt`), with τ² taken from the netmeta reference. CIs match to 1e-9 and PIs to 1e-6 (the Simpson quantile limits PIs). This checks arithmetic, not CINeMA's conventions. The module's own `qt` was also checked against table values (df 1, 2, 5, 10, 30, 120).
5. **Browser check** `ui-check.mjs` (Chrome, 390 px and 1280 px): compute fills 4 existing rows in place and adds 2; status is announced in a `role="status"` region; reasoning text present; a manual edit removes the "computed" tag; no console errors. A pre-existing 402 px overflow at 390 px (the Export JSON button) was fixed by letting the button row wrap; `scrollWidth` is 390. `cinema/tests`: 11 pytest tests pass (4 new static ones in `test_auto_smoke.py`).

## How a user compares with the CINeMA web app (not done here)
1. Export the same contrasts (treatment pair, effect, SE, study) and open the network in the CINeMA web app (CINeMA needs its own input; record the file used).
2. In the web app set the same range of equivalence and the same effect scale, use random effects, and note which τ² estimator it reports.
3. Run Compute here with the same range (ratio box ticked for log scale), same τ² estimator, same data.
4. Compare, per comparison: NMA estimate and CI; PI; zones; the three ratings; for incoherence also whether SIDE or the global test was used.
5. Record every disagreement with the web app's value beside ours. Disagreements in zone counts point to the PI df/τ² choice; in incoherence to the cut-offs or the SIDE rule. Only then can a concordance figure be reported.

## Honest limits
- Not validated against the CINeMA web app or manual; no concordance figure exists.
- Only three of six domains; within-study bias, reporting bias and indirectness remain manual (CINeMA also derives some of those from study-level contributions, which are not implemented).
- Two-arm and multi-arm inputs go through the existing engine, but REML τ² with multi-arm studies differs from netmeta's (documented on the nma-inconsistency page).
- The range of equivalence applies as entered to each "a vs b" orientation; effects must be on one common scale.
- Prediction interval df and τ² estimator are assumptions; heavy shrinkage with few studies makes PIs wide, so heterogeneity can read "some" when τ² is tiny (t quantile vs z in the CI).

## Suggested paper wording
"We implemented, as we understand them, the CINeMA rules for imprecision, heterogeneity and incoherence on top of an NMA engine validated against netmeta (network estimates, τ² and node-split p-values to 1e-9). The implementation runs in the browser, is overridable, and states its reasoning per cell. We did not compare it with the CINeMA web application; exact thresholds should be checked against the CINeMA manual, and concordance with the web application remains to be tested."
