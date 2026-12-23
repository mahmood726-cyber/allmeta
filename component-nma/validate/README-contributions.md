# Evidence contributions in component NMA: validation

Module: `component-nma/cnma-contributions.js`. Method: Yang Q, Shen J, Mao Z, Li Z. *Evidence contributions in component
network meta-analysis from the shortest-path approach.* BMC Med Res Methodol 2026,
[doi:10.1186/s12874-026-02766-8](https://doi.org/10.1186/s12874-026-02766-8).

`contributions-reference.R` (R 4.6.0, netmeta 3.6.1) writes `contributions-reference.json`; the test is
`hub/shared/tests/unit/cnma-contributions.test.mjs`, the browser test `hub/shared/tests/component-nma-contributions.spec.mjs`.

## Results

Every component effect is rebuilt from its evidence paths and compared with netmeta (common-effect model):

| Data set | Contrasts | Effects | Paths | Largest difference from netmeta | Weight not assigned |
|---|---|---|---|---|---|
| Paper's worked example | 8 | 3 | 15 | 1.7e-16 | 2.2e-16 |
| Linde2016 (`discomb`) | 124 | 18 | 378 | 6.7e-15 | 5.6e-16 |
| Baker2009 (`discomb`) | 74 | 5 | 40 | 1.3e-16 | 1.1e-16 |
| Senn2013 (`netmeta`) | 28 | 9 | 39 | 1.4e-13 | 2.2e-16 |
| Woods2010 (`netmeta`) | 8 | 3 | 11 | 5.6e-16 | 0 |

- **Published example.** The five path flows and the comparison contributions of component B equal the paper's printed
  values to their three decimals, under both tie rules. The order in which equally short paths are taken is not the
  printed order under either rule, so the test matches paths by their comparisons.
- **Authors' own R function** (`cnma_contrib`, https://github.com/Qinbo-Y/Contrib_for_CNMA, R 4.6.0, netmeta 3.9-0). On the
  worked example it gives the same 15 paths for components A, B and C. The flows differ from the page by at most 4.9e-5,
  which is the rounding of its output to 4 decimals. Only its numbers are stored (`contributions-authors-reference.json`).
- **Same function, Baker2009** (R 4.6.0, netmeta 3.6.1). With equally short paths taken in row order the page gives the same
  flows, except for the weight (at most 0.0006) on paths of 5 comparisons, which the function does not search. The function
  lists a comparison entered in both directions as two edges, so one path appears twice; the two are added here.
- **Ties matter.** The page's default takes, of equally short paths, the one that carries most flow first, so that the result
  does not depend on the order of the rows. On Baker2009 this moves up to 2.4 percentage points of a comparison's share
  (fluticasone) and 9.5 points of a path's flow, compared with row order. Both splits rebuild the same estimate.
- **Reduction to standard NMA.** netmeta's `netcontrib(method = "shortestpath")` handles networks without combined
  treatments. On Senn2013 and Woods2010 (12 comparisons with the reference, 153 entries) the default rule gives the same
  contributions to 2.7e-14. Taking equally short paths in data order instead changes 2 of the 12 rows, by up to 2.1e-4:
  contributions of this method are not unique when paths tie.
- **Exported R script.** It refits with `discomb` and checks every path: that the other components cancel, that the flows
  add up to the hat-matrix row and that the paths rebuild the estimate. Run on the page's example, Baker2009 and
  Linde2016: all pass.

## Checks taken over from pull request 1446

Reference: `contributions-netcontrib-reference.R` and `.json` (R 4.6.0, netmeta 3.6.1).

- **More ordinary networks.** On Senn2013, Woods2010, parkinson, Stowe2010, Gurusamy2011 and smokingcessation all 242
  contributions equal `netcontrib(method = "shortestpath")` within 1e-9 when tied paths are taken in label order. With the
  page's default tie rule 234 are equal and 8 (Senn2013, entered here as reduced weights) differ by up to 0.0034. All 242
  lie within the page's range over tie orders. Pull request 1446 reports 266 of 266 on seven networks; the seventh,
  Franchini2012, holds the same data as parkinson and is left out here.
- **Range over tie orders.** The page repeats the split over 50 random orders of tied paths and shows the lowest and highest
  share. On Linde2016 the widest range is 1.2 percentage points (common effect) and 1.3 (random effects).
- **Paths not proven shortest.** The page gives their number and weight. On Linde2016 they are 122 of 378 paths; for one
  component they carry up to 12.4% of the weight (common effect) or 13.8% (random effects), both for the component `Ind drug`.

## Limits

- The authors' own R function was run on two networks, not on their heart-failure or adverse-event data. It looks for paths
  of at most 4 comparisons, so it does not check the longer paths that the page finds.
- Paths are proven shortest only up to 5 comparisons. On Linde2016, 122 of 378 paths are longer or could not be searched
  fully; they are valid paths and are marked on the page.
- Contributions describe where the weight comes from. They are not a measure of bias or certainty.
