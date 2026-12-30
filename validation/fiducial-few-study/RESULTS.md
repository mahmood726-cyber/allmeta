# Fiducial and small-sample-asymptotics intervals for few studies (no R equivalent found)

Method: Duan, Mathew, Alemayehu, Cheng. Novel approaches for random-effects meta-analysis of a small number of studies under normality. Res Synth Methods 2025;16(6):922-936, doi:10.1017/rsm.2025.10022 (open access; PDF read in full). Code: `shared/fiducial-re.js` (library only, not yet on a page). Implemented independently from the paper's Algorithms 1-3. The authors say an R package is "in development"; none was found on CRAN or the paper's references, so there is nothing to compare with in R. Safe wording: "implemented from the paper's description; checked against the paper's examples and a coverage simulation; no R package."

## Paper examples (Figures 5 and 6, inputs read from the forest plots; reconstructed HKSJ matches the paper's HKSJ row)
| example | method | paper | ours |
|---|---|---|---|
| belatacept, k=2 | HKSJ | 0.52 [0.07, 3.70] | 0.52 [0.07, 3.70] (check of the inputs) |
| | Fiducial | 0.51 [0.10, 2.72] | median 0.53 [0.07, 3.69] (exact) **not reproduced** |
| | Asym I / II | [0.18, 1.48] / [0.17, 1.48] | [0.08, 2.71] / [0.15, 2.08] (B=2000) **not reproduced** |
| sipuleucel-T, k=3 | HKSJ | 2.87 [0.70, 11.84] | 2.87 [0.70, 11.85] (check of the inputs) |
| | Fiducial | 3.01 [0.71, 16.89] | median 2.78, mean 3.02 [0.70, 18.14] (exact limits) close |
| | Asym I / II | [0.68, 15.20] / [0.80, 14.46] | [0.84, 14.65] / [0.94, 14.23] (B=2000; bootstrap noise about +-0.1 lower, +-1.5 upper) upper close, lower limit 0.1-0.25 higher |

The k=3 fiducial interval is close; the k=2 one is not. The gap is not in our random draws: given tau2 the fiducial quantity is normal, so its limits can be computed without simulation (`fiducialExact`), and they are 0.072 and 3.69 for k=2, and 0.700 and 18.14 for k=3.

Possible causes on the paper's side, none confirmed (its code is not published):
- Few draws. The paper's simulation study used 5,000; the number for the examples is not stated. In 300 repeats with 5,000 draws the k=2 upper limit ran from 2.44 upwards (middle 95%: 2.69 to 5.37) and the lower one up to 0.11. The printed 2.72 and 0.10 are both possible, but each is near the edge.
- A ceiling on tau2 in the root search. With a ceiling of 20 our k=2 interval becomes [0.09, 2.77] and k=3 [0.74, 17.52]; with 10, [0.11, 2.35] and [0.77, 15.75]. A value between the two is near both printed intervals.

Asymptotic intervals, 24 seeds at the paper's B = 1000: for k=2 Modification II gave 0.08 to 0.20 and 1.28 to 2.75, so the paper's [0.17, 1.48] is inside that noise; Modification I gave 0.05 to 0.14 and 1.98 to 4.42, so its [0.18, 1.48] is not. For k=3 all but the lower limit of Modification I (paper 0.68, ours 0.74 to 1.05) are inside. Do not describe this as "reproduces the paper".

With k=2 the fiducial distribution has no mean: the mean of 20,000 draws gave estimates from 0.49 to 1.57 in six seeds. The estimate is therefore the median.

## Coverage simulation (`coverage-sim.cjs`, approximate version of the paper's half large / half small design, I2 = 0.5, mu = 0, mean n about 100, 1500 sets for fiducial, 300-400 for the asymptotic ones)
The comparator here is HKSJ with the variance factor floored at 1 (the modified Hartung-Knapp idea), not plain HKSJ.
| k | HKSJ (floored) | Fiducial | Asym I | Asym II |
|---|---|---|---|---|
| 3 | 0.98 (width 1.43-1.47) | 0.962-0.965 (1.47-1.50) | 0.983 (1.44) | 0.965 (1.42) |
| 5 | 0.93-0.95 (0.77-0.78) | 0.952-0.957 (0.78) | 0.953 (0.78) | 0.943 (0.81) |
Monte Carlo SE of coverage is about 0.005-0.012. All four are within about 3 points of 0.95. The paper's claim is about the modified method (this comparator), for few studies of unequal size: coverage nearer 0.95 for the fiducial and Modification II intervals, and shorter ones for Modification II; it says itself that the fiducial intervals have the larger median width. This run is too small to confirm or refute that: at k=3 both are nearer 0.95 and Modification II is no wider, at k=5 the widths are the same or slightly larger. The asymptotic intervals were run with B = 150 only.

## Limits
Library only; no page, no export, no worker. Asymptotic intervals need B of at least 2000 for stable limits (about 3 s for k=3 in Node), too slow for a page without a worker. Unequal-variance design only roughly the paper's.
