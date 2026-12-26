# B1 use case: re-check of items the independent re-check flagged (23 Dec 2026)

R 4.6.0, metafor 5.2.1, metadat 1.6.0, lme4 2.0.1, bayesmeta 3.5. Run: `Rscript item3_4.R` etc. from this folder (each sources `common.R`, which holds the page's own log RR / SE and the 2x2 counts of dat.bcg as exported by the pages). Captured output is the `*.out` next to each script. `page_engine_item5.mjs` runs the page's shared engine (`shared/ma-core.js`) in node.

| Item | R call | R value | Page value | Verdict |
|---|---|---|---|---|
| 3 PL tau2 CI | `confint(rma(yi,sei,REML,threshold=1e-12), type="PL", control=list(tol=1e-12))` | 0.1152661 to 0.9646953 (independent `uniroot` on the REML profile: same) | 0.1152661 to 0.9646953 | page and sentence "0.1153" right; the re-check's 0.1152 came from metafor default tolerances (0.11524 to 0.96467) |
| 4 subgroup test | separate `rma(method="PM", tol=1e-12)` per allocation group, then `rma(mu, vi=se^2, method="FE")$QE` | 1.917289, df 2, p 0.383412 | 1.917289, p 0.3834123 | reproduced; meta-regression `mods=~factor(alloc)` gives 1.768 (REML), 1.847 (PM), 1.435 (DL), a different test |
| 5 proportions | `rma(PLO, PM)`, PI by hand with t on k-1 | 0.007468 [0.003838, 0.014483]; PI t(12 df) 0.000503 to 0.101145; normal 0.000660 to 0.078981; t(11 df) 0.000489 to 0.103675 | 0.0074680 [0.0038376, 0.0144828]; PI 0.0005029 to 0.1011450 (engine: t, k-1 = 12 df) | page uses t on k-1; sentence right except the lower PI bound reads 0.05 percent, not 0.1 |
| 6 MH/Peto/CMH | `rma.mh(OR)`, `rma.peto`, `mantelhaen.test(correct=FALSE)` | MH OR 0.622874, Peto OR 0.622229, CMH 136.1630 (`$MH`; `$CO` is 136.1828), Tarone 171.7567 | 136.1630, 171.7567 | agree; sentence must say odds ratio |
| 6 UM.RS | `rma.glmm(model="UM.RS")`, tight glmer controls | LRT 174.1316-174.1317; Wald 160.85 (tight) to 161.20 (default/looser) | LRT 174.1317; Wald 160.62 | LRT agrees; Wald gap unresolved, R itself moves 0.34 with glmer tolerance |
| 6 UM.FS PI | `rma.glmm(model="UM.FS")`, PI by hand | t(k-1) 0.1369 to 1.6462; normal 0.1551 to 1.4529 | 0.137 to 1.646 | page uses t on k-1 |
| 7 F | `rma(FE)` on dat.bcg log OR; three-trial HR | BCG FE log OR -0.43614 [-0.51898, -0.35330]; three-trial FE -0.22704 [-0.30314, -0.15095] | forest-plot -0.23 [-0.30, -0.15] | agree |
| 7 B6 | `bayesmeta` with `dhalfnormal` (library attached), delta 1e-4, eps 1e-8; independent `integrate` | SMD HN(1): mu median -0.535278, mean -0.537007, SD 0.343801, eq-tailed -1.228615 to 0.145625; integrate: -0.5352787, -0.5370077, 0.3437953, -1.2286001 to 0.1456119 | -0.535279, -0.537008, 0.343795, -1.2286 to 0.145612 | agree to 5 digits; bayesmeta default accuracy is looser (SD 0.34426) |
