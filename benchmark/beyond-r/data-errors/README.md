# Seeded-error benchmark for `shared/data-checks.js`

One error is planted in one study of an otherwise clean dataset; it counts as found when a finding names that row.
Clean data: the 13 real BCG trials and 300 simulated datasets per type (binary, continuous on a 0-10 integer scale, effect + CI).
`node run.cjs 300` regenerates `results.json` (seeded, deterministic).

R comparison: **not run.** R has the `scrutiny` package for GRIM-type tests on typed-in numbers; metafor and meta do not check
a meta-analysis table for these mistakes. No R run was made here, so no "better than R" figure is claimed.

## Results (nSim = 300)
| Planted error | Found |
|---|---|
| Events and total swapped (events > total) | 300/300 sim, 13/13 BCG |
| Same study entered twice | 300/300, 13/13 |
| Percentage typed as a count | 270/270, 10/10 |
| SE typed as SD (continuous) | 300/300 |
| Upper CI limit mistyped (x1.3) | 300/300 |
| p value mistyped | 245/300 (82%) |
| Treatment events x10 | 287/299 (96%) sim, 9/13 BCG |
| Treatment total x10 | 265/300 (88%) sim, 9/13 BCG |
| Treatment arm copied into control | 248/300 (83%) sim, 6/13 BCG (not flagged below 10 events: equal arms are common by chance) |
| Wrong last digit of a mean (GRIM) | 167/300 (56%); the test's theoretical power for these sample sizes is 60% |
| **Arms swapped (effect sign flipped)** | **49/300 (16%) sim, 0/13 BCG** |

False alarms on clean data: binary 10/300 datasets (3%), continuous 11/300 (4%), effect + CI 0/300, real BCG 0/1.

## What this does not show
- The simulated errors are crude and the simulated clean data are cleaner than real extraction; the 100% rows are the easy ones
  (impossible numbers, repeated rows). SE-as-SD in particular is easier here than with real SDs that differ between studies.
- Arm swaps are mostly **not** found: with small or heterogeneous effects a flipped study looks like ordinary scatter. BCG is the
  extreme (0/13) because its true effects range from protective to harmful. The check should not be read as clearing a dataset.
- A wrong but plausible number cannot be found by any check that only sees the table.
- GRIM applies only when the scores are whole numbers (items, counts); the page must be told that.
