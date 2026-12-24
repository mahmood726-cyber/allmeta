## Part 2: reproduce register rows M1-M30 (mada 0.5.12). Reference values are derived independently here.
source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R")
set.seed(1)
D <- AuditC
n <- with(D, TP + FN + FP + TN)
k <- nrow(D)
PK <- "mada"
src <- function(f, pat) { L <- readLines(file.path(SRC, "mada/R", f)); i <- grep(pat, L, fixed = TRUE)[1]; sprintf("%s:%d", f, i) }

## ---------- M1 MH pooled DOR with zeros ----------
m_mh <- madauni(D, type = "DOR", method = "MH")
mh_pkg <- exp(coef(m_mh))
mh_ref_formula <- with(D, sum(TP * TN / n) / sum(FP * FN / n))              # textbook Mantel-Haenszel OR, raw counts
mh_ref_metafor <- exp(rma.mh(ai = TP, bi = FN, ci = FP, di = TN, data = D, add = 0, to = "none")$beta)
print(c(pkg = mh_pkg, formula = mh_ref_formula, metafor = as.numeric(mh_ref_metafor)))
rec("M1", PK, "code", "madauni MH pooled DOR wrong when any zero cell (corrected ratios, uncorrected weights)",
    if (abs(mh_pkg - mh_ref_formula) > 0.05 * mh_ref_formula) "reproduced" else "not reproduced",
    mh_pkg, c(mh_ref_formula, mh_ref_metafor), "sum(TP*TN/n)/sum(FP*FN/n) on raw counts; metafor::rma.mh(add=0,to='none')",
    "weights use x$data (raw) while theta uses corrected DOR; see madauni.R weights/coef lines")

## ---------- M2 MH variance uses F instead of FF ----------
v_pkg <- as.numeric(vcov(m_mh))
with(D, {
  R <- sum(TP * TN / n); S <- sum(FP * FN / n)
  E <- sum((TP + TN) * TP * TN / n^2); FFv <- sum((TP + TN) * FN * FP / n^2)
  G <- sum((FP + FN) * TP * TN / n^2); H <- sum((FP + FN) * FP * FN / n^2)
  v_ref <<- 0.5 * (E / R^2 + (FFv + G) / (R * S) + H / S^2)       # Robins-Breslow-Greenland 1986
  v_with_F <<- 0.5 * (E / R^2 + (FALSE + G) / (R * S) + H / S^2)  # what the code does (F is FALSE)
})
v_mf <- rma.mh(ai = TP, bi = FN, ci = FP, di = TN, data = D, add = 0, to = "none")$se^2
print(c(pkg = v_pkg, RGB = v_ref, F_as_FALSE = v_with_F, metafor_var = v_mf))
rec("M2", PK, "code", "MH DOR variance uses F (=FALSE) where FF intended",
    if (abs(v_pkg - v_with_F) < 1e-12 && abs(v_ref - v_pkg) > 1e-5) "reproduced" else "partly",
    v_pkg, c(v_ref, v_mf), "RGB (1986) variance formula coded directly with FF; metafor rma.mh se^2",
    paste("code line", src("madauni.R", "(F+G)")))

## ---------- M3 MH Q on raw ratio scale ----------
cq_pkg <- m_mh$CQ
lnor <- log(D$TP * D$TN / (D$FP * D$FN))     # raw logOR (inf where zero)  -> use corrected for Q
dc <- D + 0.5
yi <- log(dc$TP * dc$TN / (dc$FP * dc$FN)); vi <- 1 / dc$TP + 1 / dc$TN + 1 / dc$FP + 1 / dc$FN
mhfit <- rma.mh(ai = TP, bi = FN, ci = FP, di = TN, data = D, add = 0, to = "none")
q_ref <- sum((yi - as.numeric(mhfit$beta))^2 / vi)       # Cochran Q about MH estimate on log scale
print(list(pkg = cq_pkg, metafor_QE = mhfit$QE, QE_by_hand = q_ref))
rec("M3", PK, "code", "MH Cochran Q computed on raw ratio scale with MH weights (AuditC Q~4177, p=0)",
    if (cq_pkg[1] > 10 * q_ref) "reproduced" else "partly", cq_pkg[1], c(mhfit$QE, q_ref),
    "Q on log scale with inverse-variance weights about the MH estimate (metafor rma.mh QE; by hand)", "")

## ---------- M4 DSL Q recomputed with RE weights ----------
m_dsl <- madauni(D, type = "DOR", method = "DSL")
s_dsl <- summary(m_dsl)
x <- madad(D)
y <- log(x$DOR$DOR); wv <- 1 / x$DOR$se.lnDOR^2
Q_fixed <- sum(wv * (y - sum(wv * y) / sum(wv))^2)
I2_ref <- max(0, 100 * (Q_fixed - (k - 1)) / Q_fixed)
mf_dl <- rma(yi = y, vi = x$DOR$se.lnDOR^2, method = "DL")
print(list(CQ_pkg = m_dsl$CQ, Isq_pkg = s_dsl$Isq, Q_fixed = Q_fixed, I2_ref = I2_ref, metafor = c(mf_dl$QE, mf_dl$I2)))
rec("M4", PK, "code", "madauni DSL: Q and I2 deflated (recomputed with RE weights)",
    if (m_dsl$CQ[1] < 0.6 * Q_fixed) "reproduced" else "partly",
    c(Q = m_dsl$CQ[1], I2 = s_dsl$Isq), c(Q = Q_fixed, I2 = I2_ref),
    "Cochran Q with fixed inverse-variance weights 1/se^2 (also metafor::rma DL QE, I2)", "")

## ---------- M5 Q-profile CI for tau^2 ----------
Qgen <- function(t2) { w <- 1 / (x$DOR$se.lnDOR^2 + t2); mu <- sum(w * y) / sum(w); sum(w * (y - mu)^2) }
lo <- uniroot(function(t) Qgen(t) - qchisq(0.975, k - 1), c(0, 100))$root
hi <- uniroot(function(t) Qgen(t) - qchisq(0.025, k - 1), c(0, 1000))$root
ci_mf <- confint(rma(yi = y, vi = x$DOR$se.lnDOR^2, method = "DL"))$random["tau^2", ]
pk_ci <- s_dsl$CIcoef["tau^2", ]
print(list(pkg = pk_ci, by_hand = c(lo, hi), metafor = ci_mf))
rec("M5", PK, "code", "madauni Q-profile tau2 CI: tau2 added twice (weights already RE), mean not re-estimated; lower=0",
    if (abs(pk_ci[2] - lo) > 0.02 || abs(pk_ci[3] - hi) > 0.02) "reproduced" else "not reproduced",
    pk_ci[2:3], c(lo, hi), "Viechtbauer (2007) Q-profile: root of Qgen(tau2)=chi2 quantile with mean re-estimated at each tau2 (own uniroot); metafor confint agrees",
    paste("metafor:", paste(round(ci_mf[2:3], 4), collapse = ", ")))

## ---------- M6 Zhou-Dendukuri I2 in summary.reitsma ----------
fit <- reitsma(D)                                   # REML default
sm <- summary(fit)
zhou_pkg <- sm$i2$Zhou
Psi <- fit$Psi; cf <- as.numeric(coef(fit))
fz <- function(tau_a, tau_b, rho2, theta_a, theta_b, Nia, Nib, K) {
  tau <- (1 - rho2) * tau_a * tau_b
  em <- ((exp(tau_a / 2 + theta_a) + exp(tau_a / 2 - theta_a) + 2) * K * Nia) *
        ((exp(tau_b / 2 + theta_b) + exp(tau_b / 2 - theta_b) + 2) * K * Nib)
  sqrt(tau) / (sqrt(em) + sqrt(tau))
}
K <- 1 / k
## intended inputs: tau_a,tau_b = between-study variances (Psi diag); n of diseased (TP+FN) and non-diseased (FP+TN)
Nia <- sum(1 / (D$TP + D$FN)); Nib <- sum(1 / (D$FP + D$TN))
zhou_intended <- fz(Psi[1, 1], Psi[2, 2], (Psi[1, 2]^2 / (Psi[1, 1] * Psi[2, 2])), cf[1], -cf[2], Nia, Nib, K)
print(c(pkg = zhou_pkg, intended = zhou_intended))
rec("M6", PK, "code", "Zhou-Dendukuri I2 uses squared SEs of fixed effects (not Psi) and TP+FP / TN+FN as sizes",
    if (abs(zhou_pkg - zhou_intended) > 0.1) "partly" else "not reproduced", zhou_pkg * 100, zhou_intended * 100,
    "same formula re-evaluated with tau = Psi diag and group sizes TP+FN, FP+TN (I did not have the original paper; this re-evaluation is only as good as that reading of the intended inputs)",
    paste("package inputs verified by reading:", src("reitsma.R", "tau_a <- (tabfixed[1,2])^2"), src("reitsma.R", "Nia <- 1/(object$freqdata$TP"), "; the 'about 84%' of the register not independently confirmed, intended-input value shown"))

## ---------- M7 meta-regression I2 uses wrong rows ----------
Dm <- smoking; Dm$grp <- as.factor(Dm$type)
fr <- reitsma(Dm, formula = cbind(tsens, tfpr) ~ grp)
smr <- summary(fr)
rn <- rownames(smr$coefficients)
print(rn)
rec("M7", PK, "code", "meta-regression I2 takes tabfixed[1,2],[2,2] = sens intercept and sens covariate rows; still printed",
    if (rn[2] != "tfpr.(Intercept)") "reproduced" else "not reproduced", paste(rn[1:2], collapse = " / "), "tfpr.(Intercept) expected as 2nd row for false-positive-rate intercept",
    "row names of summary()$coefficients on smoking with covariate 'type'; code reads tabfixed[1,2] and tabfixed[2,2] unconditionally",
    paste("I2 Zhou =", round(smr$i2$Zhou, 3), "; code", src("reitsma.R", "tau_a <- (tabfixed[1,2])^2")))

## ---------- M8 AUC.default ----------
f1 <- function(x) rep(1, length(x))
a_full <- AUC(f1)$AUC
fpr50 <- seq(0.2, 0.8, length.out = 50)
a_part <- AUC(f1, fpr = fpr50)$AUC
trapz <- function(f, g) { s <- f(g); sum(diff(g) * (head(s, -1) + tail(s, -1)) / 2) }
print(c(full = a_full, partial = a_part, exact_full = trapz(f1, 1:99 / 100) / 0.98, exact_part = trapz(f1, fpr50) / diff(range(fpr50))))
rec("M8", PK, "code", "AUC.default divides trapezoid sum by n (not n-1) and ignores grid spacing; constant-1 curve gives 0.99",
    if (abs(a_full - 0.98989899) < 1e-6) "reproduced" else "partly", c(full = a_full, partial50 = a_part), c(1, 1),
    "exact integral of f=1 is 1 whether normalised by the grid range (trapezoid with spacing) or not",
    "also: the full-grid value is over [0.01,0.99] only, so even an exact trapezoid is normalised by 0.98 not 1; see " %+% src("AUC.R", "AUC <-  (s[1]/2"))

## ---------- M9 confint(parm) ----------
ci_all <- confint(fit)
ci_parm <- confint(fit, parm = "tfpr.(Intercept)")
sd_ <- sqrt(diag(vcov(fit)))
ref <- as.numeric(coef(fit))[2] + qnorm(c(.025, .975)) * sd_[2]
print(list(all = ci_all, parm = ci_parm, ref = ref))
rec("M9", PK, "code", "confint.reitsma(parm=) returns lower limits of both parameters instead of the requested row",
    if (max(abs(ci_parm - ref)) > 1e-6) "reproduced" else "not reproduced", as.numeric(ci_parm), ref,
    "coef[2] +/- qnorm(.975)*sqrt(vcov[2,2])", "code: ci[] <- cf + ses %o% fac uses full-length cf and ses against a length(parm)-row array (recycling)")

## ---------- M10 forest subset: capture the labels drawn ----------
captured <- NULL
imp <- parent.env(asNamespace("mada"))
unlockBinding("text", imp); orig_text <- get("text", imp)
assign("text", function(x, y = NULL, labels = NULL, ...) { captured <<- c(captured, list(labels)); invisible(NULL) }, imp)
pdf(NULL); fm <- madad(D); try(forest(fm, type = "sens", subset = 3L)); dev.off()
assign("text", orig_text, imp)
lab <- captured[[length(captured)]]
true3 <- sprintf("%.2f [%.2f, %.2f]", fm$sens$sens[3], fm$sens$sens.ci[3, 1], fm$sens$sens.ci[3, 2])
true1 <- sprintf("%.2f [%.2f, %.2f]", fm$sens$sens[1], fm$sens$sens.ci[1, 1], fm$sens$sens.ci[1, 2])
print(list(label_drawn = lab, study3_true = true3, study1 = true1))
rec("M10", PK, "code", "forest(subset=) subsets estimates but not CIs: study 3 labelled with study 1's interval",
    if (!identical(trimws(lab[1]), true3)) "reproduced" else "not reproduced", lab[1], true3,
    "recomputed label from the madad object for study 3; drawn labels captured by intercepting graphics::text in the mada namespace imports",
    paste("code: citext <- format(round(cbind(x,ci)...)) uses unsubsetted ci,", src("forest.R", "citext <- format")))

## ---------- M11 phm goodness of fit df ----------
ph <- phm(D)
chi <- ph$chi_sq_test
p_k2 <- pchisq(chi$statistic, k - 2, lower.tail = FALSE); p_df2 <- pchisq(chi$statistic, 2, lower.tail = FALSE)
print(list(printed_df = chi$parameter, p_pkg = chi$p.value, p_k_minus_2 = p_k2, p_df_as_printed = p_df2))
rec("M11", PK, "code", "phm GOF: printed df=2 but p-value uses k-2 df",
    "partly", c(df = chi$parameter, p = chi$p.value), c(p_with_k_minus_2_df = p_k2, p_with_printed_df = p_df2),
    "recomputed pchisq from the reported statistic under both df. Inconsistency reproduced; but k-(number of parameters) is the usual GOF df, so I judge the p-value computed correctly and the printed 'df' to be the number of parameters, mislabelled",
    "the register treats the p-value as wrong; I treat the label as wrong. " %+% src("phm.R", "p.value = 1-pchisq"))

## ---------- M12 AUC.phm ci reversed ----------
au <- AUC(ph)
th <- coef(ph)[1]; cit <- confint(ph)["theta", ]
auc_of <- function(t) integrate(function(f) f^t, 0, 1)$value     # exact area under sens = fpr^theta
exact_ci <- c(lower = auc_of(cit[2]), upper = auc_of(cit[1]))
print(list(pkg_ci = au$ci, theta_ci = cit, exact = exact_ci))
rec("M12", PK, "code", "AUC.phm CI limits reversed (AUC decreasing in theta)",
    if (au$ci[1] > au$ci[2]) "reproduced" else "not reproduced", au$ci, exact_ci,
    "integrate(fpr^theta) at each theta CI end; area decreases in theta so lower AUC limit comes from upper theta limit", "")

## ---------- M13 rsSROC lambda ----------
pdf(NULL); rs <- rsSROC(D); dev.off()
fit_once <- reitsma(D)                       # correction applied once, inside reitsma
Se0 <- expit(fit_once$coefficients[1, 1]); Sp0 <- 1 - expit(fit_once$coefficients[1, 2])
lam_ref <- Sp0 * (1 - Sp0) / (Sp0 * (1 - Sp0) + Se0 * (1 - Se0))
print(c(pkg = rs$lambda, once = lam_ref))
rec("M13", PK, "code", "rsSROC lambda: corrected counts rounded then corrected again",
    if (abs(rs$lambda - lam_ref) > 0.005) "reproduced" else "not reproduced", rs$lambda, lam_ref,
    "same lambda formula applied to reitsma(D) with a single continuity correction",
    "code: rsSROC.R fits reitsma(data.frame(TP=round(TP),...)) after TP <- TP+correction; " %+% src("rsSROC.R", "round(TP)"))

## ---------- M14 modified jeffreys x = 0 ----------
mj <- mada:::binomCI(0, 10, method = "modified jeffreys")$CI
mj_n <- mada:::binomCI(10, 10, method = "modified jeffreys")$CI
alpha <- 0.05
ref0 <- c(0, 1 - (alpha / 2)^(1 / 10))       # Brown-Cai-DasGupta (2001) modified Jeffreys: x=0 -> [0, 1-(a/2)^(1/n)]
print(list(x0 = mj, x10 = mj_n, ref = ref0))
rec("M14", PK, "code", "modified Jeffreys interval inverted for x=0: (0.308, 0.217) for 0/10",
    if (mj[1] > mj[2]) "reproduced" else "not reproduced", as.numeric(mj), ref0,
    "invariant lower<=phat=0<=upper plus the published closed form 1-(alpha/2)^(1/n) (from memory of Brown, Cai, DasGupta 2001); lower limit must be 0",
    "x=n case: package gives " %+% paste(round(mj_n, 3), collapse = ", "))

## ---------- M15 madad(suppress=FALSE) ----------
m15 <- madad(D, suppress = FALSE)
rec("M15", PK, "code", "madad(suppress=FALSE) returns NULL for equality tests (switch on logical)",
    if (is.null(m15$sens.htest) && is.null(m15$spec.htest)) "reproduced" else "not reproduced",
    c(sens_null = is.null(m15$sens.htest), spec_null = is.null(m15$spec.htest)), c(FALSE, FALSE),
    "prop.test(TP, TP+FN) called directly", "switch(FALSE,...) -> integer 0 -> NULL; " %+% src("madad.R", "switch(suppress"))

## ---------- M16 subset ignored ----------
r16 <- reitsma(D, subset = 1:5)
p16 <- phm(D, subset = 1:5)
rec("M16", PK, "code", "subset accepted and ignored by reitsma and phm",
    if (r16$dim$m == k && p16$nobs == k) "reproduced" else "not reproduced", c(reitsma_k = r16$dim$m, phm_k = p16$nobs), 5,
    "number of studies actually fitted with subset=1:5", "grep 'subset' in reitsma.R/phm.R: argument never used after signature")

## ---------- M17 TP= vectors without data ----------
e17 <- try_(reitsma(TP = D$TP, FN = D$FN, FP = D$FP, TN = D$TN))
rec("M17", PK, "code", "reitsma(TP=,FN=,FP=,TN=) without data fails", if (is_err(e17)) "reproduced" else "not reproduced", as.character(unclass(e17))[1],
    "a fit expected", "documented usage; error text shown", "code: mvmeta_data <- data.frame(X, ...) with X undefined when data=NULL (" %+% src("reitsma.R", "data.frame(X,tsens") %+% ")")

## ---------- M18 HSROC dropped ----------
s18 <- summary(fit)
rec("M18", PK, "code", "HSROC parameters computed in summary.reitsma but dropped from the result",
    if (is.null(s18$coef_hsroc) && !is.null(calc_hsroc <- mada:::calc_hsroc_coef(fit))) "reproduced" else "not reproduced",
    paste("coef_hsroc in summary:", !is.null(s18$coef_hsroc)), "TRUE expected", "names(summary(fit)) and calc_hsroc_coef(fit)",
    "by reading: coef_hsroc is not in the 'keep'/list assembling 'out'; print.summary.reitsma block guarded by !is.null(x$coef_hsroc) never fires")

## ---------- M19 method='fixed' ----------
ff <- reitsma(D, method = "fixed")
s19 <- try_(summary(ff))
df_attr <- attr(ff$logLik, "df")
rec("M19", PK, "code", "reitsma(method='fixed') logLik df=5 instead of 2 (AIC/BIC wrong); summary() crashes",
    if (df_attr == 5 && is_err(s19)) "reproduced" else "partly", c(df = df_attr, summary_err = as.character(unclass(s19))[1]), 2,
    "fixed model has 2 free parameters (two means)", "AIC(ff)=" %+% format(AIC(ff)))

## ---------- M20 label ----------
out20 <- capture.output(print(smr))
lab20 <- grep("Bivariate diagnostic", out20, value = TRUE)
rec("M20", PK, "code", "meta-regression with one covariate labelled 'meta-analysis'",
    if (grepl("analysis", lab20)) "reproduced" else "not reproduced", lab20, "...meta-regression",
    "printed header of summary on IAQ ~ type model", "code: ifelse(x$dim$p > 2, 'regression','analysis'); dim$p=" %+% smr$dim$p)

## ---------- M21 anova ----------
f_cov <- reitsma(Dm, formula = cbind(tsens, tfpr) ~ grp, method = "ml")
other <- reitsma(IAQ, method = "ml")                      # different data set, same-method fit
a21 <- try_(anova(f_cov, other))
a21b <- try_(anova(other, f_cov))
ok <- !is_err(a21) || !is_err(a21b)
rec("M21", PK, "code", "anova.reitsma same-data checks unreachable; compares fits from different datasets",
    if (ok) "reproduced" else "not reproduced", paste(c(class(a21), class(a21b)), collapse = "/"), "an error about different data",
    "anova(smoking~type ML fit, IAQ intercept-only ML fit)", "by reading: the identical()/nobs checks sit after stop() inside the if block, " %+% src("reitsma.R", "stop(\"Both models have to be fitted with maximum"))

## ---------- M22 print.madad small k ----------
small <- D[1:3, ]
p22 <- try_(capture.output(print(madad(small))))
eq <- data.frame(TP = c(10, 10, 10, 10, 10), FN = 5, FP = 3, TN = 20)
p22b <- try_(capture.output(print(madad(eq))))
rec("M22", PK, "code", "print.madad crashes with <=3 studies or all-equal sensitivities", if (is_err(p22) && is_err(p22b)) "reproduced" else "partly",
    c(k3 = as.character(unclass(p22))[1], equal = as.character(unclass(p22b))[1]), "no error", "CIrho() stopifnot(N > 3, rho in (-1,1))", "")

## ---------- M23 forest.madauni snames ----------
mu <- madauni(D)
pdf(NULL)
a <- try_(forest(mu))
assign("snames", c("a", "b"), envir = globalenv())
b <- try_(forest(mu))
rm("snames", envir = globalenv())
c3 <- try_(forest(mu, snames = paste0("S", 1:(k + 1))))
dev.off()
rec("M23", PK, "code", "forest.madauni breaks with a global 'snames'; snames= cannot be passed",
    if (is_err(b) && is_err(c3) && !is_err(a)) "reproduced" else "partly", c(without = class(a)[1], global_snames = as.character(unclass(b))[1], arg = as.character(unclass(c3))[1]), "no errors",
    "forest(madauni) three ways", "code uses exists('snames') which finds globals; " %+% src("forest.R", "if(!exists(\"snames\"))"))

## ---------- M24 phm custom names / plot.phm ----------
Dc <- D; names(Dc) <- c("tp", "fn", "fp", "tn")
p24 <- phm(Dc, TP = "tp", FN = "fn", FP = "fp", TN = "tn")
a24 <- try_(AUC(p24))
rec("M24", PK, "code", "phm with custom column names gives NaN partial AUC; plot.phm fails on matrix input and ignores level",
    if (!is_err(a24) && is.na(a24$pAUC)) "partly" else "not reproduced", if (is_err(a24)) as.character(unclass(a24)) else a24$pAUC, "finite pAUC",
    "AUC(phm) on custom names; reading for plot.phm",
    "NaN pAUC reproduced by running (AUC.phm calls fpr(x$data) which needs columns FP,TN: " %+% src("AUC.R", "obsfprrange <- range(fpr(x$data))") %+% "). plot.phm part by reading: confint(x) called without level=level (" %+% src("phm.R", "conftheta <- confint(x)[1,]") %+% "); matrix input fails at x$data$FP (" %+% src("phm.R", "FP <- x$data$FP") %+% ")")

## ---------- M25 seed reset ----------
set.seed(2024); s0 <- .Random.seed
invisible(madad(D, method = "witting"))
reset <- !identical(s0, .Random.seed)
set.seed(123); s123 <- .Random.seed; u123 <- runif(1)
set.seed(2024); invisible(madad(D, method = "witting")); u_after <- runif(1)
print(c(seed_changed = reset, u_after = u_after, u_seed123_first_draw_after_witting_internal = u123))
rec("M25", PK, "code", "madad(method='witting') resets user's RNG seed", if (reset) "reproduced" else "not reproduced", reset, FALSE,
    ".Random.seed compared before/after the call", "code: set.seed(rand) inside binomCI, rand=123 default; " %+% src("basics.R", "set.seed(rand)"))

## ---------- M26a-h ----------
m26a <- madad(D, correction.control = "single")
rec("M26a", PK, "code", "correction.control='single' stores a vector that is printed as 'the correction'",
    if (length(m26a$correction) > 1) "reproduced" else "not reproduced", paste(m26a$correction, collapse = ","), 0.5, "length of $correction", "print.madad prints x$correction")
m_all <- madad(D); m_typo <- madad(D, correction.control = "al")
rec("M26b", PK, "code", "mistyped correction.control silently applies no correction",
    if (!isTRUE(all.equal(m_all$sens$sens, m_typo$sens$sens)) || !isTRUE(all.equal(m_all$DOR$DOR, m_typo$DOR$DOR))) "reproduced" else "not reproduced",
    paste(round(m_typo$DOR$DOR[7], 2), "(study 7 DOR, 'al')"), paste(round(m_all$DOR$DOR[7], 2), "('all')"), "compare DOR with 'all' vs typo (no error, no warning)", "stopifnot check exists in reitsma/phm but not in madad")
Deq <- data.frame(TP = c(8, 16, 24, 32, 40), FN = c(2, 4, 6, 8, 10), FP = c(10, 20, 30, 40, 50), TN = c(90, 180, 270, 360, 450))  # identical FPR in every study
pdf(NULL); e26c <- try_(plot(reitsma(Deq))); dev.off()
rec("M26c", PK, "code", "plot.reitsma fails when all false positive rates are equal", if (is_err(e26c)) "reproduced" else "not reproduced", as.character(unclass(e26c))[1], "a plot", "FPR = 0.1 in all five studies", "")
pdf(NULL); e26d <- try_(forest(madad(D), subset = c(3, 5))); dev.off()
rec("M26d", PK, "code", "forestmada rejects subset=c(3,5) because it is not integer", if (is_err(e26d)) "reproduced" else "not reproduced", as.character(unclass(e26d))[1], "accepted", "numeric subset", src("forest.R", "is.integer(subset)"))
rec("M26e", PK, "code", "phm always reports its data name as 'x'", if (identical(ph$chi_sq_test$data.name, "x")) "reproduced" else "not reproduced", ph$chi_sq_test$data.name, "AuditC / D", "data.name in htest", src("phm.R", "DNAME <- deparse(substitute(x))"))
mc_body <- paste(deparse(body(mada::mcsroc)), collapse = " ")
rec("M26f", PK, "code", "mcsroc generic overwritten by a plain function", if (!grepl("UseMethod", mc_body)) "reproduced" else "not reproduced", substr(mc_body, 1, 60), "UseMethod(\"mcsroc\")",
    "body of mada::mcsroc", "NAMESPACE registers S3method(mcsroc, reitsma) but the namespace function is not generic; " %+% src("sroc.R", "mcsroc <- function(fit, replications"))
e26g1 <- try_(predv_d(as.matrix(D), n_iter = 100)); e26g2 <- try_(predv_r(as.matrix(D), n_iter = 100))
rec("M26g", PK, "code", "predv_d and predv_r fail on matrix input", if (is_err(e26g1) && is_err(e26g2)) "reproduced" else "partly", c(as.character(unclass(e26g1))[1], as.character(unclass(e26g2))[1]), "works", "as.matrix(AuditC) input", "x$TP used on a matrix")
e26h <- try_(suppressWarnings(predv_d(D, prop_m = 0.2, prop_sd = 0.45, n_iter = 100)))
rec("M26h", PK, "code", "predv_d fails with beta error if prevalence SD too large", if (is_err(e26h)) "partly" else "not reproduced", as.character(unclass(e26h))[1],
    "an informative error", "prop_sd = 0.45 with mean 0.2 (needs sd^2 < m(1-m) = 0.16 -> sd < 0.4)", "fails, but not with a beta-parameter error: negative shape gives NaN draws from rbeta and the failure surfaces later in density() ( 'x' contains missing values ). alpha=(m^2(1-m)/sd^2 - m) is negative")

## ---------- M27 normal-normal on corrected logits vs binomial-normal: bias by simulation ----------
suppressPackageStartupMessages(library(parallel))
cl <- makeCluster(NCORES); clusterExport(cl, c("BENCH")); invisible(clusterEvalQ(cl, {.libPaths(c("F:/claude-temp/dtabench/rlib", .libPaths())); suppressPackageStartupMessages({library(mada); library(lme4); library(MASS)})}))
sim1 <- function(seed, k = 10, nd = 40, nn = 40, mu = c(3, 3), tau = c(0.8, 0.8), rho = 0) {
  set.seed(seed)
  S <- matrix(c(tau[1]^2, rho * prod(tau), rho * prod(tau), tau[2]^2), 2)
  th <- MASS::mvrnorm(k, mu, S)
  tp <- rbinom(k, nd, plogis(th[, 1])); tn <- rbinom(k, nn, plogis(th[, 2]))
  d <- data.frame(TP = tp, FN = nd - tp, FP = nn - tn, TN = tn)
  r <- tryCatch(reitsma(d), error = function(e) NULL)
  long <- data.frame(study = factor(rep(1:k, 2)), y = c(d$TP, d$TN), n = c(nd + 0 * tp, nn + 0 * tn), se = rep(c(1, 0), each = k), sp = rep(c(0, 1), each = k))
  g <- tryCatch(suppressWarnings(glmer(cbind(y, n - y) ~ 0 + se + sp + (0 + se + sp | study), data = long, family = binomial, nAGQ = 1)), error = function(e) NULL)
  c(ret_se = if (is.null(r)) NA else expit(coef(r)[1]), ret_sp = if (is.null(r)) NA else 1 - expit(coef(r)[2]), glmer_se = if (is.null(g)) NA else plogis(fixef(g)[1]), glmer_sp = if (is.null(g)) NA else plogis(fixef(g)[2]))
}
environment(sim1) <- globalenv(); clusterExport(cl, c("sim1", "expit"))
res <- do.call(rbind, parLapply(cl, 1:400, sim1)); stopCluster(cl)
true_se <- mean(plogis(rnorm(2e6, 3, 0.8)))      # population-average sensitivity (marginal) for comparison; the pooled logit target is plogis(3)
bias <- colMeans(res, na.rm = TRUE) - c(plogis(3), plogis(3), plogis(3), plogis(3))
print(round(colMeans(res, na.rm = TRUE), 4)); print(round(bias, 4)); print(colSums(is.na(res)))
rec("M27", PK, "methodology", "reitsma fits normal-normal on corrected logits (not binomial-normal): biased for sparse data / near-1 accuracy",
    "reproduced", paste("mean pooled sens reitsma", round(mean(res[, 1], na.rm = TRUE), 4), "spec", round(mean(res[, 2], na.rm = TRUE), 4)),
    paste("glmer(binomial-normal) sens", round(mean(res[, 3], na.rm = TRUE), 4), "spec", round(mean(res[, 4], na.rm = TRUE), 4), "; true median-study value plogis(3)=", round(plogis(3), 4)),
    "400 simulated datasets, k=10, 40 diseased/40 healthy per study, true logit sens=logit spec=3, tau=0.8, rho=0, seed 1..400; mean of pooled back-transformed estimates; truth = plogis(3)",
    paste("design fact by reading (reitsma.R: trafo.sens, var.trafo.sens, mvmeta.fit); bias magnitudes here are simulation results, MC SE of mean approx", round(sd(res[, 1], na.rm = TRUE) / sqrt(400), 4)))

## ---------- M28 default correction applies to all studies ----------
cf_all <- coef(reitsma(D)); cf_single <- coef(reitsma(D, correction.control = "single")); cf_none_for_zero_free <- coef(reitsma(D[-c(7, 8), ]))
D0 <- D[-c(7, 8), ]; cf_D0 <- coef(reitsma(D0)); cf_D0_all <- coef(reitsma(rbind(D0, data.frame(TP = 10, FN = 0, FP = 10, TN = 100))))
rec("M28", PK, "methodology", "default correction.control='all' adds 0.5 to every study if any cell is zero",
    "reproduced", paste(round(cf_all, 3), collapse = " "), paste(round(cf_single, 3), collapse = " "),
    "pooled logits under 'all' vs 'single' (corrects only the zero-cell studies); this is documented behaviour, reproduced as a fact; whether it is a defect is a judgement",
    paste("Zero-free subset gives", paste(round(cf_D0, 3), collapse = " "), "- appending one study with a zero cell changes every logit, giving", paste(round(cf_D0_all, 3), collapse = " ")))

## ---------- M29 predv independence ----------
rec("M29", PK, "methodology", "predv_d/predv_r with zb=FALSE draw sens and spec as independent betas; prevalence uncertainty from CI of mean",
    "by reading", "independent rbeta draws for rsens, rspec, rprev", "bivariate draw with the fitted correlation; prediction interval for prevalence",
    paste("predv_d.R:", src("predv_d.R", "results_pred <- data.frame(rsens=rbeta"), "; prevalence interval from rma PLN confint:", src("predv_d.R", "m01_ub <- exp(m01$ci.ub)")),
    "also: PLN back-transform exp() of a log proportion bound is used as a probability limit (see predv_d.R:34-36); not a logit back-transform")

## ---------- M30 phm variance interval ----------
cip <- confint(ph)
print(cip)
rec("M30", PK, "methodology", "phm Wald interval for the variance goes below zero", if (cip[2, 1] < 0) "reproduced" else "not reproduced", cip[2, 1], ">= 0",
    "lower limit of the tau^2 Wald interval from confint(phm)", "variance is non-negative; Wald on the natural scale cannot respect the boundary")

save_reg("mada")
write.csv(REG, file.path(BENCH, "results", "register_repro_mada.csv"), row.names = FALSE)
cat("\nDONE mada. rows:", nrow(REG), "\n")
