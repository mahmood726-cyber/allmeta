# PREREG - surrogate-validation page: rebuilt agreement count against R

Written 2026-12-23, BEFORE any corpus was generated, any page output compared, or any reference value looked at.

## Why this exists
A paper quotes "4,412 of 4,423 checks" for the surrogate-validation page. The harness that produced that count is not on
origin/main and its archive could not be located. This is a REBUILD of the same kind of check, not a recovery of it. Its
count will not be 4,423 and must not be presented as reproducing that number. Whatever this harness prints is the
count that a committed script can support.

## System under test
`shared/surrogate-v1.js` `analyze({pairs})` (the engine the page calls), loaded in Node. The page's DOM/text-area path is
NOT exercised (the original paper drove the page through its text area).

## Reference (R 4.6.0)
- slope, intercept, Q, df, I2: `metafor::rma(yi=f, sei=se, mods=~s, method="FE")` and `rma(..., method="FE")` for Q/I2.
- naive R2 and leave-one-out R2: weighted `lm(f ~ s, weights = 1/se^2)`. The `Surrogate` package is NOT installed on the
  machine that produced this run, so the paper's Surrogate::TrialLevelMA comparison is not reproduced here.
- Pearson r: `cor`. Adjusted R2, its guard and STE: closed forms from the page's printed definitions (no package exists).
- Reference undefined (constant s, constant f, k < 3) => the page must return null/refuse; a number there is a failure.

## Corpus (113 configurations, seeded)
96 grid: true trial-level R2 {0.9, 0.5, 0} x k {5, 30} x SE pattern {homogeneous 0.10, log-uniform 0.03-0.30} x
within-trial error correlation {0, 0.6} x 4 replicates. 17 edge sets listed in R/gen_corpus.R.

## Checks and tolerance (fixed now)
Per configuration: k, slope, intercept, r2_naive, pearson, Q, df, i2, r2_adj, adj_degenerate, ste, loo_min, loo_max,
and every leave-one-out r2 entry. Numbers: |page - R| <= 1e-9 * max(1, |R|); null must match null; booleans/counts exact.
Second route for package values: lm vs metafor on slope, intercept (checked inside the reference build, must agree to 1e-9
or the build stops).

## Gate and controls
- The gate is reported as "PASSED of TOTAL" with the failing keys listed. No tolerance is changed after results.
- Control 1 (real defect): the same harness is run on the engine as it was before the degenerate-input fix
  (`git show a2d8eef^:shared/surrogate-v1.js`). It must FAIL at least one check; the current engine is then run. Both counts are printed.
- Control 2 (planted, on the captured page output): remove one configuration; change one slope by a relative 1e-6;
  flip adj_degenerate on one non-degenerate configuration. Each must turn a check that passed on the baseline into a failure.

## Amendment A1 (2026-12-23, after the first reference build stopped, before any page output was compared)
`metafor::rma(mods = ~ s)` stops with "Model matrix not of full rank" on e09 (surrogate offset 1000). The reference now
fits on the centred surrogate and back-transforms the intercept (intercept = a_centred - slope * mean(s)); this is the same
model. Tolerance, corpus and checks unchanged.

## Amendment A2 (2026-12-23, same time as A1, still before any page output was compared)
metafor also rejects e15 (scale 1e-6) as rank-deficient (an absolute tolerance in rma), which is a limit of the reference, not
a page result. e15 is rescaled to 1e-3 (`e15_small_scale`). Nothing else changes.
