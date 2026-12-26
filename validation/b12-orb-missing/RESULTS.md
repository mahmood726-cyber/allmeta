# Results known to be missing: selection model against the Copas-Jackson bound

`shared/orb-selection.js` implements the outcome-reporting-bias likelihood of Saracini and Held
([10.1002/sim.70238](https://doi.org/10.1002/sim.70238)), with imputed standard errors for the studies that did not report. The
comparator is `metasens::orbbound`. Our bound equals it to 1e-4 on 9 data sets, and our fits equal an independent base-R
implementation to 2e-4 (5 fits on each of 9 data sets).

Settings, seed (20261223) and measures were fixed before running: 10 or 20 studies, tau 0 or 0.2, true effect 0 or 0.3, 500
replicates in each of 24 cells. Monte Carlo standard error of coverage: about 0.01 per cell. Values are means over 8 cells (worst cell).

| Why results went missing | Measure | Reported only | orbbound | Selection model |
|---|---|---|---|---|
| Only p <= 0.05 reported | 95% CI coverage | 30.2% (2.8%) | 87.2% (66.2%) | **96.4% (93.8%)** |
| | false positive at no effect | 93.8% | 17.3% | **2.2%** |
| Reporting falls smoothly with p | 95% CI coverage | 64.8% (12.0%) | **90.7% (81.8%)** | 86.8% (55.2%) |
| | false positive at no effect | 54.3% | **7.8%** | 21.1% |
| Unrelated to p (40% missing) | 95% CI coverage | **94.7% (90.8%)** | 56.1% (44.2%) | 80.1% (55.8%) |
| | bias | **0.000** | -0.140 | -0.061 |

"Selection model" is the row that assumes only significant results are reported; it is right in the first block and wrong in the others.

## Where it does not win
- With smooth selection orbbound covers better and gives fewer false positives.
- **Knowing the size of each missing study added almost nothing.** Replacing the sizes by their mean changed coverage by at most 1.3 points
  (96.4% to 96.1%, 86.8% to 86.8%, 80.1% to 78.8%). No claim is made for it.
- If results are missing for unrelated reasons, every adjustment harms; reported studies alone are best.
- In the strict block the interval is wider than orbbound's (0.68 against 0.36), which is part of why it covers.

## Example
Topiramate, seizure freedom, 6 of 10 studies not reporting: log RR 1.169 (0.239 to 2.157) becomes 0.727 (-0.094 to 1.445). Two trials
with no events in either arm carry no log RR and are left out.

## Rerun
`Rscript validation/b12-orb-missing/gen_reference.R`, `node validation/b12-orb-missing/sim.cjs`
