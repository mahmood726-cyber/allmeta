# Rerun of the planted changes on the B11 pages (26 Dec 2026)

- Method and results: section 2b of `../RESULTS.md`. Every remaining miss with its reason: `MISSED_SITES.md`.
- `results/first-run-existing-checks-<page>.json`: all sites, all unit checks that existed (stage 1).
- `results/second-run-new-checks-<page>.json`: all sites, with the new `b11-planted-gaps-*` checks (stage 2; later stages only reran the misses with a few checks added).
- `results/final-<page>.json`: the sites still missed after the last check, with the measured output difference.
- Rerun: `SUPP=1 PAGE_TESTS=1 N=all OUT_PREFIX=mutation-all26dec- node validation/series-b10-b12/mutate.mjs <living-rob-pool|cross-design|everything-model>` from the repository root (`ONLY=<earlier json>` reruns only the sites that survived there). The runner mutates the file in place, so run one page at a time or in separate worktrees.
- Battery of datasets for the output comparison: `battery-*.mjs`, driver `equivalence.mjs <worktree> <result json> <battery>`.
