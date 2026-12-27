# Reference for hta-km-import.test.mjs, base R only (run in webR, R 4.5.1).
# Data: survival::aml, group "Maintained" (Miller 1997): 9 13 13+ 18 23 28+ 31 34 45+ 48 161+
time <- c(9, 13, 13, 18, 23, 28, 31, 34, 45, 48, 161); status <- c(1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 0)
t <- sort(unique(time)); n <- sapply(t, function(x) sum(time >= x)); d <- sapply(t, function(x) sum(time == x & status == 1))
S <- cumprod(1 - d / n); cat("time,survival,atRisk\n", paste0(t, ",", sprintf("%.6f", S), ",", n, "\n"), sep = "")
nll <- function(ld, lS) function(p) -sum(ifelse(status == 1, ld(p), lS(p)))
aic <- function(f, p, k) { o <- optim(p, f, control = list(reltol = 1e-15, maxit = 1e5)); o <- optim(o$par, f, control = list(reltol = 1e-15, maxit = 1e5)); 2 * o$value + 2 * k }
D <- sum(status); PT <- sum(time)
cat("exponential", format(-2 * (D * log(D / PT) - D) + 2, digits = 10), "\n")
cat("weibull", format(aic(nll(function(p) dweibull(time, exp(p[1]), exp(p[2]), log = TRUE), function(p) pweibull(time, exp(p[1]), exp(p[2]), lower = FALSE, log = TRUE)), c(0, 4), 2), digits = 10), "\n")
cat("lognormal", format(aic(nll(function(p) dlnorm(time, p[1], exp(p[2]), log = TRUE), function(p) plnorm(time, p[1], exp(p[2]), lower = FALSE, log = TRUE)), c(3.5, 0), 2), digits = 10), "\n")
