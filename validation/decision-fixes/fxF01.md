# Interval and convergence changes

HTA now uses the requested modified HKSJ variance, `max(1, Q_RE/(k-1))/sum(w_RE)`, and t(k-1) confidence intervals and p-values. Its prediction interval uses that same standard error and t(k-1); it is reported for k >= 3 only (the page convention, unchanged).

DLIT and SJIT stop when the absolute change in tau squared is at most `1e-10 * max(vi)`. The variance multiplier scales with the input units. The estimators and starting values remain the same. The iteration cap is now 10,000 instead of 100, because the finer tolerance needs more steps: with a cap of 100, 673 of 3,000 random datasets lost their SJIT value. No PM value replaces a failed iteration.

R comparisons use the installed R 4.6.0 and metafor 5.2.1. R's default prediction interval uses z. The matching widths below equal `predict(rma(..., test = "adhoc"))`. The HTA comparison uses `test="adhoc"`. Iterative comparisons use the stated variance-scaled threshold.

Inputs are synthetic regression examples, not study findings:

- HTA (DL, REML, PM, EB): effects [-0.1, 0.1, 0.2, 0.3], SEs [0.5, 0.5, 0.5, 0.5].
- DLIT and SJIT: effects [-0.6, -0.2, 0.1, 0.3, 0.8, 0.4], SEs [0.12, 0.21, 0.15, 0.3, 0.23, 0.18].
- A suffix of 0.001 means both effects and SEs were multiplied by 0.001. Values below remain in those units.

| Calculation | Quantity | Before | After | R default | R matching formula/control |
|---|---|---:|---:|---:|---:|
| HTA DL | CI half width | 0.48999099653 | 0.795611576321 | 0.489990996135 | 0.795611576321 |
| HTA DL | p | 0.617075077452 | 0.651447964848 | 0.617075077452 | 0.651447964848 |
| HTA REML | CI half width | 0.48999099653 | 0.795611576321 | 0.489990996135 | 0.795611576321 |
| HTA REML | p | 0.617075077452 | 0.651447964848 | 0.617075077452 | 0.651447964848 |
| HTA PM | CI half width | 0.48999099653 | 0.795611576321 | 0.489990996135 | 0.795611576321 |
| HTA PM | p | 0.617075077452 | 0.651447964848 | 0.617075077452 | 0.651447964848 |
| HTA EB | CI half width | 0.48999099653 | 0.795611576321 | 0.489990996135 | 0.795611576321 |
| HTA EB | p | 0.617075077452 | 0.651447964848 | 0.617075077452 | 0.651447964848 |
| DLIT 1 | tau2 | 0.205310496154 | 0.205310430424 | 0.205310496154 | 0.205310430424 |
| DLIT 1 | I2 | 86.280073632 | 86.2800698422 | 86.280073632 | 86.2800698422 |
| DLIT 0.001 | tau2 | 2.53216515447e-07 | 2.05310430424e-07 | 2.53216515447e-07 | 2.05310430424e-07 |
| DLIT 0.001 | I2 | 88.579301903 | 86.2800698422 | 88.579301903 | 86.2800698422 |
| SJIT 1 | tau2 | 0.205310119742 | 0.205310430423 | 0.205310119742 | 0.205310430423 |
| SJIT 1 | I2 | 86.2800519293 | 86.2800698422 | 86.2800519293 | 86.2800698422 |
| SJIT 0.001 | tau2 | 2.04412026265e-07 | 2.05310430423e-07 | 2.04412026265e-07 | 2.05310430423e-07 |
| SJIT 0.001 | I2 | 86.2280743255 | 86.2800698422 | 86.2280743255 | 86.2800698422 |

All 96 archived DLIT and SJIT fits are compared with the tight-control R values. The DLIT cycling example still reports no estimate.

The heterogeneity page's prediction interval is not changed here: it keeps the unadjusted model SE with t(k-1), as its integrity note (docs/HETEROGENEITY_INTEGRITY_2026-10-15.md) and the stored R oracles describe.


Publication-bias page (Thompson–Sharp and trim-and-fill): not changed in this draft. Their stored R comparison was made with metafor's default stopping rule. A scaled tolerance there moves the published replay from 2,107 to 2,020 of 2,113 checks and the extended replay by 3,659 of 72,892, so it needs new R reference files first. The page already prints a note when the unit of the effects matters.
