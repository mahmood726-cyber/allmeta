# Which p-value should the page show for the log tau^2 slope? Protocol, written before the run

**Why.** With metafor 5.2-1 and no moderator in the location model, the default Wald z test (REML) had 23.9% power and `anova()` of two ML fits had
42.5% (`validation/location-scale-bootstrap`, pull request 1496). The page differs: ML, and the same moderator x in the location *and* the scale model.
Those numbers cannot simply be carried over, so the page's own model is simulated here.

**Compared.** On the page's model: the Wald z p-value it prints now, and the likelihood-ratio p-value (chi-square, 1 df).

**Data.** 10, 20, 40 studies; x standard normal; v uniform 0.02 to 0.12; mean 0.2 + 0.3 x; log tau^2 = -2.5 + a1 x with a1 = 0 or 1. 2,000 data sets per cell.

**Rule, fixed now.** Switch the main p-value if, over the three null cells, the likelihood ratio rejects at most 7.5% on average and at most 10% in each,
and its power over the three cells with a slope is higher than the Wald test's by more than 2 Monte Carlo SE of the paired difference. Otherwise keep the Wald
p-value as it is and report why. Any excess over 5% is stated on the page's documentation.

**Agreement with R.** The page's p-value against `anova()` of two `rma(scale = , method = "ML")` fits, metafor 5.2-1.
