# Design influence analysis for network meta-analysis (shared/nma-design-influence.js)

Method: Sasaki K, Noma H. Influence analyses of "designs" for evaluating inconsistency in network meta-analysis. Stat Med 2026, doi:10.1002/sim.70614 (arXiv 2406.16485). Implemented from the paper's description only. **Licence:** the arXiv version is CC BY-NC-ND, so the paper's Table 1 data and printed numbers are NOT in this repository; the paper-reproduction test reads them from `NMA_DESIGN_DATA` (default `/mnt/project-files/nma-design-influence/sasaki2026-table1-data.json`) and skips without it. `run-example.cjs` here uses the same file.

**R status:** `netmeta` has the global design-by-treatment test (`decomp.design`) and side-splitting (`netsplit`). No R package was found that gives leave-one-design-out influence measures (pc2 search, unverified for every package).

## What is built
Leave-one-design-out analysis on a contrast-based random-effects NMA (log OR, equal tau2, correlation 0.5, REML, pseudo-data for studies without the reference arm): averaged studentized residual (psi), MDFFITS, phi = tau2 ratio, xi = I2 ratio, the design-vs-rest Wald test W (chi-square p), and parametric-bootstrap O-values (Algorithms 1-4). Binary outcomes only.

## Reproduction on the paper's example (26 trials, 18 designs, heart failure)
Checked without bootstrap, to the paper's printed precision (the test holds the numbers): tau-hat, I2, the Wald statistic for the three largest designs, the pooled odds ratios for ARB vs CT (design and rest), and the three designs with the largest psi (same order). The seven designs with phi and xi below 1 are the same seven the paper names.

Bootstrap (B = 2000, seed 7, 92 s): O-values below 0.05 for ARB vs CT on psi, MDFFITS and W; for DD vs Placebo on phi and xi, with psi (0.050) and MDFFITS (0.046) on the line. The paper reports psi and MDFFITS below 0.05 for DD vs Placebo (5000 resamples); with 2000 the psi value is borderline, so this matches in direction, not exactly. phi and xi: only DD vs Placebo below 0.05, as in the paper.

## Not reproduced / limits
- The paper's Table 2 p-values are bootstrap; ours depend on B and seed (default B = 0 gives only the chi-square p).
- Its simulation study (true/false positive rates) was not re-run.
- O-value direction: the paper prints the upper-tail share (the realised value is at most the bootstrap value) for psi and says the others are defined similarly. psi, MDFFITS and W use it here. phi and xi use the lower tail, which is a reading: the paper calls a value below 1 the sign of inconsistency, and only this direction gives its result (DD vs Placebo alone below 0.05).
- Wald statistic of the two three-arm designs differs from the paper's Table 2: ACE vs CCB vs CT 0.80 (paper 0.474) and ACE vs CCB vs DD 0.016 (paper 0.007). Each has one study, so its own tau2 cannot be estimated; with tau2 = 0 (used here) an independent calculation also gives 0.80 and 0.016, and with the tau2 of the other studies it gives 0.476 and 0.007. For the two-arm designs with one study the paper's values are those for tau2 = 0. The odds ratios agree, and no design changes side of 0.05.
- With tau2 = 0 for a one-study design the chi-square p-value is too small when there is heterogeneity; prefer the bootstrap p-value.
- phi and xi have no O-value when the whole network shows no heterogeneity (0/0).
- A design whose treatments are no longer joined to each other after its removal is skipped (the paper also leaves out AB vs DD).
- A design-only fit with one study uses tau2 = 0 (REML is flat); the paper does not say what it does.
- Speed: about 5 ms per bootstrap sample per design in node; B = 2000 takes about 90 s. Not made faster.
- Library only, no page. Do not describe it as more accurate than anything in R: it adds a diagnostic that R's packages do not give.
