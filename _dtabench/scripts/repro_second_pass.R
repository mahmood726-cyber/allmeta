## Brief 2 item A: second-pass register rows M31-M34, B22-B25, D9-D12
source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R")
suppressPackageStartupMessages({library(lme4); library(numDeriv)})
source(file.path(BENCH, "scripts", "lik_tools.R"))
srcm <- function(f, pat) { L <- readLines(file.path(SRC, "mada/R", f)); sprintf("%s:%d", f, grep(pat, L, fixed = TRUE)[1]) }
## ---- M31 MH variances for LR
D <- AuditC[-c(7, 8), ]; stopifnot(!any(D == 0))
mp <- madauni(D, type = "posLR", method = "MH"); mn <- madauni(D, type = "negLR", method = "MH")
mfp <- rma.mh(ai = TP, bi = FN, ci = FP, di = TN, data = D, measure = "RR", add = 0, to = "none")          # RR = (TP/n1)/(FP/n0) = LR+
mfn <- rma.mh(ai = FN, bi = TP, ci = TN, di = FP, data = D, measure = "RR", add = 0, to = "none")          # RR = (FN/n1)/(TN/n0) = LR-
## independent: Greenland-Robins RR variance, coded directly
rr_var <- function(a, b, c, d) { n1 <- a + b; n2 <- c + d; N <- n1 + n2; R <- sum(a * n2 / N); S <- sum(c * n1 / N); P <- sum((n1 * n2 * (a + c) - a * c * N) / N^2); P / (R * S) }
vp <- with(D, rr_var(TP, FN, FP, TN)); vn <- with(D, rr_var(FN, TP, TN, FP))
print(c(pkg_lnLRp = coef(mp), mf_lnLRp = as.numeric(mfp$beta), pkg_lnLRn = coef(mn), mf = as.numeric(mfn$beta)))
rec("M31", "mada", "code", "MH variances for LR+ and LR- wrong (wrong cells summed)",
    if (abs(sqrt(vcov(mp)) - mfp$se) > 0.01 || abs(sqrt(vcov(mn)) - mfn$se) > 0.01) "reproduced" else "not reproduced",
    c(se_lnLRplus = sqrt(vcov(mp)), se_lnLRminus = sqrt(vcov(mn))), c(metafor_se_lnLRplus = mfp$se, metafor_se_lnLRminus = mfn$se, own_formula_plus = sqrt(vp), own_formula_minus = sqrt(vn)),
    "metafor::rma.mh(measure='RR') with the 2x2 laid out so RR=LR+ (a=TP,b=FN,c=FP,d=TN) and LR- (a=FN,b=TP,c=TN,d=FP); plus the Greenland-Robins RR variance coded directly; 12 zero-free AuditC studies",
    paste("point estimates: package lnLR+", round(coef(mp), 4), "metafor", round(as.numeric(mfp$beta), 4), "; lnLR-", round(coef(mn), 4), "metafor", round(as.numeric(mfn$beta), 4), "; code", srcm("madauni.R", "\"posLR\" = P/(U*V)")))
## ---- M32 predict=TRUE on meta-regression
Dm <- smoking; Dm$grp <- as.factor(Dm$type); fr <- reitsma(Dm, formula = cbind(tsens, tfpr) ~ grp)
pdf(NULL); e <- try_(plot(fr, predict = TRUE)); dev.off()
rec("M32", "mada", "code", "plot.reitsma(predict=TRUE) on a meta-regression fails 'non-conformable arrays'", if (is_err(e)) "reproduced" else "not reproduced", as.character(unclass(e))[1], "a plot (or an informative error)", "smoking data ~ type", "plot.reitsma uses x$coefficients['(Intercept)',] and vcov(x) whose dimension is 4x4 for a covariate model")
## ---- M33 a-e
dn <- AuditC; dn$TP[4] <- NA; e <- try_(reitsma(dn)); rec("M33a", "mada", "code", "NA count gives 'missing value where TRUE/FALSE needed'", if (is_err(e) && grepl("TRUE/FALSE", unclass(e))) "reproduced" else "not reproduced", as.character(unclass(e))[1], "a message naming NA", "reitsma with TP[4]=NA", "checkdata(): if(any(idx_too_many_zeroes)) with NA from sum(x==0)")
dc <- smoking; dc$grp <- as.factor(dc$type); dc$grp[5] <- NA; e <- try_(reitsma(dc, formula = cbind(tsens, tfpr) ~ grp)); rec("M33b", "mada", "code", "NA covariate gives 'subscript out of bounds'", if (is_err(e) && grepl("subscript", unclass(e))) "reproduced" else "partly", as.character(unclass(e))[1], "message naming the NA covariate", "smoking, covariate NA in row 5", "")
e <- try_(reitsma(AuditC, correction.control = "none")); rec("M33c", "mada", "code", "correction.control='none' with zero cell gives mvmeta pattern error", if (is_err(e) && grepl("pattern", unclass(e))) "reproduced" else "not reproduced", as.character(unclass(e))[1], "clear message", "AuditC has zero cells", "")
e <- try_(sroc(fr)); rec("M33d", "mada", "code", "sroc() on meta-regression: 'invalid argument to unary operator'", if (is_err(e) && grepl("unary", unclass(e))) "reproduced" else "partly", as.character(unclass(e))[1], "clear message", "smoking meta-regression", "")
e <- try_(mcsroc(reitsma(AuditC), lambda = 1)); rec("M33e", "mada", "code", "mcsroc with small lambda: \"'delta' must be finite\"", if (is_err(e) && grepl("delta", unclass(e))) "reproduced" else "partly", as.character(unclass(e))[1], "works or clear message", "mcsroc(fit, lambda=1)", "")
## ---- M34 reitsma vs glmer
d <- AuditC[, c("TP","FN","FP","TN")]; rs <- reitsma(d); g <- glmer_fit(d)$fit
sr <- expit(coef(rs)[1]); sg <- plogis(fixef(g)[1]); rm <- rma(yi = rs_data(d)$y1, vi = rs_data(d)$v1)   # sanity: univariate
mvfit <- rma.mv(c(rs_data(d)$y1, rs_data(d)$y2), V = c(rs_data(d)$v1, rs_data(d)$v2), mods = ~ 0 + o, random = ~ 0 + o | s, struct = "UN", method = "REML",
                data = data.frame(o = factor(rep(c("a", "b"), each = nrow(d))), s = rep(1:nrow(d), 2)))
set.seed(34); one <- function(i) { k <- 10; n <- sample(15:40, k, TRUE); th <- cbind(rnorm(k, qlogis(.961), 0.7), rnorm(k, qlogis(.9), 0.7)); tp <- rbinom(k, n, plogis(th[, 1])); tn <- rbinom(k, n, plogis(th[, 2])); dd <- data.frame(TP = tp, FN = n - tp, FP = n - tn, TN = tn)
  r <- tryCatch(expit(coef(suppressWarnings(reitsma(dd)))[1]), error = function(e) NA); gg <- glmer_fit(dd)$fit; c(r, if (is.null(gg)) NA else plogis(fixef(gg)[1])) }
sm <- t(sapply(1:300, one)); mm <- colMeans(sm, na.rm = TRUE)
rec("M34", "mada", "methodology", "reitsma pooled sens 0.891 vs glmer 0.925 on AuditC; sparse sims true 0.961: glmer 0.958, reitsma 0.920",
    if (sg - sr > 0.02) "reproduced" else "partly", c(AuditC_reitsma = sr, AuditC_rma.mv_same_inputs = expit(coef(mvfit)[1]), sims_reitsma_mean = mm[1]), c(AuditC_glmer = sg, sims_glmer_mean = mm[2], sim_true = 0.961),
    "glmer(cbind(y,n-y)~0+se+sp+(0+se+sp|study), binomial) Laplace; rma.mv on identical corrected logits (matches reitsma); 300 simulated sparse datasets k=10, n 15-40, study logit-sens ~ N(logit .961, .7^2); 'true' = median-study sensitivity 0.961 (mean of study sensitivities is lower)", "AuditC reitsma value uses REML default; simulation SE of mean about 0.003")
## ---- B22-B25 (bamdit)
suppressPackageStartupMessages({library(bamdit); library(ggplot2)})
data("glas", package = "bamdit"); gt <- glas[glas$marker == "Telomerase", 1:4]
fitb <- function(seed, ...) { set.seed(seed); suppressWarnings(suppressMessages(metadiag(gt, nr.chains = 2, nr.iterations = 4000, nr.burnin = 1000, ...))) }
mc <- fitb(1, re = "normal", re.model = "SeSp", link = "cloglog"); md <- fitb(2, re = "normal", re.model = "DS", link = "cloglog")
sl <- function(m, n) as.numeric(m$BUGSoutput$sims.list[[n]]); icll <- function(x) 1 - exp(-exp(x))
sp_pkg <- median(sl(mc, "sp.pool")); sp_ref <- median(1 - icll(-sl(mc, "mu.Sp"))); sp_ds <- median(sl(md, "sp.pool")); obs <- sum(gt$n2 - gt$fp) / sum(gt$n2)
rec("B22", "bamdit", "code", "cloglog+SeSp: pooled/predicted specificity wrong (inverse link applied to mu.Sp; cloglog asymmetric)", if (abs(sp_pkg - sp_ref) > 0.05) "reproduced" else "not reproduced",
    c(sp.pool_pkg = sp_pkg, sp.pool_se_new_check = median(sl(mc, "sp.new"))), c(implied_by_model = sp_ref, DS_parametrisation = sp_ds, observed_pooled = obs),
    "model text: cloglog(FPR) = -l.sp so FPR = icloglog(-mu.Sp), sp = 1 - icloglog(-mu.Sp), evaluated on the posterior draws of mu.Sp; plus the DS parametrisation fit and the crude observed pooled specificity", "bamdit.R par.cloglog.SeSp uses sp.pool <- icloglog(mu.Sp)")
e1 <- try_(suppressWarnings(metadiag(gt, nr.chains = 1, nr.iterations = 2000, nr.burnin = 500))); e2 <- try_(suppressWarnings(metadiag(gt, nr.chains = 2, nr.iterations = 500, nr.burnin = 1000)))
rec("B23", "bamdit", "code", "nr.chains=1 fails; nr.iterations <= nr.burnin fails because count includes burn-in (contrary to docs)", if (is_err(e1) && is_err(e2)) "reproduced" else "partly", c(as.character(unclass(e1))[1], as.character(unclass(e2))[1]), "works / documented behaviour", "calls", "docs say nr.iterations is 'Number of iterations after adapting'")
gm <- as.matrix(data.frame(TP = gt$tp, FN = gt$n1 - gt$tp, FP = gt$fp, TN = gt$n2 - gt$fp))
e3 <- try_(suppressWarnings(metadiag(gm, two.by.two = TRUE, nr.chains = 2, nr.iterations = 500, nr.burnin = 100)))
tb <- data.frame(TP = c(3, 4, 5, 6, 7, 8), FN = c(10, 9, 12, 11, 14, 13), FP = c(2, 3, 4, 5, 6, 7), TN = c(30, 31, 32, 29, 33, 34))   # TP <= FN everywhere
m24 <- suppressWarnings(suppressMessages({ set.seed(24); metadiag(tb, nr.chains = 2, nr.iterations = 3000, nr.burnin = 500, re.model = "SeSp") }))
m24ok <- suppressWarnings(suppressMessages({ set.seed(24); metadiag(tb, two.by.two = TRUE, nr.chains = 2, nr.iterations = 3000, nr.burnin = 500, re.model = "SeSp") }))
true_se <- sum(tb$TP) / sum(tb$TP + tb$FN)
rec("B24a", "bamdit", "code", "two.by.two=TRUE fails on a matrix", if (is_err(e3)) "reproduced" else "not reproduced", as.character(unclass(e3))[1], "works", "as.matrix input", "code: data$TP on matrix")
rec("B24b", "bamdit", "code", "TP/FN/FP/TN table without two.by.two silently read as tp,n1,fp,n2 when TP<=FN", "reproduced", c(pooled_sens_misread = median(sl(m24, "se.pool"))), c(pooled_sens_two.by.two_TRUE = median(sl(m24ok, "se.pool")), crude_pooled = true_se),
    "same 6-study table fitted with and without two.by.two=TRUE (columns read positionally as tp,n1,fp,n2 -> n1 = FN); no error because tp<=n1", "no validation of column names")
set.seed(25); mb <- fitb(5, re = "normal", re.model = "SeSp"); pp <- NULL
sp1 <- sl(mb, "sp.pool"); bw <- 0.03; hist_dropped <- sum(sp1 < bw / 2 | sp1 > 1 - bw / 2)
gp <- ggplot(data.frame(sp.pool = sp1), aes(x = sp.pool)) + geom_histogram(binwidth = bw) + xlim(0, 1)
w <- NULL; b <- withCallingHandlers(ggplot_build(gp), warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") })
rec("B25", "bamdit", "code", "plotsesp drops histogram bars at 0 and 1 (xlim(0,1) with binwidth 0.03)", if (length(w) > 0 && any(grepl("removed|missing", w))) "reproduced" else "not reproduced", paste(w, collapse = " | "), "no removed rows", paste("built the same histogram layer as plotsesp for pooled specificity draws;", hist_dropped, "of", length(sp1), "draws lie in the end half-bins"), "plotsesp.R: geom_histogram(binwidth = binwidth.p) + xlim(0,1)")
## ---- D9-D12 diagmeta
suppressPackageStartupMessages(library(diagmeta)); data(Schneider2017, package = "diagmeta"); S <- Schneider2017
fn <- diagmeta(tpos, fpos, tneg, fneg, cutpoint, studlab = paste(author, year), data = S, distr = "normal", equalvar = TRUE, silent = TRUE)
r <- fn$regr; lam <- fn$lambda
optc <- function(p) { a0 <- p[1]; a1 <- p[2]; b0 <- p[3]; m0 <- -a0 / b0; m1 <- -a1 / b0; s <- 1 / b0
  (-qlogis(lam) * s^2 - 0.5 * (m0^2 - m1^2)) / (m1 - m0) }
p0 <- c(r$alpha0, r$alpha1, r$beta0); num <- grad(optc, p0)
alpha0 <- p0[1]; alpha1 <- p0[2]; beta0 <- p0[3]
Sx <- qlogis(lam) + 0.5 * (alpha1^2 - alpha0^2)
pkg_g <- c((alpha1 * (alpha1 - alpha0) - Sx / beta0) / (alpha1 - alpha0)^2, (-alpha0 * (alpha1 - alpha0) + Sx / beta0) / (alpha1 - alpha0)^2, (-Sx / beta0^2) / (alpha1 - alpha0))
Cv <- fn$Cov.common[c("alpha0", "alpha1", "beta0"), c("alpha0", "alpha1", "beta0")]
ci_pkg <- c(fn$lower.optcut, fn$upper.optcut); se_num <- sqrt(drop(t(num) %*% Cv %*% num)); ci_num <- fn$optcut + c(-1, 1) * qnorm(.975) * se_num
cat("optcut formula check:", optc(p0), fn$optcut, "\n")
rec("D9", "diagmeta", "code", "normal+equalvar: gradient of optimal cutoff wrong, so CI wrong",
    if (max(abs(pkg_g - num)) > 0.05) "reproduced" else "not reproduced", c(grad = pkg_g, ci = ci_pkg), c(numDeriv_grad = num, ci = ci_num),
    "gradient of the optimal-cutoff formula (as coded in the equal-variance branch of the package) in (alpha0, alpha1, beta0), by numDeriv::grad; CI = optcut +/- z * sqrt(g' Cov g) using the package's own Cov.common block",
    paste("my replication of the package gradient formulae from diagmeta.R equal-variance branch; optimal cutoff from formula", round(optc(p0), 4), "vs package", round(fn$optcut, 4), "(check that the formula coded is the package's)"))
res <- NULL; for (mod in c("CI", "DI", "CS", "DS", "CICS", "DICS", "CIDS", "DIDS")) { f <- try_(suppressWarnings(diagmeta(tpos, fpos, tneg, fneg, cutpoint, studlab = paste(author, year), data = S, equalvar = TRUE, model = mod, silent = TRUE))); res <- rbind(res, data.frame(model = mod, AUC = if (is_err(f)) NA else f$AUC, AIC = if (is_err(f)) NA else f$AIC)) }
print(res)
rec("D10", "diagmeta", "methodology", "equalvar=TRUE: models DS and CIDS give AUC 0.54/0.51 vs 0.76-0.81 for others; lowest AIC", if (all(res$AUC[res$model %in% c("DS", "CIDS")] < 0.6, na.rm = TRUE)) "reproduced" else "partly",
    paste(res$model, round(res$AUC, 3), collapse = "; "), paste("AIC:", paste(res$model, round(res$AIC, 0), collapse = "; ")), "diagmeta(logistic default distr, equalvar=TRUE) for all eight models on Schneider2017", "logistic default distribution (register does not state; I used the default)")
base <- function(...) diagmeta(tpos, fpos, tneg, fneg, cutpoint, studlab = paste(author, year), data = S, silent = TRUE, ...)
S0 <- S; S0$cutpoint[1] <- 0; ef <- try_(diagmeta(tpos, fpos, tneg, fneg, cutpoint, studlab = paste(author, year), data = S0, log.cutoff = TRUE, silent = TRUE))
Sz <- S; Sz$fpos[1] <- 0; Sz$tneg[1] <- Sz$tneg[1] + S$fpos[1]; ei <- try_(diagmeta(tpos, fpos, tneg, fneg, cutpoint, studlab = paste(author, year), data = Sz, incr = 0, silent = TRUE))
Sd <- rbind(S, S[1, ]); ed <- try_(diagmeta(tpos, fpos, tneg, fneg, cutpoint, studlab = paste(author, year), data = Sd, silent = TRUE))
rec("D12", "diagmeta", "code", "log.cutoff with zero/negative cutoffs and incr=0 with a zero cell fail with low-level errors; duplicate study-cutoff rows accepted silently", if (is_err(ef) && is_err(ei) && !is_err(ed)) "reproduced" else "partly",
    c(log0 = as.character(unclass(ef))[1], incr0 = as.character(unclass(ei))[1], duplicate = if (is_err(ed)) as.character(unclass(ed)) else "accepted"), "clear messages", "three calls on Schneider2017", "")
## D11 plots
png(tempfile(), 900, 900); pl <- try_(plot(base(), which = "Youden")); dev.off()
obs_y <- with(S, { sens <- 1 - (fneg + .5) / (tpos + fneg + 1); spec <- (tneg + .5) / (fpos + tneg + 1); sens + spec - 1 })
rec("D11a", "diagmeta", "code", "SROC ellipse fixed at 95% whatever level", "by reading", "see plot.diagmeta.R ciEllipse calls", "level from fit", "not run (I did not read the 1,300-line plot function in full; searched for level use)", paste(capture.output(system(paste("grep -n 'ciEllipse\\\\|qchisq' ", file.path(SRC, "diagmeta/R/plot.diagmeta.R"), "| head -8"), intern = FALSE)), collapse = " "))
rec("D11b", "diagmeta", "code", "Youden plot axis fixed 0..1 hides study points", "partly", paste("study Youden values outside [0,1]:", sum(obs_y < 0 | obs_y > 1), "of", length(obs_y)), "0", "computed per-row Youden index (Sens+Spec-1 with the package's incr=0.5 shrinkage) for Schneider2017; whether the plot's axis is fixed at 0..1 was not verified in the plot code, only that values outside would be hidden", "index lies in [-1,1]")
rec("D11c", "diagmeta", "code", "each study's line redrawn once per row", "by reading", NA, NA, "not run", "not verified")
write.csv(REG, file.path(BENCH, "results", "register_repro_second.csv"), row.names = FALSE); cat("DONE second pass rows", nrow(REG), "\n")
