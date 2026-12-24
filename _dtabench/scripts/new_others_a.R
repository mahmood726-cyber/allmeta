## Part 3: bamdit, diagmeta, CopulaREMADA, meta4diag, HSROC small batteries
source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R")
suppressPackageStartupMessages({library(bamdit); library(diagmeta); library(CopulaREMADA)})
swap <- function(d) data.frame(TP = d$TN, FN = d$FP, FP = d$FN, TN = d$TP)
d <- AuditC[, c("TP","FN","FP","TN")]
## ---------------- bamdit ----------------
PK <- "bamdit"; V <- as.character(packageVersion("bamdit"))
fitb <- function(dd, seed = 1, ...) { set.seed(seed); suppressWarnings(suppressMessages(metadiag(dd, two.by.two = TRUE, re = "normal", re.model = "SeSp", nr.chains = 2, nr.iterations = 4000, nr.burnin = 1000, ...))) }
sims <- function(m, nm) as.numeric(m$BUGSoutput$sims.list[[nm]])
m0 <- fitb(d); ms <- fitb(swap(d), 2); mshuf <- fitb(shuffle_rows(d), 3)
ps <- function(m, nm) c(mean = mean(sims(m, nm)), sd = sd(sims(m, nm)))
for (pair in list(c("mu.Se", "mu.Sp"), c("mu.Sp", "mu.Se"), c("sigma.Se", "sigma.Sp"), c("sigma.Sp", "sigma.Se"))) {
  a <- ps(m0, pair[1]); b <- ps(ms, pair[2])
  chk("d_swap", PK, "metadiag", paste("swap roles: posterior of", pair[1], "vs", pair[2], "of swapped data (difference in posterior SD units)"), abs(a["mean"] - b["mean"]) / a["sd"] > 0.25, c(orig = a, swapped = b, z = abs(a["mean"] - b["mean"]) / a["sd"]), "metadiag.R priors: mean.mu.D/mean.mu.S, sigma.D.upper/sigma.S.upper map to Se/Sp asymmetrically only through arguments", severity = "Medium")
}
chk("d_swap", PK, "metadiag", "swap roles: rho flips sign? posterior mean rho", abs(mean(sims(m0, "rho")) - mean(sims(ms, "rho"))) / sd(sims(m0, "rho")) > 0.25, c(orig = mean(sims(m0, "rho")), swapped = mean(sims(ms, "rho"))), "", severity = "Low")
chk("a_order", PK, "metadiag", "shuffle studies: mu.Se posterior mean within 0.25 SD", abs(mean(sims(m0, "mu.Se")) - mean(sims(mshuf, "mu.Se"))) / sd(sims(m0, "mu.Se")) > 0.25, c(orig = ps(m0, "mu.Se"), shuf = ps(mshuf, "mu.Se")), "", severity = "Medium")
dn <- d; dn$TP[4] <- NA
r <- try_(fitb(dn)); chk("e_NA", PK, "metadiag", "NA in one count: error message mentions NA?", !is_err(r) || !grepl("NA|missing|inconsisten", unclass(r), ignore.case = TRUE), if (is_err(r)) unclass(r) else "fit returned", "metadiag.R: `if(missing(data)) stop(\"NAs are not alow in this function\")` tests argument absence, not NAs", severity = "Low")
for (kk in 2:3) { r <- try_(fitb(d[1:kk, ])); chk("f_smallk", PK, "metadiag", paste("k =", kk), is_err(r), if (is_err(r)) unclass(r) else paste("fit ok; mu.Se mean", round(mean(sims(r, "mu.Se")), 2)), "", severity = "Low") }
d1 <- d; d1$FN[] <- 0; r <- try_(fitb(d1)); chk("c_exact", PK, "metadiag", "sens = 1 in every study", is_err(r), if (is_err(r)) unclass(r) else paste("se.pool mean", round(mean(sims(r, "se.pool")), 4)), "", severity = "Low")
## ---------------- diagmeta ----------------
PK <- "diagmeta"; V <- as.character(packageVersion("diagmeta"))
data(Schneider2017, package = "diagmeta"); S <- Schneider2017
fd <- function(dd) diagmeta(tpos, fpos, tneg, fneg, cutpoint, studlab = paste(author, year), data = dd, silent = TRUE)
f0 <- fd(S); mx <- 0
set.seed(4); for (i in 1:10) { f1 <- fd(S[sample(nrow(S)), ]); mx <- max(mx, abs(f1$optcut - f0$optcut), abs(f1$AUC - f0$AUC)) }
chk("a_order", PK, "diagmeta", "shuffle rows (10x): optcut, AUC", mx > 1e-6, mx, "", severity = "High")
for (ns in 1:3) { ids <- unique(S$study_id)[1:ns]; r <- try_(suppressWarnings(fd(S[S$study_id %in% ids, ]))); chk("f_smallk", PK, "diagmeta", paste("number of studies =", ns), is_err(r), if (is_err(r)) unclass(r) else paste("optcut", round(r$optcut, 2)), "", severity = "Low") }
S2 <- S; S2$cutpoint <- -S2$cutpoint; r <- try_(fd(S2)); chk("c_exact", PK, "diagmeta", "reversed biomarker direction gives informative error", !is_err(r), if (is_err(r)) unclass(r) else "fit returned", "", severity = "Low")
## ---------------- CopulaREMADA ----------------
PK <- "CopulaREMADA"; V <- as.character(packageVersion("CopulaREMADA"))
nq <- 15; gl <- gauss.quad.prob(nq, "uniform"); mgrid <- meshgrid(gl$n, gl$n)
fc <- function(dd) suppressWarnings(CopulaREMADA.norm(dd$TP, dd$FN, dd$FP, dd$TN, gl, mgrid, qcondcln270, tau2par.cln270))
c0 <- try_(fc(d)); cat("class", class(c0), "\n"); if (!is_err(c0)) str(c0, max.level = 1)
save(list = c("c0"), file = file.path(BENCH, "results", "cr_probe.RData"))
save_bat("others_a"); cat("DONE part A\n")
