# Diagnostic accuracy plan against R

Data and R results for `shared/analysis-plan-dta.js`; the comparison is `hub/shared/tests/unit/analysis-plan-dta.test.mjs`.

- `auditc`, `dementia`, `iaq`, `saq`, `skin-tests`, `smoking`: the data sets shipped with R package mada 0.5.12 (`smoking` is `iaq` and `saq` together).
- `kearon1998`: `metadat::dat.kearon1998`, with FN and FP computed from its totals; its four incomplete rows are kept.
- `cases.cjs`: which data and options are compared. `r-reference.json`: R's value for every number the page shows.

To renew after a change: `node make-reference.cjs write <folder>`, run each script with R (mada, metafor, lme4), then `node make-reference.cjs collect <folder>`.
