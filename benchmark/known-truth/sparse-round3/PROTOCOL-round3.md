# Known-truth benchmark, round 3: sparse counts with 1:4 allocation, a candidate that always answers

Frozen before any result of this round exists. Written 30 Dec 2026. The commit that contains this file, the candidate code
and the grid is the freeze; its hash and the candidate's sha256 are in `FREEZE.txt`. Anything added later is listed under
"Additions" with its date and does not change a rule, a grid, a seed or the bar. **No official run exists at this freeze.**

## Why a third round
Round 2 tested MH-JK (Mantel-Haenszel with a leave-one-study-out jackknife interval; `../sparse-round2/PROTOCOL-round2.md`).
Round 2 was run once, on GitHub Actions (run 52583425973, freeze commit bbf376732, official seedBase 20261229, 1000
repetitions, R 4.6.0, metafor 5.2.1, meta 8.5.0; dataset SHA-256 4bd4d016...6264). Its verdict, from `RESULTS-round2.md` of
that run: "did not beat R on sparse unequal-arm counts". The bar was 30 checks (rules 1 to 3 against each of five R arms,
on Grid A and Grid B, first half, second half and all): 24 passed and 6 failed (Grid A first half: metabin random and
metabin random with Hartung-Knapp; Grid A second half: metabin random; Grid B in both halves and overall: rma.mh, on rule 1,
the count of settings in band). Failure to answer: MH-JK had a maximum failure rate (no answer) of 0.914
in Grid A's first half, 0.912 in the second half and 0.902 over all repetitions, and 0.452 in Grid B overall; the R arms'
maximum failure rate was 0.071 (about 7%) in Grid A overall for `rma()` default and the three metabin rows, and 0.035 or
less in Grid B; `rma.mh` and the suggested analysis had 0.520 in Grid A and 0.138 in Grid B. MH-JK's lowest coverage, among settings with at most 1% failures, was 0.916 in Grid A overall; the
lowest of the five bar R arms ranged from 0.082 (`rma()` default) to 0.606 (`rma.mh`), with 0.132 for metabin random with
Hartung-Knapp. MH-JK's failures to
answer, not its coverage, are what this round is designed to fix: it must answer wherever R does (part 0 of the bar below).
Source: the score artifact of that run (the 1.2 MB `RESULTS-round2.md`); read on 30 Dec 2026, download deleted afterwards. Round 2's own text says a dropped candidate may only be tried on new seeds (seedBase 20261230) and a new
frozen file. This is that file. Round 2's verdict is not changed by anything here.

## The candidate (one, fixed): PCL-RE
Penalised conditional-likelihood random-effects log odds ratio. Code: `shared/pcl-re.js` (new, pure function, no page wiring).
- Model: given a study's total events, the number of events in arm 1 follows Fisher's noncentral hypergeometric distribution
  with the study's log odds ratio psi_i; the control risk is conditioned away, so no continuity correction is needed and no
  study is replaced by a repaired table. psi_i ~ N(theta, tau^2).
- Log likelihood: sum over studies of log of the integral over psi (15-point Gauss-Hermite) of the normal density times the
  conditional probability, minus theta^2 / 50 (a fixed ridge penalty, normal with sd 5, on theta only; none on tau).
  A study whose margins leave the count no freedom (no events, or events in every participant, or an empty arm) adds
  nothing to the likelihood and is not removed from the count of studies.
- Estimate: theta_hat maximising the profile log likelihood over tau in [0, 4] (grid 0, .25, .5, 1, 2, 4, then golden
  section, 24 steps, between the neighbours of the best grid value); theta by golden section on [-12, 12], 40 steps, with a
  wider search on [-200, 200] if the maximum lies beyond 11.5.
- Interval: the two theta, found by bisection (60 steps) within +/- 200 of theta_hat, where twice the drop in the profile
  log likelihood equals 3.841459 (the chi-square(1) 95% point). The limits are always finite because of the ridge.
- Answers: one for every dataset with at least one study and valid counts. There is no failure rule and nothing is repaired.
  A dataset with no informative study returns an extremely wide interval around 0; it is an answer, and it is scored as
  an answer (it will be a very wide, covering one).
- Choice of the interval cut, recorded: a first version used the square of a t quantile with (informative studies - 1)
  degrees of freedom. On a development check of 8 settings x 30 repetitions at seedBase 20260101 (not an official seed,
  not scored) it covered 100% everywhere with very wide intervals; the chi-square(1) cut covered 87% to 100% and was
  adopted. That check is the only look at accuracy before the freeze. The ridge sd (5), the tau range, the nodes and the
  steps above were fixed from the start and not tuned.
- Development tests, `hub/shared/tests/unit/pcl-re.test.mjs`: always finite on zero events, separation, one study; no answer
  only for invalid counts; sign flips when the arms are swapped; agrees with the exact conditional maximum likelihood of
  `shared/rare-events-glmm.js` (CM.EL) to 0.02 on one table.

Descriptive arms (shown, never bar-bearing): MH-JK and MH with the Robins-Breslow-Greenland variance, and allmeta's
suggested analysis as on main, as in round 2.

## Truth, data, grid
- Truth, generator and model unchanged from round 2 (`../binary/sim.cjs`): truth is theta of the setting, the mean of the
  study log odds ratios; study sizes 50 to 1000 log-uniform; control-risk spread 0.5; normal random effects.
- Allocation: **every setting has 1:4 allocation** - n1/n0 = 4 (treatment arm four times the control arm) or 0.25 (control four
  times the treatment arm). No setting is balanced.
- Seeds: **seedBase 20261230**, repetitions 1 to 1000 per setting, scored in two independent halves (1-500, 501-1000) as well
  as together. Round 2's 20261229 and the old bases are not used.
- Grid A (ids 6001 to 6144, 144 settings) and Grid B (ids 6201 to 6248, 48 settings): the same factor levels as round 2's
  grids A and B (A: k 3, 5, 10, 20; p0 .005, .02, .10; theta 0, log .5; tau 0, .3, .7; allocation 4, .25. B: k 6, 12, 25;
  p0 .0075, .03; theta log .6, log 1.25; tau .1, .4; allocation 4, .25) with ids shifted by 1000; `conditions.json`.

## R arms (real R, run, not emulated)
Unchanged from round 2: native R, `metafor::rma(measure="OR")` default, `rma(test="knha")`, `rma.mh`,
`meta::metabin(sm="OR")` common-effect row, its random-effects row, `metabin(method.random.ci="HK")`; versions recorded;
all 1,000 repetitions or, if time forces fewer, the number is stated and the bar cannot be called passed on fewer. A dataset on
which R returns no estimate or an error counts as a failure for that arm. The bar arms are the five that are not `rma(knha)`.

## Measures
As in round 2: failure rate; bias and RMSE of the estimate; coverage of the 95% interval and its median width among datasets
with an answer; coverage of answers given with a failure counted as a miss; Monte Carlo standard errors. A setting is
**in band** for an arm when coverage is 0.93 to 0.97 and the failure rate is at most 1%.

## The bar (fixed now)
PCL-RE passes only if all of the following hold on Grid A and on Grid B, and in both halves:
0. **It answers whenever R does.** On every dataset on which at least one of the five bar R arms returns a finite estimate and
   finite limits, PCL-RE returns a finite estimate and limits with lo <= hi. Zero exceptions, over all 192,000 datasets. Its
   own failure rate is 0 on every setting.
1. In band in at least 10 more of the 144 settings of Grid A, and at least 4 more of the 48 of Grid B, than **each** of the
   five bar R arms.
2. Its lowest coverage is higher than that of each of the five.
3. The number of settings with coverage under 0.90 is not larger than that of any of the five.
A result of "did not beat R on sparse 1:4 counts" is reported as that, with the table, if any part fails. Settings where an R
arm is better are tabled with the same prominence. "Beats R" is written only if the whole bar passes; no partial claim, no
second rule on this data. Because the in-band test has an upper limit (0.97), a method that is wide enough to cover everything
does not pass part 1.

## Not decided after seeing results
Rule, grids, seeds, repetitions, band, bar: no change after the first run. If code differs from the text above, the fix makes
the code match this text, is dated here, and every run is repeated. If PCL-RE is dropped, the next candidate needs a new seed
and a new frozen file again.

## Division of labour and what is not yet written
The run harness (generate the data, run the five R arms and PCL-RE, score) is round 2's `run-round2.cjs`,
`r-run-round2.cjs/.R` and `score-round2.cjs` with the candidate swapped for PCL-RE, seed 20261230, conditions from
`conditions.json`, and a new part 0 in the scorer. It is not in this commit; it is added in a later commit, before the run,
and listed under Additions with its hash. It must not change a rule above. The official run is one time, started by Mahmood
after reading this file, through the manual CI workflow; nobody runs it before then.

## Additions
- 30 Dec 2026: the sentence in "Why a third round" that carried a figure from the coordinating session now carries the exact
  round-2 numbers from that run's `RESULTS-round2.md`. Background text only; no rule, grid, seed, candidate or bar changed.
- 30 Dec 2026, before any run with seedBase 20261230: the run harness is added (`run-round3.cjs`, `r-run-round3.cjs/.R`, `pcl-run-round3.cjs`, `score-round3.cjs` with part 0, `harness.test.cjs`, the gate `.github/scripts/sparse_round3_gate.py` and the workflow). Its files and sha256 are listed in `FREEZE.txt` ("Harness" block) and checked by the gate before the run. PCL-RE runs in the same 16 whole-setting slices as the native R arms because it is slow; this changes nothing above. The conditions.json hash first recorded in FREEZE.txt was of a CRLF working copy; the committed LF bytes hash to dcf432c9...4227 (same content; correction recorded in FREEZE.txt).
