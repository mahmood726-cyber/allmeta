# Where does each component effect come from? (component-nma, "beyond R" item for paper B4)

**Verdict: better than netmeta.** `netmeta::netcontrib()` shows how much each comparison contributes to a network
estimate, but it does not accept a component model. The page does this for component effects, and completes the
published method so that no evidence is left unassigned.

| Check | R / published method | This page |
|---|---|---|
| Linde2016 component model (netmeta's own data, 124 contrasts, 18 components) | `netcontrib()` stops: "Argument 'x' must be an object of class netmeta" | contributions for all 18 components, common and random effects |
| Evidence assigned to a complete path, Linde2016 | published rule (paths of at most four comparisons) leaves up to 45.3% unassigned (Ind drug, common effect; 44.3% random effects); incomplete for 18 of 18 components | 100% for 18 of 18 components, both models; the paths rebuild each effect to within 1e-14 |
| Ordinary networks (each treatment one component): 7 netmeta data sets | `netcontrib(method = "shortestpath")` | 266 of 266 contributions equal, within 1e-9 (parity) |
| Worked example in the paper (Table 2, component B) | published flows and path estimates | equal at the printed three decimals |
| R script exported by the page, run in R on Linde2016 | 599 contributions | equal within 1e-9 |

## How large is the practical change?

Small for the contribution of one comparison: against the published rule, which spreads the unassigned share in
proportion to the remaining flow, no Linde2016 contribution moves by more than 0.8 percentage points. What changes is
that every share now belongs to an explicit path with its own estimate, and that those estimates add up to the model's
effect. With the published rule the paths explain only 55% of the evidence for Ind drug.

## Why a complete decomposition always exists

For component s the flow of comparison j is |h_j| with h_j = w_j x_j'v and v = (X'WX)^-1 u_s. After orienting every
comparison by the sign of its flow, each directed row e_j has e_j'v > 0, so no non-negative combination of rows can be
zero: the flow has no cycles. What is left after any set of paths is therefore again a non-negative combination of
paths, and taking them off one at a time ends with nothing left.

## Limits

- Not unique: paths of equal length can be taken in more than one order. The page uses one fixed order, so the entry
  order of the data does not matter, and shows the range over 50 random orders (at most 1.3 percentage points wide for
  Linde2016).
- netmeta 3.6-1 was run. In 3.9-0 (the current CRAN release on 2026-12-23) `netcontrib()` has the same class check; this was read in its
  source, not run.
- The authors of the method publish R code for component models. It was not run, and no claim is made about its output;
  the comparison above is with the rule described in their paper.
- A contribution says how much a comparison is used, not how trustworthy it is.

## Wording for the paper

"For component network meta-analysis the page reports the contribution of every comparison and study to each component
effect. In netmeta 3.6-1 the corresponding function, netcontrib, accepts ordinary networks only. On seven ordinary
networks all 266 contributions agreed with netcontrib. On the Linde 2016 network (18 components), the published
shortest-path rule, limited to four comparisons, left up to 45% of the evidence for a component without a path; our
extension assigned all of it, and the path estimates reproduced each component effect. Individual contributions changed
by at most 0.8 percentage points."

## Reproduce

`node validation/cnma-contributions/run.mjs` (writes `results.json`);
`node --test hub/shared/tests/unit/cnma-contributions.test.mjs`. The R steps are listed at the top of
`component-nma/validate/contributions-build.mjs`.

Method: Yang et al. Evidence contributions in component network meta-analysis from the shortest-path approach. BMC Med
Res Methodol 2026, doi:10.1186/s12874-026-02766-8 (read in full).
