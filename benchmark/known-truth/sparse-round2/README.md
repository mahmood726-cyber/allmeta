# Round 2 implementation (Part A)

The frozen rules in `PROTOCOL-round2.md` are authoritative; its dated Additions entry records the execution-only R slicing amendment. This directory implements Steps 1 and 2 only. No official-seed results are part of this change.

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

After the owner commits the amended freeze on `claude/project-thread-p2bqz2-sparse-round2-workflow`
and places the workflow on main, open **Actions > Sparse round 2 benchmark (one shot) > Run workflow**.
Use the main workflow and enter the **full lowercase 40-character amended-freeze commit SHA** in
required input **commit**. Every job checks out that input, independently of main's `github.sha`.
The freeze job rejects an incorrect branch ancestry, file inventory, original freeze, amendment
hash, original computational source, or protocol edit beyond the dated addition. The changed-file
SHA-256 inventory is in `FREEZE.txt`; its own hash is recorded externally in the freeze artifact
because a file cannot contain its own complete SHA-256. The original freeze lines remain intact.

The workflow generates official datasets once (`--benchmark`, seedBase 20261229), records a SHA-256
inventory of every artifact file, then runs **12 native-R jobs**, followed by one merge and the
unchanged scorer. Each R job verifies the downloaded dataset inventory before fitting and emits
its own checksummed slice artifact. Score verifies all 12 distinct artifacts before copying their
raw files, merging, and printing the scorer's verdict. All outputs, logs and package metadata are
retained in artifacts named with the run ID and input commit. No secrets are used; contents are
read-only. Node 24.15.0, R 4.6.0, metafor 5.2-1, meta 8.5-0 and jsonlite 2.0.0 are pinned; native
packages come through the public CRAN/Posit Package Manager setup. Transitive package versions
are recorded in each slice's installed-package inventory, not fully locked.

**One-shot:** do not dispatch again. Use **Re-run failed jobs** only after a technical failure (runner shut down, installation
error, lost artifact transport); a job that finished is never re-run, and artifact names carry the run id and refuse an existing
name, so a finished job's output cannot be replaced. Nobody looks at any slice result, interim or otherwise, before all twelve
slices exist and the scorer has run once on them together. There is no automatic trigger or retry. A timeout, installation error,
bad artifact or failed validation is an execution failure, never a benchmark verdict. Score runs only after all R jobs succeed.
All 1,000 repetitions are retained; there is no fallback to 300. A finished scorer result stands, pass or fail.

**Runtime estimate:** 192 settings ? 1,000 repetitions = 192,000 datasets. Round-robin assignment
gives 16 settings / 16,000 datasets per slice. Using the owner's Windows measurement of 0.33 s
per dataset and assuming Ubuntu is 1.5? slower gives `16,000 ? 0.33 ? 1.5 = 7,920 s = 2.2 h`
per slice (26.4 h total serial time). Twelve jobs fit within the stated 20-job free-plan allowance.
The R process timeout is 230 minutes, with a 300-minute job budget including setup and uploads.
JS is estimated at about two hours and remains unsliced (290-minute process / 320-minute job
budget). Freeze and score have 15- and 90-minute budgets; every job is below 330 minutes.
These are planning estimates, not measured hosted performance guarantees. Hosted installs,
artifact transport and full-scale memory/runtime remain unvalidated locally.

## R slicing and identity verification

Unsliced invocation is unchanged. For slicing, run `--input <exports> --slice K/N` once for
each zero-based K, then `--input <exports> --merge N`. For example, smoke can use `0/2`, `1/2`,
then `--merge 2`. Each produces `r-raw.slice-K-of-N.json`; merge produces `r-raw.json` and
`r-results.json`. Output files must not already exist. A setting belongs to slice
`position-in-manifest-conditions % N`; CSV rows stay in their original order. The R script
and all six per-dataset package fits are unchanged. Empty slices run the same script and
explicitly report zero settings/fits. Merge requires matching hashes, versions, startup text,
limits and slice identity, rejects duplicates/missing records/wrong within-slice order, and
restores R's numeric repetition ? numeric setting ID ? arm order.

Local development evidence uses **only seedBase 20260101**. Unsliced and sliced+merged
`r-results.json` were byte-identical for N=2,3,4 on four settings ? four reps (16 datasets),
and eight settings ? eight reps (64 datasets, with reversed conditions order to test ordering).
N=5 on smoke also matched with one empty slice. Full SHA-256 evidence and commands are in the
local review notes `.codex-scratch/fxS4/REPORT.md` (not for commit). Run the original suite plus
new merge contracts with:

```powershell
$env:ROUND2_SMOKE_DIR = '<completed-smoke-directory>'
node --test hub/shared/tests/unit/mh-jackknife.test.mjs benchmark/known-truth/sparse-round2/harness.test.cjs benchmark/known-truth/sparse-round2/slicing.test.cjs
```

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
| Slice assignment and runtime budgets | Static execution configuration | Conditions position modulo 12; measured Windows cost ? explicit 1.5 Ubuntu factor |
| Byte-identity evidence | Dynamic development verification | Actual native R on saved exports, seedBase 20260101 only |
