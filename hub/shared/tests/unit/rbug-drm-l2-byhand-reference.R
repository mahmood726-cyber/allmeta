# Exact reference values for hub/shared/tests/unit/rbug-drm-l2-heterogeneity.test.mjs.
# Base R matrix algebra only (no dosresmeta, no mixmeta). Data: the page's example (alcohol_cvd rounded
# to 6 decimals), within-study covariance "independent" (S = diag(se^2)), so nothing here is taken from
# the JavaScript engine. Run: R 4.5.1 (webR), 24 Dec 2026.
id <- rep(1:6, c(5, 4, 4, 4, 4, 4))
dose <- c(0, 9.06, 27, 45, 64.8, 0, 16.05, 46.425, 77.16, 0, 1.176, 8.916, 18.72, 0, 0.955, 7.43, 15.6, 0, 6, 18, 28.8, 0, 6.25, 18.75, 30)
logrr <- c(0, -0.223144, -0.0001, 0.530628, 0.875469, 0, -0.430783, -1.07881, -0.616186, 0, -0.579818, -0.562119, 0.615186, 0, -0.287682, 0.512824, -0.314711, 0, -0.415516, -0.634878, -0.083382, 0, -0.223144, -0.01005, -0.261365)
se <- c(NA, 0.223338, 0.233752, 0.376514, 0.444005, NA, 0.221305, 0.297565, 0.387079, NA, 0.317147, 0.418614, 0.909101, NA, 0.333234, 0.338373, 0.471345, NA, 0.144215, 0.238349, 0.273885, NA, 0.156587, 0.351089, 0.416511)
z <- c(1, 3, 2, 5, 9, 4)            # study-level covariate used by the test
ld <- function(M) as.numeric(determinant(M, logarithm = TRUE)$modulus)
num <- function(x) paste0("[", paste(sprintf("%.15g", x), collapse = ","), "]")
out <- character(0)
for (model in c("linear", "quadratic")) for (mod in c(FALSE, TRUE)) {
  f <- if (model == "linear") function(d) cbind(d) else function(d) cbind(d, d^2)
  q <- ncol(f(1)); pm <- if (mod) 2 else 1; k <- 6
  X <- lapply(1:k, function(i) { d <- dose[id == i]; f(d[-1]) - f(rep(d[1], length(d) - 1)) })   # dose terms measured from the reference row
  y <- lapply(1:k, function(i) logrr[id == i][-1]); S <- lapply(1:k, function(i) diag(se[id == i][-1]^2, length(y[[i]])))
  # two-stage: study coefficients by GLS
  Vi <- lapply(1:k, function(i) solve(t(X[[i]]) %*% solve(S[[i]]) %*% X[[i]]))
  bi <- lapply(1:k, function(i) Vi[[i]] %*% t(X[[i]]) %*% solve(S[[i]]) %*% y[[i]])
  W <- lapply(1:k, function(i) kronecker(t(if (mod) c(1, z[i]) else 1), diag(q)))
  gls2 <- function(Psi) { A <- 0; b <- 0; for (i in 1:k) { Si <- solve(Vi[[i]] + Psi); A <- A + t(W[[i]]) %*% Si %*% W[[i]]; b <- b + t(W[[i]]) %*% Si %*% bi[[i]] }; list(beta = solve(A, b), V = solve(A), A = A) }
  ll2 <- function(Psi, reml) { g <- gls2(Psi); v <- 0; for (i in 1:k) { r <- bi[[i]] - W[[i]] %*% g$beta; Sg <- Vi[[i]] + Psi; v <- v - 0.5 * q * log(2 * pi) - 0.5 * ld(Sg) - 0.5 * sum(r * solve(Sg, r)) }
    if (reml) v <- v - 0.5 * ld(g$A) + 0.5 * q * pm * log(2 * pi) + 0.5 * ld(Reduce(`+`, lapply(W, crossprod))); v }   # mixmeta's REML constant
  g0 <- gls2(matrix(0, q, q)); Q <- 0; Qj <- rep(0, q)
  for (i in 1:k) { r <- bi[[i]] - W[[i]] %*% g0$beta; Q <- Q + sum(r * solve(Vi[[i]], r)); Qj <- Qj + as.numeric(r)^2 / diag(Vi[[i]]) }
  df <- k * q - q * pm; b <- g0$beta; V <- g0$V
  wald <- sum(b * solve(V, b)); nl <- if (q > 1 && !mod) sum(b[2] * b[2] / V[2, 2]) else NA
  # goodness of fit (fixed effect, all points, decorrelated)
  Xg <- lapply(1:k, function(i) if (mod) cbind(X[[i]], X[[i]] * z[i]) else X[[i]])
  tX <- do.call(rbind, lapply(1:k, function(i) solve(t(chol(S[[i]])), Xg[[i]]))); ty <- unlist(lapply(1:k, function(i) solve(t(chol(S[[i]])), y[[i]])))
  bg <- solve(crossprod(tX), crossprod(tX, ty)); ft <- tX %*% bg; D <- sum((ty - ft)^2); n <- length(ty); p <- ncol(tX); R2 <- sum(ft^2) / (sum(ft^2) + D)
  # one-stage fixed effect (same points; no covariate there)
  Xa <- do.call(rbind, X); ya <- unlist(y); Sa <- diag(unlist(lapply(S, diag))); A1 <- t(Xa) %*% solve(Sa) %*% Xa; b1 <- solve(A1, t(Xa) %*% solve(Sa) %*% ya); r1 <- ya - Xa %*% b1
  ll1 <- -0.5 * length(ya) * log(2 * pi) - 0.5 * ld(Sa) - 0.5 * sum(r1 * solve(Sa, r1))
  # predictions at doses 5, 20, 45 against 10, covariate 4
  xp <- f(c(5, 20, 45)) - f(rep(10, 3)); xx <- if (mod) cbind(xp, xp * 4) else xp
  extra <- ""
  if (model == "linear") { # one variance parameter: exact maximum by a one-dimensional search
    for (reml in c(FALSE, TRUE)) { o <- optimize(function(t) -ll2(matrix(t, 1, 1), reml), c(0, 0.01), tol = 1e-14); g <- gls2(matrix(o$minimum, 1, 1))
      extra <- paste0(extra, sprintf(',"%s2":{"tau2":%.12g,"logLik":%.12g,"coef":%s,"se":%s}', if (reml) "reml" else "ml", o$minimum, -o$objective, num(g$beta), num(sqrt(diag(g$V))))) }
    if (!mod) for (reml in c(FALSE, TRUE)) { l1 <- function(t) { Sg <- Sa; at <- 0; for (i in 1:k) { ix <- at + seq_len(nrow(X[[i]])); Sg[ix, ix] <- S[[i]] + t * X[[i]] %*% t(X[[i]]); at <- at + nrow(X[[i]]) }
        Si <- solve(Sg); A <- t(Xa) %*% Si %*% Xa; bb <- solve(A, t(Xa) %*% Si %*% ya); r <- ya - Xa %*% bb
        v <- -0.5 * length(ya) * log(2 * pi) - 0.5 * ld(Sg) - 0.5 * sum(r * (Si %*% r)); if (reml) v <- v - 0.5 * ld(A) + 0.5 * q * log(2 * pi); c(v, bb, sqrt(1 / A)) }   # dosresmeta's one-stage REML: no log det X'X term
      o <- optimize(function(t) -l1(t)[1], c(0, 0.01), tol = 1e-14); v <- l1(o$minimum)
      extra <- paste0(extra, sprintf(',"%s1":{"tau2":%.12g,"logLik":%.12g,"coef":[%.15g],"se":[%.15g],"halfLogDetXtX":%.12g}', if (reml) "reml" else "ml", o$minimum, v[1], v[2], v[3], 0.5 * ld(crossprod(Xa)))) } }
  out <- c(out, sprintf('{"model":"%s","mod":%s,"perStudy":[%s],"coef":%s,"se":%s,"Q":%.15g,"df":%d,"p":%.15g,"I2":%.15g,"Qj":%s,"dfj_exact":%d,"logLik":%.15g,"aic":%.15g,"wald":%.15g,"waldDf":%d,"waldP":%.15g,"nonlin":%s,"gof":{"D":%.15g,"df":%d,"p":%.15g,"R2":%.15g,"R2adj":%.15g},"oneStage":{"coef":%s,"logLik":%.15g,"aic":%.15g},"pred":%s,"predSe":%s%s}',
    model, tolower(mod), paste(sapply(bi, num), collapse = ","), num(b), num(sqrt(diag(V))), Q, df, pchisq(Q, df, lower.tail = FALSE), 100 * max(0, (Q - df) / Q), num(Qj), k - pm, ll2(matrix(0, q, q), FALSE), -2 * ll2(matrix(0, q, q), FALSE) + 2 * q * pm,
    wald, length(b), pchisq(wald, length(b), lower.tail = FALSE), if (is.na(nl)) "null" else sprintf("%.15g", nl), D, n - p, pchisq(D, n - p, lower.tail = FALSE), R2, 1 - (1 - R2) * n / (n - p), num(b1), ll1, -2 * ll1 + 2 * q, num(xx %*% b), num(sqrt(diag(xx %*% V %*% t(xx)))), extra))
}
cat("[", paste(out, collapse = ",\n"), "]\n")
cat("# tails: pchisq(400,1,lower=FALSE)=", sprintf("%.15g", pchisq(400, 1, lower.tail = FALSE)), " pchisq(90,3,lower=FALSE)=", sprintf("%.15g", pchisq(90, 3, lower.tail = FALSE)), " 2*pnorm(-20)=", sprintf("%.15g", 2 * pnorm(-20)), "\n")
