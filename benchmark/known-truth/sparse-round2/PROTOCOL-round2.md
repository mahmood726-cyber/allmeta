# Known-truth benchmark, round 2: sparse counts with unequal arms

Frozen before any result of this round exists. Written 29 Dec 2026. The commit that contains this file is the freeze; its hash
is recorded in `FREEZE.txt` by the first commit that follows it. Anything added later is listed under "Additions" with its
date and does not change a rule, a grid, a seed or the bar.

## Why a second round
Round 1 to 3 (`../binary/RESULTS-last.md`, draft PR 2202; code of the repairs in draft PR 2203) ended with: the suggested
analysis for sparse counts averages study log odds ratios with weights that depend on the same sparse counts. With 1:4
allocation that average is too low by 0.11 to 0.31, and more studies make the coverage worse. Every one of the 13 further
settings with coverage under 0.90 had 1:4 allocation, and the first rounds never had it in the first grid. That rule was
therefore stopped. This round tests one new method, designed for exactly that case, on a grid that has unequal arms
everywhere. It is a new benchmark with new settings and new seeds; it does not reopen the old verdicts.

## The candidate (one, fixed)
**MH-JK**: Mantel-Haenszel odds ratio with a leave-one-study-out jackknife interval.
- Study i has events e1, e0 and sizes n1, n0 (arm 1 treatment, arm 0 control), N = n1 + n0. R_i = e1 (n0 - e0) / N,
  S_i = e0 (n1 - e1) / N. A study with R_i = 0 and S_i = 0 is not informative (no event in either arm, or no non-event in
  either arm) and is left out and counted. Let I be the set of informative studies, k_I = |I|.
- Estimate: theta_hat = log( sum_I R_i / sum_I S_i ). No continuity correction anywhere. Undefined if either sum is 0.
- Interval: theta_(-i) = the same estimate without study i, for each i in I. theta_bar = mean of theta_(-i).
  Var_JK = (k_I - 1) / k_I * sum (theta_(-i) - theta_bar)^2. Interval = theta_hat +/- t(0.975, k_I - 1) * sqrt(Var_JK).
- No answer (counted as a failure, never repaired or replaced by another method): k_I < 2; the estimate undefined; any
  leave-one-out estimate undefined; the interval not finite.
- No heterogeneity estimate and no random-effects model enter. The interval is the spread of the estimate over studies, which
  is why it is meant to hold when the study log odds ratios differ (tau > 0).
- Code: `shared/mh-jackknife.js` (new, pure function, no page wiring in this round). Frozen by the commit named in FREEZE.txt.

Descriptive arms (shown, never bar-bearing): MH with the Robins-Breslow-Greenland variance and a Wald interval (what
`rma.mh` gives); allmeta's suggested analysis as on main (before any of the repairs of draft PR 2203).

## Truth, data, grid
- Truth: theta, the mean of the study log odds ratios, exactly as in `../PROTOCOL.md` Part 1 and `../binary/sim.cjs`
  (generator and model unchanged, including the symmetric form; only the allocation ratios and seeds below are new). Mantel-
  Haenszel estimates a weighted average of the study log odds ratios, not the plain mean, so a bias at tau > 0 is part of
  what is measured and is not excused.
- Seeds: seedBase 20261229 (old rounds used 20261226 and later fresh bases); repetitions 1 to 1000 per setting.
- Grid A (ids 5001 to 5144, 144 settings): k = 3, 5, 10, 20; control risk p0 = 0.005, 0.02, 0.10; theta = 0, log 0.5;
  tau = 0, 0.3, 0.7; allocation n1/n0 = 4 and 0.25 (1:4 with the treatment arm larger, and with it smaller).
- Grid B (ids 5201 to 5248, 48 settings): k = 6, 12, 25; p0 = 0.0075, 0.03; theta = log 0.6, log 1.25; tau = 0.1, 0.4;
  allocation n1/n0 = 4 and 0.25.
- Repetitions 1 to 500 and 501 to 1000 are scored as two independent halves as well as together.

## R arms (real R, run, not emulated)
Native R with metafor and meta, versions recorded in the results file. On the same datasets, all 1,000 repetitions where
the run time allows, otherwise the first 300 and the number is stated: `metafor::rma(measure = "OR")` default;
`rma(test = "knha")`; `rma.mh`; `meta::metabin(sm = "OR")` common-effect row; its random-effects row;
`metabin(method.random.ci = "HK")`. A dataset on which R returns no estimate or an error counts as a failure for that
arm, as before.

## Measures
As in `../PROTOCOL.md`: failure rate; bias and root mean squared error of the estimate; coverage of the 95% interval and its
median width among datasets with an answer; "coverage of answers given" with a failure counted as a miss; Monte Carlo
standard errors. A setting is **in band** for an arm when coverage is 0.93 to 0.97 and the failure rate is at most 1%.

## The bar (fixed now)
MH-JK passes only if every one of these holds, on Grid A and on Grid B, and in both halves of the repetitions:
1. In band in at least 10 more of the 144 settings of Grid A, and at least 4 more of the 48 of Grid B, than **each** of
   five R arms: `rma()` default, `rma.mh`, metabin common, metabin random, metabin with Hartung-Knapp.
2. Its lowest coverage (over settings with at most 1% failures) is higher than that of each of the five.
3. The number of settings with coverage under 0.90 is not larger than that of any of the five.
If any part fails, the result is "did not beat R on sparse unequal-arm counts" and it is reported as that, with the table.
Settings where an R arm is better than MH-JK are tabled with the same prominence. "Beats R" is written only if the bar
passes; there is no partial claim and no second rule on this data.

## Not decided after seeing results
Rule, grids, seeds, repetitions, band, bar: no change after the first run. If a defect in the code is found after the freeze
(code differing from the text above), the fix makes the code match this text, is dated here, and every run is repeated.
If the candidate is dropped, a different candidate may only be tried on new seeds (seedBase 20261230) and a new frozen file.

## Division of labour
The simulations and R runs are done by Codex from `run-round2.cjs` (written against this protocol); scoring is
`score-round2.cjs`, written before the run. Claude reads the output tables; it does not choose what is run.

## Additions
(none yet)

### 2026-12-29 ? execution-only R slicing amendment

Before any official data existed (seedBase 20261229 had never been run), the owner authorized
an amended freeze solely to distribute the native-R step across GitHub Actions jobs. The
measured 0.33 seconds per dataset gives 17.6 hours for 192,000 datasets, exceeding the
6-hour hosted-job limit. `r-run-round2.cjs --slice K/N` assigns whole settings by their
zero-based position in the manifest's conditions order modulo N. It passes only the original
CSV rows for those settings to the unchanged `r-run-round2.R`; data are never regenerated.
Empty slices execute the same R script and contain zero records. `--merge N` requires exactly
one of each slice, matching manifest/CSV hashes, repetition limits, versions and startup text,
and correct within-slice record order. It restores the unsliced R order (numeric repetition,
numeric setting ID, then the six arms in their existing order), writes `r-raw.json`, and uses
the unchanged validation and serialization to produce `r-results.json`.

Development-only native-R checks at seedBase 20260101 demonstrated byte-identical
`r-results.json` for unsliced versus 2, 3 and 4 slices on both the four-setting/16-dataset
smoke set and an eight-setting/64-dataset development set; five smoke slices also checked
an empty slice. These are implementation identity checks, not official benchmark findings.
The candidate, protocol rules, conditions, seeds, grids, generator, R calls, scorer and bars
are unchanged. Original freeze lines remain; amended file hashes are in `FREEZE.txt`.
