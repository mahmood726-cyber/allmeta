# Reitsma bivariate model (logit sensitivity, logit false-positive rate): how far are the page and mada::reitsma
# from the true REML / ML optimum?
#
# Run: Rscript reitsma-exact.R > reitsma-exact.json   (needs mada; also runs in the repo's bundled webR)
#
# shared/dta-bivariate.js is a port of the optimiser mada uses (mvmeta: 10 IGLS steps, then BFGS stopped at
# reltol = sqrt(machine epsilon)); sharing that algorithm does not guarantee a numerical error bound.
# Fixture-specific absolute tolerances and coverage limits are documented in README.md (Exact-reference checks).
# Neither JS engine is guaranteed to be closer to the optimum than mada. This script finds the
# optimum itself, from the exact matrix-form gradient (nlminb from several starts, then Newton steps until the
# gradient is at rounding level), and reports mada's distance from it. The page is compared in
# hub/shared/tests/unit/p03-dta-reitsma-exact.test.mjs.
suppressMessages(library(mada))
num <- function(x) if (is.null(x) || length(x) == 0 || is.na(x) || !is.finite(x)) "null" else format(x, digits = 17)
vec <- function(x) paste0("[", paste(sapply(x, num), collapse = ","), "]")
data(AuditC); data(Dementia); data(IAQ); data(SAQ); data(skin_tests); data(smoking)
sets <- list(AuditC = AuditC, Dementia = Dementia, IAQ = IAQ, SAQ = SAQ, skin_tests = skin_tests, smoking = smoking)

sym <- function(M) (M + t(M)) / 2
core <- function(Psi, d, reml) {
  k <- nrow(d$y); W <- matrix(0, 2, 2); z <- c(0, 0); sld <- 0; P <- vector("list", k)
  for (i in 1:k) { V <- diag(d$v[i, ]) + Psi; P[[i]] <- solve(V); W <- W + P[[i]]; z <- z + P[[i]] %*% d$y[i, ]; sld <- sld + as.numeric(determinant(V)$modulus) }
  Wi <- solve(W); mu <- as.numeric(Wi %*% z); q <- 0; M <- matrix(0, 2, 2)
  for (i in 1:k) { r <- d$y[i, ] - mu; u <- P[[i]] %*% r; q <- q + sum(r * u); M <- M + P[[i]] - u %*% t(u); if (reml) M <- M - P[[i]] %*% Wi %*% P[[i]] }
  nll <- 0.5 * (sld + q + if (reml) as.numeric(determinant(W)$modulus) else 0) + 0.5 * (2 * k - if (reml) 2 else 0) * log(2 * pi)
  list(nll = nll, M = sym(M), mu = mu, Wi = Wi)
}
PsiL <- function(x) { L <- matrix(c(x[1], x[2], 0, x[3]), 2); L %*% t(L) }
fL <- function(x, d, reml) core(PsiL(x), d, reml)$nll
gL <- function(x, d, reml) { L <- matrix(c(x[1], x[2], 0, x[3]), 2); G <- core(PsiL(x), d, reml)$M %*% L; c(G[1, 1], G[2, 1], G[2, 2]) }
newton <- function(x, d, reml) {
  for (it in 1:15) {
    g0 <- gL(x, d, reml); if (sqrt(sum(g0^2)) < 1e-13) break
    J <- matrix(0, 3, 3)
    for (j in 1:3) { h <- 1e-5 * max(1e-3, abs(x[j])); e <- replace(numeric(3), j, h); J[, j] <- (gL(x + e, d, reml) - gL(x - e, d, reml)) / (2 * h) }
    st <- tryCatch(solve(J, -g0), error = function(e) NULL); if (is.null(st)) break
    if (sqrt(sum(gL(x + st, d, reml)^2)) >= sqrt(sum(g0^2))) break
    x <- x + st
  }
  x
}
fitExact <- function(d, reml) {
  s1 <- sd(d$y[, 1]); s2 <- sd(d$y[, 2]); best <- NULL
  for (sc in c(1, 0.3, 0.05)) for (r in c(0, 0.6, -0.6, 0.95, -0.95)) {
    o <- tryCatch(nlminb(c(s1 * sc, r * s2 * sc, s2 * sc * sqrt(1 - r^2)), fL, gL, d = d, reml = reml, control = list(rel.tol = 1e-15, x.tol = 1e-14, iter.max = 2000, eval.max = 4000)), error = function(e) NULL)
    if (is.null(o)) next
    x <- newton(o$par, d, reml); v <- fL(x, d, reml)
    if (is.null(best) || v < best$v - 1e-12) best <- list(x = x, v = v)
  }
  cr <- core(PsiL(best$x), d, reml)
  list(Psi = PsiL(best$x), mu = cr$mu, Wi = cr$Wi, nll = cr$nll, grad = sqrt(sum(gL(best$x, d, reml)^2)))
}

out <- character(0)
for (nm in names(sets)) {
  D <- sets[[nm]]; TP <- D$TP; FN <- D$FN; FP <- D$FP; TN <- D$TN
  # mada's default continuity correction: 0.5 added to every cell of every study if any cell is 0
  if (any(c(TP, FN, FP, TN) == 0)) { TP <- TP + 0.5; FN <- FN + 0.5; FP <- FP + 0.5; TN <- TN + 0.5 }
  d <- list(y = cbind(qlogis(TP / (TP + FN)), qlogis(FP / (FP + TN))), v = cbind(1 / TP + 1 / FN, 1 / FP + 1 / TN))
  jac <- sum(log(1 / TP + 1 / FN) + log(1 / FP + 1 / TN)) * 0   # the constant mada adds is taken from its own fit below
  res <- character(0)
  for (method in c("reml", "ml")) {
    reml <- method == "reml"; e <- fitExact(d, reml)
    m <- reitsma(D, method = method)
    # nll of mada's reported Psi under this script's likelihood: the gap to the optimum, free of any constant
    gapMada <- core(m$Psi, d, reml)$nll - e$nll
    res <- c(res, sprintf('"%s":{"exact":{"mu":%s,"se":%s,"psi":%s,"nll":%s,"gradNorm":%s},"mada":{"mu":%s,"se":%s,"psi":%s,"logLik":%s,"nllGapToOptimum":%s}}',
      method, vec(e$mu), vec(sqrt(diag(e$Wi))), vec(c(e$Psi[1, 1], e$Psi[2, 2], e$Psi[1, 2])), num(e$nll), num(e$grad),
      vec(coef(m)), vec(sqrt(diag(vcov(m)))), vec(c(m$Psi[1, 1], m$Psi[2, 2], m$Psi[1, 2])), num(as.numeric(logLik(m))), num(gapMada)))
  }
  out <- c(out, sprintf('  {"id":"%s","TP":%s,"FN":%s,"FP":%s,"TN":%s,\n   %s}', nm, vec(D$TP), vec(D$FN), vec(D$FP), vec(D$TN), paste(res, collapse = ",\n   ")))
}
cat(sprintf('{"R":"%s","mada":"%s","cases":[\n%s\n]}\n', paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("mada")), paste(out, collapse = ",\n")))
