# B9 trust checks: seeded-error benchmark (INSPECT-SR page)

Module: `shared/trust-checks.js` (used by `inspect-sr/index.html`). Tests: `tests/b9_trust_checks.test.cjs`.
Benchmark: `node validation/b9-trust-checks/benchmark.cjs` (fixed seeds, about 3 s, writes `results.json`).
The R package **scrutiny** (GRIM, GRIMMER, DEBIT) was **not compared**: no R is available in this environment.
GRIM was instead verified against an independent brute-force enumeration of integer sums (tests below).

## What was added (and what was not)
`shared/data-checks.js` already had a single-mean GRIM, a cross-study SD outlier flag, CI symmetry and estimate/CI/p tests. The benchmark shows the existing GRIM and the new GRIM catch the same planted errors (140/500 each), so GRIM is **not new**; it is now exact, handles multi-item scales and scale bounds, and runs inside INSPECT-SR. New: GRIMMER-style SD check, SD limits for a bounded scale and for a reported range, SE-entered-as-SD via the CI, effect versus arm data (sign flip, mismatch), and a Carlisle-style baseline p-value uniformity test.

## Exactness tests (brute force)
- GRIM equals enumeration of every reachable sum for all reportable means: n 1 to 80, 1 and 2 decimals, scale 0-10 (over 10,000 cells, no disagreement); multi-item (4 items, 1-7) n 1 to 30 also exact.
- GRIMMER is **sound**: every (mean, SD) pair produced by whole-number data (all multisets, n 2 to 7, scale 0-6) is accepted (0 false rejections). It is **not complete**: on n 3 to 6, scale 0-5, it rejects more than 90% of the impossible pairs (test threshold), because it uses necessary conditions only (rounding window, parity of the sum of squares, minimum and maximum sum of squares).
- The SD bound for a scale equals the brute-force maximum SD at n = 4, 6, 8.

## Seeded errors: N = 500 per type, clean n = 2000 simulated trials
Generator: integer-scale trials (scale 0-10, 0-27, 0-40 or 0-100; 6 to 400 per arm; standardised effect about N(0.3, 0.25); means and SDs printed to 1-2 decimals; effect and Welch CI to 2 decimals).

| Check | Planted error (N=500) | Caught | False alarm on 2000 clean trials |
|---|---|---|---|
| GRIM | last digit of one mean shifted by 1-3 units | 28.0% overall: n<10 71%, n 10-99 34%, n>=100 **0%**. 140 of 140 truly impossible means (by brute force) caught | 0/2000 |
| GRIMMER | SD shifted by 1-3 units of its last digit | 9.0%: n<10 37%, n 10-99 8%, n>=100 **0%**. On small n (3-6, scale 0-10) exhaustive truth: 500/500 impossible pairs caught, 0 possible pairs rejected | 0/2000 |
| SE entered as SD (needs the CI) | both SDs replaced by SD/sqrt(n) | 100% (also 100% at n<30) | 0/2000 |
| SE entered as SD, one arm only | one SD replaced | **0%** (the pooled SE barely moves) | 0/2000 |
| Sign flip of the effect and its CI | estimate, lower, upper negated | 79.0% as SIGN_FLIP (|d|<0.1: 10%; 0.1-0.3: 76%; >=0.3: 100%); 99.4% as sign flip or mismatch | 0/2000 sign flips on covariate-adjusted clean data |
| Effect vs arm data (unadjusted rule) | clean ANCOVA-style estimate (MD + noise) | n/a | **80.7%** flagged EST_MISMATCH unless "covariate-adjusted" is ticked; 0% when ticked |
| SD impossible for the scale | SD multiplied by 2-4 | 54.6% overall; 273/276 (98.9%) of those truly above the Popoviciu bound | 0/2000 |
| Baseline p uniformity (Carlisle-style, alpha 0.01) | see below | see below | see below |

Baseline test (Fisher on both tails of the baseline p values; independent variables; p computed from rounded means with the midpoint of the rounding interval):

| baseline variables k | false alarm, independent, alpha .01 | alpha .05 | false alarm, covariates correlated (rho 0.5), alpha .01 | caught: differences shrunk to 0.1 of expected | shrunk to 0.3 of expected |
|---|---|---|---|---|---|
| 4 | 0.4% | 3.5% | 2.6% | 48.6% | 4.2% |
| 8 | 0.5% | 2.2% | 4.9% | 100% | 23.0% |
| 12 | 0.6% | 2.8% | 7.6% | 100% | 58.6% |
| 20 | 0.2% | 2.9% | 9.8% | 100% | 94.6% |

Fabricated differences about 2.5 times too large (k = 8): 89% caught.

Existing check for comparison: `data-checks` SD_TOO_SMALL (needs 8 or more SDs across a review) found 19.6% of the both-arms SE-as-SD trials when hidden among 9 clean trials.

Real fixtures: the repo holds only 7 published 2x2 trials (`shared/canonical-datasets.js`, 4 with no zero cell and an OR away from 1) and no real arm-level continuous data. Using them, 0/7 clean ORs flagged; planting OR to 1/OR and OR times 1.3-2.0 was caught 500/500 each, but that is 500 draws from 4 distinct trials, so it shows only that the arithmetic works, not a rate. The sign and mismatch figures above come from simulation, not real trials.

## Paper wording (suggested)
"We added computable INSPECT-SR checks that run on summary data in the browser. GRIM is exact and was verified against exhaustive enumeration of integer sums; the GRIMMER-style SD check never rejected a pair that whole-number data can produce (exhaustive for n up to 7) but is incomplete. In a seeded-error benchmark (500 planted errors per type; 2000 clean simulated trials) none of the outcome-level checks raised a false alarm on clean data (0 of 2000), except the effect-versus-means rule on covariate-adjusted effects, which needs the adjusted switch; the baseline test raised 0.2-0.6% at a nominal 1% with independent variables. Catch rates were high for an SE entered as an SD in both arms (100%), for a sign flip on effects of at least 0.3 SD (100%), and for impossible SDs on a bounded scale (99% of those truly impossible), and low or absent where the arithmetic gives no leverage: GRIM and GRIMMER have no power at n of 100 or more with two decimals (0%), and at n from 10 to 99 caught a third or fewer of one-digit typos. The Carlisle-style baseline test needs many baseline variables: with 4 variables it caught 49% of strongly too-similar baselines and 4% of mildly too-similar ones, and with correlated covariates its false-alarm rate rose to 3-10% at a nominal 1%. We did not compare against the R package scrutiny."

## Honest limits
- Simulated data, not real trials: the catch rates describe the generator above, not the field. No real continuous arm-level fixture exists in the repo.
- GRIM and GRIMMER only apply to whole-number outcomes and lose all power as n approaches 10^decimals. Of the seeded mean typos, 72% were not detectable because they were still possible means.
- GRIMMER is incomplete (necessary conditions only); a pass is not proof.
- One SD swapped (one arm) is not detected (0%). SE-as-SD detection needs the reported CI and assumes it is not much narrower (below 0.4) or wider (above 2.5) than the SDs imply; heavily adjusted analyses can trip or hide it.
- The Carlisle-style test assumes independent baseline variables. Correlated covariates inflate false alarms (up to 9.8% at k = 20, alpha .01). Few variables means little power. Rounding limits it further: p is taken at the midpoint of what the rounded means allow.
- Effect-versus-means flags any unadjusted estimate that differs from the arm means by more than rounding; tick "covariate-adjusted" for ANCOVA or mixed-model effects. A sign flip needs a clear effect (|d| at least about 0.3) to be caught reliably.
- Every output is a cue for INSPECT-SR checks 4.3, 4.7, 4.8 and 4.9. The reviewer answers; nothing is auto-filled, and the re-pooling (exclude flagged trials) still follows the reviewer's judgements.
