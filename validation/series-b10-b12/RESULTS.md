# B10-B12 series validation: results (mutation runs 19 Dec 2026 on main 9eda333b; corpus re-run 22 Dec 2026 on main 275da0a30; B12 re-run 23 Dec 2026 on main d9eead9c)

Protocol: PROTOCOL.md (committed before any run). Raw data: results/*.json. Reproduce from the repository root: `node validation/series-b10-b12/mutate.mjs <page>` (set the environment variable `SUPP=1` for the supplement), `node validation/series-b10-b12/triage.mjs`, `node validation/series-b10-b12/b12-conformance.cjs "$PWD" validation/series-b10-b12/results/b12-conformance-main.json` (the first argument must be the absolute repository root). Regenerate each desired mutation archive before triage: historical archives have no source fingerprint and therefore yield unknown reachability. New runs describe the current source, not a reproduction of historical scores on changed engines. B12 resolves Playwright from the runner repository's `hub/shared/tests` package; that package's dependencies and the matching Chromium browser must already be installed. `NODE_PATH` is not required. The output directory must exist.

## 1. Corpus agreement (12 archived R checks)
No new corpus was generated. The archived checks were re-executed offline on main 275da0a30 on 22 Dec 2026 (Node 24.15.0): 66 tests passed, plus 5 CI-limit supplement tests. These static tables summarize comparisons computed from the source and archived R fixtures, not fresh R package runs. Maxima are rounded to three significant figures. The headline maximum includes every reported category, including package comparisons and displayed residuals; categories use different normalizations and are not interchangeable error units.

| Page | Reference | Cases | Largest difference |
|---|---|---|---|
| bucher | metafor (all), netmeta (20) | 200 | 3.77e-12 |
| nma-global-inconsistency | base R; netmeta decomp.design on 12 | 60 | 4.99e-4 |
| bayesian-nma | base R WLS/P-score; netmeta + netrank on 14 successful fits of 16 attempts | 96 | 6.63e-7 |
| nmi | authors' R code (Harari 2023), base R, metafor, netmeta | 96 (+120 netmeta contrast comparisons, not fits) | 4.34e-9 |
| multi-outcome-nma | written out in base R, metafor rma.mv, netmeta tau2 | 72 | 1.06e-7 |
| cross-network | base R, metafor (own formulation; no package fits the model) | 240 | 5.35e-12 |
| transitivity | base R | 120 | 1.34e-14 |
| living-rob-pool | metafor 4.8 | 13 cases, 227 snapshots (179 pooled) | 1.89e-15 |
| everything-model | metafor rma.mv + exact optimum | 240 (4,066 values) | 1.36e-14 |
| cross-design | metafor DL/GENQ; formulas (no package fits the model) | 400 (6,159 values) | 3.30e-12 |
| living-meta | metafor 4.8, meta 8.3 | 166 + 6 large + 300 effect sizes (13,589 scaled comparisons, plus exact checks) | 1.92e-7 |
| grade-sof | lm, metafor regtest, EValue | 40 Egger sets + 60 E-value cases | 1.86e-3 (SMD nearest-limit comparison; see below) |

### Comparison categories and normalizations

Each numeric entry is max `abs(page - reference) / D`; the final column specifies the denominator D. `b` denotes the reference value, `s` is the fixture's `scale` for bucher/network pages, and `s = sqrt(max(v))` for everything-model, cross-design and living-meta. `R(f)` means `max(abs(b), f)`; `A` means D = 1 (absolute difference). Category names follow the archived test output; categories pooled by a test remain pooled here. Exact categorical/count/null/display checks do not have a floating-point maximum.

| Page | Category | Maximum | Denominator D / normalization |
|---|---|---|---|
| bucher | link | 5.20e-15 | Mean: R(s * 1e-3); SE: R(1e-300) |
| bucher | mu | 3.06e-14 | R(s * 1e-3) |
| bucher | se | 4.13e-16 | R(1e-300) |
| bucher | netmeta | 3.77e-12 | Mean: R(s * 1e-3); SE: R(1e-300) |
| nma-global-inconsistency | est | 1.06e-14 | R(s * 1e-2) |
| nma-global-inconsistency | Q | 2.17e-14 | R(1e-6) |
| nma-global-inconsistency | tau2 | 6.65e-14 | R(s squared * 1e-6) |
| nma-global-inconsistency | I2 | 4.16e-13 | A (percentage points) |
| nma-global-inconsistency | dQ | 9.19e-14 | R(1e-6) |
| nma-global-inconsistency | p | 9.05e-14 | R(1e-300) |
| nma-global-inconsistency | resid | 4.99e-4 | A (displayed to three decimals, s = 1 cases only) |
| nma-global-inconsistency | residFull | 3.35e-15 | A / s (unrounded design residual, divided by the data scale) |
| nma-global-inconsistency | netmeta | 5.68e-14 | Q/dQ: R(1e-6); p: R(1e-300); tau2: R(s squared * 1e-6) |
| bayesian-nma | est | 7.80e-14 | R(s * 1e-2) |
| bayesian-nma | se | 7.06e-15 | Reference SE |
| bayesian-nma | tau2 | 6.48e-14 | max(b, s squared * 1e-6) |
| bayesian-nma | I2 | 6.11e-15 | A (fraction, after dividing page I2 by 100) |
| bayesian-nma | sucra | 2.00e-15 | A (probability) |
| bayesian-nma | netmeta | 6.63e-7 | Estimate: R(s * 1e-2); SE: reference SE; tau2: max(b, s squared * 1e-6) |
| bayesian-nma | netrank | 9.69e-8 | A (probability) |
| nmi | blup | 0 | A (design-matrix entries) |
| nmi | teA | 1.62e-15 | max(abs(b), largest abs(study TE), 1e-300) |
| nmi | seA | 6.72e-13 | R(1e-300) |
| nmi | nmaA | 2.96e-10 | Network normalization described below |
| nmi | nmaA_netmeta | 4.34e-9 | Network normalization (estimates and SEs only) |
| nmi | teB | 2.17e-14 | max(abs(b), largest abs(study TE), 1e-300) |
| nmi | seB | 6.12e-16 | R(1e-300) |
| nmi | covB | 7.46e-15 | Slope: max(abs(b), largest abs(study TE), 1e-300); variance: R(1e-300) |
| nmi | mf | 3.20e-9 | Prediction: max(abs(b), largest abs(study TE), 1e-300); SE: R(1e-300) |
| nmi | nmaB | 3.46e-13 | Network normalization described below |
| nmi | nmaB_netmeta | 4.92e-15 | Network normalization (estimates and SEs only) |
| multi-outcome-nma | tau2 | 2.01e-13 | max(b, s squared * 1e-6) |
| multi-outcome-nma | netmeta_tau2 | 1.06e-7 | max(b, s squared * 1e-6) |
| multi-outcome-nma | rho | 2.66e-13 | s squared * 1e-2 (compares covariance entries, not raw rho) |
| multi-outcome-nma | beta | 2.36e-13 | R(s * 1e-2) |
| multi-outcome-nma | se | 4.89e-15 | Reference SE |
| cross-network | mu_synthesis | 2.42e-15 | R(s * 1e-3) |
| cross-network | se_synthesis | 6.09e-16 | R(s * 1e-3) |
| cross-network | mu_anchor | 9.44e-16 | R(s * 1e-3) |
| cross-network | se_anchor | 5.65e-16 | R(s * 1e-3) |
| cross-network | delta_ipd | 9.20e-14 | R(s * 1e-3) |
| cross-network | delta_obs | 1.06e-13 | R(s * 1e-3) |
| cross-network | tau2_rct | 1.81e-15 | R(s squared * 1e-6) |
| cross-network | sigma2_ipd | 7.06e-13 | R(s squared * 1e-6) |
| cross-network | sigma2_obs | 1.24e-14 | R(s squared * 1e-6) |
| cross-network | pi | 5.35e-12 | R(s * 1e-3), both prediction limits |
| cross-network | gls | 7.25e-15 | R(s * 1e-3), synthesis estimate and SE |
| transitivity | means, min/max, range, spread, CV; representativeness diff/stdDiff/relDiff | 1.34e-14 | R(1e-12), single combined maximum |
| living-rob-pool | mu | 2.78e-16 | R(1), pooled snapshots |
| living-rob-pool | se | 9.44e-16 | R(1), pooled snapshots |
| living-rob-pool | tau2 | 1.89e-15 | R(1), pooled snapshots |
| everything-model | page vs exact ML optimum | 1.36e-14 | tau2: s squared; estimates, SEs, study effects: s; log-likelihood: 1e3 |
| cross-design | naive pool (mu, SE, tau2, CI, PI) | 3.30e-12 | tau2: s squared; all other fields: s |
| cross-design | power prior (mu, SE, tau2) | 1.47e-14 | tau2: s squared; mu/SE: s |
| cross-design | design bias (mu, SE, tau2) | 7.33e-15 | tau2: s squared; mu/SE: s |
| cross-design | design bias (biasVar) | 3.63e-15 | s squared |
| cross-design | design bias (deltaObs, deltaSE) | 1.92e-14 | Scale s |
| living-meta | pooling | 5.05e-9 | Estimate/SE/CI: s; tau2: s squared; I2: A; Q: max(1, b); Q p: max(b, 1e-300) |
| living-meta | REML/ML/PM vs exact | 1.43e-9 | tau2: s squared; estimate/SE: s; I2: A (percentage points) |
| living-meta | I2 interval | 1.11e-7 | A (percentage points), DL interval and REML Q-based interval |
| living-meta | Egger | 7.25e-13 | Intercept/t: R(1); SE: reference SE; p: A |
| living-meta | Begg | 3.93e-14 | A (tau and p) |
| living-meta | trim and fill | 3.96e-13 | Scale s (estimate and SE); k0 checked exactly |
| living-meta | p-curve | 1.92e-7 | Mean pp/binomial p: A; Stouffer Z: R(1); Stouffer p: max(b, 1e-300) |
| living-meta | large k | 1.69e-10 | Estimate/SE/lower CI/tau2/I2: A; Q: b; Q p: max(b, 1e-300) |
| living-meta | effect sizes | 9.36e-13 | yi: R(1); vi: reference variance |
| living-meta | distributions | 7.36e-9 | Normal/t tails: b; chi-square tail: max(b, 1e-300); qnorm/binomial: A |
| grade-sof | Egger intercept, SE, t | 1.00e-13 | R(1e-300) |
| grade-sof | Egger vs regtest t | 1.10e-13 | R(1e-300), comparing absolute t values |
| grade-sof | Egger p vs lm | 1.14e-6 | 1e-9 + 1e-6 * b (fraction of allowed error, not relative p error) |
| grade-sof | Egger p vs regtest | 1.14e-6 | 1e-9 + 1e-6 * b (fraction of allowed error) |
| grade-sof | E-value point | 4.38e-16 | R(1e-300) |
| grade-sof | E-value nearest limit | 0 | R(1e-300) |
| grade-sof | SMD vs evalues.MD point | 4.38e-16 | R(1e-300) |
| grade-sof | SMD vs evalues.MD nearest limit | 1.86e-3 | R(1e-300); MD uses rounded 1.78 instead of 0.91 * 1.96 |

Sources: `hub/shared/tests/unit/<page>-r-validation.test.mjs` and the corresponding `.json`. Living-rob-pool and grade-sof do not print maxima; their entries above were recomputed from the same fixture fields and engine calls using the tests' normalization. Nmi network normalization uses `u = largest abs(reference network estimate)` for each model: estimate D = max(abs(b), u, 1e-300), SE D = R(1e-300), and tau2 D = max(b, u squared * 1e-6, 1e-300). The counter named `netmetaFits` actually counts contrast comparisons.

Additional exact checks include trial/df counts, missing-value behavior, trim-and-fill k0, fail-safe N, p-curve counts, and displayed rounded values. Reference diagnostics are separate from page error: everything-model checks rma.mv against the exact optimum (four of 240 package fits stop at the boundary); living-meta checks package tau2 against exact roots and reports REML's maximum 9.4e-12 after scaling by s squared. The CI-limit supplement tests interval identities on 2,083 pairs; it is not an additional R-comparison corpus.

No complete packaged R reference exists for: cinema (counts judgements, no statistic), transitivity (descriptive; the base-R check is our own re-computation), evidenceos (counts; recounted independently), nmi in a package sense (the reference is the authors' own code, not a package), cross-design and cross-network (reference is our own formulation of the stated model in base R/metafor; no package implements these models), multi-outcome-nma (no package fits the whole model). Pages with a packaged model reference include: bucher, nma-global-inconsistency, bayesian-nma (netmeta), living-meta, living-rob-pool, everything-model (metafor).
The nma-global-inconsistency `resid` maximum comes from the displayed residual rounded to three decimals; the test permits 5.01e-4 absolute error. It must not be omitted when stating a maximum over every category.

## 2. Planted defects (621 mutants, 12 engines/pages)
Mutation runs: 19 Dec 2026, on main 9eda333b. Five of the target files have changed on main since that commit, so their archived scores describe the older source: `bayesian-nma/index.html`, `shared/cross-design.js`, `shared/cross-network-synthesis.js`, `shared/everything-model.js`, `shared/living-rob-pool.js` (`git diff 9eda333b HEAD` over the twelve target files, 23 Dec 2026). The other seven targets are unchanged since 9eda333b.

One mutant = one source edit selected by the historical sampler (arithmetic sign, relational shift, constant, min/max). Some edits affected message literals rather than computations. The archived check kills a mutant when the test fails.

The committed mutation archives used LF sources (nmi: 435 candidate sites; living-meta: 1,305). The sampler now normalizes line endings before site extraction, so a CRLF checkout uses the same seeded experiment and cannot select constants from trailing comments because of a retained carriage return. Original source bytes are restored after the run. The archives below are retained, not regenerated by this repair; one grade-sof survivor category is corrected below.

CLI correction (22 Dec 2026): the former runner could report every mutant killed when its test could not run. It now checks that every selected test file exists and requires a passing unmodified baseline, including the supplement when selected, before generating mutants or writing results. Failure exits nonzero and leaves any existing archive unchanged; such an archive is historical, not evidence of a successful new run. The archived scores below were not regenerated with this baseline gate.

| Page | Mutants | Killed | Survived | of which boundary or constant | message text or drawing | labelled 'line not run' by the historical classifier (`kind`) | Survivors with `reached: false` in the archive JSON | arithmetic in a computation | Killed with CI-limit supplement |
|---|---|---|---|---|---|---|---|---|---|
| bucher | 58 | 16 | 42 | 22 | 16 | 0 | 21 | 4 | |
| nma-global-inconsistency | 60 | 35 | 25 | 19 | 4 | 2 | unknown (25 `reached: null`) | 0 | |
| bayesian-nma | 60 | 40 | 20 | 13 | 2 | 5 | unknown (20 `reached: null`) | 0 | |
| nmi | 60 | 27 | 33 | 25 | 0 | 5 | 20 | 3 | |
| multi-outcome-nma | 60 | 39 | 21 | 21 | 0 | 0 | 0 | 0 | |
| cross-network | 60 | 47 | 13 | 9 | 1 | 0 | 0 | 3 | 49 of 60 |
| transitivity | 39 | 20 | 19 | 16 | 2 | 0 | 0 | 1 | |
| living-rob-pool | 60 | 40 | 20 | 15 | 0 | 1 | 7 | 4 | 43 of 60 |
| everything-model | 60 | 23 | 37 | 26 | 0 | 0 | 0 | 11 | 25 of 60 |
| cross-design | 60 | 43 | 17 | 11 | 0 | 0 | 0 | 6 | 48 of 60 |
| living-meta | 25 | 11 | 14 | 13 | 0 | 1 | unknown (14 `reached: null`) | 0 | |
| grade-sof (shared integrity panel) | 19 | 3 | 16 | 14 | 2 | 0 | 7 | 0 | |
| Total | 621 | 344 (55%) | 277 | | | | 55 known; 59 unknown | 32 | |

The `reached: false` column is recomputed from the archive JSON (`survivedUnreached`): bucher 21, nmi 20, grade-sof 7, living-rob-pool 7 (55 in total); the other pages with known coverage have 0. Where `coverageKnown` is false (nma-global-inconsistency, bayesian-nma, living-meta) every survivor has `reached: null`, so reachability is unknown, not zero. The column from the historical `kind` label is kept beside it because it disagrees with the JSON (for example nmi 5 versus 20, bucher 0 versus 21). Reached means the corpus test executes the line, not that it would detect the change.

Literal-selection correction (23 Dec 2026): a fresh offline run of the pre-fix grade-sof sampler reproduced 19 mutants, including changing `"applies to ratio / SMD measures"` to `"applies to ratio * SMD measures"`. That survivor edits message text, not arithmetic, even when its source line is reached. Its archived `kind` and the table above are corrected: grade-sof has two message-text survivors and zero arithmetic survivors, reducing the historical arithmetic total from 33 to 32 without changing the historical kill/survival totals. The sampler now masks quoted literals, templates and comments before selecting operators or numeric constants, preserving source offsets; template interpolations remain excluded. Triage recognizes the historical literal-only operator edit independently of reachability. These changes do not rerun the full historical campaign.

Regexp-selection correction (23 Dec 2026): the regex-based literal masker in the earlier sampler mistook the quote in `/"/g` for a string delimiter. In-memory execution reproduced zero candidate sites for the review's `8 / 2` example and only 22 sites in `bayesian-nma/index.html`, excluding the later numerical engine. JavaScript parsing now identifies literal and comment ranges, including regexps and complete templates. The regression example yields the division and both operands; an in-memory scan of the same Bayesian NMA source yields 206 candidates and verifies sites in matrix, fitting and ranking computations. All twelve target files parse and produce identical candidates and seeded samples with LF and CRLF. These checks exercise site selection with child processes stubbed; they are not fresh mutation kill rates. The historical archives and scores above remain unchanged. The parser comes from the existing Playwright installation in `hub/shared/tests`.

Triage reports two separate experiments, keyed by `original` and `supplement`; its coverage table also labels the experiment, and supplement coverage includes the CI-limit test. The original archives contain 277 survivors across 621 mutants. The four supplemented archives contain 75 survivors across 240 rerun mutants (87 survivors on those same four pages before supplementation). These are repeated experiments and must not be added into a 352-survivor total. Cross-design has 17 original versus 12 supplemented survivors; everything-model has 37 versus 35.

Triage corrections (23 Dec 2026): missing selected tests (including the supplement) or failed coverage execution exit nonzero before changing the affected archive. New mutation runs record `sourceSha256` for the complete LF-normalized source. Reachability is known only when that fingerprint matches before and after a successful coverage run with a complete TAP report containing one exact engine-filename row, valid percentages and valid uncovered-line ranges. Missing fingerprints, changed source, or missing/malformed rows leave reachability unknown (`coverageKnown: false`, `reached: null`); source mismatches also set `sourceMatches: false`. Historical archives lack fingerprints and retain their original reachability fields: their reached/unreached classifications and the corresponding columns above are unverified historical output, not current-source coverage evidence. In particular, living-rob-pool survivor lines 102 and 199 now occur at 109 and 206; applying the old coordinates to current coverage was invalid. These safeguards do not regenerate the historical mutation campaigns or their scores.

Reading of the 277 survivors in the 19 Dec archives: of the 277 survivors, most were classified as boundary shifts on continuous quantities (`>` to `>=`, usually equivalent), constants (tolerances, iteration caps, display digits), text of error messages and drawing positions. These were classified by fixed rules (triage.mjs), not read one by one, so "equivalent" is probable, not proven. After correcting the grade-sof text-only edit, 32 survivors retain the historical reached-arithmetic classification; that reachability classification has not been verified against source identity:
- 10 were the sign or scale of confidence limits (`mu - z*se`, `mu + z*se`) in cross-design (power-prior and design-bias estimators), cross-network, everything-model and living-rob-pool: the archived checks compared the estimate and SE but not every limit. The supplement `hub/shared/tests/unit/ci-limits-b10-b11.test.mjs` adds interval-identity checks (2,083 limit pairs on the same corpora); the supplemented historical campaigns report additional kills. This repairs a test-coverage gap, not an engine defect: the five supplement tests also pass against the base engines.
- One more survivor of the same kind in nmi, listed as uncovered: `shared/nmi.js:429` `var z = _qnorm(1 - alpha / 2);` mutated to `1 + alpha / 2` survived (archive `reached: true`). The archived nmi corpus does not detect a wrong critical value on that line; this is a test gap, not shown to be a fault in the page.
- Remaining: starting values or convergence settings that the optimiser polishes afterwards (everything-model `1/vi` weights, tolerance expressions: probably result-equivalent), input validation arithmetic in bucher, a sorting comparator and a convergence sum in nmi, a variance divisor in transitivity, a trial count in bucher. These are real gaps in what the archived checks can see, not shown to be faults in the pages.
- Low kill rates (bucher 28%, grade-sof 16%) are mostly because the engine file contains parsing, validation and text code that the numerical corpus does not exercise (bucher: 48% of lines run).

## 2b. Rerun of the planted changes on the current code of the three B11 pages (26 Dec 2026)

Why: the 19 Dec run (section 2) was made before later changes to `living-rob-pool.js`, `cross-design.js` and `everything-model.js`, classified 64 of 180 sampled misses by rule, and covered only 60 sites a page. This rerun uses main at 697e76076 (the approved sets, including #2139 and the B7 to B12 set, merged) with the repair #2195 applied, every candidate site (not a sample of 60) of the three files, all unit checks of each page, and reads every remaining miss. Files and per-site table: `rerun-2026-12-26/` (`MISSED_SITES.md`, `results/`).

| Page | Sites | Caught by the checks that existed (all unit checks of the page + CI-limit supplement) | Missed then | Caught after the new checks | Missed now |
|---|---|---|---|---|---|
| snapshot page (`living-rob-pool.js`) | 135 | 83 | 52 | 125 | 10 |
| cross-design page (`cross-design.js`) | 182 | 140 | 42 | 165 | 17 |
| joint model page (`everything-model.js`) | 518 | 209 | 309 | 278 | 240 |
| Total | 835 | 432 (52%) | 403 | 568 (68%) | 267 |

Added by this run: 136. Of the 267 missed, 46 change only the EM iteration count (and in 32 of those also the `converged` flag), see below.

With the 19 Dec protocol unchanged (60 seeded sites a page, R-comparison check plus CI-limit supplement only) the old code gave 106 of 180 caught (116 with the confidence-limit check); the current code gives 73 of 180, because the pages grew and the new code is covered by other checks, not by those two.

New checks (`hub/shared/tests/unit/b11-planted-gaps-*.test.mjs`), written from the stated formulas, with no use of the page's own helpers:
- snapshot page: independent Paule-Mandel re-pool and t quantile (prediction interval, which no check covered: a change of 0.95 to 1.045 survived), default scales and tipping factor against an independent scan, bisection accuracy and a root between 1 and 1.01, a null value on a limit (both limits, in the table and in the tipping search), max scale below 1, required information below 1 or 0, first look with SE above 1, information tolerance, first-look O'Brien-Fleming boundary from the normal distribution, a z exactly on the fixed-sample line or on the boundary, snapshot grid over 20 years, drift, tie rules for ratings, forecast refusal rules, the `unrated` list.
- cross-design page: informative-prior combination against the GLS formula (limits, share, bias variance, refusals), default and invalid alpha, the warning for fewer than two RCTs, weighted tau2 against the generalised-Q formula, tau2 at scales 1e-8 to 1e14 and with a 1e7 offset, the stability flag (MIN_OBS = 5, leave-one-out ranges, both reasons) against an independent rule, empty input, no-observational-study fields.
- joint model page: own exact-ML solver (own linear algebra, own log-grid and golden section) for both fits; optimum property at any data scale (GLS beta at the returned variances, zero score of each variance, non-negative variances), which pins the stopping rules, search bounds and polishing; BLUP with RoB shifts; reference time; default map; row filtering; output keys; and four small rounded data sets found by an independent second check (an inverse entry of exactly 1, identical effects, two likelihood maxima, few rows with very unequal variances).
Nine of the changes that this run first listed as missed alter a result on small or rounded data (joint model 148:58, 443:71, 445:21, 456:35, 250:21, 263:21; snapshot 275:95, 339:59, 340:49); they were found by that second check and are now caught.

Fault in a page: the second check found one, repaired in #2195 (R agrees: `rma.mv` from 6 or 36 starting points reaches the likelihood the repaired page gives, its default start stops at the lower one, as main did before the repair). `fitOutcomeVar` can stop at the lower of two likelihood maxima (3 of 986 small random data sets, more with very unequal variances): effects 2, 3, 0, 3, -3 with variances 16, 8, 0.01, 4, 1 give 0.043 (SE 1.05), whereas `fit()`, the same model there, gives -0.017 (SE 0.10) with a higher likelihood. A fix (several starting values) is in its own draft. Gaps in the checks that this run closed (each killed at least one planted change that was missed): prediction interval and its level; default scales and `maxScale` below 1; `requiredInfo` below 1; first look with SE above 1; the `biasVar` of a fit without observational studies (reported 1 when planted); empty-input `tau2`; centred sums of squares at large offsets; default alpha; stability constants; a negative variance from a too-small search bound with homogeneous data; a spurious `undefined` key in the joint model output (planted `<=`); study effects with RoB shifts; the `unrated` list and the joint-model `warning` on the code that has them.

The 267 still missed are listed one by one in `rerun-2026-12-26/MISSED_SITES.md`. For each, the planted change was applied and the page was run on a battery of datasets (`rerun-2026-12-26/battery-*.mjs`, hundreds of calls a page: random and extreme scales, homogeneous data, one outcome, few studies, RoB shifts, empty or one-study input) and every output field compared with the unchanged page. All 267 give outputs equal to within 1e-9 relative (the difference divided by the larger of the two values, in every field of the returned object other than the iteration count `n_iter`, which is compared separately; the largest is 6.6e-10; the largest absolute difference is 1.3e-4, on the dataset scaled by 10,000), except that 46 joint-model changes alter the iteration count and 32 of those 46 also flip the `converged` flag; the other 221 alter neither. The page prints the count ("Iterations N EM (converged / max-iter)"), so those 46 change a displayed line, though not a result. "Equal on the battery" is evidence, not a proof of equivalence. By kind (see `MISSED_SITES.md`): ties of floats on continuous data; start values, loop bounds and update steps of the EM iteration that precede the exact solution; grid, bracket, golden-section and bisection settings of the exact solution, whose result is fixed by the optimum; array bookkeeping and one-past-the-end loops; branches that cannot be reached for valid input (variances above 0); accuracy constants whose effect is below the stated precision.

Wording for the paper (B11, passage 19): "On 26 December 2026 we repeated the planted changes on the current code of the three pages, at every candidate site rather than a sample (835 changes). The checks that existed caught 432. We added checks written from the stated formulas (an independent exact maximum-likelihood solver, an independent re-pooling of the snapshot page, an independent combination rule for the cross-design page); these caught 136 more, 568 in all. We read each of the 267 that remain: none changes any output field on a battery of test datasets by more than 1e-9, apart from 46 that change only the iteration count the page prints (in 32 of them also the convergence flag) of the iteration that precedes the exact solution; \"output field\" here means every field of the returned result except that count. This is evidence that they cannot alter a result, not a proof. The new checks also showed that the joint model with outcome-specific variances could stop at the lower of two likelihood maxima on small data sets; this is corrected in the version reported here." (True only once #2195 is on main.)

## 2c. Rerun of the planted changes on four network pages (28 Dec 2026)

The 19 Dec scores of `bucher`, `nma-global-inconsistency`, `bayesian-nma` and `transitivity` in section 2 describe older code or a sample of the sites. This rerun uses main at 82ffa0cd2, every candidate site and every unit test that runs the file. It includes the new tests `b4-missed-*`, which caught 27 changes that the earlier tests missed. Files: `rerun-2026-12-28/`.

| Page | Changes | Caught | Missed | Calculation or shown result | Limit or numerical setting | Reading of the input | Message or drawing |
|---|---|---|---|---|---|---|---|
| bucher | 58 | 17 | 41 | 0 | 0 | 23 | 18 |
| nma-global-inconsistency | 292 | 204 | 88 | 2 | 58 | 9 | 19 |
| bayesian-nma | 209 | 120 | 89 | 4 | 24 | 16 | 45 |
| transitivity | 43 | 29 | 14 | 1 | 8 | 0 | 5 |
| Total | 602 | 370 | 232 | 7 | 90 | 48 | 87 |

## 3. B12 conformance (53 checks, 10 instruments)
Re-run 23 Dec 2026 on the PR #1238 head merged with main d9eead9c (Chromium via Playwright): `node validation/series-b10-b12/b12-conformance.cjs "$PWD" validation/series-b10-b12/results/b12-conformance-main.json` from the repository root. Result: 53 checks, 0 departures (`results/b12-conformance-main.json`, written by this run; instrument labels come from the runner).

The 22 Dec re-run on main 275da0a30 gave 53 checks and 11 departures, before the fix PRs were merged. Of the eleven fix PRs then open (#931 #932 #939 #950 #954 #956 #957 #958 #959 #960 #962), ten were merged on 22 Dec 2026 between 10:09 and 10:12 UTC; #959 was still open on 23 Dec 2026 (GitHub API). This run shows 0 departures with #959 unmerged. Which merged PR removed which departure was not traced here.

Reference = the frozen tables in `b12-conformance.cjs` (items, response options, anchor rules), written from the named instruments; the primary guidance documents were not re-read in this run. The RoB 2 and QUADAS-2 rule checks use a few anchor cases (all-best answers give Low; a worst-case answer gives High), not the full decision trees. For QUADAS-2 a No answer signals potential bias and the reviewer makes the judgement, so its High anchor checks this page's suggestion, not a published rule. These are structure and vocabulary checks, not a validation of the appraisal decision rules. robvis and PRISMA2020 were not run as R packages (not available). Traffic-light checks inspect SVG symbols and computed colours; the colours are compared with the palette in this repository's own `rob-traffic-light/tests/test_rob_traffic_light.py`, so that check shows consistency with that test, not with the robvis package (the runner's instrument label 'Traffic light (robvis)' is kept for compatibility). The archived 22 Dec flow checks searched whole-page text, so form labels could pass them even without a diagram; they did not establish rendered SVG conformance. The corrected runner checks the ten frozen labels in visible text elements inside the flow SVG, excluding form labels; it does not validate box geometry, arrows, counts or layout. The runner's own regressions (`hub/shared/tests/unit/b12-conformance.test.mjs`) check that it rejects a missing applicability selector, a wrong PRISMA identifier set, a wrong rendered colour or glyph, an empty QUADAS-2 domain result, a missing/disabled/hidden RoB 2 choice, ROBINS legend/summary labels changed in prose only, and a missing/hidden flow SVG or missing/hidden diagram labels.

Traffic-light visibility correction (23 Dec 2026): the previous runner could pass its low-symbol and colour checks even with `#svg-host { display: none !important; }`. It now requires nonzero-size circles and glyphs visible through CSS display, visibility and opacity, including ancestors. Regressions cover hidden containers, SVGs, circles and glyphs; hiding glyphs invalidates symbol evidence while visible circles can still establish palette evidence. The earlier 53-check/11-departure output did not establish chart visibility. This is a visibility and vocabulary check, not an occlusion or layout audit.

Control/judgment visibility correction (23 Dec 2026): RoB 2 answer labels, QUADAS-2 applicability selectors and ROBINS-I/E legend and summary judgments now check CSS opacity, including ancestor opacity. The intentionally transparent RoB 2 radio inputs remain allowed only with visible associated labels. Eight additional Chromium regressions cover transparent elements and containers; the B12 regression suite now contains 43 tests (35 before this repair, not 26).

| Instrument (runner label) | Checks | Departures (23 Dec 2026) |
|---|---|---|
| RoB 2 | 13 | 0 |
| QUADAS-2 | 8 | 0 |
| ROBINS-I | 4 | 0 |
| ROBINS-E | 4 | 0 |
| GRADE-CERQual | 4 | 0 |
| PRISMA 2020 checklist | 1 | 0 |
| PRISMA-NMA checklist | 2 | 0 |
| Traffic light (robvis; colours vs this repo's rob-traffic-light test) | 4 | 0 |
| PRISMA flow (PRISMA2020) | 10 | 0 |
| Thematic synthesis | 3 | 0 |
| Total | 53 | 0 |

Open fix PR: #959 only (23 Dec 2026). grade-sof has no conformance check (its statistics are covered by the Egger and E-value corpus in section 1); cerqual, prisma-screen and prisma-checklist behaviour beyond item lists was not checked.
