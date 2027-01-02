# HTA Pro engines that no page loads yet (maicSTC.js, winRatio.js, fpNMA.js, distributionalCEA.js):
# independent base-R reference. Prints the JSON fixture hta-unloaded-engines-r-validation.json.
#   MAIC   Signorovitch (2010) method-of-moments weights: minimise sum(exp(Xc b)) (Newton, exact gradient),
#          effective sample size, weighted outcome with the robust (sandwich) SE recommended in NICE DSU TSD 18.
#   STC    lm() and predict(se.fit = TRUE) at the aggregate covariate means (continuous outcome).
#   Win ratio / win odds  Pocock (2012) pairwise rule written out; variance of the log ratio from the
#          two-sample U-statistic (Bebu & Lachin 2016; Dong et al. 2016), not a package.
#   FP     weighted least squares of log HR(t) on fractional-polynomial terms without intercept, known variances.
#   Equity Atkinson and Kolm indices, closed forms.
set.seed(20261216)
num <- function(x) ifelse(is.na(x), "null", ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null"))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(m) paste0("[", paste(apply(m, 1, arr), collapse = ","), "]")

# ---------------- MAIC / STC ----------------
maic_w <- function(X, target) {
  Xc <- sweep(X, 2, target); b <- rep(0, ncol(X))
  for (it in 1:200) {
    e <- as.vector(Xc %*% b); w <- exp(e - max(e)); w <- w / sum(w)
    g <- colSums(w * Xc); if (max(abs(g)) < 1e-13) break
    H <- crossprod(Xc * sqrt(w)) - tcrossprod(g)
    b <- b - solve(H, g)
  }
  w * nrow(X)
}
maic <- character(0)
for (i in 1:40) {
  n <- sample(c(30, 60, 120, 300), 1); p <- sample(1:4, 1)
  X <- sapply(1:p, function(j) if (j %% 2 == 0) rbinom(n, 1, runif(1, 0.3, 0.7)) else round(rnorm(n, 55, 9) * c(1, 100, 0.01)[1 + i %% 3], 3))
  X <- matrix(X, n, p); colnames(X) <- paste0("x", 1:p)
  tilt <- exp(as.vector(scale(X) %*% runif(p, -0.6, 0.6))); target <- colSums(tilt * X) / sum(tilt)
  y <- round(2 + as.vector(scale(X) %*% runif(p, -1, 1)) + rnorm(n), 4)
  yb <- rbinom(n, 1, plogis(-0.3 + 0.8 * as.vector(scale(X)[, 1])))
  w <- maic_w(X, target); ess <- sum(w)^2 / sum(w^2)
  mu <- sum(w * y) / sum(w); se <- sqrt(sum(w^2 * (y - mu)^2)) / sum(w)
  pb <- sum(w * yb) / sum(w); seb <- sqrt(sum(w^2 * (yb - pb)^2)) / sum(w) / (pb * (1 - pb))
  agg <- round(runif(1, 1, 3), 3); aggse <- round(runif(1, 0.05, 0.4), 3); aggp <- round(runif(1, 0.2, 0.7), 3); aggn <- sample(80:400, 1)
  ind <- mu - agg; indse <- sqrt(se^2 + aggse^2)
  indb <- qlogis(pb) - qlogis(aggp); indbse <- sqrt(seb^2 + 1 / (aggn * aggp * (1 - aggp)))
  fit <- lm(y ~ X); nd <- matrix(target, 1); pr <- sum(coef(fit) * c(1, target))
  prse <- sqrt(as.numeric(t(c(1, target)) %*% vcov(fit) %*% c(1, target)))
  maic <- c(maic, sprintf('{"id":"M%d","X":%s,"target":%s,"y":%s,"yb":%s,"agg":{"effect":%s,"se":%s,"p":%s,"n":%d},"w":%s,"ess":%s,"wmean":%s,"se":%s,"ind":%s,"indse":%s,"p":%s,"logit":%s,"seb":%s,"indb":%s,"indbse":%s,"stc":{"coef":%s,"sigma2":%s,"pred":%s,"predse":%s,"r2":%s,"ind":%s,"indse":%s}}',
    i, mat(X), arr(target), arr(y), arr(yb), num(agg), num(aggse), num(aggp), aggn, arr(w), num(ess), num(mu), num(se), num(ind), num(indse), num(pb), num(qlogis(pb)), num(seb), num(indb), num(indbse),
    arr(coef(fit)), num(summary(fit)$sigma^2), num(pr), num(prse), num(summary(fit)$r.squared), num(pr - agg), num(sqrt(prse^2 + aggse^2))))
}

# ---------------- win ratio ----------------
cmp_tte <- function(tT, eT, tC, eC, fu) { eT <- eT && tT <= fu; eC <- eC && tC <= fu   # an event after the end of follow-up was not seen: censored there
  tT <- min(tT, fu); tC <- min(tC, fu)
  if (eT && eC) return(sign(tT - tC)); if (!eT && eC) return(as.numeric(tT >= tC)); if (eT && !eC) return(-as.numeric(tC >= tT)); 0 }
pairs_mat <- function(Tr, Co, fu) { K <- matrix(0, nrow(Tr), nrow(Co))
  for (i in seq_len(nrow(Tr))) for (j in seq_len(nrow(Co))) {
    r <- cmp_tte(Tr$dt[i], Tr$de[i], Co$dt[j], Co$de[j], fu)
    if (r == 0) r <- cmp_tte(Tr$ht[i], Tr$he[i], Co$ht[j], Co$he[j], fu)
    if (r == 0) r <- sign(Tr$q[i] - Co$q[j])
    K[i, j] <- r }
  K }
ustat <- function(A, B) {                      # log(mean(A) / mean(B)) and its SE from the two-sample U-statistic
  m <- nrow(A); n <- ncol(A); a <- mean(A); b <- mean(B)
  va <- var(rowMeans(A)) / m + var(colMeans(A)) / n; vb <- var(rowMeans(B)) / m + var(colMeans(B)) / n
  cab <- cov(rowMeans(A), rowMeans(B)) / m + cov(colMeans(A), colMeans(B)) / n
  c(log(a / b), sqrt(va / a^2 + vb / b^2 - 2 * cab / (a * b))) }
gen_arm <- function(n, shift) data.frame(dt = round(rexp(n, 0.08 / shift), 1), de = rbinom(n, 1, 0.6), ht = round(rexp(n, 0.15 / shift), 1), he = rbinom(n, 1, 0.7), q = round(rnorm(n, 50 + 3 * shift, 10)))
wr <- character(0)
for (i in 1:40) {
  nT <- sample(15:70, 1); nC <- sample(15:70, 1); fu <- c(Inf, 12, 24)[1 + i %% 3]
  Tr <- gen_arm(nT, runif(1, 0.8, 1.8)); Co <- gen_arm(nC, 1)
  K <- pairs_mat(Tr, Co, fu); W <- (K == 1) * 1; L <- (K == -1) * 1; Ti <- (K == 0) * 1
  u <- ustat(W, L); o <- ustat(W + 0.5 * Ti, L + 0.5 * Ti)
  js <- function(d) sprintf('{"dt":%s,"de":%s,"ht":%s,"he":%s,"q":%s}', arr(d$dt), arr(d$de), arr(d$ht), arr(d$he), arr(d$q))
  wr <- c(wr, sprintf('{"id":"W%d","fu":%s,"T":%s,"C":%s,"wins":%d,"losses":%d,"ties":%d,"wr":%s,"selog":%s,"ci":%s,"pval":%s,"wo":%s,"selogwo":%s,"nb":%s,"naive_selog":%s}',
    i, if (is.finite(fu)) num(fu) else "null", js(Tr), js(Co), sum(W), sum(L), sum(Ti), num(exp(u[1])), num(u[2]), arr(exp(u[1] + c(-1, 1) * qnorm(0.975) * u[2])),
    num(2 * pnorm(-abs(u[1] / u[2]))), num(exp(o[1])), num(o[2]), num((sum(W) - sum(L)) / (nT * nC)), num(sqrt(1 / sum(W) + 1 / sum(L)))))
}
# simulation: is the U-statistic SE the sampling SD of log(win ratio)? (and how far off is sqrt(1/W + 1/L))
sim <- t(replicate(1500, { Tr <- gen_arm(40, 1.3); Co <- gen_arm(40, 1); K <- pairs_mat(Tr, Co, Inf); W <- (K == 1) * 1; L <- (K == -1) * 1
  c(ustat(W, L), sqrt(1 / sum(W) + 1 / sum(L))) }))
simjs <- sprintf('{"reps":1500,"n_per_arm":40,"sd_logwr":%s,"mean_se_ustat":%s,"mean_se_naive":%s}', num(sd(sim[, 1])), num(mean(sim[, 2])), num(mean(sim[, 3])))

# ---------------- fractional polynomial WLS ----------------
basis <- function(t, pw) sapply(seq_along(pw), function(k) { v <- if (pw[k] == 0) log(t) else t^pw[k]
  if (k > 1 && pw[k] == pw[k - 1]) v <- v * log(t); v })
P <- c(-2, -1, -0.5, 0, 0.5, 1, 2, 3)
fp <- character(0)
for (i in 1:30) {
  m <- sample(6:16, 1); t <- sort(round(runif(m, 0.5, 36), 2)); se <- round(runif(m, 0.08, 0.5), 3)
  y <- round(-0.4 + 0.25 * log(t) - 0.01 * t + rnorm(m, 0, se), 4); w <- 1 / se^2
  combos <- c(lapply(P, function(p) p), unlist(lapply(seq_along(P), function(a) lapply(a:length(P), function(b) c(P[a], P[b]))), recursive = FALSE))
  fits <- sapply(combos, function(pw) { B <- matrix(basis(t, pw), m); XtWX <- crossprod(B * sqrt(w)); cf <- solve(XtWX, crossprod(B, w * y), tol = 1e-30)
    sprintf('{"powers":%s,"coef":%s,"cov":%s,"rss":%s}', arr(pw), arr(cf), mat(solve(XtWX, tol = 1e-30)), num(sum(w * (y - B %*% cf)^2))) })
  fp <- c(fp, sprintf('{"id":"F%d","t":%s,"hr":%s,"se":%s,"fits":[%s]}', i, arr(t), arr(exp(y)), arr(se), paste(fits, collapse = ",")))
}

# ---------------- equity ----------------
eq <- character(0)
for (i in 1:40) {
  g <- sample(2:6, 1); pr <- runif(g); pr <- pr / sum(pr); h <- round(runif(g, 0.2, 0.95) * c(1, 80)[1 + i %% 2], 4); m <- sum(pr * h)
  eps <- c(0.5, 1, 1.5, 2, 5, 10); atk <- sapply(eps, function(e) if (e == 1) 1 - exp(sum(pr * log(h))) / m else 1 - sum(pr * h^(1 - e))^(1 / (1 - e)) / m)
  al <- c(0.1, 0.5, 2); kolm <- sapply(al, function(a) log(sum(pr * exp(a * (m - h)))) / a)
  eq <- c(eq, sprintf('{"id":"E%d","prop":%s,"health":%s,"eps":%s,"atkinson":%s,"alpha":%s,"kolm":%s}', i, arr(pr), arr(h), arr(eps), arr(atk), arr(al), arr(kolm)))
}
cat('{"r_version":"', R.version.string, '",\n"maic":[\n', paste(maic, collapse = ",\n"), '\n],\n"winratio":[\n', paste(wr, collapse = ",\n"), '\n],\n"winratio_sim":', simjs,
    ',\n"fp":[\n', paste(fp, collapse = ",\n"), '\n],\n"equity":[\n', paste(eq, collapse = ",\n"), '\n]}\n', sep = "")
