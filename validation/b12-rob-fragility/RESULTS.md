# How many risk-of-bias ratings stand between a sensitivity analysis and a different conclusion?

Reviews often repeat the pooling without High risk studies and call the result robust if the conclusion is unchanged. Ratings differ
between raters, so `shared/rob-fragility.js` finds the fewest ratings that would have to cross the exclusion line to alter the
conclusion, names them, and gives the chance of a different conclusion for a stated rate of disagreement.

## Agreement with metafor
Brute force in metafor on 17 analyses from 4 metadat reviews, each with Wald and Hartung-Knapp intervals: the fewest changes and the
exact sets match in 34 of 34 (search up to 3 changes); the probability matches to 1e-9 in all 10 analyses small enough for full
enumeration in R (10 studies or fewer).

## Simulation
Fixed before running: 6 or 9 studies, effect 0.1 to 0.3, tau 0 or 0.1, 35% High risk with bias 0.2, 500 replicates in each of 12 cells,
seed 20261223. A second rater re-rates; does "leave out High" reach another conclusion? The calculation always assumes 15% disagreement.
Pairs where fewer than two studies remain are dropped (fewer than 4%).

| Second rater | Calls that "agree with the full analysis" yet differ | of these, one rating away | more than one away |
|---|---|---|---|
| differs in 15% (as assumed) | 6.5% | 17.9% | 1.5% |
| differs in 30% | 10.8% | 26.3% | 4.2% |
| half the studies ambiguous (30%), the rest never | 6.2% | 17.2% | 1.5% |

Ability to pick out the analyses where the second rater differs (area under the ROC curve):

| Second rater | Usual reading | Distance of the interval from no difference | One rating away | Probability |
|---|---|---|---|---|
| 15% | 0.658 | 0.792 | 0.764 | **0.849** |
| 30% | 0.666 | 0.765 | 0.734 | **0.828** |
| ambiguous half | 0.658 | 0.787 | 0.759 | **0.846** |

## Real analyses
With Wald intervals 6 of 17 change with one rating, including 3 of the 14 where the restricted and full analyses agree; with
Hartung-Knapp 3 of 17, including 2 of 14.

## Limits
- The count alone ranks analyses slightly worse than simply looking at how close the interval is to no difference. The probability is
  what adds information.
- The probability is only as good as the disagreement entered: with 30% real disagreement it predicted 10.3% and 16.9% occurred.
- Second raters are simulated, with disagreement unrelated to the trial's result. No double-rated review was available to test it on.
- The real analyses come from 4 reviews, share trials, and use rules set here (karner2014: any domain High, or all domains Low).

## Rerun
`Rscript validation/b12-rob-fragility/gen_reference.R`, `node validation/b12-rob-fragility/sim.cjs`
