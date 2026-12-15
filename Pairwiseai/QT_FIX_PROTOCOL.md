# Student-t quantile fix in two Pairwise Pro builds: validation protocol

Pre-registration for branch `fix/pairwise-pro-qt` (based on `new/pi-fixes`, PR #808). The commit that adds this
file is the pre-registration; later changes go in an Amendments section (A1, A2, ...) and never edit the text above it.

## Defect under test
`TruthCert-PairwisePro-v1.0-optimized.html` and `pairwise-pro-v2_2_evalue (5).html` were reported to return
`qt(0.975, 9) = 2.4906` (R: 2.262157) and `qt(0.975, 1) = 24.006` (R: 12.7062). `app.js`, `app.min.js` and the
`-bundle`, `-dist` and `-min` HTML builds were reported correct. Every t-based CI / prediction interval in the two
affected builds (HKSJ CI, PI with t(k-1) after PR #808) uses this quantile.

## Reference
- R 4.6.0 (pc2), base `stats::qt` and `stats::pt`. Script: `tests/qt_reference.R`; fixture: `tests/qt_r460.json`
  (records `R.version.string` and the jsonlite version used to write it).
- Grid: df = 1..30, 50, 100 (32 values); p = 0.9, 0.95, 0.975, 0.995 (qt: 32 x 4 = 128 checks per build);
  x = -4, -2, -1, -0.5, 0.5, 1, 1.5, 2, 2.5, 3, 4, 10 (pt: 32 x 12 = 384 checks per build). 512 checks per build.

## Builds compared (live builds only)
`app.js`, `app.min.js`, `TruthCert-PairwisePro-v1.0-bundle.html`, `-dist.html`, `-min.html`, `-optimized.html`,
`pairwise-pro-v2_2_evalue (5).html` (7 builds, 3584 checks). `_archive/` and `e156-submission/` are frozen records
and are not changed; they are only searched for the same broken function and listed.

## Method
`tests/qt_harness.cjs` extracts each build's own `qt` and `pt` and every function they call (by name, recursively,
from the same file) and runs them in a Node vm sandbox. It does not substitute any function from another build.
`tests/test_qt_builds.py` compares to the fixture.

## Tolerance
Absolute difference <= 1e-6 for every qt and pt value.

## Failure classes
- App defect: a build's value differs from R by more than 1e-6.
- Harness defect: a build's function cannot be extracted or run (reported by name, never dropped from the count).
- Specification ambiguity: none expected (qt/pt are exactly specified).

## Expected before the fix (fail-first)
The new test fails on the two affected builds and passes on the other five. Failing counts are recorded in the
commit message that adds the test.

## Planted defects (the test must detect each, in memory, against a fixed build)
- P1: restore the pre-fix t-distribution source of the affected build (the original defect).
- P2: `qt` returns the normal quantile `qnorm(p)` (z for t).
- P3: the Lentz continued fraction of the incomplete beta started at f = c = 1 instead of f = c = tiny (the
  suspected root cause class; confirmed or amended after root-cause analysis).
- P4: `qt` called with df + 1 inside (off-by-one df).

## Pass criteria
All 3584 checks within tolerance after the fix; all pre-existing Pairwiseai pytest tests pass as before (PR #808
reported 351); 4/4 planted defects detected; browser smoke of both fixed builds in Chromium, Firefox and WebKit shows
a t-based interval equal to the value computed from R's qt.
