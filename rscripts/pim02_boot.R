# lane B (pimeta 1.1.4): the parametric bootstrap interval (method = "boot")
suppressMessages({library(pimeta); library(metafor)})
options(digits = 10, width = 200)
run <- function(expr) withCallingHandlers(tryCatch(expr, error = function(e) { cat("  [ERROR]", conditionMessage(e), "\n"); NULL }),
  warning = function(w) { cat("  [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning") })
f <- function(x) paste(formatC(as.numeric(x), digits = 9, format = "g"), collapse = " ")
g4 <- function(r) unlist(r[c("lpi", "upi", "lci", "uci")])
dat <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); yb <- as.numeric(dat$yi); sb <- sqrt(as.numeric(dat$vi))
D <- list(bcg = list(y = yb, se = sb), k5 = list(y = c(0.21, 0.55, -0.10, 0.40, 0.32), se = c(0.11, 0.25, 0.18, 0.32, 0.15)), k3 = list(y = c(0.10, 0.45, 0.30), se = c(0.12, 0.20, 0.15)))
cat("==== A. timing at the defaults (B = 25000) ====\n")
for (nm in names(D)) { t0 <- proc.time()[3]; r <- run(pima(D[[nm]]$y, D[[nm]]$se, seed = 1)); cat(nm, "boot:", f(g4(r)), " tau2h", f(r$tau2h), " seconds", round(proc.time()[3] - t0, 2), "\n") }
t0 <- proc.time()[3]; r <- run(pima(yb, sb, seed = 1, sampling = "exact")); cat("bcg exact sampling:", f(g4(r)), " seconds", round(proc.time()[3] - t0, 2), "\n")
cat("\n==== B. seed and threads ====\n")
a <- pima(yb, sb, seed = 1); b <- pima(yb, sb, seed = 1); cat("same seed twice identical:", identical(g4(a), g4(b)), "\n")
for (p in c(2, 4)) { b <- run(pima(yb, sb, seed = 1, parallel = p)); cat("parallel =", p, "identical to single thread:", identical(g4(a), g4(b)), " max diff", max(abs(g4(a) - g4(b))), "\n") }
b <- run(pima(yb, sb, seed = 1, parallel = 4, sampling = "exact")); a2 <- pima(yb, sb, seed = 1, sampling = "exact"); cat("exact sampling, parallel 4 vs 1: identical", identical(g4(a2), g4(b)), " max diff", max(abs(g4(a2) - g4(b))), "\n")
set.seed(5); a3 <- pima(yb, sb); set.seed(5); b3 <- pima(yb, sb); cat("set.seed() before, seed = NULL, twice identical:", identical(g4(a3), g4(b3)), "\n")
set.seed(5); u1 <- runif(1); set.seed(5); invisible(pima(yb, sb, seed = 99)); u2 <- runif(1); set.seed(99); invisible(pima(yb, sb)); u3 <- runif(1)
cat("pima(seed = 99) resets the global stream (next runif after it equals that after set.seed(99); pima()):", identical(u2, u3), " (and differs from the caller's stream:", !identical(u1, u2), ")\n")
cat("seed = 1.7 / seed = 'a' / seed = NA:\n"); r <- run(pima(yb, sb, seed = 1.7, B = 5000)); r <- run(pima(yb, sb, seed = "a", B = 5000)); r <- run(pima(yb, sb, seed = NA, B = 5000))
cat("\n==== C. Monte-Carlo spread at the default B = 25000 (20 seeds), and at B = 5000 ====\n")
for (nm in names(D)) for (Bn in c(25000, 5000)) { m <- t(sapply(1:20, function(s) g4(suppressWarnings(pima(D[[nm]]$y, D[[nm]]$se, seed = 1000 + s, B = Bn)))))
  wpi <- mean(m[, 2] - m[, 1]); wci <- mean(m[, 4] - m[, 3])
  cat(sprintf("%s B=%d  mean: %s\n   sd: %s\n   range (max-min): %s\n   sd as %% of PI width (lpi, upi): %.3f %.3f ; of CI width (lci, uci): %.3f %.3f\n", nm, Bn, f(colMeans(m)), f(apply(m, 2, sd)), f(apply(m, 2, function(x) diff(range(x)))),
    100*sd(m[, 1])/wpi, 100*sd(m[, 2])/wpi, 100*sd(m[, 3])/wci, 100*sd(m[, 4])/wci)) }
cat("\n==== D. scale and location with the same seed (limits back-transformed) ====\n")
for (nm in names(D)) { y <- D[[nm]]$y; se <- D[[nm]]$se
  for (s in c(1e-4, 1e-2, 1, 1e3, 1e6)) { r <- run(pima(y*s, se*s, seed = 7)); cat(sprintf("%s s=%-6g %s  tau2 draws: median/s^2 %s  n zero %d  n Inf %d  n NA %d\n", nm, s, f(g4(r)/s), f(median(r$rnd)/s^2), sum(r$rnd == 0, na.rm = TRUE), sum(is.infinite(r$rnd)), sum(is.na(r$rnd)))) }
  for (cc in c(100, 1e6)) { r <- run(pima(y + cc, se, seed = 7)); cat(sprintf("%s shift %-6g %s\n", nm, cc, f(g4(r) - cc))) } 
  for (s in c(1e-4, 1, 1e3)) { r <- run(pima(y*s, se*s, seed = 7, sampling = "exact", B = 5000)); cat(sprintf("%s exact sampling s=%-6g %s\n", nm, s, f(g4(r)/s))) } }
cat("\n==== E. table vs exact sampling, nodes, tol (same seed) ====\n")
for (nm in names(D)) { y <- D[[nm]]$y; se <- D[[nm]]$se; a <- pima(y, se, seed = 7); 
  b <- pima(y, se, seed = 7, sampling = "exact"); c1 <- pima(y, se, seed = 7, sampling = "exact", tol = 1e-12); n1 <- pima(y, se, seed = 7, nodes = 50); n2 <- pima(y, se, seed = 7, nodes = 4000); n3 <- run(pima(y, se, seed = 7, nodes = 4))
  cat(nm, "\n  table(400):", f(g4(a)), "\n  exact(default tol):", f(g4(b)), "\n  exact(tol 1e-12):", f(g4(c1)), "\n  nodes 50:", f(g4(n1)), "\n  nodes 4000:", f(g4(n2)), "\n  nodes 4:", f(g4(n3)),
    "\n  max abs diff of tau2 draws: table vs exact(1e-12)", f(max(abs(a$rnd - c1$rnd))), " exact default vs exact(1e-12)", f(max(abs(b$rnd - c1$rnd))), " nodes 50 vs exact(1e-12)", f(max(abs(n1$rnd - c1$rnd))), " (median draw", f(median(c1$rnd)), ")\n") }
cat("\n==== F. row order (same seed) ====\n")
for (nm in names(D)) { y <- D[[nm]]$y; se <- D[[nm]]$se; a <- pima(y, se, seed = 7); b <- pima(rev(y), rev(se), seed = 7); cat(nm, "max abs diff reversed rows:", f(max(abs(g4(a) - g4(b)))), " tau2 draws:", f(max(abs(a$rnd - b$rnd))), "\n") }
cat("\n==== G. independent check of the confidence distribution of tau2: P(Q > q_obs | tau2 = draw quantile) by simulation should equal the quantile level ====\n")
set.seed(42)
for (nm in names(D)) { y <- D[[nm]]$y; se <- D[[nm]]$se; k <- length(y); r <- pima(y, se, seed = 7, sampling = "exact", tol = 1e-12); w <- 1/se^2; qobs <- sum(w*(y - sum(w*y)/sum(w))^2)
  for (p in c(0.05, 0.25, 0.5, 0.75, 0.95, 0.999)) { t2 <- as.numeric(quantile(r$rnd, p)); if (!is.finite(t2)) { cat(nm, "p", p, "draw quantile not finite\n"); next }
    N <- 4e5; ys <- matrix(rnorm(N*k, 0, rep(sqrt(se^2 + t2), each = N)), N, k); mu <- as.numeric(ys %*% w)/sum(w); Q <- as.numeric(((ys - mu)^2) %*% w)
    cat(sprintf("%s p=%.3f tau2 quantile %s  simulated P(Q <= q_obs) = 1 - H: %.4f  expected %.4f (MC se %.4f)\n", nm, p, f(t2), mean(Q <= qobs), 1 - p, sqrt(p*(1 - p)/N))) }
  cat(nm, "share of draws exactly 0:", mean(r$rnd == 0), " expected P(chisq_{k-1} > q_obs):", pchisq(qobs, k - 1, lower.tail = FALSE), "\n") }
cat("\n==== H. extremes ====\n")
X <- list("three very heterogeneous (Q huge)" = quote(pima(c(-2, 0, 3), c(0.1, 0.1, 0.1), seed = 1)), "Q huge k=6" = quote(pima(c(-20, 0, 30, 5, 8, -11), rep(0.1, 6), seed = 1)),
  "Q tiny" = quote(pima(c(0.10, 0.1000001, 0.0999999, 0.1), c(0.2, 0.25, 0.3, 0.2), seed = 1)), "identical y" = quote(pima(rep(0.3, 5), c(0.1, 0.2, 0.15, 0.3, 0.12), seed = 1)),
  "k = 2" = quote(pima(c(0.1, 0.5), c(0.1, 0.2), seed = 1)), "k = 1" = quote(pima(0.1, 0.1, seed = 1, B = 5000)), "identical se" = quote(pima(c(0.1, 0.5, 0.3, 0.2, 0.6), rep(0.2, 5), seed = 1)),
  "se = 0 (one)" = quote(pima(D$k5$y, c(0, D$k5$se[2:5]), seed = 1, B = 5000)), "tiny + huge se" = quote(pima(D$k5$y, c(1e-6, 1, 1e3, 0.2, 0.1), seed = 1, B = 5000)),
  "alpha 0.5" = quote(pima(yb, sb, seed = 1, alpha = 0.5)), "alpha 1e-6" = quote(pima(yb, sb, seed = 1, alpha = 1e-6)), "alpha 0" = quote(pima(yb, sb, seed = 1, alpha = 0)), "alpha 1" = quote(pima(yb, sb, seed = 1, alpha = 1)),
  "B = 2" = quote(pima(yb, sb, seed = 1, B = 2)), "B = 2.7" = quote(pima(yb, sb, seed = 1, B = 5000.7)), "B = 1e9 (memory)" = quote("skipped"),
  "lower = 0.05 (most draws above)" = quote(pima(yb, sb, seed = 1, lower = 0.05)), "lower = 0.3" = quote(pima(yb, sb, seed = 1, lower = 0.3, B = 5000)), "upper = 0.01" = quote(pima(yb, sb, seed = 1, upper = 0.01)),
  "rnd user: negative values" = quote(pima(yb, sb, seed = 1, rnd = rep(-0.5, 5000))), "rnd user: has NA" = quote(pima(yb, sb, seed = 1, rnd = c(NA, runif(4999)))), "rnd user: length 3" = quote(pima(yb, sb, seed = 1, rnd = c(0.1, 0.2, 0.3))),
  "maxit1 = 2 (series cut short)" = quote(pima(yb, sb, seed = 1, maxit1 = 2)), "maxit1 = 20" = quote(pima(yb, sb, seed = 1, maxit1 = 20)), "maxit2 = 2" = quote(pima(yb, sb, seed = 1, maxit2 = 2)), "eps = 0.1" = quote(pima(yb, sb, seed = 1, eps = 0.1)),
  "parallel = 1000" = quote(pima(yb, sb, seed = 1, parallel = 1000, B = 5000)), "parallel = TRUE" = quote(pima(yb, sb, seed = 1, parallel = TRUE, B = 5000)))
ref <- g4(pima(yb, sb, seed = 1)); cat("reference bcg seed 1:", f(ref), "\n")
for (nm in names(X)) { cat(nm, ":\n"); t0 <- proc.time()[3]; r <- run(eval(X[[nm]])); if (is.list(r)) cat("   lpi upi lci uci:", f(g4(r)), " tau2h", f(r$tau2h), " draws: zero", sum(r$rnd == 0, na.rm = TRUE), "Inf", sum(is.infinite(r$rnd)), "NA", sum(is.na(r$rnd)), " sec", round(proc.time()[3] - t0, 1), "\n") }
cat("\n==== I. cima(method = 'boot') equals the CI of pima ====\n")
a <- pima(yb, sb, seed = 3); b <- cima(yb, sb, seed = 3); cat(f(c(a$lci, a$uci)), "|", f(c(b$lci, b$uci)), "\n"); print(b)
cat("DONE\n")
