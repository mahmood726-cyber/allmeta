# Reference fixtures for multivariate-ma/metareg.js (bivariate random-effects meta-regression).
# Generated with mvmeta 1.0.3 (cross-checked against mixmeta 1.2.2) in R 4.5 (webR).
# Run from this directory:  Rscript metareg-reference.R   -> writes metareg-reference.json
# The optimiser tolerance is tightened (reltol 1e-14) so the reference is the optimum itself, not
# mvmeta's default stopping point (reltol = sqrt(eps)).
suppressMessages({ library(mvmeta); library(mixmeta) })
num <- function(x) { x <- as.numeric(x); paste0("[", paste(ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null"), collapse = ","), "]") }
mat <- function(M) paste0("[", paste(apply(as.matrix(M), 1, num), collapse = ","), "]")
str <- function(s) paste0("[", paste0('"', s, '"', collapse = ","), "]")

cases <- list()
add <- function(id, y, S, Xdf, method, inits = list()) {
  # y: k x 2; S: k x 3 (var1, cov12, var2) ; Xdf: data.frame of moderators (no intercept)
  # inits: extra starting Psi matrices; the fit with the highest logLik over the default start and these is kept
  # (for a multimodal likelihood, where mvmeta's single default start can stop at a lower local optimum).
  dat <- data.frame(y1 = y[, 1], y2 = y[, 2], Xdf)
  fml <- as.formula(paste("cbind(y1, y2) ~", paste(names(Xdf), collapse = " + ")))
  ctrl <- list(reltol = 1e-14, maxiter = 10000)
  m <- eval(bquote(mvmeta(.(fml), S = S, data = dat, method = method, control = ctrl)))
  mm <- eval(bquote(mixmeta(.(fml), S = S, data = dat, method = method, control = ctrl)))
  ll0 <- as.numeric(logLik(m))
  for (P in inits) if (method != "fixed") {
    ctrl$initPsi <- P
    m1 <- eval(bquote(mvmeta(.(fml), S = S, data = dat, method = method, control = ctrl)))
    mm1 <- eval(bquote(mixmeta(.(fml), S = S, data = dat, method = method, control = ctrl)))
    if (as.numeric(logLik(m1)) > as.numeric(logLik(m))) m <- m1
    if (as.numeric(logLik(mm1)) > as.numeric(logLik(mm))) mm <- mm1
  }
  if (length(inits) && method != "fixed") cat(sprintf("%s %s: default start logLik %.10f, best over %d starts %.10f\n", id, method, ll0, length(inits) + 1, as.numeric(logLik(m))))
  if (is.null(m$Psi)) m$Psi <- matrix(0, 2, 2)
  if (is.null(mm$Psi)) mm$Psi <- matrix(0, 2, 2)
  bm <- coef(mm)[names(coef(m))]
  llmix <- as.numeric(logLik(mm))
  xcheck <- c(max(abs(coef(m) - bm) / pmax(1, abs(coef(m)))), max(abs(m$Psi - mm$Psi)))
  cat(sprintf("%s %s: mvmeta vs mixmeta max rel coef diff %.2e, max Psi diff %.2e\n", id, method, xcheck[1], xcheck[2]))
  b <- coef(m); V <- vcov(m); V <- (V + t(V)) / 2
  q <- ncol(Xdf) + 1
  slope <- c(2:q, q + 2:q)
  W <- drop(t(b[slope]) %*% solve(V[slope, slope]) %*% b[slope])
  w1 <- drop(t(b[2:q]) %*% solve(V[2:q, 2:q]) %*% b[2:q])
  w2 <- drop(t(b[q + 2:q]) %*% solve(V[q + 2:q, q + 2:q]) %*% b[q + 2:q])
  qt <- qtest(m)
  ll <- as.numeric(logLik(m))
  cat(sprintf("%s %s: converged=%s niter=%s logLik=%.10f\n", id, method, m$converged, m$niter, ll))
  cases[[length(cases) + 1]] <<- paste0('{"id":"', id, '","method":"', toupper(method), '",',
    '"moderators":', str(names(Xdf)), ',"y":', mat(y), ',"S":', mat(S), ',"X":', mat(Xdf), ',',
    '"coef":', num(b), ',"vcov":', mat(V), ',"se":', num(sqrt(diag(V))), ',',
    '"Psi":', mat(m$Psi), ',"logLik":', num(ll), ',"logLikDefaultStart":', num(ll0), ',"logLikMixmeta":', num(llmix), ',"mixmetaCheck":', num(xcheck), ',"AIC":', num(AIC(m)), ',"BIC":', num(BIC(m)), ',',
    '"Q":', num(qt$Q), ',"Qdf":', num(qt$df), ',"Qp":', num(qt$pvalue), ',"I2":', num(pmax((qt$Q - qt$df) / qt$Q * 100, 0)), ',',
    '"waldMods":', num(c(W, length(slope), pchisq(W, length(slope), lower.tail = FALSE))), ',',
    '"waldMods1":', num(c(w1, q - 1, pchisq(w1, q - 1, lower.tail = FALSE))), ',',
    '"waldMods2":', num(c(w2, q - 1, pchisq(w2, q - 1, lower.tail = FALSE))), ',',
    '"z":', num(b / sqrt(diag(V))), ',"p":', num(2 * pnorm(-abs(b / sqrt(diag(V))))), '}')
}

# 1. Berkey 1998 periodontal trials: PD and AL on publication year, then on number of patients
Sb <- as.matrix(berkey98[, c("var_PD", "cov_PD_AL", "var_AL")])
yb <- as.matrix(berkey98[, c("PD", "AL")])
for (meth in c("reml", "ml", "fixed")) add("berkey98~pubyear", yb, Sb, berkey98["pubyear"], meth)
for (meth in c("reml", "ml", "fixed")) add("berkey98~npat", yb, Sb, berkey98["npat"], meth)
# 2. hyp: SBP and DBP on the indicator of isolated systolic hypertension (ish); cov = rho * se1 * se2
Sh <- cbind(hyp$sbp_se^2, hyp$rho * hyp$sbp_se * hyp$dbp_se, hyp$dbp_se^2)
yh <- as.matrix(hyp[, c("sbp", "dbp")])
for (meth in c("reml", "ml", "fixed")) add("hyp~ish", yh, Sh, hyp["ish"], meth)
# 3. Simulated: two moderators (continuous dose, binary design), rounded to 4 decimals.
#    k = 15 (seed 20261209) puts the REML/ML between-study correlation on the boundary (+1, ML Psi = 0);
#    k = 20 (seed 2) has an interior estimate.
sim <- function(seed, k) {
  set.seed(seed)
  x1 <- round(runif(k, 0, 10), 2); x2 <- rbinom(k, 1, 0.4)
  v1 <- round(runif(k, 0.02, 0.2), 4); v2 <- round(runif(k, 0.02, 0.2), 4); rw <- round(runif(k, 0.2, 0.7), 2)
  c12 <- round(rw * sqrt(v1 * v2), 4)
  u <- MASS::mvrnorm(k, c(0, 0), matrix(c(0.12, 0.05, 0.05, 0.10), 2))
  e <- t(sapply(seq_len(k), function(i) MASS::mvrnorm(1, c(0, 0), matrix(c(v1[i], c12[i], c12[i], v2[i]), 2))))
  list(y = round(cbind(0.2 + 0.05 * x1 - 0.1 * x2, -0.1 + 0.03 * x1 + 0.2 * x2) + u + e, 4), S = cbind(v1, c12, v2), X = data.frame(x1 = x1, x2 = x2))
}
s15 <- sim(20261209, 15); s20 <- sim(2, 20)
for (meth in c("reml", "ml", "fixed")) add("sim15~x1+x2", s15$y, s15$S, s15$X, meth)
for (meth in c("reml", "ml", "fixed")) add("sim20~x1+x2", s20$y, s20$S, s20$X, meth)
# 4. A bimodal likelihood (found by a random search; outcomes on different scales, an uncentred moderator, k = 6):
#    one local optimum on each correlation face. By ML, mvmeta's default start reaches the global optimum at rho = -1
#    (logLik -59.2924) and a start in the rho = +1 region stops at -59.7467 (where the page's single-region starts
#    used to stop); by REML the default start stops at the lower optimum (rho = -1, -58.9477) and the global one is
#    at rho = +1 (-58.2451). The reference is the best over the default start and the starts below.
bm <- list(y = rbind(c(11.3221, 9.02469), c(120.096, 296.167), c(9.37954, 47.7027), c(51.4129, -3.44657), c(13.7777, -1.44267), c(-7.49677, 5.78934)),
           S = rbind(c(254.312, 140.829, 96.2798), c(688.059, 1913.59, 21287.9), c(20755.6, 0, 146.74), c(41963.3, 2650.5, 206.681), c(644.376, 303.529, 176.513), c(260.545, -172.244, 116.181)),
           X = data.frame(x1 = c(2172.77, 2880.29, 2046.02, 2884.47, 2042.69, 2718.56)))
bmInits <- list(matrix(c(2570, 2000, 2000, 1603), 2), matrix(c(1297, 860, 860, 586), 2), matrix(c(725, -455, -455, 294), 2), matrix(c(2426, -735, -735, 227), 2), diag(c(100, 100)))
for (meth in c("reml", "ml", "fixed")) add("bimodal6~x1", bm$y, bm$S, bm$X, meth, bmInits)

writeLines(paste0('{"generator":"mvmeta ', packageVersion("mvmeta"), ' / mixmeta ', packageVersion("mixmeta"), ', ', R.version.string,
  '","S_columns":["var1","cov12","var2"],"coef_order":"outcome 1 (intercept, moderators...), outcome 2 (intercept, moderators...)","cases":[\n',
  paste(unlist(cases), collapse = ",\n"), "\n]}"), "metareg-reference.json")
