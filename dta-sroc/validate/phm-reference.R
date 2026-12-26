# Reference values for dta-sroc/phm-panel.js: the Lehmann (proportional hazards) model of mada::phm(), its AUC and
# summary, and the per-study values behind mada::crosshair() and mada::forest() (madad()).
# Needs mada 0.5.12. Prints one line per item; build the JSON with
#   Rscript phm-reference.R > out.txt && node phm-reference-build.mjs out.txt
#   PHM      mada::phm() as shipped (iteration stops when theta moves by less than 1e-8, at most 100 steps)
#   PHMX     the same code with the stopping rule tightened to 1e-14 and 100000 steps: the solution of mada's equations
#   OPT      the log-likelihood that mada reports, maximised directly in R (nlminb, tau^2 >= 0, several starts)
#   MADAD    madad(): sensitivity, specificity, false positive rate with intervals by every method, likelihood ratios,
#            diagnostic odds ratio, equality tests and the correlation of sensitivity and false positive rate
suppressMessages(library(mada))
f <- function(v) { v <- as.numeric(v); ifelse(is.finite(v), sprintf("%.17g", v), ifelse(is.nan(v), '"NaN"', ifelse(is.na(v), "null", ifelse(v > 0, '"Inf"', '"-Inf"')))) }
j <- function(v) paste0("[", paste(f(v), collapse = ","), "]")
q <- function(s) paste0('"', gsub('"', "'", gsub("[\r\n]+", " ", s)), '"')
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("mada")), "\n")

# mada's phm.default with a tight stopping rule (same statements otherwise)
src <- deparse(mada:::phm.default)
stopifnot(sum(grepl("1e-08", src, fixed = TRUE)) == 2)
phmx <- eval(parse(text = gsub("1e-08", "1e-14", src, fixed = TRUE)), envir = environment(mada:::phm.default))

sets <- list()
for (n in c("AuditC", "Dementia", "IAQ", "SAQ", "skin_tests", "smoking")) { data(list = n, package = "mada"); d <- get(n)[, c("TP", "FN", "FP", "TN")]; sets[[n]] <- d
  sets[[paste0(n, ".head")]] <- d[seq_len(min(6, nrow(d) - 2)), ]; sets[[paste0(n, ".tail")]] <- d[seq(max(1, nrow(d) - 7), nrow(d)), ]
  nz <- d[rowSums(d == 0) == 0, ]; if (nrow(nz) < nrow(d) && nrow(nz) >= 3) sets[[paste0(n, ".nozero")]] <- nz }
set.seed(20261216)
sim <- function(k, nlo, nhi, se, sp, sd) {
  n1 <- round(runif(k, nlo, nhi)); n0 <- round(runif(k, nlo, nhi))
  a <- plogis(qlogis(se) + rnorm(k, 0, sd)); b <- plogis(qlogis(sp) + rnorm(k, 0, sd))
  TP <- rbinom(k, n1, a); TN <- rbinom(k, n0, b)
  data.frame(TP = TP, FN = n1 - TP, FP = n0 - TN, TN = TN)
}
i <- 0
for (k in c(2, 3, 5, 8, 14, 30)) for (cfg in list(c(20, 200, 0.8, 0.9, 0.5), c(8, 40, 0.9, 0.95, 0.8), c(50, 2000, 0.6, 0.7, 0.2), c(30, 300, 0.75, 0.5, 0.05), c(15, 60, 0.97, 0.6, 1.2))) {
  i <- i + 1; d <- sim(k, cfg[1], cfg[2], cfg[3], cfg[4], cfg[5])
  if (any(rowSums(d == 0) > 2)) next
  sets[[sprintf("sim%02d_k%d", i, k)]] <- d
}
# hand-made edge cases
sets[["near_chance"]] <- data.frame(TP = c(20, 31, 18, 44, 25), FN = c(22, 29, 20, 40, 27), FP = c(19, 30, 21, 41, 22), TN = c(23, 30, 17, 43, 30))
sets[["perfect_spec"]] <- data.frame(TP = c(30, 41, 28, 35), FN = c(5, 9, 12, 3), FP = c(0, 0, 0, 1), TN = c(50, 62, 48, 70))
sets[["same_fpr"]] <- data.frame(TP = c(30, 41, 28, 35), FN = c(5, 9, 12, 3), FP = c(10, 20, 10, 30), TN = c(40, 80, 40, 120))
sets[["decimal"]] <- data.frame(TP = c(30.5, 41, 28.25, 35), FN = c(5, 9.5, 12, 3), FP = c(4, 7, 9.75, 6), TN = c(50, 62, 48.5, 70))

W <- function(expr) { w <- character(0); v <- withCallingHandlers(tryCatch(expr, error = function(e) structure(list(msg = conditionMessage(e)), class = "almerr")),
  warning = function(c) { w <<- c(w, conditionMessage(c)); invokeRestart("muffleWarning") }); list(v = v, w = w) }
METHODS <- c("wald", "wilson", "agresti-coull", "jeffreys", "modified wilson", "modified jeffreys", "clopper-pearson", "arcsine", "logit")
for (id in names(sets)) {
  d <- sets[[id]]
  cat("ALMDATA", id, paste0('{"TP":', j(d$TP), ',"FN":', j(d$FN), ',"FP":', j(d$FP), ',"TN":', j(d$TN), '}'), "\n")
  for (ctl in c("all", "single", "none")) {
    for (het in c(TRUE, FALSE)) {
      for (which in c("PHM", "PHMX")) {
        r <- W(if (which == "PHM") phm(d, correction = 0.5, correction.control = ctl, hetero = het) else phmx(d, correction = 0.5, correction.control = ctl, hetero = het, l = 100000))
        m <- r$v
        if (inherits(m, "almerr")) { cat(paste0("ALM", which), id, ctl, het, paste0('{"error":', q(m$msg), '}'), "\n"); next }
        out <- paste0('{"coef":', j(coef(m)), ',"vcov":', j(diag(m$vcov)), ',"logLik":', f(m$logLik), ',"chisq":', f(m$chi_sq_test$statistic), ',"chisq_p":', f(m$chi_sq_test$p.value),
          ',"chisq_par":', f(m$chi_sq_test$parameter), ',"iterations":', m$iterations, ',"nobs":', m$nobs, ',"warn":', q(paste(unique(r$w), collapse = " | ")))
        for (lev in c(0.95, 0.9)) {
          s <- W({ ci <- confint(m, level = lev); a <- AUC(m, level = lev); list(ci = ci, a = a, aic = AIC(m), bic = AIC(m, k = log(m$nobs))) })
          if (inherits(s$v, "almerr")) { out <- paste0(out, ',"sum', lev, '":{"error":', q(s$v$msg), '}'); next }
          out <- paste0(out, ',"sum', lev, '":{"ci":', j(t(s$v$ci)), ',"AUC":', f(s$v$a$AUC), ',"AUCci":', j(s$v$a$ci), ',"pAUC":', f(s$v$a$pAUC), ',"pci":', j(s$v$a$pci), ',"AIC":', f(s$v$aic), ',"BIC":', f(s$v$bic), '}')
        }
        cat(paste0("ALM", which), id, ctl, het, paste0(out, "}"), "\n")
      }
    }
    # OPT: the log-likelihood mada reports, written out here and maximised directly with tau^2 >= 0 (several starts)
    add <- if (ctl == "all") { if (any(d == 0)) 0.5 else 0 } else if (ctl == "single") ifelse(rowSums(d == 0) > 0, 0.5, 0) else 0
    dc <- d + add
    if (all(dc > 0)) {
      qq <- list(z = log(dc$TP) - log(dc$TP + dc$FN), s2 = 1 / dc$TP - 1 / (dc$TP + dc$FN), w = log(dc$FP) - log(dc$FP + dc$TN), t2 = 1 / dc$FP - 1 / (dc$FP + dc$TN))
      llfun <- function(par, het) { th <- par[1]; tau <- if (het) par[2] else 0
        if (het) { den <- (qq$t2 * th^2 + qq$s2) / qq$w^2 + tau; -0.5 * sum(log(den)) - 0.5 * sum((qq$z / qq$w - th)^2 / den) }
        else { sig <- qq$t2 * th^2 + qq$s2; -0.5 * sum(log(sig)) - 0.5 * sum((qq$z - qq$w * th)^2 / sig) } }
      th <- qq$z / qq$w
      for (het in c(TRUE, FALSE)) {
        if (het && nrow(d) < 3) next
        starts <- list(c(mean(th), var(th)), c(mean(th), 0), c(median(th), var(th) / 10), c(min(th), var(th) * 4), c(max(th), var(th)))
        best <- NULL
        for (st in starts) {
          o <- tryCatch(nlminb(if (het) st else st[1], function(p) -llfun(p, het), lower = if (het) c(1e-12, 0) else 1e-12,
                               control = list(rel.tol = 1e-15, x.tol = 1e-15, abs.tol = 0, iter.max = 5000, eval.max = 10000)), error = function(e) NULL)
          if (!is.null(o) && is.finite(o$objective) && (is.null(best) || o$objective < best$objective)) best <- o
        }
        if (!is.null(best)) cat("ALMOPT", id, ctl, het, paste0('{"par":', j(best$par), ',"logLik":', f(-best$objective), '}'), "\n")
      }
    }
    for (lev in c(0.95, 0.9)) for (me in METHODS) {
      if (me != "wilson" && (lev != 0.95 || ctl != "all")) next   # the interval method only changes the three proportions
      r <- W(madad(d, level = lev, correction = 0.5, correction.control = ctl, method = me))
      m <- r$v
      if (inherits(m, "almerr")) { cat("ALMMADAD", id, ctl, lev, gsub(" ", "_", me), paste0('{"error":', q(m$msg), '}'), "\n"); next }
      base <- if (me == "wilson") paste0(',"posLR":', j(m$posLR$posLR), ',"posLRci":', j(t(m$posLR$posLR.ci)), ',"negLR":', j(m$negLR$negLR), ',"negLRci":', j(t(m$negLR$negLR.ci)), ',"DOR":', j(m$DOR$DOR), ',"DORci":', j(t(m$DOR$DOR.ci)),
        ',"sensTest":', j(c(m$sens.htest$statistic, m$sens.htest$parameter, m$sens.htest$p.value)), ',"specTest":', j(c(m$spec.htest$statistic, m$spec.htest$parameter, m$spec.htest$p.value)),
        ',"cor":', f(m$cor_sens_fpr), ',"corci":', { cc <- W(CIrho(m$cor_sens_fpr, m$nobs, level = lev)); if (inherits(cc$v, "almerr")) "null" else j(cc$v[1, 2:3]) }) else ""
      cat("ALMMADAD", id, ctl, lev, gsub(" ", "_", me), paste0('{"sens":', j(m$sens$sens), ',"sensci":', j(t(m$sens$sens.ci)), ',"spec":', j(m$spec$spec), ',"specci":', j(t(m$spec$spec.ci)), ',"fpr":', j(m$fpr$fpr), ',"fprci":', j(t(m$fpr$fpr.ci)), base, '}'), "\n")
    }
  }
}
cat("ALMEND\n")
