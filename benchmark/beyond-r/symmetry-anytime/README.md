# Anytime-valid check from symmetry: benchmark

`PROTOCOL.md` was fixed before any simulation result was seen. From the repository root, with Node only:

    node benchmark/beyond-r/symmetry-anytime/run.mjs           # RESULTS-tables.md, results.json
    node benchmark/beyond-r/symmetry-anytime/sensitivity.mjs   # SENSITIVITY-table.md (added after the main run)

## Reading the results (written after seeing them)

- **False alerts stay below 5% at every between-study SD tried, with no SD supplied.** From tau 0 to 1.5 the rate was 0.8% to 2.8%. Repeated REML intervals gave 19.1% to 49.9%, Hartung-Knapp 7.7% to 23.1%, alpha-spending on the REML z statistic 4.0% to 19.9%.
- **It fixes the weak point of the heterogeneity-ceiling rule (PR #1262 formula, ceiling 0.5).** Above the ceiling that rule gave 14.1% at tau 0.75 and 72.8% at tau 1.5; this one gave 2.5% and 2.8%.
- **It found a modest effect more often than the ceiling rule:** 69.1% against 15.6% at a true mean of 0.3 and tau 0.25. A ceiling set at the true 0.25 would do better than 15.6%; it was not run.
- **It is not always the more powerful of the two.** At a mean of 0.6 with tau 0.5 (equal to the ceiling) it found 90.3% against 95.5%, about 2 studies later.
- **The rules without an anytime guarantee find effects sooner:** 94.8% to 97.9% at a mean of 0.3. That is the price of controlling false alerts.
- **Skewed effects break the assumption.** With centred exponential effects (SD 0.5) the rate was 3.8% in this design, still below 5%, but nothing guarantees that for other shapes or more studies.
- **No finding is possible before the 6th study.**
- **The tuning values change power, not validity.** Over 8 pairs of tuning values (4,000 reviews a row, one shared set of simulated reviews per column) false alerts stayed at or below 3.8%. Power at a mean of 0.3 ran from 0.9% (working SD 1) to 69.0% (the defaults, fixed beforehand). The defaults suit effects of roughly that size, so other settings can do much worse.

## Prior work

Vovk and Wang (arXiv 2208.08925v2, section 6) give this product for unit-variance normal observations, as the e-value version of Fisher's symmetry test. Larsson, Ramdas and Ruf (arXiv 2402.18810v4, section 5.4) show that `2 q(z) / (q(z) + q(-z))` is log-optimal for a symmetric null. What is added here: use on dated study estimates with unequal variances, a fixed average over effect sizes and signs, and the interval by inversion.
