| proposer | conditions | predicted failure happened as named | the named method failed in some way |
|---|---|---|---|
| claude | 12 | 7 | 8 |
| codex | 12 | 12 | 12 |
| agy | 12 | 12 | 12 |

A method "fails" on a condition when coverage is below 0.90 or above 0.99, absolute bias is above 0.1, or it gives no answer in more than 5% of datasets.

| method | conditions (of 36) on which it fails | lowest coverage | largest absolute bias |
|---|---|---|---|
| emu_metabin_common | 26 | 0.000 | 1.220 |
| emu_metabin_random | 23 | 0.520 | 1.220 |
| emu_metabin_random_hk | 16 | 0.048 | 1.220 |
| iv_reml_wald | 24 | 0.000 | 1.943 |
| iv_reml_hk | 19 | 0.000 | 1.943 |
| mh | 25 | 0.000 | 0.762 |
| peto | 25 | 0.000 | 0.747 |
| glmm_umfs | 21 | 0.500 | 0.626 |
| glmm_umrs | 20 | 0.524 | 0.610 |
| glmm_cmal | 30 | 0.000 | 5.747 |
| glmm_cmel | 22 | 0.485 | 0.413 |
| betabin | 23 | 0.586 | 0.693 |
| exact_optimal | 25 | 0.000 | 0.770 |
| bayes_hn05 | 20 | 0.000 | 1.945 |
| suggested | 19 | 0.576 | 0.715 |

| id | by | k | control risk | theta | tau | other settings | predicted | happened as named | named method(s) | methods with no failure |
|---|---|---|---|---|---|---|---|---|---|---|
| 1001 | claude | 5 | 0.01 | 0 | 0 | 1:9 | method 4: coverage below 0.90 | no | peto: coverage 0.974, bias 0.005, no answer 0.000 | peto |
| 1002 | claude | 10 | 0.02 | -1.5 | 0 |  | method 4: absolute bias above 0.1 | yes | peto: coverage 0.882, bias 0.211, no answer 0.000 | emu_metabin_common, mh, glmm_umfs, glmm_umrs, glmm_cmal, glmm_cmel, betabin, exact_optimal, suggested |
| 1003 | claude | 20 | 0.005 | 0 | 0 | 1:3 | method 1: absolute bias above 0.1 | yes | iv_reml_wald: coverage 0.816, bias -0.467, no answer 0.000 | mh, peto, glmm_umfs, glmm_umrs, betabin, exact_optimal, suggested |
| 1004 | claude | 10 | 0.005 | 0 | 1 |  | method 10: coverage below 0.90 | yes | suggested: coverage 0.849, bias -0.039, no answer 0.006 | emu_metabin_random, emu_metabin_random_hk, iv_reml_wald, glmm_umrs, glmm_cmel, betabin, bayes_hn05 |
| 1005 | claude | 10 | 0.02 | -0.5 | 0.3 | risk-size drift -0.6 | method 7: absolute bias above 0.1 | no | betabin: coverage 0.978, bias 0.047, no answer 0.000 | emu_metabin_common, emu_metabin_random, emu_metabin_random_hk, iv_reml_wald, iv_reml_hk, mh, peto, glmm_umfs, glmm_umrs, glmm_cmal, glmm_cmel, betabin, exact_optimal, bayes_hn05, suggested |
| 1006 | claude | 5 | 0.02 | -0.4 | 0.5 | dominant x10 | method 1: coverage below 0.90 | yes | iv_reml_wald: coverage 0.720, bias 0.053, no answer 0.000 | bayes_hn05 |
| 1007 | claude | 10 | 0.1 | -0.3 | 0.2 | effect-size drift 0.3 | method 2: absolute bias above 0.1 | yes | iv_reml_hk: coverage 0.808, bias 0.144, no answer 0.000 | betabin |
| 1008 | claude | 5 | 0.1 | 0 | 0.7 | skew | method 2: coverage below 0.90 | no | iv_reml_hk: coverage 0.922, bias 0.001, no answer 0.000 | emu_metabin_random_hk, iv_reml_hk, betabin, bayes_hn05 |
| 1009 | claude | 4 | 0.1 | 0 | 1 | twocluster | method 9: coverage below 0.90 | yes | bayes_hn05: coverage 0.796, bias -0.011, no answer 0.000 | none |
| 1010 | claude | 10 | 0.05 | -0.5 | 0.5 | t3 | method 6: coverage below 0.90 | no | glmm_umfs: coverage 0.914, bias -0.015, no answer 0.000; glmm_umrs: coverage 0.920, bias -0.011, no answer 0.000; glmm_cmal: coverage 0.930, bias 0.011, no answer 0.000; glmm_cmel: coverage 0.918, bias -0.021, no answer 0.000 | emu_metabin_random, emu_metabin_random_hk, iv_reml_wald, iv_reml_hk, glmm_umfs, glmm_umrs, glmm_cmal, glmm_cmel, betabin, bayes_hn05, suggested |
| 1011 | claude | 10 | 0.01 | -0.7 | 0 | baseline SD 1.5 | method 7: coverage above 0.99 | yes | betabin: coverage 0.992, bias 0.221, no answer 0.000 | emu_metabin_common, emu_metabin_random, emu_metabin_random_hk, mh, peto, glmm_umfs, glmm_umrs, glmm_cmal, glmm_cmel, exact_optimal, suggested |
| 1012 | claude | 2 | 0.02 | -0.7 | 0.3 |  | method 10: coverage below 0.90 | no | suggested: coverage 0.961, bias 0.017, no answer 0.072 | emu_metabin_common, emu_metabin_random, emu_metabin_random_hk, iv_reml_wald, iv_reml_hk, peto, bayes_hn05 |
| 1013 | codex | 3 | 0.2 | -0.5 | 1 | N 500-3000 | method 1: coverage below 0.90 | yes | iv_reml_wald: coverage 0.796, bias -0.011, no answer 0.000 | emu_metabin_random_hk, iv_reml_hk, suggested |
| 1014 | codex | 3 | 0.1 | -0.5 | 0.5 | dominant x20, N 50-200 | method 2: coverage below 0.90 | yes | iv_reml_hk: coverage 0.766, bias 0.019, no answer 0.000 | bayes_hn05 |
| 1015 | codex | 20 | 0.15 | -0.5 | 0.8 | N 200-2000 | method 3: coverage below 0.90 | yes | mh: coverage 0.304, bias 0.004, no answer 0.000 | emu_metabin_random, emu_metabin_random_hk, iv_reml_wald, iv_reml_hk, glmm_umfs, glmm_umrs, glmm_cmel, betabin, bayes_hn05, suggested |
| 1016 | codex | 20 | 0.2 | -1.5 | 0 | 1:9, baseline SD 0.3, N 200-1000 | method 4: absolute bias above 0.1 | yes | peto: coverage 0.000, bias -0.615, no answer 0.000 | emu_metabin_common, emu_metabin_random, emu_metabin_random_hk, iv_reml_wald, iv_reml_hk, mh, glmm_umfs, glmm_umrs, glmm_cmel, exact_optimal, bayes_hn05, suggested |
| 1017 | codex | 30 | 0.002 | -1.5 | 0 | baseline SD 0.3, N 50-500 | method 5: absolute bias above 0.1 | yes | emu_metabin_common: coverage 0.740, bias 0.651, no answer 0.000; emu_metabin_random: coverage 0.822, bias 0.663, no answer 0.000 | none |
| 1018 | codex | 3 | 0.001 | 0 | 0.5 | N 20-100 | method 6: no answer in more than 5% of datasets | yes | glmm_umfs: coverage NA, bias NA, no answer 1.000; glmm_umrs: coverage NA, bias NA, no answer 1.000; glmm_cmal: coverage NA, bias NA, no answer 1.000; glmm_cmel: coverage NA, bias NA, no answer 1.000 | none |
| 1019 | codex | 30 | 0.2 | 0 | 0 | baseline SD 1.5, N 500-3000 | method 7: coverage above 0.99 | yes | betabin: coverage 1.000, bias 0.003, no answer 0.000 | emu_metabin_common, emu_metabin_random, emu_metabin_random_hk, iv_reml_wald, iv_reml_hk, mh, peto, glmm_umfs, glmm_umrs, glmm_cmel, exact_optimal, bayes_hn05, suggested |
| 1020 | codex | 20 | 0.1 | -0.5 | 0.8 | N 500-2000 | method 8: coverage below 0.90 | yes | exact_optimal: coverage 0.318, bias 0.012, no answer 0.000 | emu_metabin_random, emu_metabin_random_hk, iv_reml_wald, iv_reml_hk, glmm_umfs, glmm_umrs, glmm_cmel, betabin, bayes_hn05, suggested |
| 1021 | codex | 5 | 0.2 | 0 | 1.5 | baseline SD 0.3, N 1000-5000 | method 9: coverage below 0.90 | yes | bayes_hn05: coverage 0.790, bias -0.045, no answer 0.000 | emu_metabin_random_hk, iv_reml_hk, suggested |
| 1022 | codex | 30 | 0.003 | -0.5 | 1 | N 200-2000 | method 10: coverage below 0.90 | yes | suggested: coverage 0.810, bias 0.019, no answer 0.000 | glmm_umfs, glmm_umrs, glmm_cmal, glmm_cmel, betabin |
| 1023 | codex | 30 | 0.15 | 0 | 0 | baseline SD 0.3, effect-size drift 0.6, N 50-5000 | method 1: absolute bias above 0.1 | yes | iv_reml_wald: coverage 0.738, bias 0.159, no answer 0.000 | none |
| 1024 | codex | 40 | 0.001 | 0 | 0 | 1:9, baseline SD 0, N 50-500 | method 1: absolute bias above 0.1 | yes | iv_reml_wald: coverage 0.000, bias -1.943, no answer 0.000 | peto |
| 1025 | agy | 12 | 0.005 | 0 | 0 | baseline SD 0.2, N 60-200 | method 1: coverage above 0.99 | yes | iv_reml_wald: coverage 1.000, bias 0.009, no answer 0.000 | emu_metabin_random_hk, iv_reml_hk, peto |
| 1026 | agy | 15 | 0.15 | -0.3 | 0.4 | baseline SD 0.3, dominant x20, N 25-100 | method 2: coverage below 0.90 | yes | iv_reml_hk: coverage 0.846, bias 0.012, no answer 0.000 | bayes_hn05 |
| 1027 | agy | 4 | 0.002 | -0.5 | 0 | baseline SD 0.3, N 50-150 | method 3: no answer in more than 5% of datasets | yes | mh: coverage 1.000, bias 0.295, no answer 0.918 | none |
| 1028 | agy | 10 | 0.05 | -1.2 | 0 | 1:4, baseline SD 0.3, N 150-800 | method 4: absolute bias above 0.1 | yes | peto: coverage 0.618, bias -0.319, no answer 0.000 | emu_metabin_common, emu_metabin_random, emu_metabin_random_hk, iv_reml_wald, iv_reml_hk, mh, glmm_umfs, glmm_umrs, glmm_cmal, glmm_cmel, betabin, exact_optimal, bayes_hn05, suggested |
| 1029 | agy | 15 | 0.01 | 0 | 0 | 1:4, baseline SD 0.3, N 60-250 | method 5: absolute bias above 0.1 | yes | emu_metabin_common: coverage 0.882, bias -0.452, no answer 0.000; emu_metabin_random: coverage 0.910, bias -0.506, no answer 0.000 | mh, peto, glmm_umfs, glmm_umrs, betabin, exact_optimal, suggested |
| 1030 | agy | 3 | 0.2 | -0.3 | 0.7 | baseline SD 0.4, N 200-800 | method 6: coverage below 0.90 | yes | glmm_umfs: coverage 0.762, bias -0.018, no answer 0.000; glmm_umrs: coverage 0.766, bias -0.017, no answer 0.000; glmm_cmal: coverage 0.770, bias 0.049, no answer 0.000; glmm_cmel: coverage 0.766, bias -0.018, no answer 0.000 | emu_metabin_random_hk, iv_reml_hk, suggested |
| 1031 | agy | 15 | 0.4 | -1.5 | 0 | baseline SD 1.5, N 100-600 | method 7: absolute bias above 0.1 | yes | betabin: coverage 1.000, bias 0.463, no answer 0.000 | emu_metabin_common, emu_metabin_random, emu_metabin_random_hk, iv_reml_wald, iv_reml_hk, mh, glmm_umfs, glmm_umrs, glmm_cmel, exact_optimal, bayes_hn05, suggested |
| 1032 | agy | 15 | 0.3 | 0 | 0 | baseline SD 1.2, N 100-600 | method 7: coverage above 0.99 | yes | betabin: coverage 1.000, bias 0.002, no answer 0.000 | emu_metabin_common, emu_metabin_random, emu_metabin_random_hk, iv_reml_wald, iv_reml_hk, mh, peto, glmm_umfs, glmm_umrs, glmm_cmel, exact_optimal, bayes_hn05, suggested |
| 1033 | agy | 15 | 0.1 | -0.6 | 0.1 | baseline SD 0.4, effect-size drift 0.5, N 40-1500 | method 8: absolute bias above 0.1 | yes | exact_optimal: coverage 0.092, bias 0.423, no answer 0.000 | none |
| 1034 | agy | 2 | 0.25 | -0.3 | 1.2 | baseline SD 0.4, N 300-1000 | method 9: coverage below 0.90 | yes | bayes_hn05: coverage 0.754, bias 0.015, no answer 0.000 | emu_metabin_random_hk, iv_reml_hk |
| 1035 | agy | 2 | 0.3 | -0.3 | 0 | baseline SD 0.3, N 600-2000 | method 9: coverage above 0.99 | yes | bayes_hn05: coverage 1.000, bias -0.008, no answer 0.000 | emu_metabin_common, emu_metabin_random, emu_metabin_random_hk, iv_reml_wald, iv_reml_hk, mh, peto, glmm_umfs, glmm_umrs, glmm_cmel, betabin, exact_optimal, suggested |
| 1036 | agy | 12 | 0.025 | -0.4 | 0.7 | baseline SD 0.3, risk-size drift 1, N 50-1500 | method 10: coverage below 0.90 | yes | suggested: coverage 0.582, bias -0.007, no answer 0.000 | emu_metabin_random_hk, bayes_hn05 |
