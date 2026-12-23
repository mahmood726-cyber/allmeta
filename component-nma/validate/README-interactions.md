# component-nma: interaction terms, checked against netmeta

Panel "Interaction between components" (`cnma-interactions.js`; the fit is `AlmCnmaMultiarm.fit(..., { interactions })`
in `cnma-multiarm.js`). It reproduces, in netmeta 3.4-0,

```r
additive <- discomb(TE, seTE, treat1, treat2, studlab, inactive = "placebo")
C <- createC(additive$C.matrix, comb.ia = "a+b")      # one call per interaction
full <- discomb(TE, seTE, treat1, treat2, studlab, C.matrix = C)   # or netcomb(net, C.matrix = C)
```

## Reference

`interactions-reference.R` writes `interactions-reference.json` (R 4.5.1, netmeta 3.4-0, meta 8.3-0, run in webR).
It is self-contained: netmeta's `Linde2016` data (all 93 studies, and the four-study face-to-face subset of the
netmeta help page) and ten seeded simulated component networks (two-arm only, with three- and four-arm studies,
homogeneous, with a second disconnected subnetwork, without an inactive treatment, three to five components).
For every network: each single interaction of two components that occur together in a treatment (at most four; two
for the 93-study network because of run time in webR) and the first two together; two settings, S1 (level 0.95, tau
estimated) and S2 (level 0.90, `tau.preset = 0.15`).

- 12 networks, 92 fits in R; none stopped with an error.
- 90 fits are identifiable. For each, the page is compared with R on the component and interaction effects (estimate,
  SE, limits, z, p; common and random), the effect of every treatment in the network, Q of the model, tau, I2 and its
  interval, the standard-NMA Q, Q.diff and all degrees of freedom and network counts: 13,914 values, largest
  difference 6.1e-14 relative to max(1, |R|); p-values to 1.9e-14.
- For the 82 fits on a connected network, `netcomb(netmeta(...), C.matrix = C)` gave the same numbers as `discomb`
  (difference 0).
- 2 fits (the disconnected network with the interaction of the two components of its island) are not identifiable:
  netmeta reports NA for the three terms involved; the page refuses the model and says so.
- The page's test of the interaction terms is the additive model's Q minus the interaction model's Q; in all 90
  fits it equals the difference of R's two `Q.additive` values and R's degrees of freedom drop by one per interaction.

Tests: `hub/shared/tests/unit/cnma-interactions.test.mjs` (every reference fit, tolerance 1e-9 fixed beforehand),
`hub/shared/tests/component-nma-interactions.spec.mjs` (the panel in the browser, three reference fits, downloads,
refusals, phone width) and `component-nma-interactions-a11y.spec.mjs` (axe).

To rebuild: `Rscript interactions-reference.R > interactions-reference.json` (`ALM_PARTS=<dir>` keeps every fit in a
file so that an interrupted run can be resumed; `IA_ONLY=<id,id>` fills that cache for some networks only).

## What netmeta does that the page does differently

- `createC(C, comb.ia = )` takes one interaction per call. When no treatment contains the components together, or the
  new column repeats a column already in the matrix, it gives a warning and returns the matrix unchanged, so the model
  that is then fitted is not the one that was asked for. The page refuses such an interaction by name.
- When the terms cannot all be identified, netmeta prints NA for some of them and still reports the rest. The page
  refuses the model.
- Observation (display only): after `netcomb(net, C.matrix = C, inactive = "placebo")` on the Linde2016 subset the
  printed table is headed "other treatments vs 'NA'" and the reference row is labelled NA.

## Not covered

- Interactions are 0/1 product columns of the components named; a user-written C matrix with other codings (for
  example a dose multiplier) cannot be entered.
- The panel uses the study-labelled contrasts of the multi-arm panel; the page's main two-arm panel is unchanged and
  has no interaction terms.
- netmeta's forest plot of a `netcomb` object is not drawn; the panel gives tables, CSV and R code.
