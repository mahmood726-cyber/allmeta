## Part 4: reference values for allmeta (6 mada datasets + 30 seeded simulated datasets) -> results/refs_for_allmeta.json
## Everything below is computed here from first principles or from the named package; no value is copied from any register.
source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R")
suppressPackageStartupMessages({library(parallel); library(lme4); library(jsonlite)})
source(file.path(BENCH, "scripts", "lik_tools.R"))
## ---------------- simulated datasets: set.seed(20261224) ----------------
set.seed(20261224)
mk_sim <- function(i) {
  k <- sample(4:25, 1)
  n1 <- sample(20:200, k, TRUE); n0 <- sample(30:400, k, TRUE)
  mu <- c(qlogis(runif(1, .7, .95)), qlogis(runif(1, .05, .25))); s <- runif(2, .3, 1.0); rho <- runif(1, -.6, .3)
  Sg <- matrix(c(s[1]^2, rho * s[1] * s[2], rho * s[1] * s[2], s[2]^2), 2)
  th <- mu + t(chol(Sg)) %*% matrix(rnorm(2 * k), 2)           # 2 x k
  TP <- rbinom(k, n1, plogis(th[1, ])); FP <- rbinom(k, n0, plogis(th[2, ]))
  d <- data.frame(TP = TP, FN = n1 - TP, FP = FP, TN = n0 - FP)
  scen <- "plain"
  if (i <= 6) {                       # zero cells: one or two cells forced to 0, mass moved to the other cell of the pair
    scen <- "zero_cells"
    for (z in seq_len(1 + (i %% 2))) { j <- sample(k, 1); cell <- sample(c("TP", "FN", "FP", "TN"), 1)
      if (cell %in% c("TP", "FN")) { d$TP[j] <- if (cell == "TP") 0 else n1[j]; d$FN[j] <- n1[j] - d$TP[j] } else { d$FP[j] <- if (cell == "FP") 0 else n0[j]; d$TN[j] <- n0[j] - d$FP[j] } }
  } else if (i <= 10) {               # one study with sensitivity or specificity exactly 1
    j <- sample(k, 1)
    if (i %in% c(7, 8)) { scen <- "sens_equals_1"; d$TP[j] <- n1[j]; d$FN[j] <- 0 } else { scen <- "spec_equals_1"; d$FP[j] <- 0; d$TN[j] <- n0[j] }
  }
  attr(d, "scenario") <- scen; d
}
sims <- lapply(1:30, mk_sim); names(sims) <- sprintf("sim%02d", 1:30)
sets <- c(lapply(MADA_DATA, function(d) { x <- d[, c("TP", "FN", "FP", "TN")]; attr(x, "scenario") <- "mada_dataset"; x }), sims)
## ---------------- per-dataset work ----------------
work <- function(nm) {
  .libPaths(c("F:/claude-temp/dtabench/rlib", .libPaths())); suppressPackageStartupMessages({library(mada); library(lme4); library(metafor)})
  source("F:/claude-temp/dtabench/repo/_dtabench/scripts/lik_tools.R")
  d <- sets[[nm]]; scen <- attr(d, "scenario"); d <- as.data.frame(d[, c("TP", "FN", "FP", "TN")]); k <- nrow(d)
  n1 <- d$TP + d$FN; n0 <- d$FP + d$TN
  out <- list(name = nm, scenario = scen, k = k, TP = d$TP, FN = d$FN, FP = d$FP, TN = d$TN, has_zero_cell = any(d == 0))
  E <- function(expr) tryCatch(expr, error = function(e) list(error = conditionMessage(e)))
  rg_area <- function(m1, m2, P) {                                   # mada's Rutter-Gatsonis SROC (sroc.reitsma): logit Se = Lambda*exp(-beta/2) + exp(-beta)*logit(FPR); Lambda, beta from the fit (Harbord et al.), alpha = 1
    sd <- sqrt(diag(P)); b <- log(sd[2] / sd[1]); L <- m1 * exp(b / 2) - m2 * exp(-b / 2)
    function(u) plogis(L * exp(-b / 2) + exp(-b) * qlogis(u)) }
  ## observed FPR range (mada's own corrected values from madad, default correction)
  md <- suppressWarnings(madad(d)); fprs <- md$fpr$fpr; lo <- min(fprs); hi <- max(fprs)
  out$observed_fpr_range <- c(lo, hi)
  D <- rs_data(d)
  one <- function(meth) E({
    f <- suppressWarnings(reitsma(d, method = tolower(meth))); P <- f$Psi; cf <- coef(f); V <- vcov(f)
    s <- suppressWarnings(summary(f)); a <- suppressWarnings(AUC(f))
    f_rg <- rg_area(cf[1], cf[2], P)
    ex01 <- integrate(Vectorize(f_rg), 1e-12, 1 - 1e-12, rel.tol = 1e-10, subdivisions = 2000)$value
    exlo <- integrate(Vectorize(f_rg), lo, hi, rel.tol = 1e-10, subdivisions = 2000)$value
    chk <- tryCatch({ g <- seq(max(lo, .02), min(hi, .98), length.out = 7); max(abs(sroc(f, fpr = g)[, 2] - f_rg(g))) }, error = function(e) NA_real_)
    sdv <- sqrt(diag(P)); rho <- P[1, 2] / prod(sdv)
    beta <- log(sdv[2] / sdv[1]); s2th <- sdv[1] * sdv[2] * (1 + rho) / 2; s2al <- 2 * sdv[1] * sdv[2] * (1 - rho)
    Theta <- (cf[1] * exp(beta / 2) + cf[2] * exp(-beta / 2)) / 2; Lambda <- cf[1] * exp(beta / 2) - cf[2] * exp(-beta / 2)
    ## direct maximisation, best of 20 starts, validated: package logLik = direct + constant offset
    dr <- reit_direct(D, reml = (meth == "REML" || meth == "reml"), nstart = 20, seed = 7)
    th_pkg <- c(log(sdv), atanh(rho)); my_at_pkg <- -reit_nll(th_pkg, D, reml = (meth %in% c("REML", "reml")))
    ## summary point + LR
    se1 <- plogis(cf[1]); fpr <- plogis(cf[2]); sp <- 1 - fpr
    lrp <- se1 / fpr; lrn <- (1 - se1) / sp
    vp <- (1 - se1)^2 * V[1, 1] + (1 - fpr)^2 * V[2, 2] - 2 * (1 - se1) * (1 - fpr) * V[1, 2]
    vn <- se1^2 * V[1, 1] + fpr^2 * V[2, 2] - 2 * se1 * fpr * V[1, 2]
    post <- function(pre, lr) { o <- pre / (1 - pre) * lr; o / (1 + o) }
    ci <- function(est, v) exp(log(est) + c(-1, 1) * qnorm(.975) * sqrt(v))
    wald <- function(m, v) plogis(m + c(-1, 1) * qnorm(.975) * sqrt(v))
    list(method = meth, coefficients = as.list(cf), vcov = unname(as.matrix(V)), Psi = unname(P), logLik = as.numeric(logLik(f)),
         summary_pooled = list(sens = se1, sens_ci_wald = wald(cf[1], V[1, 1]), fpr = fpr, fpr_ci_wald = wald(cf[2], V[2, 2]), spec = sp, spec_ci_wald = rev(1 - wald(cf[2], V[2, 2]))),
         summary_printed_coefficients = tryCatch(unname(as.matrix(s$coefficients)), error = function(e) NULL),
         mada_AUC_printed = list(AUC = as.numeric(a$AUC), pAUC = as.numeric(a$pAUC)),
         exact_area = list(auc_0_1 = ex01, area_over_observed_fpr_range = exlo, normalised_over_observed_fpr_range = exlo / (hi - lo), sroc_function_check_max_abs_diff = chk),
         hsroc_from_reitsma = list(Theta = unname(Theta), Lambda = unname(Lambda), beta = unname(beta), sigma2theta = unname(s2th), sigma2alpha = unname(s2al)),
         direct = list(logLik_my_scale = dr$ll, offset_pkg_minus_mine = as.numeric(logLik(f)) - my_at_pkg, logLik_on_package_scale = dr$ll + (as.numeric(logLik(f)) - my_at_pkg), my_logLik_at_package_params = my_at_pkg,
                       gap_direct_minus_package = dr$ll - my_at_pkg, mu = dr$mu, sd = dr$s, rho = dr$rho, converged_flag_package = f$converged),
         LR = list(pooled_sens = se1, pooled_spec = sp, LRplus = lrp, LRplus_ci_delta = ci(lrp, vp), LRminus = lrn, LRminus_ci_delta = ci(lrn, vn),
                   post_test_prob = lapply(c(`0.1` = .1, `0.3` = .3, `0.5` = .5), function(p) list(positive = post(p, lrp), negative = post(p, lrn))),
                   note = "delta method on logit scale of (mu_sens, mu_fpr) with vcov of the fit; LR+ = sens/fpr, LR- = (1-sens)/spec"))
  })
  out$reitsma_ML <- one("ML"); out$reitsma_REML <- one("REML")
  ## glmer bivariate binomial-normal
  out$glmer <- E({
    g <- glmer_fit(d)
    if (is.null(g$fit)) list(error = "glmer failed", messages = g$msgs) else {
      gf <- g$fit; vc <- VarCorr(gf)$study; pr <- glmer_par(gf); ld <- tryCatch(laplace_direct(d, 20, 7), error = function(e) list(ll = NA_real_, par = rep(NA_real_, 5)))
      list(fixef = as.list(fixef(gf)), vcov = unname(as.matrix(vcov(gf))), VarCorr_sd = as.numeric(attr(vc, "stddev")), VarCorr_cor = attr(vc, "correlation")[1, 2],
           logLik = as.numeric(logLik(gf)), my_laplace_logLik_at_glmer_params = laplace_ll(pr, d$TP, n1, d$TN, n0), direct_best_laplace_logLik = ld$ll,
           direct_par = list(mu_se = ld$par[1], mu_sp = ld$par[2], log_sd_se = ld$par[3], log_sd_sp = ld$par[4], atanh_rho = ld$par[5]), messages = g$msgs,
           pooled_sens = plogis(fixef(gf)[1]), pooled_spec = plogis(fixef(gf)[2]))
    }
  })
  ## univariate: madauni (mada) + metafor equivalents
  cor_all <- if (any(d == 0)) 0.5 else 0
  dc <- d + cor_all                                        # mada correction.control = "all" default: +0.5 on every cell of every study when any cell is zero
  yDOR <- log(dc$TP * dc$TN / (dc$FP * dc$FN)); vDOR <- 1 / dc$TP + 1 / dc$FN + 1 / dc$FP + 1 / dc$TN
  yLRp <- log((dc$TP / (dc$TP + dc$FN)) / (dc$FP / (dc$FP + dc$TN))); vLRp <- 1 / dc$TP - 1 / (dc$TP + dc$FN) + 1 / dc$FP - 1 / (dc$FP + dc$TN)
  yLRn <- log((dc$FN / (dc$TP + dc$FN)) / (dc$TN / (dc$FP + dc$TN))); vLRn <- 1 / dc$FN - 1 / (dc$TP + dc$FN) + 1 / dc$TN - 1 / (dc$FP + dc$TN)
  mu <- function(type, method) E({ m <- suppressWarnings(madauni(d, type = type, method = method)); list(coef = unname(coef(m)), se = unname(sqrt(vcov(m))), tau2 = tryCatch(unname(m$tau2), error = function(e) NA), Q = tryCatch(unname(m$QE), error = function(e) NA), exp_coef = unname(exp(coef(m))), raw = tryCatch(capture.output(print(summary(m)))[1:12], error = function(e) NULL)) })
  out$madauni <- list(DOR_DSL = mu("DOR", "DSL"), DOR_MH = mu("DOR", "MH"), posLR_DSL = mu("posLR", "DSL"), posLR_MH = mu("posLR", "MH"), negLR_DSL = mu("negLR", "DSL"), negLR_MH = mu("negLR", "MH"))
  rmaDL <- function(y, v) E({ m <- rma(yi = y, vi = v, method = "DL"); list(beta = as.numeric(m$beta), se = m$se, tau2 = m$tau2, QE = m$QE, I2 = m$I2) })
  out$metafor <- list(DOR_DL = rmaDL(yDOR, vDOR), posLR_DL = rmaDL(yLRp, vLRp), negLR_DL = rmaDL(yLRn, vLRn),
    DOR_MH = E({ m <- rma.mh(ai = TP, bi = FN, ci = FP, di = TN, data = dc, measure = "OR", add = 0, to = "none"); list(beta = as.numeric(m$beta), se = m$se, QE = m$QE) }),
    posLR_MH = E({ m <- rma.mh(ai = TP, bi = FN, ci = FP, di = TN, data = dc, measure = "RR", add = 0, to = "none"); list(beta = as.numeric(m$beta), se = m$se, QE = m$QE) }),
    negLR_MH = E({ m <- rma.mh(ai = FN, bi = TP, ci = TN, di = FP, data = dc, measure = "RR", add = 0, to = "none"); list(beta = as.numeric(m$beta), se = m$se, QE = m$QE) }),
    correction_added_to_every_cell = cor_all, note = "metafor RR layout gives LR+ (a=TP,b=FN,c=FP,d=TN) and LR- (a=FN,b=TP,c=TN,d=FP); rma DL uses the first-order variances of log DOR / log LR on the corrected table")
  ## madad: per-study sens/spec
  wil <- E(list(sens = unname(cbind(md$sens$sens, md$sens$sens.ci)), spec = unname(cbind(md$spec$spec, md$spec$spec.ci))))
  cp <- function(x, n) t(mapply(function(a, b) c(a / b, binom.test(a, b)$conf.int), x, n))
  out$madad <- list(sens_est_lo_hi_wilson_madad = wil$sens, spec_est_lo_hi_wilson_madad = wil$spec, madad_default_correction_applied = any(d == 0),
                    sens_est_lo_hi_clopper_pearson = unname(cp(d$TP, n1)), spec_est_lo_hi_clopper_pearson = unname(cp(d$TN, n0)),
                    note = "madad estimates carry its correction (+0.5 on studies with a zero cell); Clopper-Pearson is on the raw counts via binom.test")
  ## Deeks funnel test: lm(lnDOR ~ 1/sqrt(ESS), weights = ESS), study-wise +0.5 when a study has a zero cell (documented)
  zs <- apply(d, 1, function(r) any(r == 0)); dd <- d + 0.5 * zs; lnd <- log(dd$TP * dd$TN / (dd$FP * dd$FN)); ess <- 4 * (dd$TP + dd$FN) * (dd$FP + dd$TN) / (dd$TP + dd$FN + dd$FP + dd$TN)
  out$deeks <- E({ m <- lm(lnd ~ I(1 / sqrt(ess)), weights = ess); sm <- summary(m)$coefficients; list(intercept = sm[1, 1], slope = sm[2, 1], slope_se = sm[2, 2], slope_t = sm[2, 3], p_slope = sm[2, 4], df = m$df.residual, correction = "study-wise +0.5 where a study has a zero cell") })
  out
}
NC <- NCORES
cl <- makeCluster(NC); clusterExport(cl, c("sets", "work")); clusterExport(cl, c("NC"))
res <- parLapplyLB(cl, names(sets), function(nm) tryCatch(work(nm), error = function(e) list(name = nm, error = conditionMessage(e))))
stopCluster(cl)
names(res) <- names(sets)
doc <- list(generated = format(Sys.time(), "%Y-%m-%d"), R = R.version.string, seed = 20261224, packages = as.list(sapply(c("mada", "lme4", "metafor", "numDeriv"), function(p) as.character(packageVersion(p)))),
            notes = c("direct maximisation = closed-form 2x2 bivariate normal (RE)ML, mu profiled by GLS, best of 20 random starts x (BFGS, Nelder-Mead); the package logLik equals mine plus a constant (offset_pkg_minus_mine)",
                      "glmer direct = vectorised Laplace likelihood of cbind(y,n-y) ~ 0+se+sp+(0+se+sp|study), best of 20 starts",
                      "simulated sets: sim01-06 have forced zero cells, sim07-08 a study with sens = 1, sim09-10 a study with spec = 1, rest plain; has_zero_cell is computed from the data",
                      "HSROC parameters derived from the reitsma Psi and mean via logit TPR=(Theta+Lambda/2)exp(-beta/2), logit FPR=(Theta-Lambda/2)exp(beta/2); derived independently of any package output"),
            datasets = res)
write_json(doc, file.path(BENCH, "results", "refs_for_allmeta.json"), auto_unbox = TRUE, digits = NA, na = "null", null = "null", pretty = TRUE)
errs <- Filter(function(x) !is.null(x$error), res); cat("datasets", length(res), "top-level errors", length(errs), "\n")
sub <- unlist(lapply(res, function(r) sapply(c("reitsma_ML", "reitsma_REML", "glmer", "deeks"), function(n) if (!is.null(r[[n]]$error)) paste(r$name, n, r[[n]]$error) else NA)))
print(na.omit(sub)); cat("DONE part 4\n")
