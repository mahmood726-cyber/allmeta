# lane B (pimeta 1.1.4): how large is the unit dependence at realistic unit sizes? (REML-based PI, PL/BC CI, PM, ML, EB, AREML, SJ2, BM)
suppressMessages({library(pimeta); library(metafor)})
options(digits = 10, width = 220)
f <- function(x) paste(formatC(as.numeric(x), digits = 7, format = "g"), collapse = " ")
q <- function(expr) tryCatch(suppressWarnings(expr), error = function(e) NULL)
cat("pimeta", tryCatch(as.character(packageVersion("pimeta")), error = function(e) "source"), "\n")
# tight references (unit-free): REML / ML by metafor at threshold 1e-14; PL by direct profile likelihood with tight roots
pl_ref <- function(y, se, alpha = 0.05, bart = FALSE) {
  ll <- function(mu, t2) -0.5*sum(log(se^2 + t2)) - 0.5*sum((y - mu)^2/(se^2 + t2))
  s2 <- mean(se^2) + var(y)
  t2mu <- function(mu) optimize(function(t) ll(mu, t), c(0, 100*s2), maximum = TRUE, tol = 1e-12*s2)$maximum
  prof <- function(mu) { t <- t2mu(mu); max(ll(mu, t), ll(mu, 0)) }
  tprof <- function(mu) { t <- t2mu(mu); if (ll(mu, 0) > ll(mu, t)) 0 else t }
  fit <- rma(y, sei = se, method = "ML", control = list(threshold = 1e-14, maxiter = 100000)); mu <- as.numeric(fit$beta); l0 <- ll(mu, fit$tau2); sd0 <- sqrt(1/sum(1/(se^2 + fit$tau2)))
  g <- function(m) { c0 <- 0.5; if (bart) { t <- tprof(m); v <- se^2 + t; c0 <- 0.5 + sum(v^-3)/(sum(v^-1)*sum(v^-2)) }; prof(m) - l0 + c0*qchisq(1 - alpha, 1) }
  up <- mu + sd0; while (g(up) > 0) up <- up + sd0; lo <- mu - sd0; while (g(lo) > 0) lo <- lo - sd0
  c(uniroot(g, c(lo, mu), tol = 1e-13*sd0)$root, uniroot(g, c(mu, up), tol = 1e-13*sd0)$root, fit$tau2)
}
dat <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
D <- list(bcg = list(y = as.numeric(dat$yi), se = sqrt(as.numeric(dat$vi))), k5 = list(y = c(0.21, 0.55, -0.10, 0.40, 0.32), se = c(0.11, 0.25, 0.18, 0.32, 0.15)),
  k8 = list(y = c(0.12, 0.31, -0.05, 0.44, 0.28, 0.09, 0.51, 0.20), se = c(0.10, 0.14, 0.12, 0.20, 0.09, 0.16, 0.22, 0.11)))
scales <- c(10, 1, 0.3, 0.1, 0.03, 0.01, 0.001)
cat("\n==== A. three data sets: each method, limits back to unit 1; 'ref' = converged value ====\n")
for (nm in names(D)) { y <- D[[nm]]$y; se <- D[[nm]]$se; k <- length(y)
  fr <- rma(y, sei = se, method = "REML", control = list(threshold = 1e-14, maxiter = 100000)); t2 <- fr$tau2; w <- 1/(se^2 + t2); mu <- sum(w*y)/sum(w); qq <- sum(w*(y - mu)^2)/(k - 1); vm <- max(1, qq)/sum(w)
  cat(sprintf("%s (k=%d, mean se %.3f): ref REML tau2 %s ; ref HK PI %s CI %s\n", nm, k, mean(se), f(t2), f(mu + c(-1, 1)*qt(0.975, k - 2)*sqrt(t2 + vm)), f(mu + c(-1, 1)*qt(0.975, k - 1)*sqrt(vm))))
  p <- pl_ref(y, se); b <- pl_ref(y, se, bart = TRUE); cat("   ref ML tau2", f(p[3]), "; ref PL CI", f(p[1:2]), "; ref BC CI", f(b[1:2]), "\n")
  cat("   ref PM", f(rma(y, sei = se, method = "PM", control = list(tol = 1e-14, maxiter = 10000))$tau2), " ref EB", f(rma(y, sei = se, method = "EB", control = list(tol = 1e-14, threshold = 1e-14, maxiter = 10000))$tau2), "\n")
  for (s in scales) { h <- q(pima(y*s, se*s, method = "HK")); pl <- q(cima(y*s, se*s, method = "PL")); bc <- q(cima(y*s, se*s, method = "BC"))
    cat(sprintf("   unit x%-6g mean se %-8.3g HK: tau2 %s PI %s (width %+.2f%% vs ref) | PL CI %s (width %+.2f%%) | BC CI %s (width %+.2f%%)\n", s, mean(se)*s, f(h$tau2h/s^2), f(c(h$lpi, h$upi)/s),
      100*((h$upi - h$lpi)/s/(2*qt(0.975, k - 2)*sqrt(t2 + vm)) - 1), if (is.null(pl)) "error" else f(c(pl$lci, pl$uci)/s), if (is.null(pl)) NA else 100*((pl$uci - pl$lci)/s/(p[2] - p[1]) - 1),
      if (is.null(bc)) "error" else f(c(bc$lci, bc$uci)/s), if (is.null(bc)) NA else 100*((bc$uci - bc$lci)/s/(b[2] - b[1]) - 1))) }
  for (m in c("PM", "ML", "REML", "AREML", "EB", "SJ2", "BM")) cat(sprintf("   tau2h %-5s /s^2 at units %s : %s\n", m, paste(scales, collapse = " "), f(sapply(scales, function(s) { r <- q(tau2h(y*s, se*s, method = m)); if (is.null(r)) NA else r$tau2h/s^2 })))) }
cat("\n==== B. random data sets (k 3..20, se 0.05-0.5 x unit, tau 0.05-0.6 x unit): share of sets where pimeta differs from the converged value ====\n")
set.seed(4242)
for (unit in c(1, 0.3, 0.1, 0.03, 0.01)) { R <- NULL
  for (i in 1:120) { k <- sample(c(3, 5, 8, 12, 20), 1); se <- runif(k, 0.05, 0.5); tau <- sample(c(0.05, 0.15, 0.3, 0.6), 1); y <- rnorm(k, 0.2, sqrt(tau^2 + se^2)); ys <- y*unit; ss <- se*unit
    fr <- q(rma(y, sei = se, method = "REML", control = list(threshold = 1e-14, maxiter = 100000))); if (is.null(fr)) next
    t2 <- fr$tau2; w <- 1/(se^2 + t2); mu <- sum(w*y)/sum(w); qq <- sum(w*(y - mu)^2)/(k - 1); vm <- max(1, qq)/sum(w); wref <- 2*qt(0.975, k - 2)*sqrt(t2 + vm)
    h <- q(pima(ys, ss, method = "HK")); p <- q(pl_ref(y, se)); pl <- q(cima(ys, ss, method = "PL")); pm <- q(tau2h(ys, ss, method = "PM")$tau2h/unit^2); pmr <- q(rma(y, sei = se, method = "PM", control = list(tol = 1e-14, maxiter = 10000))$tau2)
    R <- rbind(R, c(hk = if (is.null(h)) NA else abs((h$upi - h$lpi)/unit/wref - 1), pl = if (is.null(pl) || is.null(p)) NA else abs((pl$uci - pl$lci)/unit/(p[2] - p[1]) - 1), plzero = if (is.null(pl)) NA else as.numeric(pl$uci == pl$lci),
      pm = if (is.null(pm) || is.null(pmr)) NA else abs(pm - pmr)/max(pmr, 1e-3), reml0 = if (is.null(h)) NA else as.numeric(h$tau2h == tau2h(ys, ss, method = "DL")$tau2h & t2 > 0 & abs(t2 - h$tau2h/unit^2) > 1e-6*t2))) }
  R <- as.data.frame(R)
  cat(sprintf("unit x%-5g n=%d | HK PI width off by >1%%: %.0f%%, >5%%: %.0f%%, max %.1f%% | REML returned = DL start (no iteration): %.0f%% | PL CI width off >1%%: %.0f%%, >5%%: %.0f%%, zero-width CI: %.0f%%, max %.1f%% | PM off by >1%% (of max(tau2, 0.001)): %.0f%%, >10%%: %.0f%%\n", unit, nrow(R),
    100*mean(R$hk > 0.01, na.rm = TRUE), 100*mean(R$hk > 0.05, na.rm = TRUE), 100*max(R$hk, na.rm = TRUE), 100*mean(R$reml0, na.rm = TRUE), 100*mean(R$pl > 0.01, na.rm = TRUE), 100*mean(R$pl > 0.05, na.rm = TRUE), 100*mean(R$plzero, na.rm = TRUE), 100*max(R$pl, na.rm = TRUE),
    100*mean(R$pm > 0.01, na.rm = TRUE), 100*mean(R$pm > 0.1, na.rm = TRUE))) }
cat("DONE\n")
