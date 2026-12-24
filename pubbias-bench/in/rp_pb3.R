suppressPackageStartupMessages({library(PublicationBias); library(metafor); library(robumeta)})
options(width=200, digits=7)
T <- function(label, expr) {
  cat("\n---", label, "---\n")
  r <- tryCatch(withCallingHandlers(expr, warning=function(w){cat("  [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning")},
                message=function(m){cat("  [message]", conditionMessage(m)); invokeRestart("muffleMessage")}),
                error=function(e){cat("  [ERROR]", conditionMessage(e), "\n"); NULL})
  invisible(r)
}
Q <- function(expr) suppressMessages(suppressWarnings(expr))
st <- function(o) as.data.frame(o$stats)
set.seed(1)
mk <- function(k, mu=.3, tau=.2, sel=TRUE) { y <- v <- numeric(0); while (length(y) < k) { vv <- runif(1,.01,.15); yy <- rnorm(1, mu, sqrt(vv+tau^2)); aff <- yy/sqrt(vv) > 1.96; if (!sel || aff || runif(1) < .3) { y <- c(y,yy); v <- c(v,vv) } }; data.frame(yi=y, vi=v) }
d <- mk(30)
grid <- exp(seq(0, log(200), length.out=120))
brute <- function(yi, vi, q, param, ...) { f <- sapply(grid, function(e) Q(pubbias_meta(yi, vi, selection_ratio=e, ...))$stats[[param]]); i <- which(f <= q)[1]; if (is.na(i)) return(NA); if (i == 1) return(1); uniroot(function(e) Q(pubbias_meta(yi, vi, selection_ratio=e, ...))$stats[[param]] - q, grid[c(i-1,i)], tol=1e-8)$root }
cat("\n==================== A. alpha_select in the robust S-value: numeric examples ====================\n")
for (as in c(.01, .001, .2, .5)) for (q in c(.15, .2, .25, .3)) { r <- tryCatch(Q(pubbias_svalue(d$yi, d$vi, q=q, alpha_select=as)), error=function(e) NULL); if (is.null(r)) { cat("alpha_select", as, "q", q, ": error\n"); next }
  cat(sprintf("alpha_select=%g q=%.2f (k_aff=%d): pkg sval_est=%s sval_ci=%s | brute force with alpha_select=%g: est %s ci %s | brute force with alpha_select=.05: est %s ci %s\n", as, q, r$values$k_affirmative, format(r$stats$sval_est), format(r$stats$sval_ci), as,
     format(brute(d$yi, d$vi, q, "estimate", alpha_select=as)), format(brute(d$yi, d$vi, q, "ci_lower", alpha_select=as)), format(brute(d$yi, d$vi, q, "estimate", alpha_select=.05)), format(brute(d$yi, d$vi, q, "ci_lower", alpha_select=.05)))) }
cat("\nfixed model for comparison (uses alpha_select correctly?)\n")
for (as in c(.01, .2)) for (q in c(.2, .3)) { r <- tryCatch(Q(pubbias_svalue(d$yi, d$vi, q=q, alpha_select=as, model_type="fixed")), error=function(e) NULL); if (is.null(r)) { cat("alpha_select", as, "q", q, ": error\n"); next }
  cat(sprintf("fixed alpha_select=%g q=%.2f: pkg sval_est=%s sval_ci=%s | brute (alpha_select=%g): est %s ci %s\n", as, q, format(r$stats$sval_est), format(r$stats$sval_ci), as, format(brute(d$yi, d$vi, q, "estimate", alpha_select=as, model_type="fixed")), format(brute(d$yi, d$vi, q, "ci_lower", alpha_select=as, model_type="fixed")))) }

cat("\n==================== B. ci_level and the robust 'Not possible' decision ====================\n")
for (cl in c(.90, .95, .99, .999)) { r <- Q(pubbias_svalue(d$yi, d$vi, q=0, ci_level=cl)); w <- st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=1, ci_level=cl, return_worst_meta=TRUE)))
  dn <- d[!(d$yi/sqrt(d$vi) > qnorm(.975)),]; t2 <- rma.uni(d$yi, d$vi)$tau2; rt <- robu(yi ~ 1, studynum=1:nrow(dn), data=dn, userweights=1/(dn$vi+t2), var.eff.size=dn$vi, small=TRUE)$reg_table; trueworst <- rt$b.r - qt(1-(1-cl)/2, rt$dfs)*rt$SE
  cat(sprintf("ci_level=%g: pkg sval_ci=%s | brute-force first eta in [1,200] with %g%% ci_lower <= 0: %s | worst-case lower limit reported %.5f, correct at this level %.5f | ci_lower at eta=200: %.5f\n", cl, format(r$stats$sval_ci), 100*cl, format(brute(d$yi, d$vi, 0, "ci_lower", ci_level=cl)), w$ci_lower[2], trueworst, Q(pubbias_meta(d$yi, d$vi, selection_ratio=200, ci_level=cl))$stats$ci_lower)) }
cat("\n==================== C. NA rows ====================\n")
T("pubbias_meta with one NA yi", pubbias_meta(c(d$yi, NA), c(d$vi, .02), selection_ratio=2))
T("pubbias_meta fixed with one NA vi", pubbias_meta(c(d$yi, .2), c(d$vi, NA), selection_ratio=2, model_type="fixed"))
T("pubbias_svalue with one NA yi", pubbias_svalue(c(d$yi, NA), c(d$vi, .02)))
T("significance_funnel with NA", { p <- significance_funnel(c(d$yi, NA), c(d$vi, .02)); print(class(p)) })
cat("\n==================== D. fixed: worst-case CI (z) vs limit of corrected CI (t) ====================\n")
print(st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=1e8, model_type="fixed", return_worst_meta=TRUE)))); print(st(Q(pubbias_svalue(d$yi, d$vi, model_type="fixed")))); print(st(Q(pubbias_svalue(d$yi, d$vi, model_type="fixed", small=FALSE))))
cat("\n==================== E. scale dependence of the robust model (naive tau^2 from metafor REML) ====================\n")
for (c in c(1, .1, .01, .001, 1e-4)) { t2 <- rma.uni(d$yi*c, d$vi*c^2)$tau2; t2b <- rma.uni(d$yi*c, d$vi*c^2, control=list(threshold=1e-14, maxiter=1000))$tau2; m <- st(Q(pubbias_meta(d$yi*c, d$vi*c^2, selection_ratio=5))); s <- Q(pubbias_svalue(d$yi*c, d$vi*c^2, q=.1*c))
  cat(sprintf("c=%g: rma tau2/c^2=%.6f (tight threshold: %.6f) | pubbias_meta est/c=%.6f ci_lower/c=%.6f | sval_ci=%s\n", c, t2/c^2, t2b/c^2, m$estimate/c, m$ci_lower/c, format(s$stats$sval_ci))) }
cat("\nDONE\n")
