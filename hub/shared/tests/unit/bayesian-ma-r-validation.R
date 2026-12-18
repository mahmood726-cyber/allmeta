## bayesian-ma-r-validation.R -- R reference for the main analysis of the bayesian-ma page.
##
## The page: y_i ~ N(theta, s_i^2 + tau^2), theta ~ N(mu0, tau0^2), with tau^2 fixed at 0, at a value the user
## types, or at the Paule-Mandel estimate; it shows the posterior mean, the 95% credible interval,
## P(theta < threshold) and P(|theta| < ROPE half-width).
## References:
##   tau^2 (Paule-Mandel): (a) the exact root of Q(tau^2) = k - 1 by uniroot (tol 1e-15 of the bracket);
##                         (b) metafor::rma(method = "PM") with control tol 1e-12.
##   posterior:            (a) the conjugate formulas with qnorm / pnorm;
##                         (b) bayesmeta's conditional moments cond.moment(tau) for a subset (package reference).
## Run: Rscript bayesian-ma-r-validation.R > bayesian-ma-r-validation.json
suppressMessages({ library(metafor); library(mvtnorm); library(numDeriv) })
if (!suppressWarnings(requireNamespace("bayesmeta", quietly = TRUE))) { source(Sys.getenv("BAYESMETA_SRC", "/host/cran/bayesmeta/R/bayesmeta.R")); bmv <- "3.5 (CRAN source)"
} else { library(bayesmeta); bmv <- as.character(packageVersion("bayesmeta")) }
num <- function(x) paste(ifelse(is.finite(x), formatC(x, digits = 16, format = "g"), "null"), collapse = ",")
pm_exact <- function(y, v) { k <- length(y); if (k < 2) return(0)
  Q <- function(t2) { w <- 1 / (v + t2); m <- sum(w * y) / sum(w); sum(w * (y - m)^2) }
  if (Q(0) <= k - 1) return(0); hi <- 1; while (Q(hi) > k - 1) hi <- hi * 2
  uniroot(function(t2) Q(t2) - (k - 1), c(0, hi), tol = hi * 1e-16, maxiter = 10000)$root }
gen <- function(i) { k <- 2 + (i * 7) %% 14; j <- seq_len(k); sc <- c(1, 1, 0.01, 100, 1)[1 + i %% 5]
  list(id = sprintf("gen%02d", i), y = sc * (0.3 * sin(i) + (0.1 + 0.25 * (i %% 4)) * sin(1.7 * j + i) + 0.05 * cos(3 * j)), se = sc * (0.06 + 0.2 * abs(cos(0.9 * j + i)) + 0.02 * (i %% 3))) }
D <- c(list(
  list(id = "page-example", y = c(0.42, 0.18, 0.55, 0.30, 0.12), se = c(0.10, 0.14, 0.20, 0.09, 0.07)),
  list(id = "single", y = 0.3, se = 0.2),
  list(id = "homogeneous", y = c(0.2, 0.21, 0.19, 0.2, 0.22, 0.18), se = c(0.1, 0.12, 0.15, 0.09, 0.2, 0.08)),
  list(id = "bcg-logrr", y = c(-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.0120, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173),
       se = c(0.5706, 0.4411, 0.6445, 0.1415, 0.2263, 0.0831, 0.4722, 0.0629, 0.2376, 0.2702, 0.1114, 0.7297, 0.2671)),
  list(id = "raw-units", y = c(120, 95, 160, 140, 80, 110), se = c(20, 25, 30, 15, 35, 22)),
  list(id = "far-from-zero", y = c(5.1, 4.8, 5.6, 5.2), se = c(0.2, 0.25, 0.3, 0.15))), lapply(1:30, gen))
PR <- list(c(0, 1), c(0, 0.2), c(0.5, 0.1), c(-1, 10), c(0, 100))
BM <- c("page-example", "bcg-logrr", "gen03", "gen11", "raw-units")
out <- character(0); ci <- 0
for (d in D) { v <- d$se^2; t2 <- pm_exact(d$y, v); k <- length(d$y)
  t2mf <- if (k >= 2) suppressWarnings(rma(d$y, v, method = "PM", control = list(tol = 1e-12, maxiter = 1000))$tau2) else NA
  sc <- max(abs(d$y), d$se)
  for (mode in c("PM", "0", "manual")) { ci <- ci + 1; pr <- PR[[1 + ci %% length(PR)]]; mu0 <- pr[1] * (if (sc > 10) 100 else 1); tau0 <- pr[2] * (if (sc > 10) 100 else if (sc < 0.1) 0.05 else 1)
    tau2 <- switch(mode, PM = t2, "0" = 0, manual = (0.7 * median(d$se))^2)
    prec <- 1 / tau0^2 + sum(1 / (v + tau2)); pv <- 1 / prec; pm <- (mu0 / tau0^2 + sum(d$y / (v + tau2))) * pv; psd <- sqrt(pv)
    thr <- c(0, pm + 0.5 * psd, pm - 3 * psd, pm + 9 * psd)[1 + ci %% 4]; rope <- c(0.1 * sc, abs(pm) + psd, 0.001 * psd, abs(pm) + 12 * psd)[1 + ci %% 4]
    bm <- "null"
    if (mode == "PM" && d$id %in% BM && k >= 2) { b <- bayesmeta(y = d$y, sigma = d$se, mu.prior.mean = mu0, mu.prior.sd = tau0, tau.prior = function(t) dhalfnormal(t, scale = sc))
      cm <- b$cond.moment(tau = sqrt(tau2)); bm <- sprintf('{"mean":%s,"sd":%s}', num(cm[1, "mean"]), num(cm[1, "sd"])) }
    out <- c(out, sprintf('{"id":"%s/%s","est":[%s],"se":[%s],"mu0":%s,"tau0":%s,"mode":"%s","tau2":%s,"tau2PM":%s,"tau2PM_metafor":%s,"mu":%s,"sd":%s,"lo":%s,"hi":%s,"threshold":%s,"pLess":%s,"rope":%s,"pInside":%s,"bayesmeta":%s}',
      d$id, mode, num(d$y), num(d$se), num(mu0), num(tau0), mode, num(tau2), num(t2), num(t2mf), num(pm), num(psd), num(pm - qnorm(0.975) * psd), num(pm + qnorm(0.975) * psd),
      num(thr), num(pnorm((thr - pm) / psd)), num(rope), num(pnorm((rope - pm) / psd) - pnorm((-rope - pm) / psd)), bm)) } }
cat(sprintf('{"reference":"R %s; metafor %s; bayesmeta %s","cases":[\n%s\n]}\n', paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("metafor")), bmv, paste(out, collapse = ",\n")))
