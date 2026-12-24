## Assemble results/new_findings.csv. Only reproducible defects; known register rows are cited in `defect` when a finding extends them.
B <- "F:/claude-temp/dtabench/repo/_dtabench/results"
v <- c(mada = "0.5.12", bamdit = "3.6.0", diagmeta = "0.5-1", lme4 = "2.1-0")
F <- list()
add <- function(sev, type, pkg, fn, defect, evidence, loc, how) F[[length(F) + 1]] <<- data.frame(severity = sev, type = type, package = pkg, version = v[[pkg]], `function` = fn, defect = defect, evidence = evidence, location = loc, how_found = how, check.names = FALSE, stringsAsFactors = FALSE)
opt <- read.csv(file.path(B, "optima_results.csv"), stringsAsFactors = FALSE)
rr <- opt[opt$model == "reitsma_reml" & opt$pkg_ok %in% TRUE, ]; ml <- opt[opt$model == "reitsma_ml" & opt$pkg_ok %in% TRUE, ]
n_bad <- sum(rr$gap > 1e-4); n <- nrow(rr)
add("Low", "code", "mada", "reitsma(method='reml')", "REML fit stops short of the REML optimum while reporting converged=TRUE",
    sprintf("%d of %d simulated/real datasets (6 mada datasets + 176 of 200 simulated sets that fitted) have REML log-likelihood below the best-of-20-starts direct maximum by >1e-4 (max %.4f; 3 sets >0.01); converged flag TRUE in all %d. ML fit: 0 of %d, max gap %.1e. Independent check of 9 flagged sets with metafor::rma.mv (struct UN, REML) reproduces the same gaps (e.g. sim23 0.0274, sim10 0.0062). Pooled estimates are not materially affected; the variance/correlation estimates are on a flat ridge, often at |rho|=1.",
            n_bad, n, max(rr$gap), n_bad, nrow(ml), max(ml$gap)), "reitsma.R:86-120 (mvmeta.fit call, default control)", "simulation")
add("Medium", "code", "mada", "AUC.reitsma / summary.reitsma", "Printed pAUC is lower than the exact normalised area under the same RG curve over the observed FPR range on all six bundled datasets (extends M8: the same AUC.default n-not-(n-1) normalisation is applied to the partial range)",
    "printed vs exact (normalised over observed FPR range, clipped to [0.01,0.99] as in AUC.reitsma): AuditC 0.8612 vs 0.8700; Dementia 0.8430 vs 0.8517; IAQ 0.9682 vs 0.9781; SAQ 0.8759 vs 0.8849; skin_tests 0.6346 vs 0.6411; smoking 0.9540 vs 0.9639 (differences -0.0065 to -0.0099). Printed AUC over (0,1) off by -0.0072 on IAQ.", "reitsma.R:462 (pAUC <- AUC.default(rsroc, fpr = obsfpr)); AUC.R:16", "ran")
add("Low", "code", "mada", "madauni", "type is not validated: lower-case or misspelt `type` (e.g. 'dor', 'DORR') gives the cryptic 'non-numeric argument to mathematical function'", "madauni(AuditC, type='dor') and type='DORR' both give that error", "madauni.R:31 (switch(type, ...) with no match.arg)", "ran")
add("Low", "code", "mada", "madad", "`method` partially matched: method='w' silently selects Wilson although 'wald' and 'witting' also start with 'w'", "madad(AuditC, method='w') accepted, first sensitivity CI 0.7163-0.9083 (the Wilson interval)", "basics.R:208 (binomCIvector)", "ran")
add("Low", "code", "mada", "phm", "estimator is not validated: estimator='foo' is accepted and stored as the estimator slot", "phm(AuditC, estimator='foo') returns an object with estimator='foo'", "phm.R:6-7", "ran")
add("Low", "code", "mada", "plot.reitsma / plot.phm / rsSROC / mslSROC", "A point exactly at the minimum observed FPR is dropped by cut(fpr, bound, 'withinbound') (left-open interval)", "cut() on a value equal to the lower bound returns NA (test in new_mada_b.R, class h)", "reitsma.R:411; phm.R:245,250,253; rsSROC.R:71; mslSROC.R:72", "ran")
add("Low", "code", "diagmeta", "diagmeta", "Results depend on study/row order: shuffling the rows changes the optimal cutoff by about 0.002 (optimiser path through lmer)", "10 random row shufflings of Schneider2017; max change in optimal cutoff 0.00228", "diagmeta.R:410-426 (lmer fits)", "ran")
add("Low", "code", "diagmeta", "diagmeta", "A single study gives a low-level lme4 error ('grouping factors must have > 1 sampled level') instead of a message about the number of studies", "diagmeta with one study of Schneider2017", "diagmeta.R:410", "ran")

cvr0 <- read.csv(file.path(B, "coverage_results.csv")); g <- function(est, k, t) { r <- cvr0[cvr0$est == est & cvr0$k == k & cvr0$tau2 == t, ]; sprintf("%.3f", r$coverage) }
add("Medium", "methodology", "mada", "summary.reitsma", "Summary 95% Wald intervals for pooled logit-sensitivity/specificity use a normal quantile and under-cover when studies are few and heterogeneous",
    sprintf("2000 replicates per setting (MC SE 0.004-0.008); true values are the mean logits (1.5, 1.8); sens/spec coverage at tau2=0.25: k=5 %s/%s, k=10 %s/%s, k=20 %s/%s; tau2=1: k=5 %s/%s, k=10 %s/%s, k=20 %s/%s; tau2=0: %s-%s (over-covers at k=5). lme4::glmer Wald intervals behave alike (0.85-0.87 at k=5), so this is a property of the method, not of one implementation.",
            g("rs_se",5,.25), g("rs_sp",5,.25), g("rs_se",10,.25), g("rs_sp",10,.25), g("rs_se",20,.25), g("rs_sp",20,.25), g("rs_se",5,1), g("rs_sp",5,1), g("rs_se",10,1), g("rs_sp",10,1), g("rs_se",20,1), g("rs_sp",20,1), g("rs_se",20,0), g("rs_sp",5,0)),
    "reitsma.R:156 (zvalci <- qnorm(...))", "simulation")
add("Medium", "methodology", "mada", "madauni (DSL)", "Pooled log-DOR 95% CI under-covers under heterogeneity (z interval, DSL tau2)",
    sprintf("2000 replicates per setting; coverage of true log DOR 3.3: tau2=0.25: k=5 %s, k=10 %s, k=20 %s; tau2=1: k=5 %s, k=10 %s, k=20 %s", g("dor",5,.25), g("dor",10,.25), g("dor",20,.25), g("dor",5,1), g("dor",10,1), g("dor",20,1)),
    "madauni.R:113 (confint in summary.madauni)", "simulation")
cv <- file.path(B, "coverage_results.csv")
if (file.exists(cv)) { cvr <- read.csv(cv); cvr$flag <- (cvr$coverage + 2 * cvr$mc_se < 0.95 - 0.01) | (cvr$coverage - 2 * cvr$mc_se > 0.95 + 0.01)
  write.csv(cvr, file.path(B, "coverage_flagged.csv"), row.names = FALSE) }
out <- do.call(rbind, F); out <- cbind(No = seq_len(nrow(out)), out)
write.csv(out, file.path(B, "new_findings.csv"), row.names = FALSE); print(out[, c("No", "severity", "package", "function")])
