# Fiducial and small-sample-asymptotics intervals for few studies (no R equivalent found)

Method: Duan, Mathew, Alemayehu, Cheng. Novel approaches for random-effects meta-analysis of a small number of studies under normality. Res Synth Methods 2025;16(6):922-936, doi:10.1017/rsm.2025.10022 (open access; PDF read in full). Code: `shared/fiducial-re.js` (library only, not yet on a page). Implemented independently from the paper's Algorithms 1-3. The authors say an R package is "in development"; none was found on CRAN or the paper's references, so there is nothing to compare with in R. Safe wording: "implemented from the paper's description; checked against the paper's examples and a coverage simulation; no R package."

## Paper examples (Figures 5 and 6, inputs read from the forest plots; reconstructed HKSJ matches the paper's HKSJ row)
| example | method | paper | ours |
|---|---|---|---|
| belatacept, k=2 | HKSJ | 0.52 [0.07, 3.70] | 0.52 [0.07, 3.70] (check of the inputs) |
| | Fiducial | 0.51 [0.10, 2.72] | 0.58 mean, 0.53 median, [0.07, 3.63] **not reproduced** |
| | Asym I / II | [0.18, 1.48] / [0.17, 1.48] | [0.08, 2.71] / [0.15, 2.08] (B=2000) **not reproduced** |
| sipuleucel-T, k=3 | HKSJ | 2.87 [0.70, 11.84] | 2.87 [0.70, 11.85] (check of the inputs) |
| | Fiducial | 3.01 [0.71, 16.89] | 3.02 [0.70, 18.14] (100,000 draws) close |
| | Asym I / II | [0.68, 15.20] / [0.80, 14.46] | [0.84, 14.65] / [0.94, 14.23] (B=2000; bootstrap noise about +-0.1 lower, +-1.5 upper) upper close, lower limit 0.1-0.25 higher |

So the k=3 fiducial interval matches; the k=2 example does not (ours is as wide as HKSJ, the paper's is much narrower), and the two asymptotic intervals only roughly agree. Cause not found; could be a difference in the authors' code, not the algorithm as written. Do not describe this as "reproduces the paper".

## Coverage simulation (`coverage-sim.cjs`, approximate version of the paper's half large / half small design, I2 = 0.5, mu = 0, mean n about 100, 1500 sets for fiducial, 300-400 for the asymptotic ones)
The comparator here is HKSJ with the variance factor floored at 1 (the modified Hartung-Knapp idea), not plain HKSJ.
| k | HKSJ (floored) | Fiducial | Asym I | Asym II |
|---|---|---|---|---|
| 3 | 0.98 (width 1.43-1.47) | 0.962-0.965 (1.47-1.50) | 0.983 (1.44) | 0.965 (1.42) |
| 5 | 0.93-0.95 (0.77-0.78) | 0.952-0.957 (0.78) | 0.953 (0.78) | 0.943 (0.81) |
Monte Carlo SE of coverage is about 0.005-0.012. All four are within 2-3 points of 0.95. The paper's claim of better coverage and shorter intervals than HKSJ is **not shown** by this run: widths are the same or slightly larger.

## Limits
Library only; no page, no export, no worker. Asymptotic intervals need B of at least 2000 for stable limits (about 3 s for k=3 in Node), too slow for a page without a worker. Unequal-variance design only roughly the paper's.
