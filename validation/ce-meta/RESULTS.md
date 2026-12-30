# Meta-analysis of cost-effectiveness (Bang 2026): no R package found

Method: Bang et al., Meta-Analysis of Cost-Effectiveness, Stat Med 2026, doi:10.1002/sim.70352 (open access, PMC12999371; full text read). Code: `shared/ce-meta.js` (library only, no page). The authors provide SAS and Excel code (not read); pc2's check on 30 Dec found no CRAN or GitHub implementation named in the paper; that is "none found", not proof. Implemented independently from the paper's description.

## Reproduced from the paper's Table 1 inputs (unit test `hub/shared/tests/unit/ce-meta.test.mjs`; the three paper tests read the table from a JSON path in `CE_TABLE1`, default `/mnt/project-files/ce-meta-bang2026-table1.json`, and skip when it is absent, so CI runs only the made-up-number tests; 7 pass with the file)
| quantity | paper | ours |
|---|---|---|
| Tricco, cost difference, Ratio | -1973 (-4492, 547) | -1973 (-4492, 547) |
| Tricco, effectiveness, Ratio | 0.21 (-0.03, 0.45) | 0.211 (-0.030, 0.453) |
| Tricco, Ratio-constant, cost / effect | (-4689, 744) / (-0.25, 0.67) | (-4689, 744) / (-0.250, 0.673) |
| Tricco ICER, quadrants | -9332; NE 5, NW 1, SE 10, SW 0 | -9332; same |
| Dewa, cost, Ratio | 272 (-646, 1189) | 272 (-646, 1189) |
| Dewa, effectiveness, Ratio | 0.016 (-0.02, 0.06) | 0.0164 (-0.023, 0.056) |
| Dewa, Ratio-constant, cost / effect | (-1009, 1552) / (-0.04, 0.07) | (-1009, 1552) / (-0.036, 0.069) |
| Dewa ICER, quadrants | 16548; NE 1, NW 3, SE 3, SW 2 | 16548; same |
| Dewa, five studies with SEs, Q and I2 | effect 8.9 / 0.55; cost 33 / 0.88 | 8.9 / 0.55; 33.1 / 0.88 |
Taylor variance with the sample moments uses denominator M-1 (denominator M gives different limits; M-1 matches the paper).

## Bootstrap wedge arc: only approximately reproduced
Paper (500 replicates, seed not given): Tricco CCB -498, CB -27354; Dewa CCB 63966, CB -27338 across all four quadrants. Ours (500 replicates, seed 5): Tricco CCB -896, CB -27727; Dewa CCB 52782, CB -25411. Same region and order of magnitude; the lower arc bound varies with the seed. The cut-at-largest-gap rule is my reading of the paper's "reordering", and the all-four-quadrant rule (47.5th/52.5th percentiles, inward counting) is not implemented separately. Do not present the arc as reproducing the paper to its digits.

## Notes and cautions
- The paper contradicts itself in places (Tricco QALY 0.21 in the table vs 0.20 in the text; Dewa 0.016 vs 0.02), so the table values were the targets.
- It pools means on their original scale: currencies, years and effectiveness units must be harmonised by the user, which the paper itself stresses. Studies pooled for the demonstration mix QALY, ulcer-free time and days: "statistical demonstration only".
- The pooled ICER is unstable when the pooled effectiveness is near zero (Dewa).
- The paper is CC BY-NC-ND, so its Table 1 numbers are not in the repository; they sit outside it and are read from a path (the earlier commit of this branch did contain them, so squash-merge to keep them out of main).
