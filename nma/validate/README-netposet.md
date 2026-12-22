# Partial order of treatments over several outcomes: check against R

The panel "Several outcomes: partial order of the treatments" on the nma page (`nma/netposet-panel.js`) is the page's
version of `netposet()`, `hasse()` and `plot.netposet()` of the R package **netmeta** (Rücker and Schwarzer, Research
Synthesis Methods 2017) for a ranking matrix: one row per treatment, one column of P-scores or SUCRA values per
outcome. Treatment A is "at least as good as" B when its value is at least B's on every outcome; the Hasse diagram
shows the direct steps of that order.

## What was compared

`netposet-reference.R` (netmeta 3.4.0, R 4.5.1) runs `netposet()` and `prcomp(P, scale = TRUE)` (which R's biplot
draws) on 96 ranking matrices: the matrices of the netposet help page (Ribassin-Majed et al. 2017), P-scores of five
outcomes of `Linde2015` computed with `netmeta()` as on the help page, and constructed matrices (random values rounded
so that ties occur, identical rows, missing values, chains, values at 0 and 1, wrong input). For Linde2015 the script
also confirms that the matrix route gives the same result as passing the five `netmeta` objects.
Result: `netposet-reference.json` (`node netposet-reference-build.mjs <R output>`).

| | matrices | page against R |
|---|---|---|
| Relation M and counts O (at least as good as / beaten by) | 91 accepted by R | identical |
| Reduced matrix M0 (direct steps), no identical treatments | 86 | identical |
| R's M0 reproduced by `r0()` (including the 5 with identical treatments) | 91 | identical |
| Principal component scores, loadings, standard deviations | 82 | below 3e-14, up to the sign of a component |
| Input R refuses | 5 | refused with a reason |

Tests: `hub/shared/tests/unit/b4-netposet-r.test.mjs` (8) and `hub/shared/tests/nma-netposet.spec.mjs` (5 browser
tests).

`nma/tests/netposet-review.test.mjs` also checks nearly tied rankings against a `prcomp` result verified with
R 4.6.0, including the plotted coordinates. PCA centers differences from an observed value before scaling to avoid
loss of precision from subtracting a rounded full column mean. The plot also prevents residual roundoff in a
numerically zero component from expanding across the plot: score ranges at or below machine epsilon times the
larger matrix dimension times the leading singular value use axis limits of [-1, 1]. Raw PCA scores are unchanged.
Browser regressions check rendered positions for identical columns and retain a small genuine second component.
The parity figures above describe the stored
reference matrices, not an accuracy guarantee for every input at floating-point precision limits.
The parser rejects a data-shaped first row containing numbers or supported missing-value tokens (`NA`, `na`,
`NaN`, `.`, or empty fields), rather than treating it as an outcome header and discarding a treatment.

## Where the page does not follow R, and why

1. **Treatments with the same values on every outcome.** Each is then "at least as good as" the other, and R's
   reduction `M - sign(M %*% M)` writes −1 on the diagonal and removes every step between the tied treatments and the
   others. With treatments B, C, D identical between A and E, R's M0 has no step left at all, so `plot()` draws no
   line and the diagram falls apart (5 of 5 reference matrices with such treatments). The page draws tied treatments
   as one node ("B = C = D") and keeps the steps; this is what R's own rule gives once the tied treatments are collapsed to one.
   Exact ties happen with rounded published values and with SUCRA values from few simulations.
2. **The biplot of the help page's own five-outcome example stops.** One treatment of `Linde2015` has no P-score for
   one outcome; `plot(po, "biplot")` then fails inside `prcomp` with "infinite or missing values in 'x'". The page
   draws the diagram and the scatter plots and says why there are no principal components.
3. **One treatment**: R stops with "subscript out of bounds"; the page says two are needed.
4. **Percentages** (values up to 100): R says only that values must lie between 0 and 1; the page adds that
   percentages must be divided by 100.
5. The sign of a principal component is arbitrary in R (it comes from the linear algebra library). The page fixes it
   so that the component's loadings sum to a nonnegative value; scores do not rank treatment benefit.

Kept as in R: values are compared as stored, so 0.1 + 0.2 is above 0.3; a treatment with a missing value is not
comparable with any other; the biplot has component 2 across and component 1 up.

## Not covered

`netposet()` called with several `netmeta` objects (the page analyses one outcome at a time, so the ranking values of
each outcome are entered as a matrix; the reference confirms that both routes agree), and the 3-D plot.

## Run it again

```
Rscript nma/validate/netposet-reference.R > out.txt     # about 2 minutes, most of it the five Linde2015 networks
node nma/validate/netposet-reference-build.mjs out.txt
node --test hub/shared/tests/unit/b4-netposet-r.test.mjs
```
