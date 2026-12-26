# R reference for HTA Pro advancedMeta.js (class AdvancedMetaAnalysis): three-level model, component NMA,
# the random-effects helpers, cluster-robust variance and the network meta-regression helper.
# Run: Rscript hta-advancedmeta-r-validation.R > hta-advancedmeta-r-validation.json   (R >= 4.3, metafor >= 4.6)
#
# References
#   three-level : metafor::rma.mv(yi, vi, random = ~ 1 | study/effect), then the exact optimum: the same
#                 (restricted) likelihood written out with the full covariance matrix and maximised with
#                 nlminb from rma.mv's solution and three other starts on data scaled to unit spread
#                 (rma.mv's default stopping rule is absolute and stops early on small-unit data).
#   component NMA: weighted least squares written out in base R with the method-of-moments (DerSimonian-Laird)
#                 tau2 for a regression model, tau2 = max(0, (QE - (n - p)) / (tr(W) - tr((X'WX)^-1 X'W^2 X)));
#                 coefficients cross-checked with metafor::rma(mods = X, intercept = FALSE, tau2 = .).
#   random effects: metafor::rma (DL, REML, PM) refitted at the exact root of each estimating equation.
#   robust variance: independent base-R sandwich estimator (CR0, CR1, CR2 with the working-model adjustment
#                 matrices of Bell-McCaffrey / Tipton 2015) -- not the robumeta or clubSandwich packages.
suppressMessages(library(metafor))
set.seed(20261216)
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 17, format = "g"))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
sarr <- function(x) paste0("[", paste0('"', x, '"', collapse = ","), "]")

# ---------------- three-level ----------------
ll3 <- function(par, y, v, grp, reml) { st <- grp          # par = c(tauB, tauW) on the SD scale
  V <- diag(v + par[2]^2, length(y)) + par[1]^2 * outer(st, st, "==")
  U <- chol(V); Vi <- chol2inv(U); one <- rep(1, length(y))
  a <- sum(Vi); mu <- sum(Vi %*% y) / a; r <- y - mu
  dev <- 2 * sum(log(diag(U))) + drop(t(r) %*% Vi %*% r) + if (reml) log(a) else 0
  dev
}
fit3 <- function(y, v, st, reml) {
  s <- sd(y); if (!is.finite(s) || s == 0) s <- 1
  ys <- (y - mean(y)) / s; vs <- v / s^2
  eff <- seq_along(y)
  starts <- list(c(0.5, 0.5), c(0.01, 1), c(1, 0.01), c(0, 0))
  m <- tryCatch(suppressWarnings(rma.mv(ys, vs, random = ~ 1 | st/eff, method = if (reml) "REML" else "ML")), error = function(e) NULL)
  if (!is.null(m)) starts <- c(list(sqrt(m$sigma2)), starts)
  best <- NULL
  for (s0 in starts) {
    o <- nlminb(s0, ll3, y = ys, v = vs, grp = st, reml = reml, lower = c(0, 0), control = list(rel.tol = 1e-15, x.tol = 1e-13, iter.max = 2000, eval.max = 4000))
    o <- nlminb(o$par, ll3, y = ys, v = vs, grp = st, reml = reml, lower = c(0, 0), control = list(rel.tol = 1e-15, x.tol = 1e-13))
    if (is.null(best) || o$objective < best$objective - 1e-13) best <- o
  }
  tb <- best$par[1]^2 * s^2; tw <- best$par[2]^2 * s^2
  if (length(unique(st)) == length(y)) { tb <- tb + tw; tw <- 0 }       # one effect per study: only the sum is identified
  V <- diag(v + tw, length(y)) + tb * outer(st, st, "==")
  Vi <- solve(V); a <- sum(Vi); mu <- sum(Vi %*% y) / a
  w <- 1 / v; typ <- (length(y) - 1) * sum(w) / (sum(w)^2 - sum(w^2))
  list(mu = mu, se = sqrt(1 / a), tb = tb, tw = tw, dev = best$objective, i2w = 100 * tw / (tb + tw + typ), i2b = 100 * tb / (tb + tw + typ),
       rma_sigma2 = if (is.null(m)) c(NA, NA) else m$sigma2 * s^2, rma_dev = if (is.null(m)) NA else ll3(sqrt(m$sigma2), ys, vs, st, reml))
}
three <- character(0)
for (i in 1:60) {
  k <- c(2, 3, 4, 5, 6, 8, 10, 15)[1 + i %% 8]
  nj <- if (i %% 10 == 9) rep(1, k) else pmax(1, rpois(k, c(1.5, 3, 5)[1 + i %% 3])); if (all(nj == 1) && i %% 10 != 9) nj[1] <- 2
  st <- rep(seq_len(k), nj); n <- length(st)
  scale <- c(1, 1e-3, 1e3, 1, 0.05)[1 + i %% 5]
  sb <- c(0, 0.3, 0.6, 0.1)[1 + i %% 4]; sw <- c(0.3, 0, 0.5)[1 + (i %/% 4) %% 3]
  v <- runif(n, 0.01, 0.3)
  y <- 0.4 + rnorm(k, 0, sb)[st] + rnorm(n, 0, sw) + rnorm(n, 0, sqrt(v))
  y <- signif(y * scale, 8); v <- signif(v * scale^2, 8)
  f <- lapply(c(TRUE, FALSE), function(reml) fit3(y, v, st, reml))
  one <- function(f) sprintf('{"mu":%s,"se":%s,"tau2Between":%s,"tau2Within":%s,"dev":%s,"I2Level2":%s,"I2Level3":%s,"rma_sigma2":%s,"rma_dev":%s}',
                             num(f$mu), num(f$se), num(f$tb), num(f$tw), num(f$dev), num(f$i2w), num(f$i2b), arr(f$rma_sigma2), num(f$rma_dev))
  three <- c(three, sprintf('{"id":"T%d","study":%s,"yi":%s,"vi":%s,"scale":%s,"REML":%s,"ML":%s}', i, arr(st), arr(y), arr(v), num(scale), one(f[[1]]), one(f[[2]])))
}

# ---------------- component NMA ----------------
wls <- function(y, v, X) {
  w <- 1 / v; XtWX <- t(X) %*% (w * X); bi <- solve(XtWX); b0 <- bi %*% t(X) %*% (w * y)
  QE <- sum(w * (y - X %*% b0)^2); n <- length(y); p <- ncol(X)
  cc <- sum(w) - sum(diag(bi %*% t(X) %*% (w^2 * X)))
  tau2 <- max(0, (QE - (n - p)) / cc)
  w <- 1 / (v + tau2); vb <- solve(t(X) %*% (w * X)); b <- vb %*% t(X) %*% (w * y)
  list(b = drop(b), vb = vb, tau2 = tau2, QE = QE)
}
cnma <- character(0)
for (i in 1:60) {
  nc <- c(2, 3, 4, 5)[1 + i %% 4]; comps <- LETTERS[1:nc]
  inter <- i %% 3 == 0 && nc <= 4
  # treatments: placebo (inactive), single components, pairs, some triples
  trts <- c(list(character(0)), as.list(comps), combn(comps, 2, simplify = FALSE)); if (nc >= 3) trts <- c(trts, list(comps[1:3]))
  n <- sample(c(nc + 4, 12, 20, 30), 1) + if (inter) choose(nc, 2) else 0
  beta <- rnorm(nc, -0.3, 0.3); scale <- c(1, 1e-3, 1e3)[1 + i %% 3]; tau <- c(0, 0.15, 0.4)[1 + (i %/% 3) %% 3]
  repeat {
    pr <- t(sapply(seq_len(n), function(j) sample(length(trts), 2)))
    X <- t(apply(pr, 1, function(p) (comps %in% trts[[p[2]]]) - (comps %in% trts[[p[1]]])))
    if (inter) { cb <- combn(nc, 2); X <- cbind(X, matrix(unlist(lapply(seq_len(n), function(r) apply(cb, 2, function(q) all(comps[q] %in% trts[[pr[r, 2]]]) - all(comps[q] %in% trts[[pr[r, 1]]])))), nrow = n, byrow = TRUE)) }
    if (qr(X)$rank == ncol(X)) break
  }
  v <- runif(n, 0.02, 0.25); bb <- c(beta, if (inter) rnorm(ncol(X) - nc, 0, 0.2))
  y <- signif((drop(X %*% bb) + rnorm(n, 0, tau) + rnorm(n, 0, sqrt(v))) * scale, 8); v <- signif(v * scale^2, 8)
  f <- wls(y, v, X)
  m <- rma(y, v, mods = X, intercept = FALSE, tau2 = f$tau2, test = "z")
  chk <- max(abs(coef(m) - f$b) / sqrt(diag(f$vb)), abs(m$se - sqrt(diag(f$vb))) / m$se)
  pred <- lapply(list(comps[1:2], comps, comps[nc]), function(s) {
    cv <- as.numeric(comps %in% s); if (inter) cv <- c(cv, apply(combn(nc, 2), 2, function(q) as.numeric(all(comps[q] %in% s))))
    c(sum(cv * f$b), sqrt(drop(t(cv) %*% f$vb %*% cv))) })
  lab <- function(p) if (length(trts[[p]]) == 0) "Placebo" else paste(trts[[p]], collapse = "+")
  cnma <- c(cnma, sprintf('{"id":"C%d","model":"%s","components":%s,"treat1":%s,"treat2":%s,"yi":%s,"vi":%s,"beta":%s,"se":%s,"tau2":%s,"QE":%s,"metafor_check":%s,"pred_sets":[%s,%s,%s],"pred":[%s,%s,%s]}',
    i, if (inter) "interaction2" else "additive", sarr(comps), sarr(sapply(pr[, 1], lab)), sarr(sapply(pr[, 2], lab)), arr(y), arr(v), arr(f$b), arr(sqrt(diag(f$vb))), num(f$tau2), num(f$QE), num(chk),
    sarr(comps[1:2]), sarr(comps), sarr(comps[nc]), arr(pred[[1]]), arr(pred[[2]]), arr(pred[[3]])))
}

# ---------------- random-effects helpers ----------------
re <- character(0)
exact_tau2 <- function(y, v, eq) {                 # root of an estimating equation in tau2 (0 if negative at 0)
  if (eq(0) <= 0) return(0)
  hi <- var(y) * 4 + max(v); while (eq(hi) > 0) hi <- hi * 4
  uniroot(eq, c(0, hi), tol = hi * 1e-16)$root
}
for (i in 1:50) {
  k <- c(2, 3, 4, 6, 10, 20, 40)[1 + i %% 7]; scale <- c(1, 1e-3, 1e3)[1 + i %% 3]; tau <- c(0, 0.2, 0.6)[1 + (i %/% 3) %% 3]
  v <- runif(k, 0.01, 0.4); y <- 0.3 + rnorm(k, 0, tau) + rnorm(k, 0, sqrt(v))
  y <- signif(y * scale, 8); v <- signif(v * scale^2, 8)
  reml_eq <- function(t2) { w <- 1 / (v + t2); mu <- sum(w * y) / sum(w); sum(w^2 * ((y - mu)^2 - v - t2)) + sum(w^2) / sum(w) }
  pm_eq <- function(t2) { w <- 1 / (v + t2); mu <- sum(w * y) / sum(w); sum(w * (y - mu)^2) - (k - 1) }
  w <- 1 / v; mu0 <- sum(w * y) / sum(w); Q <- sum(w * (y - mu0)^2)
  t2 <- c(DL = max(0, (Q - (k - 1)) / (sum(w) - sum(w^2) / sum(w))), REML = exact_tau2(y, v, reml_eq), PM = exact_tau2(y, v, pm_eq))
  fits <- sapply(names(t2), function(nm) { m <- rma(y, v, tau2 = t2[[nm]]); sprintf('"%s":{"tau2":%s,"mu":%s,"se":%s}', nm, num(t2[[nm]]), num(coef(m)), num(m$se)) })
  fe <- rma(y, v, method = "FE")
  re <- c(re, sprintf('{"id":"R%d","yi":%s,"vi":%s,"scale":%s,"FE":{"mu":%s,"se":%s},%s}', i, arr(y), arr(v), num(scale), num(coef(fe)), num(fe$se), paste(fits, collapse = ",")))
}

# ---------------- cluster-robust variance (intercept + moderators) ----------------
msqrt_inv <- function(A) { e <- eigen((A + t(A)) / 2); e$vectors %*% diag(ifelse(e$values > 1e-12, 1 / sqrt(e$values), 0), nrow(A)) %*% t(e$vectors) }
rve <- character(0)
for (i in 1:30) {
  J <- c(4, 6, 10, 20)[1 + i %% 4]; nj <- pmax(1, rpois(J, 2.5)); cl <- rep(seq_len(J), nj); n <- length(cl); p <- 1 + i %% 2
  x <- round(rnorm(n), 4); v <- signif(runif(n, 0.02, 0.3), 8); y <- signif(0.2 + 0.3 * x * (p - 1) + rnorm(J, 0, 0.3)[cl] + rnorm(n, 0, sqrt(v)), 8)
  X <- if (p == 2) cbind(1, x) else matrix(1, n, 1); w <- 1 / v
  B <- solve(t(X) %*% (w * X)); b <- B %*% t(X) %*% (w * y); e <- drop(y - X %*% b)
  vc <- lapply(c("CR0", "CR1", "CR2"), function(type) {
    meat <- matrix(0, p, p)
    for (j in seq_len(J)) { idx <- which(cl == j); Xj <- X[idx, , drop = FALSE]; ej <- e[idx]
      A <- switch(type, CR0 = diag(length(idx)), CR1 = diag(sqrt(J / (J - 1)), length(idx)),
                  CR2 = { D <- diag(sqrt(v[idx]), length(idx)); D %*% msqrt_inv(D %*% (diag(v[idx], length(idx)) - Xj %*% B %*% t(Xj)) %*% D) %*% D })   # Pustejovsky & Tipton (2018), working model = diag(vi)
      g <- t(Xj) %*% (w[idx] * (A %*% ej)); meat <- meat + g %*% t(g) }
    sqrt(diag(B %*% meat %*% B)) })
  rve <- c(rve, sprintf('{"id":"V%d","cluster":%s,"x":%s,"yi":%s,"vi":%s,"p":%d,"beta":%s,"se_CR0":%s,"se_CR1":%s,"se_CR2":%s}', i, arr(cl), arr(x), arr(y), arr(v), p, arr(b), arr(vc[[1]]), arr(vc[[2]]), arr(vc[[3]])))
}

# ---------------- network meta-regression helper (treatment-specific slopes, DL tau2) ----------------
nmr <- character(0)
for (i in 1:30) {
  nt <- c(3, 4, 5)[1 + i %% 3]; trt <- LETTERS[1:nt]; n <- sample(c(4 * nt, 6 * nt, 30), 1); scale <- c(1, 1e-2, 1e2)[1 + i %% 3]
  repeat {
    pr <- t(sapply(seq_len(n), function(j) sort(sample(nt, 2)))); x <- round(rnorm(n, 50, 10) * c(1, 0.01, 100)[1 + (i %/% 3) %% 3], 4)
    X0 <- t(apply(pr, 1, function(p) (seq_len(nt)[-1] == p[2]) - (seq_len(nt)[-1] == p[1]))); X <- cbind(X0, X0 * x)
    if (qr(scale(X, center = FALSE))$rank == ncol(X) && n > ncol(X)) break
  }
  v <- runif(n, 0.02, 0.2); y <- signif((drop(X0 %*% rnorm(nt - 1, 0.3, 0.3)) + rnorm(n, 0, 0.2) + rnorm(n, 0, sqrt(v))) * scale, 8); v <- signif(v * scale^2, 8)
  f <- wls(y, v, X)
  nmr <- c(nmr, sprintf('{"id":"N%d","treatments":%s,"treat1":%s,"treat2":%s,"x":%s,"yi":%s,"vi":%s,"beta":%s,"se":%s,"tau2":%s}', i, sarr(trt), sarr(trt[pr[, 1]]), sarr(trt[pr[, 2]]), arr(x), arr(y), arr(v), arr(f$b), arr(sqrt(diag(f$vb))), num(f$tau2)))
}
# ---------------- distribution helpers, spending functions, required information size ----------------
pq <- c(1e-10, 1e-6, 0.001, 0.005, 0.025, 0.05, 0.1, 0.3, 0.5, 0.7, 0.9, 0.95, 0.975, 0.995, 0.999, 1 - 1e-6)
dfs <- c(1, 2, 3, 5, 10, 30, 100, 2.5)
tt <- c(0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 1); al <- c(0.05, 0.01, 0.1)
helpers <- sprintf('{"p":%s,"qnorm":%s,"df":%s,"qt":[%s],"t":%s,"alpha":%s,"obf":[%s],"pocock":[%s],"ris":%s}', arr(pq), arr(qnorm(pq)), arr(dfs),
  paste(sapply(dfs, function(d) arr(qt(pq, d))), collapse = ","), arr(tt), arr(al),
  paste(sapply(al, function(a) arr(2 * pnorm(qnorm(1 - a / 2) / sqrt(tt), lower.tail = FALSE))), collapse = ","),
  paste(sapply(al, function(a) arr(a * log(1 + (exp(1) - 1) * tt))), collapse = ","),
  arr(c((qnorm(0.975) + qnorm(0.8))^2 / 0.2^2, (qnorm(0.995) + qnorm(0.9))^2 / 0.05^2, (qnorm(0.975) + qnorm(0.8))^2 / 0.2^2 / (1 - 0.4))))

cat('{"r_version":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")), '",\n"threeLevel":[\n', paste(three, collapse = ",\n"),
    '\n],\n"componentNMA":[\n', paste(cnma, collapse = ",\n"), '\n],\n"randomEffects":[\n', paste(re, collapse = ",\n"), '\n],\n"robustVariance":[\n', paste(rve, collapse = ",\n"), '\n],\n"networkMetaRegression":[\n', paste(nmr, collapse = ",\n"), '\n],\n"helpers":', helpers, '}\n', sep = "")
