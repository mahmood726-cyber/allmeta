# Path-based inconsistency test: validation

Method: Tahmasebi et al., Stat Med 2026, doi:10.1002/sim.70752. Module: `../path-inconsistency.js`.

For each comparison the test asks whether all paths of evidence that feed its network estimate agree. The statistic is
the weighted distance of the direct estimates from loop consistency within the flow network of that comparison, which
equals the paper's quadratic form over an independent set of paths. It needs no list of paths. Contrasts of a multi-arm
study keep their covariance.

## Published examples

Unit tests: `hub/shared/tests/unit/nma-path-inconsistency.test.mjs`.

| Example | Paper | Module |
|---|---|---|
| Worked example, p-values | 0.003 and 0.0008 (cut, not rounded) | 0.00386 and 0.00086 |
| Senn 2013, metformin vs placebo, common effect: Q (6 df) | 22.45 | 22.48 |
| Same, p | 0.001 | 0.00099 |
| Same, largest conflict between two paths | 4.64 | 4.636, same two paths |

The module keeps the covariance within the three-arm study. With its three contrasts entered as independent studies the
module gives 22.4517; `netpath()` (below) gives 22.4518.

## Simulation

`node path-simulation.mjs 2000 path-simulation.json`. Percentage of 2,000 networks with p < 0.05 for a vs b. Square network:
a-b direct and indirect routes through c and d, three two-arm studies per comparison, standard errors 0.20 to 0.30.
The Monte Carlo standard error is at most 1.1 points.

| Planted conflict | tau | Path test | Node split of a:b | Any split (Holm) | Design-by-treatment |
|---|---|---|---|---|---|
| none | 0 | 4.9 | 4.5 | 2.3 | 4.9 |
| two routes biased in opposite directions | 0 | 98.1 | 5.4 | 94.8 | 98.1 |
| one route biased | 0 | 66.3 | 33.6 | 57.3 | 66.3 |
| direct evidence biased | 0 | 78.6 | 87.1 | 71.7 | 78.6 |
| none, no direct evidence | 0 | 6.2 | not possible | 1.3 | 6.2 |
| one route biased, no direct evidence | 0 | 57.0 | not possible | 36.6 | 57.0 |
| conflict in a loop that a:b does not use | 0 | 5.7 | 5.5 | 82.9 | 89.1 |
| none | 0.2 | 2.5 | 4.2 | 0.7 | 2.5 |
| two routes biased in opposite directions | 0.2 | 57.8 | 0.9 | 24.5 | 57.8 |
| one route biased | 0.2 | 24.4 | 11.3 | 12.8 | 24.4 |
| direct evidence biased | 0.2 | 29.8 | 51.0 | 16.0 | 29.8 |
| none, no direct evidence | 0.2 | 4.5 | not possible | 0.1 | 4.5 |
| one route biased, no direct evidence | 0.2 | 26.0 | not possible | 3.6 | 26.0 |
| conflict in a loop that a:b does not use | 0.2 | 0.8 | 1.8 | 31.8 | 44.5 |

Reading the table:

- Node-splitting of a:b misses conflict that cancels out between two indirect routes; the path test does not.
- When every direct comparison feeds a:b, the path test **is** the design-by-treatment test, so the two columns are equal.
  The gain over that test is in the last kind of scenario: the path test stays quiet for a comparison that the conflict
  does not reach.
- Node-splitting is stronger when the direct evidence itself is wrong.
- Without direct evidence the network is a single loop. All its splits have the same p-value, so the Holm correction only
  costs power there.
- With tau = 0.2 the false-positive rate of the path test is 2.5% and 4.5% with random-effects weights, but 18.4% and 15.7%
  if common-effect weights are used.

The scenarios and seed were set before the first run, except the last kind (conflict in an unused loop), which was added
after a trial run of 200 replicates.

## Check in R

`Rscript path-simulation-check.R path-simulation.json` recalculates the first five networks of each scenario (70) with
netmeta 3.6.1: the node split (`netsplit`), the design-by-treatment statistic (`decomp.design`), and the path statistic from
its definition, by listing every path. The script stops if any difference reaches 1e-8.

The R script that the page exports was also run on the 17 networks of `netimpact-reference.json`.

## Relation to R

netmeta 3.6.1 has no path-based test. netmeta 3.9-0 adds `netpath()`; `Rscript path-netpath-check.R path-simulation.json
[library folder]` runs it (R 4.6.0, netmeta 3.9-0, meta 9.0-0).

- Senn 2013, metformin vs placebo: Q = 22.4518 on 6 df, p = 0.0010, as in the paper. The result is the same for
  `random = FALSE` and `random = TRUE`.
- On the 35 stored networks with tau = 0.2 its Q with `random = TRUE` equals the module's Q with common-effect weights
  (largest difference 3e-14). The module's Q with random-effects weights differs from it by up to 39.7.

So under heterogeneity the two answer differently: in the simulation above, the test with common-effect weights rejects 18.4%
and 15.7% of consistent networks, with random-effects weights 2.5% and 4.5%.
