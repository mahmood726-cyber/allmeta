# Bias-aware meta-analysis (BAMA), pairwise and network

Method: "Bias-aware meta-analysis: beyond fixed-effect and random-effects meta-analyses", arXiv:2610.32183 (Oct 2026), Theorems 1, 2, 4, 5, 6.
Code: `shared/bias-aware-ma.js` (library only, not wired to a page). Independent implementation from the paper's formulas.

What it adds: for a fixed-effect result it reports how large a study-specific bias (in units of one study's standard error) the conclusion can survive
(maximum bias for significance), how much bias the heterogeneity implies (minimum bias for compatibility), and the interval at any chosen bias level
using a folded-normal critical value. Network version: per-contrast bias thresholds (the factor kappa_d), a global test, and the network Q-test.

R equivalent: the authors' own package BAmeta (github.com/mingxuanzou/BAmeta, not on CRAN; named in the paper under "Data availability", with the replication
materials). BAmeta 0.2.0 was read (pure R, nothing runs at install) and run on pc2 against this file, 31 Dec 2026: on the package's williams2026.csv both give maximum bias
for significance 5.671471463 (PAT) and 20.47483932 (TADs) and minimum bias for compatibility 0.2702693602 (PAT) and 3.357841844 (TADs), equal to the paper's 0.270 and 3.358;
estimates, SE, Q and optimistic intervals agree to 1e-9. On Lumley's network (BAmeta's lumley_data without the two extra ISIS-3 rows, which belong to a 3-arm trial) both agree
to all printed digits (`hub/shared/tests/unit/bias-aware-ma-bameta.test.mjs`). BAmeta with the 3-arm covariance reproduces the paper's kappa 0.611 to 0.787 and global 0.223;
only BAmeta handles multi-arm trials, this library refuses them. Raw BAmeta output stays on pc2 (scratch folder); the printed reference values are in the test file. A second independent run is in
/mnt/project-files/hard-checks/bias-aware-2496/. The other checks are:
1. Paper Table 1 (Williams et al. 2026 reanalysis): maximum bias for significance reproduced from the printed t-statistics and study counts:
   PAT 5.671 (J=8, t=-17.686), TADs 20.475 (J=15, t=-80.944), and the approximations 6.253 and 20.900; Q p-value 0.033 for PAT. The study-level data are not
   printed in the paper (they come with BAmeta); the minimum bias for compatibility (3.358 for TADs, 0.270 for PAT) is reproduced through BAmeta's copy of the data (above); its approximations (4.012, 1.111)
   follow from sigma_B and sigma_FE, and the optimistic intervals follow from the printed minimum bias to the third decimal.
2. `reference.R`: separate base-R code (pnorm, qnorm, pchisq with ncp, uniroot, MASS::ginv, brute-force enumeration of all 2^J sign vectors) run in webR
   (R 4.5.1); output saved as `reference.json`. 7 pairwise sets (including J=2, tau^2=0, equal variances, null result, sign-flipped effects) and
   4 network sets (indirect-only star, loops, heterogeneous loops, relabelled reference). The library agrees to 1e-8 or better.
3. Simulations in the unit test: coverage is 0.95 under the least-favourable common bias (sharpness), and the Q-test rejection rate at the true bias with the
   worst-case sign pattern is about 0.05 and not above.

Limits: independent two-arm comparisons only (a multi-arm trial is refused only when its rows carry the same `study` name; the paper's Appendix A covers such trials, this file does not); exact sign enumeration up to 40
studies (pairwise) and 22 comparisons (network), above that the paper's conservative bound is used; the paper's own Lumley 3-arm example (Appendix A.4)
cannot run here (BAmeta reproduces it; our independent-comparison subset equals BAmeta).
Both the paper and this check share the same formulas, so a mistake in the paper itself would not be caught beyond the printed Table 1 numbers.

Run: `node --test hub/shared/tests/unit/bias-aware-ma.test.mjs`.
