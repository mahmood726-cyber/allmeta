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

## Added later: w_D, beta/gamma sensitivity, and the paper's example
The panel now has a closed section that refits the model over beta and gamma up to 3, the paper's range, plus the two w_D settings
of its example. The five main rows and all numbers above are unchanged. No new simulation was run. The fits (w_B, w_C, w_D; 7 settings
on 4 data sets) equal an independent base-R version to 3e-6 (`gen_sensitivity.R`, `sensitivity-reference.json`).

**Seizure freedom reproduces.** Risk ratios, this code against the figure in the paper:

| | Paper | Here |
|---|---|---|
| Reported only | 3.22 (1.27 to 8.65) | 3.218 (1.271 to 8.648) |
| w_A | 2.07 (0.91 to 4.24) | 2.069 (0.910 to 4.241) |
| w_B, beta 3 | 1.95 (0.84 to 3.99) | 1.953 (0.843 to 3.985) |
| w_C, gamma 3 | 2.17 (0.96 to 4.5) | 2.173 (0.958 to 4.500) |

**The two w_D labels look swapped in the paper's figure.** It prints 2.14 (0.94 to 4.44) for gamma 7, beta 1.5 and 1.99 (0.85 to 4.1) for
gamma 1.5, beta 7. Its own equation gives 1.990 (0.853 to 4.095) and 2.140 (0.939 to 4.44) respectively, the reverse. The authors' R code,
run by us, agrees with the equation.

**50% seizure reduction does not reproduce from the printed Table 1.** The paper gives 2.75 (2.13 to 3.87) for reported studies; the printed
counts give 2.886 (2.205 to 4.177) here, in base R and in the authors' R code. Changing one count, treatment-arm events in Zhang 2011 from 22 to
12, gives 2.750 (2.134 to 3.874) and also matches the published w_A, w_B and w_C rows to two decimals. In a search of single-count changes of up
to 25 it was the only one that matched. This suggests a slip in either the table or the analysis; we have not seen the trial report, so we
cannot say which count is right.

**The answer depends on a function that cannot be tested.** For seizure freedom the reported studies exclude no difference. That is lost in
22 of 26 distinct settings, but kept with w_C at gamma 0.5 or 1, and with w_D at gamma 0 and beta 2 or 3. The estimate runs from 1.69 to 2.50
over those settings. The count is not a probability, and with four small trials nothing in the data says which setting is right.
w_B at beta 0 is refused: it would mean every result is reported, so none could be missing.

## Rerun
`Rscript validation/b12-orb-missing/gen_reference.R`, `node validation/b12-orb-missing/sim.cjs`,
`Rscript validation/b12-orb-missing/gen_sensitivity.R` (base R only)
