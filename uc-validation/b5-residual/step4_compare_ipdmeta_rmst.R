suppressPackageStartupMessages({ library(jsonlite); library(metafor); library(survival) })
args <- commandArgs(FALSE); here <- dirname(sub("--file=", "", args[grep("--file=", args)])); out <- file.path(here, "out")
source(file.path(here, "common.R"))
R <- fromJSON(file.path(out, "r_survival.json"), simplifyVector = FALSE)
D <- fromJSON(file.path(out, "page_ipdmeta_direct.json"), simplifyVector = FALSE)
S <- fromJSON(file.path(out, "page_ipdmeta_stratified_rmst.json"), simplifyVector = FALSE)
M <- fromJSON(file.path(out, "page_rmst_ma.json"), simplifyVector = FALSE)
B <- fromJSON(file.path(out, "page_ipdmeta_bundle.json"), simplifyVector = FALSE)
for (id in names(D)) {
  r <- R$studies[[paste0("pageIPD_", id)]]; p <- D[[id]]
  pt <- "IPD-Meta-Pro"
  add_claim(pt, paste(id, "RMST arm1 (compareRMST)"), p$rmst$group1_rmst$rmst, r$rmst_arm1, 1e-9, "survRM2 rmst2")
  add_claim(pt, paste(id, "RMST arm0"), p$rmst$group2_rmst$rmst, r$rmst_arm0, 1e-9, "survRM2 rmst2")
  add_claim(pt, paste(id, "RMST difference"), p$rmst$difference, r$rmst_diff, 1e-9, "survRM2 rmst2")
  add_claim(pt, paste(id, "RMST difference SE"), p$rmst$se, r$rmst_diff_se, 1e-6, "survRM2 rmst2")
  add_claim(pt, paste(id, "Cox log HR (coxPH)"), p$cox$beta[[1]], r$cox_beta, 1e-6, "survival coxph, Efron")
  add_claim(pt, paste(id, "Cox SE"), p$cox$se[[1]], r$cox_se, 1e-6, "survival coxph, Efron")
  add_claim(pt, paste(id, "Cox Wald p"), p$cox$pvals[[1]], r$cox_wald_p, 1e-6, "survival coxph, Efron")
  add_claim(pt, paste(id, "log-rank chi-square"), p$logrank$chiSq, r$logrank_chisq, 1e-6, "survival survdiff")
  add_claim(pt, paste(id, "log-rank p"), p$logrank$p, r$logrank_p, 1e-6, "survival survdiff")
  add_claim(pt, paste(id, "Gehan-Wilcoxon p"), p$wilcoxon$p, r$gehan_p, 1e-6, "independent R implementation, not a package", "weight = number at risk")
}
pt <- "IPD-Meta-Pro"
rr <- R$pooled$REML
add_claim(pt, "stratified RMST: tau", S$tau, R$tau, 1e-12, "min of arm-wise last times (own R)")
add_claim(pt, "stratified RMST: pooled difference (REML)", S$difference, rr$mu, 1e-6, "metafor rma REML")
add_claim(pt, "stratified RMST: SE", S$se, rr$se, 1e-6, "metafor rma REML")
add_claim(pt, "stratified RMST: CI lower", S$ci_lower, rr$ci_lb, 1e-6, "metafor rma REML, z-interval")
add_claim(pt, "stratified RMST: CI upper", S$ci_upper, rr$ci_ub, 1e-6, "metafor rma REML, z-interval")
add_claim(pt, "stratified RMST: p", S$pValue, rr$p, 1e-6, "metafor rma REML")
# rmst-ma page on rows built by R (survRM2)
for (m in c("REML", "DL", "PM", "FE")) {
  pg <- M$pooledByPage_rowsR[[m]]$res; r <- R$pooled[[m]]; pt <- "rmst-ma"
  add_claim(pt, paste(m, "pooled RMST difference"), pg$mu, r$mu, 1e-6, if (m == "PM") "metafor rma, default PM convergence threshold 1e-5" else if (m == "PM_tight") "metafor rma, PM threshold 1e-12" else "metafor rma")
  add_claim(pt, paste(m, "SE"), pg$se, r$se, 1e-6, if (m == "PM") "metafor rma, default PM convergence threshold 1e-5" else if (m == "PM_tight") "metafor rma, PM threshold 1e-12" else "metafor rma")
  add_claim(pt, paste(m, "CI lower"), pg$ciLo, r$ci_lb, 1e-6, if (m == "PM") "metafor rma, default PM convergence threshold 1e-5" else if (m == "PM_tight") "metafor rma, PM threshold 1e-12" else "metafor rma")
  add_claim(pt, paste(m, "CI upper"), pg$ciHi, r$ci_ub, 1e-6, if (m == "PM") "metafor rma, default PM convergence threshold 1e-5" else if (m == "PM_tight") "metafor rma, PM threshold 1e-12" else "metafor rma")
  add_claim(pt, paste(m, "tau2"), pg$tau2, r$tau2, 1e-6, if (m == "PM") "metafor rma, default PM convergence threshold 1e-5" else if (m == "PM_tight") "metafor rma, PM threshold 1e-12" else "metafor rma")
  add_claim(pt, paste(m, "I2 (%)"), pg$I2, r$I2, 1e-4, if (m == "PM") "metafor rma, default PM convergence threshold 1e-5" else if (m == "PM_tight") "metafor rma, PM threshold 1e-12" else "metafor rma")
  if (m != "FE") {  # PI with t_{k-1}: computed from metafor's mu, tau2, se (predict() needs test='knha' for t; compute directly)
    k <- 2; tq <- qt(.975, k - 1); h <- tq * sqrt(r$tau2 + r$se^2)
    add_claim(pt, paste(m, "95% PI lower (t_{k-1})"), pg$piLo, r$mu - h, 1e-6, "metafor mu,tau2,se + qt(.975,k-1)")
    add_claim(pt, paste(m, "95% PI upper (t_{k-1})"), pg$piHi, r$mu + h, 1e-6, "metafor mu,tau2,se + qt(.975,k-1)")
  }
}
# landmark Cox HRs of the survival bundle: rule read from landmarkAnalysis() -- at risk = time >= landmark, clock reset, event kept only if time <= landmark + horizon; Efron Cox
ipd <- read.csv(file.path(out, "page_reconstructed_ipd.csv"))
for (st in B$studies) { x <- ipd[ipd$study == st$study, ]
  for (lm in B$landmarks) { a <- x[x$time >= lm, ]
    d <- data.frame(time = pmax(a$time - lm, 1e-6), status = as.integer(a$status == 1 & a$time <= lm + B$horizon), arm = a$arm)
    fit <- coxph(Surv(time, status) ~ arm, data = d, ties = "efron"); pg <- st[[paste0("landmark_", format(lm))]]
    if (is.null(pg)) next
    add_claim("IPD-Meta-Pro", paste(st$study, "landmark", lm, "log HR"), log(pg$hr), unname(coef(fit)), 1e-6, "survival coxph, Efron")
    add_claim("IPD-Meta-Pro", paste(st$study, "landmark", lm, "SE"), pg$se, unname(sqrt(fit$var[1, 1])), 1e-6, "survival coxph, Efron") } }
# PM with k = 2 has a closed form: Q(tau2) = (y1-y2)^2/(v1+v2+2 tau2) = k-1 = 1  =>  tau2 = ((y1-y2)^2 - v1 - v2)/2  (independent R, not a package)
y <- sapply(R$rows, function(z) z$diff); v <- sapply(R$rows, function(z) z$se)^2
add_claim("rmst-ma", "PM tau2 vs closed form for k = 2", M$pooledByPage_rowsR$PM$res$tau2, ((y[1] - y[2])^2 - v[1] - v[2]) / 2, 1e-12, "independent R implementation, not a package", "metafor PM stops at its root-finding tolerance (tau2 5.6e-7 low)")
# full chain: rows from the IPD-Meta-Pro page -> rmst-ma page, vs rows from R -> metafor
for (m in c("REML", "DL")) add_claim("chain", paste("IPD-Meta-Pro rows -> rmst-ma,", m, "pooled"), M$pooledByPage_rowsIPDMetaPro[[m]]$res$mu, R$pooled[[m]]$mu, 1e-6, "metafor rma on survRM2 rows")
d <- write_claims(file.path(out, "claims_ipdmeta_rmst.csv"))
cat("\nIPD-Meta-Pro buildValidatedSurvivalFeatureBundle study fields: ", paste(names(B$studies[[1]]), collapse = ", "), "\n")
cat("rmst_diff present in bundle: ", !is.null(B$studies[[1]]$rmst_diff), "\n")
