# Round 2 implementation (Part A)

The frozen `PROTOCOL-round2.md` is authoritative and unchanged. This directory implements Steps 1 and 2 only. No official-seed results are part of this change.

## Entry points

- `shared/mh-jackknife.js` (at repository root): pure `fit(rows)` returning `{ok, est, lo, hi, variance, se, df, kInformative, excluded}`, or `{ok:false, reason, kInformative, excluded}` without substitute estimates. Browser UMD global `AlmMHJackknife`; load `ma-core.js` first for its t quantile. No page integration.
- `conditions.json`: full ordered Cartesian grids A (5001?5144) and B (5201?5248).
- `run-round2.cjs`: explicit mode required. Uses the unchanged binary generator and legacy `METHODS.suggested`/`METHODS.mh` calls. Checks the three suggested-analysis source files against original main revision `262ccdc` before generation. Saves full-precision results, dataset JSON, identical native-R CSV, hashes, source hashes, Node version and commit.
- `r-run-round2.cjs` + `r-run-round2.R`: native R only, six real package calls, per-arm failures and warnings; no emulated R results. R/metafor/meta versions recorded. Reads exported data, never regenerates it. Defaults to all 1,000 repetitions; explicit `--r-reps 300` retains only the permitted first 300, with no second-half substitution.
- `score-round2.cjs`: validates grids, repetition IDs, explicit successes/failures, duplicates, missing records, source association and identical exports. Produces `RESULTS-round2.md` and `results-round2.json` under the requested output directory. Includes all arms, both grids, both halves and all repetitions, per-setting measures/MCSEs, rules 1?3 for each of five R arms, and symmetric tables of descriptive advantages.

Rules 1?3 are required for **both grids, each independent half and all repetitions**. Combined results do not replace the two independent halves. Fewer than all 1,000 R repetitions cannot establish that bar: the first-300 option gives descriptive tables and an INCOMPLETE verdict. Smoke data can never yield a benchmark verdict. Coverage without answers is undefined, not zero; failure rate remains 100%, and such a setting cannot be in band or enter the lowest-coverage comparison. Rule 3 counts defined conditional coverage below .90 without a failure-rate filter, as written.

"Descriptive advantage" in the equally prominent R and MH-JK tables means in-band-only, a lower failure rate, or coverage closer to .95; each reason is named. These comparisons do not alter the bar. Rate MCSEs are binomial, bias MCSE is the sample standard error, and RMSE MCSE uses the delta method; median width is descriptive.

## Development verification (only seedBase 20260101)

Run from the repository root; output directories must be new. The smoke set is four settings spanning both grids and allocations, with repetitions 1, 2, 501 and 502 (16 datasets total).

```powershell
node --test hub/shared/tests/unit/mh-jackknife.test.mjs benchmark/known-truth/sparse-round2/harness.test.cjs
node benchmark/known-truth/sparse-round2/run-round2.cjs --smoke --out benchmark/known-truth/sparse-round2/smoke-output
node benchmark/known-truth/sparse-round2/r-run-round2.cjs --input benchmark/known-truth/sparse-round2/smoke-output
node benchmark/known-truth/sparse-round2/score-round2.cjs --input benchmark/known-truth/sparse-round2/smoke-output --out benchmark/known-truth/sparse-round2/smoke-output/report
$env:ROUND2_SMOKE_DIR = 'benchmark/known-truth/sparse-round2/smoke-output'
node --test hub/shared/tests/unit/mh-jackknife.test.mjs benchmark/known-truth/sparse-round2/harness.test.cjs
```

The candidate tests first failed with MODULE_NOT_FOUND before its implementation existed. Three fixed tables are compared directly with native `metafor::rma.mh` at 1e-8 for estimates; interval parity additionally uses an independent R implementation of the frozen jackknife formula. No simulated calibration datasets are used by those tests. Interval nonfiniteness is tested by injecting a nonfinite t quantile into the browser math dependency.

R is located through `RSCRIPT`, the Windows ProgramFiles R 4.6.0 installation, or PATH. Normal R user libraries remain visible; the ignored `.R-library` is prepended for project-local packages. `check-r.R --install` via `native-r.cjs` installs only missing packages there when explicitly requested. Benchmark and parity execution never install packages. R output versions, rather than assumptions about package defaults, accompany every run.

## Future benchmark execution (not authorized in Part A)

`run-round2.cjs --benchmark --out <new-directory>` is the only official mode: fixed seedBase 20261229, all 192 settings, repetitions 1?1000, followed by the same native-R and scoring entry points. There is no seed override, setting selection, candidate selection or continuation over stale output. No execution on 20261230 is implemented. The supervisor must commit/freeze the candidate and harness before that later run.

## Manual one-shot GitHub Actions run

After supervisor authorization and once the workflow is available on the default branch, open **Actions > Sparse round 2 benchmark (one shot) > Run workflow** and select the intended frozen-descendant ref. The workflow records the exact dispatched commit SHA, checks `FREEZE.txt`, its commit ancestry, candidate SHA-256, protocol, conditions and computational sources, then invokes the official JS generator once, native R on its exports, and the unchanged scorer. It pins Node 24.15.0, R 4.6.0, metafor 5.2-1, meta 8.5-0 and jsonlite 2.0.0; installed R dependencies and session details are recorded. Freeze evidence, JS exports, R outputs and scoring outputs have separate artifacts named with the run ID and commit SHA; the final verdict appears in the log and run summary. Only synthetic data are generated.

This is **one-shot**: do not dispatch again or use **Re-run jobs** to select results. Execution steps reject rerun attempts; concurrency serializes dispatches but cannot enforce a permanent once-ever lock with read-only permissions. There is no automatic trigger, retry, seed override, partial-repetition fallback or stale-output continuation.

**Runtime limitation: do not treat this workflow as ready for the official run on a standard hosted runner.** The frozen JS and R entry points have no slicing interface. On the local Windows smoke set (16 datasets, seedBase 20260101), JS took 0.527 seconds (repeat timings 0.600 and 0.660): scaling to 192,000 datasets gives about 1.76-2.20 hours, or 4.18-5.23 hours when weighted by study-row count. Native R took 7.783 seconds including startup, with a separately timed 3.57-second body after package loading: even the latter extrapolates to about 11.9 hours. These are rough estimates, not Ubuntu guarantees; larger settings and memory growth may cost more. R therefore needs validated slicing or a faster/longer-lived execution environment to fit; neither is introduced into the frozen harness here. Generation and R jobs have the maximum six-hour timeout, with earlier process timeouts to leave time for artifact uploads. A timed-out R run produces no benchmark verdict. All 1,000 repetitions remain required for a complete verdict.

## Static versus dynamic disclosure

| Item | Static or dynamic | Basis |
|---|---|---|
| Grids, seed bases, repetitions, bar margins, band | Static | Frozen protocol; development seed expressly authorized by user |
| Suggested-analysis source baseline | Static | Original main revision 262ccdc identified in Part 1 protocol; unchanged legacy call |
| Candidate arithmetic and no-answer conditions | Static | Frozen candidate definition; shared t quantile only |
| Hand-checked unit inputs and scoring records | Static test fixtures | Explicitly artificial contract tests, never research results |
| Simulated counts | Dynamic, deterministic | Unchanged sim.cjs dataset(condition, repetition, seedBase) |
| Estimates, intervals, errors, warnings | Dynamic | Actual JS calls and native R calls on identical exported counts |
| Bias, RMSE, coverage, widths, MCSEs, verdict | Dynamic | Scorer over saved outputs; no hardcoded research findings |
| Package versions, source and dataset hashes | Dynamic | Read from executing environment and saved files |
