# lane B (pimeta 1.1.4): unit/scale, row order, location, boundaries, bad input  -- closed-form methods and tau2h
suppressMessages({library(pimeta); library(metafor)})
cat("pimeta", tryCatch(as.character(packageVersion("pimeta")), error = function(e) "source"), "metafor", as.character(packageVersion("metafor")), R.version.string, "\n")
options(digits = 10, width = 200)
run <- function(expr) withCallingHandlers(tryCatch(expr, error = function(e) { cat("  [ERROR]", conditionMessage(e), "\n"); NULL }),
  warning = function(w) { cat("  [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning") })
f <- function(x) paste(formatC(as.numeric(x), digits = 9, format = "g"), collapse = " ")
dat <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
D <- list(bcg = list(y = as.numeric(dat$yi), se = sqrt(as.numeric(dat$vi))))
sbp <- tryCatch(get(data(sbp, package = "pimeta")), error = function(e) NULL, warning = function(w) NULL); if (!is.null(sbp)) D$sbp <- list(y = sbp$y, se = sbp$sigmak)
set.seed(11); se5 <- c(0.11, 0.25, 0.18, 0.32, 0.15); D$k5 <- list(y = c(0.21, 0.55, -0.10, 0.40, 0.32), se = se5)
D$k3 <- list(y = c(0.10, 0.45, 0.30), se = c(0.12, 0.20, 0.15))
D$k4 <- list(y = c(0.10, 0.45, 0.30, -0.05), se = c(0.12, 0.20, 0.15, 0.10))
scales <- c(1e-4, 1e-2, 1, 1e3, 1e6)
cat("\n==== A. pima closed-form methods: limits divided by s (should not depend on s) ====\n")
for (nm in names(D)) { y <- D[[nm]]$y; se <- D[[nm]]$se
  for (m in c("HTS", "HK", "SJ", "KR", "APX")) for (s in scales) { r <- run(pima(y*s, se*s, method = m))
    if (!is.null(r)) cat(sprintf("%-4s %-4s s=%-6g lpi/s upi/s lci/s uci/s tau2/s^2 nup: %s\n", nm, m, s, f(c(r$lpi/s, r$upi/s, r$lci/s, r$uci/s, r$tau2h/s^2, r$nup)))) } }
cat("\n==== B. cima methods over scales ====\n")
for (nm in names(D)) { y <- D[[nm]]$y; se <- D[[nm]]$se
  for (m in c("DL", "HK", "SJ", "KR", "APX", "PL", "BC")) for (s in scales) { r <- run(cima(y*s, se*s, method = m))
    if (!is.null(r)) cat(sprintf("%-4s %-4s s=%-6g lci/s uci/s tau2/s^2: %s\n", nm, m, s, f(c(r$lci/s, r$uci/s, r$tau2h/s^2)))) } }
cat("\n==== C. tau2h estimators over scales (tau2/s^2), and metafor at tight tolerance on s=1 ====\n")
ms <- c("DL", "VC", "PM", "HM", "HS", "ML", "REML", "AREML", "SJ", "SJ2", "EB", "BM")
mf <- c(DL = "DL", VC = "HE", PM = "PM", HS = "HS", ML = "ML", REML = "REML", SJ = "SJ", EB = "EB")
for (nm in names(D)) { y <- D[[nm]]$y; se <- D[[nm]]$se
  for (m in ms) { v <- sapply(scales, function(s) { r <- run(tau2h(y*s, se*s, method = m)); if (is.null(r)) NA else r$tau2h/s^2 })
    ref <- if (m %in% names(mf)) run(rma(y, sei = se, method = mf[[m]], control = list(threshold = 1e-13, maxiter = 10000, tol = 1e-13))$tau2) else NA_real_; if (is.null(ref)) ref <- NA_real_
    cat(sprintf("%-4s %-6s %s | metafor %s | max rel spread %.3g\n", nm, m, f(v), f(ref), (max(v) - min(v))/max(abs(v), 1e-300))) } }
cat("\n==== C2. tau2h CI (methodci ML / REML) over scales: lci/s^2 uci/s^2 ====\n")
for (nm in c("bcg", "k5")) { y <- D[[nm]]$y; se <- D[[nm]]$se
  for (mc in c("ML", "REML")) for (s in scales) { r <- run(tau2h(y*s, se*s, method = "DL", methodci = mc)); cat(nm, mc, "s=", s, f(c(r$tau2h, r$lci, r$uci)/s^2), "\n") } }
cat("\n==== D. row order (reverse, random permutation): max abs diff of lpi upi lci uci tau2h ====\n")
set.seed(3)
for (nm in names(D)) { y <- D[[nm]]$y; se <- D[[nm]]$se; p <- sample(length(y))
  for (m in c("HTS", "HK", "SJ", "KR", "APX")) { a <- pima(y, se, method = m); b <- run(pima(y[p], se[p], method = m)); c2 <- run(pima(rev(y), rev(se), method = m))
    g <- function(r) unlist(r[c("lpi", "upi", "lci", "uci", "tau2h")]); cat(nm, m, "perm", formatC(max(abs(g(a) - g(b))), digits = 3), "rev", formatC(max(abs(g(a) - g(c2))), digits = 3), "\n") }
  for (m in c("PL", "BC")) { a <- cima(y, se, method = m); b <- run(cima(y[p], se[p], method = m)); g <- function(r) unlist(r[c("lci", "uci", "tau2h")]); cat(nm, m, "perm", formatC(max(abs(g(a) - g(b))), digits = 3), "\n") }
  v <- sapply(ms, function(m) abs(tau2h(y, se, method = m)$tau2h - tau2h(y[p], se[p], method = m)$tau2h)); cat(nm, "tau2h perm max diff", formatC(max(v), digits = 3), names(v)[which.max(v)], "\n") }
cat("\n==== E. location shift y + c (limits minus c should not change) ====\n")
for (cc in c(0, 100, 1e4, 1e8)) { y <- D$bcg$y + cc; se <- D$bcg$se
  for (m in c("HTS", "HK", "SJ", "KR", "APX")) { r <- run(pima(y, se, method = m)); cat(sprintf("c=%-6g %-4s %s\n", cc, m, f(c(r$lpi - cc, r$upi - cc, r$lci - cc, r$uci - cc, r$tau2h)))) }
  for (m in c("PL", "BC")) { r <- run(cima(y, se, method = m)); if (!is.null(r)) cat(sprintf("c=%-6g %-4s %s\n", cc, m, f(c(r$lci - cc, r$uci - cc, r$tau2h)))) }
  cat("  tau2h:", f(sapply(ms, function(m) { r <- run(tau2h(y, se, method = m)); if (is.null(r)) NA else r$tau2h })), "\n") }
cat("\n==== F. few studies ====\n")
for (k in 1:3) { y <- c(0.1, 0.5, 0.3)[1:k]; se <- c(0.1, 0.2, 0.15)[1:k]; cat("k =", k, "\n")
  for (m in c("HTS", "HK", "SJ", "KR", "APX")) { r <- run(pima(y, se, method = m)); if (!is.null(r)) cat("  ", m, f(c(r$lpi, r$upi, r$lci, r$uci, r$tau2h, r$nup, r$nuc)), "\n") }
  for (m in c("PL", "BC")) { r <- run(cima(y, se, method = m)); if (!is.null(r)) cat("  ", m, f(c(r$lci, r$uci, r$tau2h)), "\n") }
  cat("  tau2h:", f(sapply(ms, function(m) { r <- run(tau2h(y, se, method = m)); if (is.null(r)) NA else r$tau2h })), "\n") }
cat("\n==== G. identical effects / identical se / tau2 = 0 boundary ====\n")
G <- list(ident_y = list(y = rep(0.3, 5), se = c(0.1, 0.2, 0.15, 0.3, 0.12)), ident_se = list(y = c(0.1, 0.5, 0.3, 0.2, 0.6), se = rep(0.2, 5)),
  homog = list(y = c(0.10, 0.12, 0.09, 0.11, 0.10), se = c(0.20, 0.25, 0.30, 0.20, 0.22)), ident_both = list(y = rep(0.3, 4), se = rep(0.2, 4)))
for (nm in names(G)) { y <- G[[nm]]$y; se <- G[[nm]]$se; cat(nm, "\n")
  for (m in c("HTS", "HK", "SJ", "KR", "APX")) { r <- run(pima(y, se, method = m)); if (!is.null(r)) cat("  ", m, f(c(r$lpi, r$upi, r$lci, r$uci, r$tau2h, r$vmuhat, r$nup, r$nuc)), "\n") }
  for (m in c("PL", "BC")) { r <- run(cima(y, se, method = m)); if (!is.null(r)) cat("  ", m, f(c(r$lci, r$uci, r$tau2h)), "\n") }
  cat("  tau2h:", f(sapply(ms, function(m) { r <- run(tau2h(y, se, method = m)); if (is.null(r)) NA else r$tau2h })), "\n")
  cat("  metafor knha CI:", f(run({ fit <- rma(y, sei = se, method = "REML", test = "knha"); c(fit$ci.lb, fit$ci.ub, fit$tau2) })), "\n") }
cat("\n==== H. bad input ====\n")
y <- D$k5$y; se <- D$k5$se
bad <- list("NA in y" = quote(pima(c(y[1:4], NA), se, method = "HTS")), "NA in se" = quote(pima(y, c(se[1:4], NA), method = "HTS")),
  "se = 0 (one)" = quote(pima(y, c(0, se[2:5]), method = "HTS")), "se = 0 HK" = quote(pima(y, c(0, se[2:5]), method = "HK")), "se = 0 boot" = quote(pima(y, c(0, se[2:5]), method = "boot", B = 5000, seed = 1)),
  "se = 0 cima PL" = quote(cima(y, c(0, se[2:5]), method = "PL")), "se = 0 tau2h DL" = quote(tau2h(y, c(0, se[2:5]), method = "DL")), "se = 0 tau2h PM" = quote(tau2h(y, c(0, se[2:5]), method = "PM")),
  "negative se" = quote(pima(y, c(-0.1, se[2:5]), method = "HTS")), "Inf se" = quote(pima(y, c(Inf, se[2:5]), method = "HTS")),
  "length mismatch" = quote(pima(y, se[1:4], method = "HTS")), "v only" = quote(pima(y, v = se^2, method = "HTS")), "se and v both (v wrong)" = quote(pima(y, se, v = se^2*100, method = "HTS")),
  "negative v" = quote(pima(y, v = c(-0.01, se[2:5]^2), method = "HTS")),
  "alpha 0" = quote(pima(y, se, alpha = 0, method = "HTS")), "alpha 1" = quote(pima(y, se, alpha = 1, method = "HTS")), "alpha 0.5" = quote(pima(y, se, alpha = 0.5, method = "HTS")),
  "alpha 1e-12" = quote(pima(y, se, alpha = 1e-12, method = "HTS")), "alpha 95 (percent typed)" = quote(pima(y, se, alpha = 95, method = "HTS")), "alpha 0.95 (level typed)" = quote(pima(y, se, alpha = 0.95, method = "HTS")),
  "alpha vector" = quote(pima(y, se, alpha = c(0.05, 0.1), method = "HTS")), "character y" = quote(pima(as.character(y), se, method = "HTS")),
  "factor y" = quote(pima(factor(y), se, method = "HTS")), "method CL" = quote(pima(y, se, method = "CL")), "maxiter 2 REML" = quote(pima(y, se, method = "HK", maxiter = 2)),
  "tiny+huge variances" = quote(pima(y, c(1e-8, 1, 1e4, 0.2, 0.1), method = "HK")), "huge variances" = quote(pima(y, se*1e150, method = "HTS")), "tiny variances" = quote(pima(y, se*1e-150, method = "HTS")),
  "huge y HK" = quote(pima(y*1e150, se*1e150, method = "HK")), "tiny HK" = quote(pima(y*1e-150, se*1e-150, method = "HK")))
for (nm in names(bad)) { cat(nm, ":\n"); r <- run(eval(bad[[nm]])); if (!is.null(r)) cat("   lpi upi lci uci tau2h:", f(unlist(r[c("lpi", "upi", "lci", "uci", "tau2h")])), "\n") }
cat("\n==== I. print / plot ====\n")
r <- pima(D$bcg$y, D$bcg$se, method = "KR", alpha = 0.1); print(r); print(r, trans = "exp")
r2 <- cima(D$bcg$y, D$bcg$se, method = "PL", alpha = 0.1); print(r2)
print(tau2h(D$bcg$y, D$bcg$se, method = "REML", methodci = "REML", alpha = 0.1))
pdf(NULL); p <- run(plot(pima(D$bcg$y, D$bcg$se, method = "HTS", alpha = 0.2))); 
lab <- run({ pp <- ggplot2::ggplot_build(ggplot2::last_plot()); ggplot2::last_plot()$scales$get_scales("y")$labels }); print(lab)
cat("DONE\n")
