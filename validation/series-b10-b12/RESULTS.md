# B10-B12 series validation: results (19 Dec 2026, main 9eda333b)

Protocol: PROTOCOL.md (committed before any run). Raw data: results/*.json. Reproduce: `node validation/series-b10-b12/mutate.mjs <page>` (add `SUPP=1` for the supplement), `node validation/series-b10-b12/triage.mjs`, `node validation/series-b10-b12/b12-conformance.cjs <repo-root> <out.json>` (needs Playwright).

## 1. Corpus agreement (archived R checks, 12 pass on main today: the 11 pages below plus the grade-sof Egger/E-value panel)
No new corpus was generated: every B10 and B11 numerical page already has a seeded R-comparison corpus merged on main. Largest differences re-read from the test output today:

| Page | Reference | Cases | Largest difference |
|---|---|---|---|
| bucher | metafor (all), netmeta (20) | 200 | 3e-14 (3.8e-12 vs netmeta) |
| nma-global-inconsistency | base R; netmeta decomp.design on 12 | 60 | 4e-13 (residual column 5e-4, see note) |
| bayesian-nma | base R WLS/P-score; netmeta + netrank on 14 | 96 | 8e-14; SUCRA 2e-15 (netmeta 7e-7, its own precision) |
| nmi | authors' R code (Harari 2023), base R, metafor, netmeta | 96 (+120 netmeta fits) | 7e-13 (netmeta 4e-9) |
| multi-outcome-nma | written out in base R, metafor rma.mv, netmeta tau2 | 72 | 2e-13 (netmeta tau2 1e-7) |
| cross-network | base R, metafor (own formulation; no package fits the model) | 240 | 7e-13 |
| transitivity | base R | 120 | 1.3e-14 |
| living-rob-pool | metafor 4.8 | 13 cases, 220 snapshots | 1.7e-15 |
| everything-model | metafor rma.mv + exact optimum | 240 (4,066 values) | 1.4e-14 |
| cross-design | metafor DL/GENQ; formulas (no package fits the model) | 400 (about 5,100 values) | 3.3e-12 |
| living-meta | metafor 4.8, meta 8.3 | 166 + 6 large + 300 effect sizes (about 13,750 values) | 5e-9 |

No R reference exists for: cinema (counts judgements, no statistic), transitivity (descriptive; the base-R check is our own re-computation), evidenceos (counts; recounted independently), nmi in a package sense (the reference is the authors' own code, not a package), cross-design and cross-network (reference is our own formulation of the stated model in base R/metafor; no package implements these models), multi-outcome-nma (no package fits the whole model). Pages with a package reference only: bucher, nma-global-inconsistency, bayesian-nma (netmeta), living-meta, living-rob-pool, everything-model (metafor).
Note: the `resid` difference of 5e-4 in nma-global-inconsistency is a residual column the test compares at a looser tolerance than the rest; it was not investigated here.

## 2. Planted defects (621 mutants, 12 engines/pages)
One mutant = one change in the computing code (arithmetic sign, relational shift, constant, min/max). The archived check kills a mutant when the test fails.

| Page | Mutants | Killed | Survived | of which boundary or constant | message text or drawing | line not run by the check | arithmetic in a computation | Killed with CI-limit supplement |
|---|---|---|---|---|---|---|---|---|
| bucher | 58 | 16 | 42 | 22 | 16 | 0 | 4 | |
| nma-global-inconsistency | 60 | 35 | 25 | 19 | 4 | 2 | 0 | |
| bayesian-nma | 60 | 40 | 20 | 13 | 2 | 5 | 0 | |
| nmi | 60 | 27 | 33 | 25 | 0 | 5 | 3 | |
| multi-outcome-nma | 60 | 39 | 21 | 21 | 0 | 0 | 0 | |
| cross-network | 60 | 47 | 13 | 9 | 1 | 0 | 3 | 49 of 60 |
| transitivity | 39 | 20 | 19 | 16 | 2 | 0 | 1 | |
| living-rob-pool | 60 | 40 | 20 | 15 | 0 | 1 | 4 | 43 of 60 |
| everything-model | 60 | 23 | 37 | 26 | 0 | 0 | 11 | 25 of 60 |
| cross-design | 60 | 43 | 17 | 11 | 0 | 0 | 6 | 48 of 60 |
| living-meta | 25 | 11 | 14 | 13 | 0 | 1 | 0 | |
| grade-sof (shared integrity panel) | 19 | 3 | 16 | 14 | 1 | 0 | 1 | |
| Total | 621 | 344 (55%) | 277 | | | | 33 | |

Reading: of the 277 survivors, most are boundary shifts on continuous quantities (`>` to `>=`, usually equivalent), constants (tolerances, iteration caps, display digits), text of error messages and drawing positions. These were classified by fixed rules (triage.mjs), not read one by one, so "equivalent" is probable, not proven. The 33 survivors that change arithmetic inside a computation the check does run were read:
- 10 were the sign or scale of confidence limits (`mu - z*se`, `mu + z*se`) in cross-design (power-prior and design-bias estimators), cross-network, everything-model and living-rob-pool: the archived checks compared the estimate and SE but not every limit. Fixed by the supplement test `hub/shared/tests/unit/ci-limits-b10-b11.test.mjs` (2,083 limit pairs on the same corpora); all ten now die, and the supplement passes on main.
- Remaining: starting values or convergence settings that the optimiser polishes afterwards (everything-model `1/vi` weights, tolerance expressions: probably result-equivalent), input validation arithmetic in bucher, a sorting comparator and a convergence sum in nmi, a variance divisor in transitivity, a trial count in bucher. These are real gaps in what the archived checks can see, not shown to be faults in the pages.
- Low kill rates (bucher 28%, grade-sof 16%) are mostly because the engine file contains parsing, validation and text code that the numerical corpus does not exercise (bucher: 48% of lines run).

## 3. B12 conformance (53 checks, 10 instruments)
Reference = frozen tables in b12-conformance.cjs (items, response options, anchor rules). Internet was reachable only through search snippets, so primary guidance tables were not re-read; the RoB 2 and QUADAS-2 rule checks use only anchor cases whose outcome is certain (best case Low; unambiguous worst case High), not the full decision trees. Full mapping tables were not reproduced. Not run: robvis and PRISMA2020 as R packages (not available); the traffic-light and flow-diagram pages were compared with their conventions (symbols, colours, boxes).

| Instrument | Checks | Departures on main | Departures with the 11 open fix PRs |
|---|---|---|---|
| RoB 2 | 13 | 4 (20 of 22 signalling questions: 2.6, 2.7 absent; D2 anchor; overall anchor) | 0 |
| QUADAS-2 | 8 | 1 (No in D4 not High) | 0 |
| ROBINS-I | 4 | 1 (rule not labelled simplified) | 0 |
| ROBINS-E | 4 | 1 (judgement name "Some concerns" absent) | 0 |
| GRADE-CERQual | 4 | 1 (concern levels not the published names) | 0 |
| PRISMA 2020 checklist | 1 | 0 (27 items, 42 entries) | 0 |
| PRISMA-NMA checklist | 2 | 1 (34 items, published 32) | 0 |
| Traffic light (robvis) | 4 | 2 (symbols for some concerns and high) | 0 |
| PRISMA flow (PRISMA2020) | 10 | 0 | 0 |
| Thematic synthesis | 3 | 0 | 0 |
| Total | 53 | 11 | 0 |

With fixes = #950 #954 #956 #957 #958 #959 #960 #962 #939 #932 #931 applied together to main (all apply; #959 conflicts only in a test file). grade-sof has no conformance check here (its statistics are covered by the Egger and E-value corpus in the existing check); cerqual, prisma-screen and prisma-checklist behaviour beyond item lists was not checked.
