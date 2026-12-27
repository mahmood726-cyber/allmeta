# Round 4 development checkpoint — not frozen

All counts below are complete 500-repetition results (repetitions 1–500, seedBase 20261226). Allocation labels are control:treatment. The required likelihood and native-R runs remain incomplete, so no rule has been selected.

| Method | New /720 | 1:4 /180 | 4:1 /180 | Earlier /144 | Fresh /48 | Last /48 | Last 1:4 /24 | Mean bias | Mean absolute bias | Median width | Mean no-answer share |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| mh_mult_t | 214 | 62 | 58 | 25 | 12 | 19 | 10 | 0.00514 | 0.03302 | 1.63356 | 0.2831% |
| mh_dl_t | 265 | 68 | 71 | 37 | 11 | 16 | 10 | 0.00514 | 0.03302 | 1.75106 | 0.2831% |
| mh_pm_t | 265 | 69 | 70 | 37 | 11 | 14 | 8 | 0.00514 | 0.03302 | 1.76045 | 0.2831% |
| mh_sandwich_t | 412 | 99 | 95 | 71 | 25 | 34 | 16 | 0.00514 | 0.03302 | 1.46444 | 0.2831% |
| mh_sandwich_floor_t | 268 | 73 | 71 | 30 | 10 | 19 | 10 | 0.00514 | 0.03302 | 1.63272 | 0.2831% |
| mh_mult_z | 377 | 92 | 93 | 62 | 29 | 32 | 16 | 0.00514 | 0.03302 | 1.26644 | 0.2831% |
| mh_pm_z | 443 | 103 | 116 | 74 | 30 | 36 | 19 | 0.00514 | 0.03302 | 1.36624 | 0.2831% |
| round3 | 324 | 54 | 52 | 83 | 36 | 24 | 5 | -0.00136 | 0.09923 | 1.25288 | 0.2831% |
| mh | 248 | 63 | 54 | 49 | 20 | 26 | 12 | 0.00148 | 0.04036 | 1.12103 | 3.9347% |
| iv_reml_wald | 221 | 49 | 52 | 51 | 16 | 20 | 9 | -0.01267 | 0.19937 | 1.19413 | 0.2831% |
| emu_metabin_common | 273 | 64 | 57 | 65 | 24 | 25 | 10 | -0.00184 | 0.09834 | 1.02312 | 0.2831% |
| emu_metabin_random | 253 | 60 | 61 | 50 | 19 | 23 | 12 | -0.00735 | 0.14897 | 1.19413 | 0.2831% |
| emu_metabin_random_hk | 284 | 48 | 41 | 81 | 33 | 21 | 4 | -0.00735 | 0.14897 | 1.18071 | 0.2831% |

Bias and width summaries are on the log-OR scale. Median width is the median of per-setting median widths. No-answer share is averaged across settings. Each per-setting score is retained in round4-mh-results.json. Earlier sets have no 4:1 settings. The 144 and first 48 have no 1:4 settings.

## Candidate accounting

Twelve new statistical candidates are implemented: seven MH variants scored above, CM.EL profile and Bartlett-type variants, UM.FS profile and Bartlett-type variants, and beta-binomial profile. The five likelihood counts are pending, not zero. Round-3 and uncorrected MH are baselines. No switch has been tried. The four emulation rows are JS results, not native R results.

## Native R status

Native R 4.6.0 is running all four required arms on repetitions 1–100 of every development setting. Installed packages report metafor 5.2.1 and meta 8.5.0. The latest checked subset contained 84 complete settings / 8,400 datasets: 8,214 paired finite answers per arm, 186 paired failures, no one-sided failures, and no differences above 0.001. Maximum difference across estimates and interval bounds was 0.00007501413363097953. This partial subset is not a full-grid validation or a full-grid R score.

## Validation and blockers

The six structural/numerical tests passed, including exact grid levels, seed replay, MH symmetry, separation fallback, profile contracts and comparison with the unchanged likelihood. The source and interval comparison tolerance is 1e-6. All 960 MH setting files have 500 repetitions; no final-test settings were generated.

Git add and commit were denied permission to create the existing worktree metadata index.lock outside the writable root. No commit was created. See ../STUCK_FAILURES.md and ../PROGRESS.md for the exact failure and running-session recovery details.

The background watcher records .codex-scratch/round4/status.json, runs the earlier beta-binomial sets after its new-grid pass, and invokes the complete scorer only after all required outputs exist. It does not select or freeze a rule.

No push, merge, PR, gh, network operation, production-code edit or F: write was performed.
