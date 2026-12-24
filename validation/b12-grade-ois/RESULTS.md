# Optimal information size (OIS) and the GRADE CI-ratio shortcut

GRADE guidance 34 ([10.1016/j.jclinepi.2022.07.014](https://doi.org/10.1016/j.jclinepi.2022.07.014)) lets reviewers rate down two levels
without calculating an OIS when the CI ratio (upper / lower) is above 3 for a risk ratio or 2.5 for an odds ratio. `shared/grade-ois.js`
calculates the OIS and reports whether the shortcut and the calculation agree. It prompts; it never changes a rating.

Settings, seed (20261223) and measures were fixed before running.

| Question | Result |
|---|---|
| Agreement with R | OIS equals `power.prop.test` in 40 settings (relative 1e-6); exact power equals R enumeration in 36 (1e-9) |
| Exact power at the formula OIS | 0.799 to 0.811 for a target of 0.80 (15 settings) |
| RR > 3: share of the OIS below which it fires, RRR 25% | 6% to 21%, median 14%; so 21% to 50% of the OIS is never flagged |
| OR > 2.5: the same, RRR 25% | median 26%, up to 69%; at 50% or more in 7 of 47 settings |
| Shortcut fires although the OIS is met (random effects, 1000 replicates per cell) | 5.5% with Wald and 23.2% with Hartung-Knapp intervals (floor 1); k = 3: 11.6% and 48.7%; tau = 0.5: 21.2% and 52.4% |
| Homogeneous studies, OIS met | 0.03% (Wald), 5.7% (Hartung-Knapp) |
| 17 metadat meta-analyses | 4 below the OIS (10%, 41%, 64%, 78%); the RR rule fires in none, the OR rule in 3 |

Worst-cell Monte Carlo standard error: 0.016.

## Where the shortcut does as well
For risk ratios and effects of 20% to 30% the guidance is right that a ratio above 3 means far below the OIS (at most 30% of it).
With homogeneous studies and Wald intervals it almost never fires wrongly, and it needs no baseline risk.

## Limits
- The highest OR shares come from high baseline risks. Arms are 1:1 and simulated studies are equal in size.
- Firing with the OIS met is not always wrong: a wide interval is still imprecise. The point is that the cause is spread, not size.
- The real set is small and chosen by available columns; dat.bcg and dat.colditz1994 are the same trials, and egger2001 and li2007 overlap.
- GRADEpro itself was not run.

## Rerun
`Rscript validation/b12-grade-ois/gen_reference.R`, `node validation/b12-grade-ois/benchmark.cjs`, `Rscript validation/b12-grade-ois/real_data.R`
