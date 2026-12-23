# rmst-ma/tests/fixtures/rmst_ipd_check_survival.R  -- run on a PC with CRAN R (pc2), NOT in cloud webR.
# Checks the fixture rmst_ipd_reference.json (which rmst-ma/rmst-ipd.js reproduces to 1e-8, see
# rmst-ma/tests/rmst_ipd.test.cjs) against the real packages:
#   survRM2::rmst2   RMST per arm (est, se), difference and ratio (est, 95% CI, p)
#   survival::survfit  S(tau) and its Greenwood SE (summary(fit, times = tau))
#   survival::survdiff log-rank chi-square
#   survival::coxph(ties = "efron")  coef, se, loglik (null and fitted)
#   survRM2::rmst2 refuses tau beyond the KM support (refuseTau case)
# Usage (from this directory):  Rscript rmst_ipd_check_survival.R      -> prints PASS/FAIL per quantity, exits 1 on FAIL
for (p in c("survival", "survRM2", "jsonlite")) if (!requireNamespace(p, quietly = TRUE)) stop("install.packages('", p, "')")
suppressMessages({ library(survival); library(survRM2) })
TOL <- 1e-8
dat <- read.csv("rmst_ipd_data.csv", stringsAsFactors = FALSE)
ref <- jsonlite::fromJSON("rmst_ipd_reference.json", simplifyVector = FALSE)
nfail <- 0; maxd <- 0
chk <- function(what, got, want) {
  if (is.null(want)) { ok <- !is.finite(got) ; d <- 0 } else { d <- abs(got - want); ok <- is.finite(d) && d <= TOL * max(1, abs(want)) }
  if (!ok) { nfail <<- nfail + 1; cat(sprintf("FAIL %-45s R %.15g fixture %s\n", what, got, if (is.null(want)) "null" else format(want, digits = 15))) }
  else maxd <<- max(maxd, d)
}
for (cs in ref$cases) {
  d <- dat[dat$study == cs$study, ]; tau <- cs$tau; k <- sprintf("%s tau=%g", cs$study, tau)
  r <- rmst2(d$time, d$status, d$arm, tau = tau)
  a1 <- r$RMST.arm1$result; a0 <- r$RMST.arm0$result; u <- r$unadjusted.result
  chk(paste(k, "rmst1"), a1["RMST", "Est."], cs$arm1$rmst); chk(paste(k, "se1"), a1["RMST", "se"], cs$arm1$se)
  chk(paste(k, "rmst0"), a0["RMST", "Est."], cs$arm0$rmst); chk(paste(k, "se0"), a0["RMST", "se"], cs$arm0$se)
  chk(paste(k, "diff"), u[1, "Est."], cs$diff$est); chk(paste(k, "diff lo"), u[1, "lower .95"], cs$diff$lo)
  chk(paste(k, "diff hi"), u[1, "upper .95"], cs$diff$hi); chk(paste(k, "diff p"), u[1, "p"], cs$diff$p)
  chk(paste(k, "ratio"), u[2, "Est."], cs$ratio$est); chk(paste(k, "ratio lo"), u[2, "lower .95"], cs$ratio$lo)
  chk(paste(k, "ratio hi"), u[2, "upper .95"], cs$ratio$hi); chk(paste(k, "ratio p"), u[2, "p"], cs$ratio$p)
  for (a in 0:1) {
    s <- summary(survfit(Surv(time, status) ~ 1, data = d[d$arm == a, ]), times = tau, extend = TRUE)
    w <- if (a == 1) cs$arm1 else cs$arm0
    chk(paste(k, "S", a, "(tau)"), s$surv, w$survTau)
    if (!is.null(w$seSurvTau)) chk(paste(k, "Greenwood se S", a), s$std.err, w$seSurvTau)
  }
  chk(paste(k, "logrank chisq"), survdiff(Surv(time, status) ~ arm, data = d)$chisq, cs$logrank$chisq)
  fit <- coxph(Surv(time, status) ~ arm, data = d, ties = "efron", control = coxph.control(eps = 1e-12, iter.max = 100))
  chk(paste(k, "cox coef"), unname(coef(fit)), cs$cox$coef); chk(paste(k, "cox se"), sqrt(fit$var[1, 1]), cs$cox$se)
  chk(paste(k, "cox loglik0"), fit$loglik[1], cs$cox$loglik0); chk(paste(k, "cox loglik"), fit$loglik[2], cs$cox$loglik)
}
rf <- ref$refuseTau; d <- dat[dat$study == rf$study, ]
if (!inherits(try(rmst2(d$time, d$status, d$arm, tau = rf$tau), silent = TRUE), "try-error")) { nfail <- nfail + 1; cat("FAIL survRM2 accepted tau", rf$tau, "(app refuses)\n") }
if (inherits(try(rmst2(d$time, d$status, d$arm, tau = rf$tauMax), silent = TRUE), "try-error")) { nfail <- nfail + 1; cat("FAIL survRM2 refused tau", rf$tauMax, "(app accepts)\n") }
cat(sprintf("%s: %d case(s), max |package - fixture| = %.2e (tol %g relative), survival %s, survRM2 %s\n",
  if (nfail) "FAIL" else "PASS", length(ref$cases), maxd, TOL, packageVersion("survival"), packageVersion("survRM2")))
if (nfail) quit(status = 1)
