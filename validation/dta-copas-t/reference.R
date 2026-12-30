# Independent reference for dta-glmm/copas-t.js, base R only (mixmeta for the normal model at p = 1).
# Run in webR: node runfile.js reference.R ; writes reference.json (path in OUT).
# Exact model: f(TP, TN | n1, n0) by a dense rectangle rule over both random effects (no Laplace), and
# P(select | n1, n0), equation (14), as the plain double sum over every table. Nothing is thinned or tabulated.
if (!exists("OUT")) OUT <- "/host/wt/dta-copas-t/validation/dta-copas-t/reference.json"
.libPaths(c("/host/rlib", .libPaths()))
cd64 <- matrix(c(53,6,3,47, 100,10,15,7, 266,73,138,133, 13,6,4,23, 91,16,54,132, 89,63,39,102, 17,0,7,12, 19,3,10,24,
  31,6,4,36, 40,8,9,27, 50,10,14,32, 17,2,1,16, 14,2,1,23, 19,2,6,34, 19,1,12,67, 28,2,18,93, 51,7,4,195, 23,4,4,40,
  50,3,2,57, 35,0,2,10, 30,7,2,51, 49,1,6,10, 107,37,29,137, 72,20,21,175, 91,25,24,198, 21,2,1,74, 8,1,23,16), ncol = 4, byrow = TRUE,
  dimnames = list(NULL, c("TP", "FP", "FN", "TN")))              # Table 2 of the paper
cc <- function(c0, c1) c(c0, c1) / sqrt(c0^2 + c1^2)
tstat <- function(tp, fn, fp, tn, w) {                           # equation (15); 0.5 only when a cell is 0
  z <- tp == 0 | fn == 0 | fp == 0 | tn == 0; tp <- tp + z / 2; fn <- fn + z / 2; fp <- fp + z / 2; tn <- tn + z / 2
  (w[1] * log(tn / fp) + w[2] * log(tp / fn)) / sqrt(w[1]^2 * (1 / tn + 1 / fp) + w[2]^2 * (1 / tp + 1 / fn))
}
loglik <- function(th, g1, p, w, d, G = 161) {                   # equation (13) without its constant, g0 from (12)
  x <- seq(-6, 6, length.out = G); wt <- dnorm(x); wt <- wt / sum(wt); S <- nrow(d); lf <- 0; Tm <- Fm <- vector("list", S)
  for (s in seq_len(S)) {
    n1 <- d[s, "TP"] + d[s, "FN"]; n0 <- d[s, "FP"] + d[s, "TN"]
    U <- outer(0:n1, x, function(m, z) dbinom(m, n1, plogis(th[1] + th[3] * z)))
    V <- sapply(x, function(z) as.vector(outer(0:n0, x, function(m, y) dbinom(m, n0, plogis(th[2] + th[4] * z + th[5] * y))) %*% wt))
    f <- U %*% (t(V) * wt)                                       # every table (TP, TN)
    lf <- lf + log(f[d[s, "TP"] + 1, d[s, "TN"] + 1])
    Fm[[s]] <- f; Tm[[s]] <- outer(0:n1, 0:n0, function(a, b) tstat(a, n1 - a, n0 - b, b, w))
  }
  if (p == 1) return(list(value = lf, logf = lf, g0 = NA, P = rep(1, S)))
  P <- function(g0) mapply(function(f, t) sum(f * pnorm(g0 + g1 * t)), Fm, Tm)
  g0 <- uniroot(function(g) log(mean(1 / P(g))) + log(p), c(-12, 8), tol = 1e-12)$root
  Ps <- P(g0); tob <- tstat(d[, "TP"], d[, "FN"], d[, "FP"], d[, "TN"], w)
  list(value = lf + sum(pnorm(g0 + g1 * tob, log.p = TRUE)) - sum(log(Ps)), logf = lf, g0 = g0, P = Ps)
}
sauc <- function(th) { r <- th[3] / sqrt(th[4]^2 + th[5]^2); integrate(function(x) plogis(th[1] + r * th[2] + r * qlogis(x)), 0, 1, rel.tol = 1e-10)$value }
num <- function(v) paste0("[", paste(ifelse(is.na(v), "null", sprintf("%.12g", v)), collapse = ","), "]")
out <- character()
# 1. likelihood at fixed parameters, all 27 studies
pts <- list(list(c(1.4, 2.0, 1.1, -0.2, 1.0), 1.5, .4, 1, 1), list(c(.8, 1.5, 1.15, .45, 1.2), .55, .2, 1, 1), list(c(.2, 2.0, 1.44, .14, .94), .38, .2, 0, 1), list(c(1.47, 1.7, .87, .16, 1.32), .38, .4, 1, 0), list(c(1.3, 1.9, 1.0, .9, .15), 1.9, .7, 1, 2))
for (q in pts) { r <- loglik(q[[1]], q[[2]], q[[3]], cc(q[[4]], q[[5]]), cd64)
  out <- c(out, sprintf('{"th":%s,"g1":%g,"p":%g,"c0":%g,"c1":%g,"value":%.12g,"logf":%.12g,"g0":%.12g,"P":%s}', num(q[[1]]), q[[2]], q[[3]], q[[4]], q[[5]], r$value, r$logf, r$g0, num(r$P))); cat(tail(out, 1), "\n") }
# 2. maximum of the exact likelihood on the 12 smallest studies (kept small so that brute force is feasible)
small <- cd64[order(rowSums(cd64))[1:12], ]; opt <- character()
for (q in list(c(1, 1, 1), c(.5, 1, 1), c(.5, 0, 1))) {
  w <- cc(q[2], q[3]); fn <- if (q[1] == 1) function(x) -loglik(x, 0, 1, w, small, 41)$value else function(x) if (x[6] < 0 || x[6] > 2) 1e6 else -loglik(x[1:5], x[6], q[1], w, small, 41)$value
  x0 <- c(1.5, 2, 1, 0, .8, if (q[1] < 1) .5); o <- optim(x0, fn, method = "Nelder-Mead", control = list(maxit = 1500, reltol = 1e-10)); o <- optim(o$par, fn, method = "BFGS", control = list(reltol = 1e-13))
  opt <- c(opt, sprintf('{"p":%g,"c0":%g,"c1":%g,"par":%s,"value":%.12g,"sauc":%.10g,"convergence":%d}', q[1], q[2], q[3], num(o$par), -o$value, sauc(o$par), o$convergence)); cat(tail(opt, 1), "\n") }
# 3. normal model (Zhou et al. 2023), all studies, lnDOR and one-measure selection
z <- apply(cd64 == 0, 1, any) / 2; a <- cd64 + z; y <- cbind(log(a[, "TP"] / a[, "FN"]), log(a[, "TN"] / a[, "FP"])); v <- cbind(1 / a[, "TP"] + 1 / a[, "FN"], 1 / a[, "TN"] + 1 / a[, "FP"])
nll <- function(x, p, w) { O <- tcrossprod(matrix(c(x[3], x[4], 0, x[5]), 2)); l <- 0
  for (i in 1:nrow(y)) { M <- O + diag(v[i, ]); e <- y[i, ] - x[1:2]; l <- l - log(2 * pi) - .5 * log(det(M)) - .5 * sum(e * solve(M, e)) }
  if (p == 1) return(-l); cw <- c(w[2], w[1]); if (x[6] < 0 || x[6] > 2) return(1e6)
  s <- sqrt(as.vector(v %*% cw^2)); den <- sqrt(1 + x[6]^2 * (1 + as.vector(t(cw) %*% O %*% cw) / s^2)); u <- x[6] * sum(cw * x[1:2]) / s
  g0 <- uniroot(function(g) log(mean(1 / pnorm((g + u) / den))) + log(p), c(-50, 20), tol = 1e-12)$root
  -(l + sum(pnorm(g0 + x[6] * as.vector(y %*% cw) / s, log.p = TRUE)) - sum(pnorm((g0 + u) / den, log.p = TRUE))) }
nor <- character(); m <- mixmeta::mixmeta(y, S = cbind(v[, 1], 0, v[, 2]), method = "ml")
for (q in list(c(1, 1, 1), c(.6, 1, 1), c(.2, 1, 1), c(.2, 0, 1), c(.2, 1, 0))) { w <- cc(q[2], q[3]); fn <- function(x) nll(x, q[1], w); L <- t(chol(m$Psi)); o <- NULL
  for (g in if (q[1] < 1) c(.3, .8, 1.4) else NA) { oo <- optim(c(coef(m), L[1, 1], L[2, 1], L[2, 2], if (q[1] < 1) g), fn, control = list(maxit = 5000, reltol = 1e-12)); if (is.null(o) || oo$value < o$value) o <- oo }
  o <- optim(o$par, fn, method = "BFGS", control = list(reltol = 1e-14))
  nor <- c(nor, sprintf('{"p":%g,"c0":%g,"c1":%g,"par":%s,"value":%.12g,"sauc":%.10g}', q[1], q[2], q[3], num(o$par), -o$value, sauc(o$par))); cat(tail(nor, 1), "\n") }
rows <- function(d) paste0("[", paste(apply(d, 1, function(r) sprintf('{"tp":%d,"fn":%d,"fp":%d,"tn":%d}', r["TP"], r["FN"], r["FP"], r["TN"])), collapse = ","), "]")
writeLines(paste0('{"source":"reference.R, ', R.version.string, ', mixmeta ', packageVersion("mixmeta"), '",\n"cd64":', rows(cd64), ',\n"small":', rows(small), ',\n"points":[', paste(out, collapse = ",\n"), '],\n"exactOptima":[', paste(opt, collapse = ",\n"), '],\n"mixmeta":{"coef":', num(coef(m)), ',"Psi":', num(m$Psi), ',"logLik":', sprintf("%.10g", as.numeric(logLik(m))), '},\n"normal":[', paste(nor, collapse = ",\n"), ']}'), OUT)
cat("written\n")
