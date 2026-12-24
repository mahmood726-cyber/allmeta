# lane B (pimeta 1.1.4): against metafor and closed forms; convert_bin; pwchisq; i2h
suppressMessages({library(pimeta); library(metafor)})
options(digits = 10, width = 200)
run <- function(expr) withCallingHandlers(tryCatch(expr, error = function(e) { cat("  [ERROR]", conditionMessage(e), "\n"); NULL }),
  warning = function(w) { cat("  [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning") })
f <- function(x) paste(formatC(as.numeric(x), digits = 9, format = "g"), collapse = " ")
dat <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); yb <- as.numeric(dat$yi); sb <- sqrt(as.numeric(dat$vi))
cat("==== A. HTS closed form ====\n")
r <- pima(yb, sb, method = "HTS"); k <- length(yb); fit <- rma(yb, sei = sb, method = "DL")
cat("pimeta HTS:", f(c(r$lpi, r$upi, r$lci, r$uci)), "\nclosed form mu +/- t_{k-2} sqrt(tau2 + se^2):", f(c(fit$beta + c(-1, 1)*qt(0.975, k - 2)*sqrt(fit$tau2 + fit$se^2))), "\n")
cat("note CI: pimeta HTS/cima DL uses t_{k-1}:", f(c(fit$beta + c(-1, 1)*qt(0.975, k - 1)*fit$se)), " z:", f(c(fit$ci.lb, fit$ci.ub)), "\n")
cat("\n==== B. HK / APX vs metafor (REML at tight tolerance) ====\n")
cmp <- function(y, se, tag) {
  fk <- rma(y, sei = se, method = "REML", test = "knha", control = list(threshold = 1e-13, maxiter = 10000)); fa <- rma(y, sei = se, method = "REML", test = "adhoc", control = list(threshold = 1e-13, maxiter = 10000))
  fz <- rma(y, sei = se, method = "REML", control = list(threshold = 1e-13, maxiter = 10000)); k <- length(y)
  h <- pima(y, se, method = "HK"); a <- pima(y, se, method = "APX")
  cat(tag, "\n  pimeta HK  ci:", f(c(h$lci, h$uci)), " pi:", f(c(h$lpi, h$upi)), " tau2:", f(h$tau2h), "\n")
  cat("  metafor knha ci:", f(c(fk$ci.lb, fk$ci.ub)), " adhoc ci:", f(c(fa$ci.lb, fa$ci.ub)), " tau2:", f(fk$tau2), " HK q = se.knha^2/se^2:", f((fk$se/fz$se)^2), "\n")
  cat("  P-R HK pi from metafor pieces (t_{k-2}, knha se):", f(c(fk$beta) + c(-1, 1)*qt(0.975, k - 2)*sqrt(fk$tau2 + fk$se^2)), " with adhoc se:", f(c(fa$beta) + c(-1, 1)*qt(0.975, k - 2)*sqrt(fa$tau2 + fa$se^2)), "\n")
  cat("  pimeta APX ci:", f(c(a$lci, a$uci)), " pi:", f(c(a$lpi, a$upi)), "  from metafor pieces ci t_{k-1}:", f(c(fz$beta) + c(-1, 1)*qt(0.975, k - 1)*fz$se), " pi t_{k-2}:", f(c(fz$beta) + c(-1, 1)*qt(0.975, k - 2)*sqrt(fz$tau2 + fz$se^2)), "\n")
}
cmp(yb, sb, "BCG")
cmp(c(0.10, 0.12, 0.09, 0.11, 0.10), c(0.20, 0.25, 0.30, 0.20, 0.22), "homogeneous k=5 (q < 1)")
cmp(c(0.21, 0.25, 0.10, 0.30, 0.32, 0.18), c(0.11, 0.25, 0.18, 0.32, 0.15, 0.2), "mild k=6 (q < 1)")
cmp(c(0.21, 0.55, -0.10, 0.40, 0.32), c(0.11, 0.25, 0.18, 0.32, 0.15), "k5")
cat("\n==== C. tau2 estimators vs metafor on random data sets (three unit scales) ====\n")
set.seed(20261224)
mf <- c(DL = "DL", VC = "HE", PM = "PM", HS = "HS", ML = "ML", REML = "REML", SJ = "SJ", EB = "EB")
for (unit in c(1, 0.05, 0.001, 30)) {
  out <- NULL
  for (i in 1:150) { k <- sample(c(3, 4, 5, 6, 8, 10, 15, 25), 1); se <- runif(k, 0.05, 0.5); tau <- sample(c(0, 0.05, 0.15, 0.3, 0.6), 1); y <- rnorm(k, 0.2, sqrt(tau^2 + se^2))
    y <- y*unit; se <- se*unit
    for (m in names(mf)) { a <- tryCatch(suppressWarnings(tau2h(y, se, method = m)$tau2h), error = function(e) NA)
      b <- tryCatch(suppressWarnings(rma(y, sei = se, method = mf[[m]], control = list(threshold = 1e-14, maxiter = 100000, tol = 1e-14))$tau2), error = function(e) NA)
      out <- rbind(out, data.frame(i = i, k = k, m = m, a = a/unit^2, b = b/unit^2)) } }
  out$rel <- abs(out$a - out$b)/pmax(out$b, 1e-12); out$abs <- abs(out$a - out$b)
  cat("unit scale", unit, "(tau2 shown on unit 1 scale)\n")
  for (m in names(mf)) { o <- out[out$m == m & !is.na(out$a) & !is.na(out$b), ]; pos <- o[o$b > 1e-8, ]
    cat(sprintf("  %-5s n=%d  max abs diff %.3g  max rel diff (metafor>0) %.3g  median rel %.3g  n rel>1%% %d  n rel>10%% %d  pimeta 0 but metafor>1e-6: %d  pimeta>1e-6 but metafor 0: %d  NA pimeta %d\n", m, nrow(o), max(o$abs), max(pos$rel), median(pos$rel), sum(pos$rel > 0.01), sum(pos$rel > 0.1), sum(o$a == 0 & o$b > 1e-6), sum(o$a > 1e-6 & o$b == 0), sum(is.na(out$a[out$m == m])))) }
  w <- out[out$m %in% c("REML", "PM", "ML") & !is.na(out$rel) & out$b > 1e-8, ]; w <- w[order(-w$rel), ][1:6, ]; print(w, row.names = FALSE)
}
cat("\n==== C2. effect of the early REML stop on the HK prediction interval (relative to PI width), same random sets ====\n")
set.seed(99)
for (unit in c(1, 0.05, 0.001)) { d <- NULL
  for (i in 1:300) { k <- sample(c(3, 5, 8, 12, 20), 1); se <- runif(k, 0.05, 0.5); tau <- sample(c(0.05, 0.15, 0.3, 0.6), 1); y <- rnorm(k, 0.2, sqrt(tau^2 + se^2)); y <- y*unit; se <- se*unit
    h <- tryCatch(pima(y, se, method = "HK"), error = function(e) NULL); if (is.null(h)) next
    fz <- tryCatch(suppressWarnings(rma(y, sei = se, method = "REML", control = list(threshold = 1e-14, maxiter = 100000))), error = function(e) NULL); if (is.null(fz)) next
    w <- 1/(se^2 + fz$tau2); mu <- sum(w*y)/sum(w); q <- sum(w*(y - mu)^2)/(k - 1); vm <- max(1, q)/sum(w); hw <- qt(0.975, k - 2)*sqrt(fz$tau2 + vm)
    d <- rbind(d, c(k = k, relw = abs((h$upi - h$lpi) - 2*hw)/(2*hw), tau2p = h$tau2h/unit^2, tau2m = fz$tau2/unit^2)) }
  d <- as.data.frame(d); cat(sprintf("unit %g: n=%d  PI width rel diff: median %.3g  90%% %.3g  max %.3g  share > 1%%: %.3f  share > 5%%: %.3f\n", unit, nrow(d), median(d$relw), quantile(d$relw, 0.9), max(d$relw), mean(d$relw > 0.01), mean(d$relw > 0.05))) }
cat("\n==== D. convert_bin vs metafor::escalc ====\n")
m1 <- c(12, 0, 5, 10, 0, 20, 3); n1 <- c(50, 40, 30, 10, 25, 20, 60); m2 <- c(20, 3, 0, 8, 0, 20, 9); n2 <- c(50, 40, 30, 10, 25, 20, 60)
for (ty in c("logOR", "logRR", "RD")) { a <- run(convert_bin(m1, n1, m2, n2, type = ty)); ms <- c(logOR = "OR", logRR = "RR", RD = "RD")[[ty]]
  e0 <- escalc(measure = ms, ai = m1, n1i = n1, ci = m2, n2i = n2); e1 <- escalc(measure = ms, ai = m1, n1i = n1, ci = m2, n2i = n2, add = 0.5, to = "all")
  print(data.frame(type = ty, m1, n1, m2, n2, pimeta_y = a$y, pimeta_se = a$se, escalc_y = as.numeric(e0$yi), escalc_se = sqrt(as.numeric(e0$vi)), escalc_all_y = as.numeric(e1$yi), escalc_all_se = sqrt(as.numeric(e1$vi)))) }
cat("events > n:\n"); print(run(convert_bin(c(12, 60), c(50, 50), c(20, 10), c(50, 50), type = "logOR"))); print(run(convert_bin(c(12, 60), c(50, 50), c(20, 10), c(50, 50), type = "RD")))
cat("n = 0:\n"); print(run(convert_bin(c(0, 5), c(0, 50), c(0, 10), c(0, 50), type = "RD"))); print(run(convert_bin(c(0, 5), c(0, 50), c(0, 10), c(0, 50), type = "logRR")))
cat("non-integer / NA:\n"); print(run(convert_bin(c(1.5, NA), c(50, 50), c(20, 10), c(50, 50), type = "logOR")))
cat("\n==== E. pwchisq edge cases ====\n")
cat("chisq_3 at 2.5: pwchisq", f(run(pwchisq(2.5, lambda = 1, nu = 3))), " pchisq", f(pchisq(2.5, 3)), "\n")
cat("lambda c(1,2,3), nu 1 at 4:", f(run(pwchisq(4, lambda = c(1, 2, 3), nu = c(1, 1, 1), delta = c(0, 0, 0)))), "\n")
cat("first lambda 0:", f(run(pwchisq(1, lambda = c(0, 1), nu = c(1, 1), delta = c(0, 0)))), "\n")
cat("second lambda 0:", f(run(pwchisq(1, lambda = c(1, 0), nu = c(1, 1), delta = c(0, 0)))), "\n")
cat("third lambda 0:", f(run(pwchisq(1, lambda = c(1, 2, 0), nu = c(1, 1, 1), delta = c(0, 0, 0)))), "\n")
cat("first nu 0:", f(run(pwchisq(1, lambda = c(1, 2), nu = c(0, 1), delta = c(0, 0)))), "\n")
cat("nu 1.5 (non-integer df) at 2:", f(run(pwchisq(2, lambda = 1, nu = 1.5))), " pchisq(2,1.5)", f(pchisq(2, 1.5)), " pchisq(2,1)", f(pchisq(2, 1)), "\n")
cat("nu 2.9:", f(run(pwchisq(2, lambda = 1, nu = 2.9))), " pchisq(2,2.9)", f(pchisq(2, 2.9)), " pchisq(2,2)", f(pchisq(2, 2)), "\n")
cat("x = 0:", f(run(pwchisq(0, lambda = c(1, 2), nu = c(1, 1), delta = c(0, 0)))), "\n")
cat("vector x:", f(run(pwchisq(c(1, 2), lambda = 1, nu = 3))), "\n")
cat("wide lambda ratio 1e4, k=20, at mean: ", f(run(pwchisq(sum(10^seq(0, 4, length.out = 20)), lambda = 10^seq(0, 4, length.out = 20), nu = rep(1, 20), delta = rep(0, 20)))), "\n")
cat("wide lambda ratio 1e6, k=60: ", f(run(pwchisq(sum(10^seq(0, 6, length.out = 60)), lambda = 10^seq(0, 6, length.out = 60), nu = rep(1, 60), delta = rep(0, 60)))), "\n")
cat("wide lambda ratio 1e8, k=120 (underflow of the leading constant?): ", f(run(pwchisq(sum(10^seq(0, 8, length.out = 120)), lambda = 10^seq(0, 8, length.out = 120), nu = rep(1, 120), delta = rep(0, 120), maxit1 = 2000))), "\n")
cat("noncentral: lambda 1 nu 3 delta 2 at 4:", f(run(pwchisq(4, lambda = 1, nu = 3, delta = 2))), " pchisq ncp:", f(pchisq(4, 3, ncp = 2)), "\n")
cat("\n==== F. i2h ====\n")
fit <- rma(yb, sei = sb, method = "DL"); cat("i2h(se, tau2_DL):", f(i2h(sb, fit$tau2)), " metafor I2:", f(fit$I2), "\n")
cat("i2h vector tau2:", f(run(i2h(sb, c(0, 0.1, 0.3)))), " negative tau2:", f(run(i2h(sb, -0.01))), " k=1:", f(run(i2h(0.2, 0.1))), " se 0:", f(run(i2h(c(0, 0.1, 0.2), 0.1))), "\n")
cat("\n==== G. SJ / KR pieces from independent formulas ====\n")
y <- yb; se <- sb; k <- length(y); t2 <- rma(y, sei = se, method = "REML", control = list(threshold = 1e-14, maxiter = 100000))$tau2
w <- 1/(se^2 + t2); mu <- sum(w*y)/sum(w); X <- matrix(1, k, 1); W <- diag(w); H <- X %*% solve(t(X) %*% W %*% X) %*% t(X) %*% W
vsj <- sum(w^2*(y - mu)^2/(1 - diag(H)))/sum(w)^2; s <- pima(y, se, method = "SJ")
cat("SJ variance: pimeta", f(s$vmuhat), " HC2-type sum w^2 e^2/(1-h_ii) / (sum w)^2:", f(vsj), "\n")
P <- W - W %*% X %*% solve(t(X) %*% W %*% X) %*% t(X) %*% W; IE <- 0.5*sum(diag(P %*% P)); Phi <- 1/sum(w)
PhiA <- Phi + 2*Phi^2*(sum(w^3) - sum(w^2)^2/sum(w))/IE; nuSat <- 2*IE*(sum(w)/sum(w^2))^2; kr <- pima(y, se, method = "KR")
cat("KR variance: pimeta", f(kr$vmuhat), " Kenward-Roger adjusted (independent matrix form):", f(PhiA), "\n")
cat("KR df (nuc): pimeta", f(kr$nuc), "  2*IE/(PhiA*sum w^2)^2:", f(2*IE/(PhiA*sum(w^2))^2), "  Satterthwaite with unadjusted Phi 2*IE*(sum w/sum w^2)^2:", f(nuSat), "\n")
cat("DONE\n")
