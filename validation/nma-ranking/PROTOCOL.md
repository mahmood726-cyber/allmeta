# Ranking probabilities that allow for uncertain heterogeneity: protocol, written before the confirmatory run

**Question.** `netmeta::rankogram` gives the probability that each treatment is best, treating the estimated tau^2 as known. With few trials, is a
probability averaged over the distribution of tau^2 (the one used by `nma/prediction-panel.js`) closer to the truth?

**Compared.** (1) `netmeta::rankogram` default: normal, DerSimonian-Laird tau^2. (2) `NMA::nmarank` default (method "NH"): normal, REML, covariance with the
Kenward-Roger adjustment. (3) Averaged over tau^2. All three are computed from the same normal draws, so that simulation noise cancels.

**Data.** 4 treatments; 6, 10 or 20 trials, every third one with three arms; tau^2 0, 0.05, 0.2; true effects drawn anew for each network, independent
normal with SD 0.15 or 0.3. 18 settings, 2,000 networks each, seeds 101 and 102 (not used in the pilots).

**Main measure.** Mean log score of the probability given to the treatment that is truly best (lower is better). Also: Brier score, and how often the
treatment given at least 90% is truly the best one.

**Rule.** "Better" than a competitor if the mean paired difference in log score is below 0 by more than 2 Monte Carlo SE, both over all 18 settings and
over the 12 with tau^2 > 0. Settings where the averaged method is worse by more than 2 SE are listed by name.

**Seen before this was written.** Pilots with other seeds (150 to 2,000 networks per setting) showed a gain for tau^2 > 0 and a small loss for tau^2 = 0.
The confirmatory run is to measure this, not to discover it.

**Not compared.** Bayesian packages (gemtc, multinma), which also average over tau^2, given a prior.
