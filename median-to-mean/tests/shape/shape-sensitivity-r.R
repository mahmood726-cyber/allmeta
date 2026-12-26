# Independent base-R check of median-to-mean/shape-sensitivity.js (no shared code): per-family least-squares quantile fit
# (McGrath et al. 2020 QE; own starts, Nelder-Mead on a log-scale parameterisation, not estmeansd's L-BFGS-B) and the
# parametric-bootstrap goodness-of-fit p (Kumaranathunga et al. 2026, Algorithm 1) for the log-normal family.
# Prints  CASE <name> <family> <sd> <mean> <sse>   and   BOOT <name> <family> <p> <B>
cases <- list(
  s2 = list(n = 50, p = c(.25, .5, .75), x = c(3.5, 4.8, 6.1)),
  s1 = list(n = 60, p = c(1/60, .5, 1 - 1/60), x = c(0.5, 3, 40)))
qf <- list(
  normal = function(p, a, b) qnorm(p, a, b),
  `log-normal` = function(p, a, b) qlnorm(p, a, b),
  gamma = function(p, a, b) qgamma(p, shape = a, rate = b),
  weibull = function(p, a, b) qweibull(p, shape = a, scale = b))
mom <- list(
  normal = function(a, b) c(a, b),
  `log-normal` = function(a, b) c(exp(a + b^2/2), sqrt(expm1(b^2) * exp(2*a + b^2))),
  gamma = function(a, b) c(a/b, sqrt(a)/b),
  weibull = function(a, b) c(b * gamma(1 + 1/a), b * sqrt(gamma(1 + 2/a) - gamma(1 + 1/a)^2)))
fit1 <- function(fam, p, x) {
  obj <- function(th) { a <- if (fam %in% c("normal","log-normal")) th[1] else exp(th[1]); b <- exp(th[2])
    v <- qf[[fam]](p, a, b); if (any(!is.finite(v))) return(1e30); sum((v - x)^2) }
  m <- median(x); s <- max(diff(range(x)) / 4, 1e-3)
  starts <- switch(fam, normal = list(c(m, log(s))), `log-normal` = list(c(log(m), log(0.5))),
    gamma = list(c(log(2), log(2/m))), weibull = list(c(log(2), log(m))))
  best <- NULL
  for (st in starts) { for (k in 1:3) { o <- optim(st, obj, method = "Nelder-Mead", control = list(reltol = 1e-14, maxit = 5000)); st <- o$par
    if (is.null(best) || o$value < best$value) best <- o } }
  th <- best$par; a <- if (fam %in% c("normal","log-normal")) th[1] else exp(th[1]); b <- exp(th[2])
  list(a = a, b = b, sse = best$value, mom = mom[[fam]](a, b))
}
for (nm in names(cases)) { cs <- cases[[nm]]
  for (fam in names(qf)) { f <- fit1(fam, cs$p, cs$x)
    cat(sprintf("CASE %s %s %.9g %.9g %.9g\n", nm, fam, f$mom[2], f$mom[1], f$sse)) } }
# bootstrap p for the log-normal family on case s2
set.seed(1); cs <- cases$s2; f0 <- fit1("log-normal", cs$p, cs$x); B <- 1000; ge <- 0; used <- 0
for (i in 1:B) { y <- rlnorm(cs$n, f0$a, f0$b)
  q <- quantile(y, c(.25, .5, .75), type = 7); fb <- fit1("log-normal", cs$p, as.numeric(q)); used <- used + 1; if (fb$sse >= f0$sse) ge <- ge + 1 }
cat(sprintf("BOOT s2 log-normal %.4f %d\n", ge / used, used))
