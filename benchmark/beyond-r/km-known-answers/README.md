# B5: does the reconstruction recover patients with a known answer?

Protocol (fixed before running): PROTOCOL.md. Code: run.mjs (1,000 replicates x 11 scenarios, 16 s), results in SUMMARY.md / results.json.
Engine: shared/km-guyot-v1.js (= IPDfromKM 0.1.10 row for row on the repository's fixtures). Truth: the simulated patients.
IPDfromKM was run on pc2 on the first 100 replicates per scenario: see IPDFROMKM_COMPARISON.md (identical to the page to the printed digits; no failures).
`compare-js-first100.mjs` gives the JS numbers on the same 100 replicates (js-first100-summary.json) to set beside `ipdfromkm-summary.csv`.

## What came out (as it came out)
- Hazard ratio: mean absolute log-HR error 0.6 to 3.2 percent in every scenario row; bias at most 0.012 (crossing hazards). Worst: small trial
  (n = 30 per arm) 0.032 (95th percentile 0.080), few events 0.021 (95th percentile 0.115, S3), start N plus reported total with plain IPDfromKM 0.028.
- Survival curve: RMSE 0.004 to 0.016 in all but coarse reading (3-month points, 0.029). Largest single error (MaxAE) averages 0.02 to 0.08 and has
  a 95th percentile of 0.13 in the small trial and 0.14 in coarse reading; the largest single error over all replicates is 0.215 (S7, coarse reading).
- Events, per arm: with an at-risk table plain IPDfromKM underestimates events by 3 to 12 at 200 per arm (S1 -4.2, S7 coarse -11.5) and by less than 1 in the
  smaller or few-event scenarios (S2 -0.8, S3 -0.2, S10 0.0); with only the starting N and no total it is
  almost exact here (-0.1) because all censoring is administrative; giving it the true total with only the starting N makes it WORSE (-28 events,
  and log-HR error 0.028 against 0.006) — the page's "match reported total" option brings that back to -0.1 and 0.006.
- Median: 0.5 to 1.4 months off where both reach 0.5; the median is reached by only one of truth and reconstruction in 0.2 to 3.7 percent of the arms where either does.
  Medians were not reached in S3 and S10 by design (few events).
- Failures: every curve was reconstructed. In 4 of 1,000 S10 replicates (40 per arm, few events) one arm had no events in the simulated truth itself, so there
  was no hazard ratio to compare; run.mjs counts these under `failures`, and their survival curves and events are still in the averages.
- Nothing here is unfavourable enough to change a claim, but two limits are visible: small or coarsely read inputs, and few events.

## Limits
Simulation, not real digitised curves: reading noise is independent normal, no marker or axis errors, no censor ticks, Weibull and exponential
dropout only. Truth is the observed data of each simulated trial, not the population value. IPDfromKM run only on 100 replicates per scenario.

## IPDfromKM itself (added 26 Dec, pc2)
Same numbers as the page on all 1,100 cases; same shortfall (-28 events) with the true total and only the starting N. See IPDFROMKM_COMPARISON.md.
So these errors belong to the method, not the page.

## What each curve-error column means (read before quoting)
- **survRMSE / survMAE:** root-mean-square and mean absolute difference between rebuilt and true curve on a 0.5-month grid, averaged over replicates and arms.
- **MaxAE mean:** each replicate's largest curve error, averaged over replicates (this is the `survMaxAE` column in ipdfromkm-summary.csv).
- **MaxAE 95th:** the 95th percentile of those per-replicate largest errors (0.13 in the small trial, 0.14 in coarse reading in the 1,000-replicate run).
- **MaxAE largest:** the single largest error over all 1,000 replicates; over all scenarios it is 0.215 (coarse reading). The B5 paper's "largest" figure is this one.
`ipdfromkm-summary.csv` is the raw output of run-ipdfromkm.R on pc2 (R 4.6.0, IPDfromKM 0.1.10, survival 3.8.6, jsonlite 2.0.0), first 100 replicates per scenario, exactly as written; NA = median not reached.

## Differences from the protocol text
- Seeds: the protocol says 5000 + 7919 x scenario index + replicate. run.mjs seeds once per scenario (5000 + 7919 x index) and draws the replicates in sequence.
- The case export named `export-cases.mjs` in the protocol is part of run.mjs.
- The log-HR error as a percentage of the HR (exp(error) - 1) is not tabulated; at these sizes 100 x the log-HR error is within 0.1 percentage points of it for the means.
