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
- O-value direction: the paper's printed formula is the lower tail for every statistic, which contradicts its text; here psi, MDFFITS and W use the upper tail, phi and xi the lower tail. This is my reading.
- A design whose removal leaves one of its treatments unconnected is skipped (the paper also leaves out AB vs DD).
- A design-only fit with one study uses tau2 = 0 (REML is flat); the paper does not say what it does.
- Speed: about 5 ms per bootstrap sample per design in node; B = 2000 takes about 90 s. Not made faster.
- Library only, no page. Do not describe it as more accurate than anything in R: it adds a diagnostic that R's packages do not give.
