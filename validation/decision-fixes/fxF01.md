# Interval and convergence changes

HTA now uses the requested modified HKSJ variance, `max(1, Q_RE/(k-1))/sum(w_RE)`, and t(k-1) confidence intervals and p-values. Its prediction interval uses that same standard error and t(k-1); it is undefined for k < 2. The heterogeneity page also uses its displayed floored HKSJ SE for prediction intervals.

DLIT, SJIT, Thompson–Sharp and trim-and-fill stop when the absolute change in tau squared is at most `1e-10 * max(vi)`. The variance multiplier scales with the input units. The estimators, starting values and 100-iteration cap remain the same. No PM value replaces a failed iteration.

R comparisons use the installed R 4.6.0 and metafor 5.2.1. R default prediction intervals use z. The matching prediction widths below use the explicit formula `2*qt(.975,k-1)*sqrt(tau2+max(se_z,se_knha)^2)`; unmodified `knha` alone does not impose the variance floor. The HTA comparison uses `test="adhoc"`. Iterative comparisons use the stated variance-scaled threshold. At the thousandths scale, metafor's automatic SE regression/trimfill side detection reports a rank-deficient design: the equivalent R regression uses SE divided by its maximum, and trimfill uses the left side selected at the original scale.

Inputs are synthetic regression examples, not study findings:

- HTA (DL, REML, PM, EB): effects [-0.1, 0.1, 0.2, 0.3], SEs [0.5, 0.5, 0.5, 0.5].
- Heterogeneity ML and HS: effects [-1.25, 0, 1.25], SEs [1, 1, 1].
- DLIT and SJIT: effects [-0.6, -0.2, 0.1, 0.3, 0.8, 0.4], SEs [0.12, 0.21, 0.15, 0.3, 0.23, 0.18].
- Publication bias: effects [-0.6, -0.2, 0.1, 0.3, 0.8, 0.4, -0.3, 0.5], SEs [0.12, 0.21, 0.15, 0.3, 0.23, 0.18, 0.26, 0.17].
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
| PI ml | PI width | 5.36635078966 | 6.45397909462 | 2.44450457352 | 6.45397909462 |
| PI hs | PI width | 5.36635078966 | 6.45397909462 | 2.44450457352 | 6.45397909462 |
| DLIT 1 | tau2 | 0.205310496154 | 0.205310430424 | 0.205310496154 | 0.205310430424 |
| DLIT 1 | I2 | 86.280073632 | 86.2800698422 | 86.280073632 | 86.2800698422 |
| DLIT 0.001 | tau2 | 2.53216515447e-07 | 2.05310430424e-07 | 2.53216515447e-07 | 2.05310430424e-07 |
| DLIT 0.001 | I2 | 88.579301903 | 86.2800698422 | 88.579301903 | 86.2800698422 |
| SJIT 1 | tau2 | 0.205310119742 | 0.205310430423 | 0.205310119742 | 0.205310430423 |
| SJIT 1 | I2 | 86.2800519293 | 86.2800698422 | 86.2800519293 | 86.2800698422 |
| SJIT 0.001 | tau2 | 2.04412026265e-07 | 2.05310430423e-07 | 2.04412026265e-07 | 2.05310430423e-07 |
| SJIT 0.001 | I2 | 86.2280743255 | 86.2800698422 | 86.2280743255 | 86.2800698422 |
| thompsonSharp 1 | z | 0.755651032362 | 0.755651043003 | 0.755651032362 | 0.755651043003 |
| thompsonSharp 1 | p | 0.449858450313 | 0.449858443931 | 0.449858450313 | 0.449858443931 |
| trimFill 1 | estimate | 0.114746074358 | 0.114746088776 | 0.114746074358 | 0.114746088776 |
| trimFill 1 | SE | 0.169224496425 | 0.169224605044 | 0.169224496425 | 0.169224605044 |
| trimFill 1 | tau2 | 0.18727006475 | 0.187270356115 | 0.18727006475 | 0.187270356115 |
| thompsonSharp 0.001 | z | 0.755572673261 | 0.755651043003 | 0.755572673261 | 0.755651043003 |
| thompsonSharp 0.001 | p | 0.449905445074 | 0.449858443931 | 0.449905445074 | 0.449858443931 |
| trimFill 0.001 | estimate | 0.000114797657403 | 0.000114746088776 | 0.000114797657403 | 0.000114746088776 |
| trimFill 0.001 | SE | 0.000169614605623 | 0.000169224605044 | 0.000169614605623 | 0.000169224605044 |
| trimFill 0.001 | tau2 | 1.8831775477e-07 | 1.87270356115e-07 | 1.8831775477e-07 | 1.87270356115e-07 |

Nine SJIT cases in the existing 48-input reference corpus now report no estimate within 100 iterations: yusuf1985, cohen1981, bcg.first2, sim6, sim12, sim13, sim18, sim19 and sim24. R 4.6.0/metafor 5.2.1 also refuses each with the same threshold and cap. The other 87 DLIT/SJIT fits are compared with the archived tight-control R values. The DLIT cycling example still reports no estimate.

The stored R oracles remain unchanged. Their original prediction intervals used the unadjusted model SE; current comparisons derive the floored-HKSJ prediction interval from the recorded R mean, variance, t critical value and HKSJ SE. Historical simulation comparisons against unadjusted-SE prediction intervals describe that historical convention.

## Manuscript values

B3 quotes numerical results from the changed calculations. Its source is the 37 rows of installed `metadat::dat.hackshaw1998`; the calculations use its yi and vi columns. The quoted digits remain unchanged. Sentence excerpts below contain fewer than 15 words. Repeated draft and dictation locations are listed separately.

| File and line | Sentence excerpt | Old quoted value | New quoted value |
|---|---|---|---|
| B3.txt:25 | “trim-and-fill [2] 19%” | 19% | 19% |
| B3.txt:48 | “It adds hypothetical studies to restore the symmetry, here seven, and pools again.” | 7 | 7 |
| B3.txt:48 | “It then gives 19%.” | 19% | 19% |
| B3.txt:51 | “The Thompson–Sharp test [18] gives z of 2.11, p 0.035.” | 2.11; 0.035 | 2.11; 0.035 |
| B3.txt:51 | “Trim-and-fill imputes seven studies and moves the estimate to 0.1745.” | 7; 0.1745 | 7; 0.1745 |
| B3.txt:51 | “The trim-and-fill estimate is 0.1745 in both” | 0.1745 | 0.1745 |
| B3.txt:156 | “The trim-and-fill estimate is 0.1745 in both” | 0.1745 | 0.1745 |
| B3.txt:321 | “trim-and-fill 19%” | 19% | 19% |
| B3.txt:525 | “It adds hypothetical studies to restore the symmetry, here seven, and pools again.” | 7 | 7 |
| B3.txt:525 | “It then gives 19%.” | 19% | 19% |

Underlying values:

| Quantity | Before | After |
|---|---:|---:|
| Thompson–Sharp z | 2.10550700243 | 2.10548718025 |
| Thompson–Sharp p | 0.035247198423 | 0.035248922085 |
| Trim-and-fill log OR | 0.174471172055 | 0.174471110412 |
| Trim-and-fill SE | 0.0484317219723 | 0.0484317417208 |
| Trim-and-fill tau squared | 0.0244557056982 | 0.0244557604395 |

B3 historical comparison counts (including 2,107/2,113 and archived secondary checks) refer to earlier runs; they do not describe these changes. Other manuscripts’ prediction intervals and trim-and-fill results use separate engines. No quoted value was reassigned to a different dataset or estimator.
