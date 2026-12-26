# Optional interval and data handling sensitivity

The second collapsed panel runs a separate DL analysis on the current study counts and OR/RR/RD measure. It offers z, t, Knapp–Hartung, and Knapp–Hartung with a variance floor; optional exclusion of double-zero/all-event rows; continuity-correction magnitude and `only0`, `all`, `if0all`, or `none` application; fixed tau squared; and the original pooled two-sided p-value. The default page and first sensitivity panel are unchanged. Explicit Run is required, and changing an input invalidates the alternate export.

The JSON export includes the original counts and labels, normalized settings, rounding notices, the original pooled result, and a row-level correction/exclusion record for the original fit and every selected FI step. Row numbers always refer to the original input. Negative tau squared is constrained to zero with a notice, matching metafor. Excluded rows do not trigger `if0all` correction. Undefined effects/variances are omitted with row-level reasons; a fit that cannot be evaluated stops with an error. No clinical data or research conclusions are embedded.

Scope: DL pooling, two-sided 95% intervals, default null OR/RR=1 or RD=0, significant-to-nonsignificant greedy FI. This panel does not add reverse FI, prediction intervals, or other estimators. Batch 1 retains its separate estimator/alpha/null controls. This is scoped feature parity, not a claim of full parity with all fragility/metafor/meta functionality.

The independent JavaScript uses the repository's pooling core and public effect-size/HKSJ formulas. R is a black-box oracle; no fragility package implementation was read or ported. Recorded fixture versions are fragility 2.0, metafor 5.2.1, and meta 8.5.0. Numerical comparisons use `abs(app-R)/max(1,abs(R)) <= 1e-6`; exact FI and modification paths are also checked. All fixtures are artificial statistical test inputs, not source-backed clinical studies.

From the repository root:

```text
node --test fragility/tests/*.test.cjs
Rscript --vanilla fragility/tests/parity-b2-oracle.R F40 F41 F42 F43 F44 F45
Rscript --vanilla fragility/tests/parity-b2-oracle.R F46 F49
Rscript --vanilla fragility/tests/parity-b2-oracle.R B2-combinations
Rscript --vanilla fragility/tests/parity-b2-validation.R F49
```

Use existing local R package libraries; the scripts do not install anything. Fixtures are stored under `tests/fixtures/`, so Node tests need neither R nor an external scratch directory. Browser and screenshot verification remains a separate coordinator task.
