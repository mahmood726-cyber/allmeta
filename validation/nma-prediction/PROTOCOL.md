# Prediction intervals for networks: protocol, written before the full simulation

A pilot (200 networks per setting, throw-away script) was seen before this was written; it is not part of the results.

**Question.** For a new trial's true effect, which 95% prediction interval keeps its coverage when the network has 6 to 20 trials?

**Method on the page.** tau2 gets the distribution that the exact law of the generalised Q statistic gives it: P(tau2 <= t) = P(chi2_df > Q(t)).
The prediction averages N(d(t), var(d(t)) + t) over it. No random numbers. It extends Noma and Schwarzer (arXiv:2608.26527), who draw tau2
at random for one comparison, to networks with multi-arm trials.

**Compared.** netmeta's default (DerSimonian-Laird), netmeta with REML, and Kenward-Roger as in CRAN PINMA. Separately, on fewer networks
because it is slow, PINMA's parametric bootstrap.

**Settings (18).** 4 treatments; 6, 10, 20 trials; all two-arm, or a third with three arms; tau2 0.02, 0.05, 0.20; the sampling variances of
`validation/nma-kenward-roger`. 2,000 networks each (seeds 1 and 2). Networks with fewer than 2 residual degrees of freedom are redrawn.
Bootstrap: two-arm, tau2 0.05 and 0.20, 300 networks per setting, 400 resamples.

**Measure.** Probability, given the interval, that a new true effect falls inside it, averaged over the 6 comparisons.

**Verdict rule.** "Better than X" needs both: a lowest coverage over the settings higher by more than 2 Monte Carlo SE of the difference, and
coverage closer to 95% in more than half of the settings. Otherwise "not better". Widths are reported whatever the verdict.
