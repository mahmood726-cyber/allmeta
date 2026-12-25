# Population-transported NMA - independent R check of the allmeta transported-nma page.
# Generated from the page's CURRENT inputs. Needs: metafor (entropy balancing, PM tau^2 and P-scores in base R).
TOL <- 1e-6   # the page displays 1-4 decimals (half a unit >= 5e-5), so this is tighter;
              # applied in the units of each quantity (tol_in below), never looser than this absolute bound up to 1000 units
suppressPackageStartupMessages(library(metafor))

con <- data.frame(
  study = c(1, 2, 3, 4, 5, 6),
  trtA  = c("A", "A", "B", "A", "B", "A"),
  trtB  = c("B", "C", "C", "C", "C", "B"),   # effect = trtB vs trtA
  yi    = c(0.2, 0.55, 0.3, 0.62, 0.18, 0.34),
  sei   = c(0.1, 0.12, 0.11, 0.13, 0.12, 0.1), stringsAsFactors = FALSE)
study_label <- c("S1", "S2", "S3", "S4", "S5", "S6")
# study covariates (rows = studies in contrast order) and the target profile
X_cov <- cbind("age" = c(52, 55, 58, 71, 74, 76))
target <- c(72); names(target) <- colnames(X_cov)
trts <- c("B", "A", "C")   # reference first
higher_is_better <- TRUE

# page values (full precision, as computed by the page)
page_ess <- 3.590514193841357; page_ess_ratio <- 0.5984190323068929
page_achieved <- c(71.99999999999889)
page_tau2_src <- 0; page_tau2_tgt <- 0
page_ps_src <- c(0.5000112984025646, 5.946660612800565e-7, 0.9999881069313741)
page_ps_tgt <- c(0.5002483152964372, 6.898366983318896e-10, 0.9997516840137262)
page_eff_src <- c(0, -0.28731171123841603, 0.2679727740843896)
page_lo_src  <- c(0, -0.45637925390649703, 0.08504508087236132)
page_hi_src  <- c(0, -0.11824416857033504, 0.45090046729641786)
page_eff <- c(0, -0.3455323359026028, 0.22400233696385008)
page_lo  <- c(0, -0.5068950740828049, 0.035105198354764305)
page_hi  <- c(0, -0.1841695977224007, 0.4128994755729358)

.n <- 0L; .bad <- 0L
chk <- function(what, page, r, tol = TOL) {
  d <- abs(page - r)
  ok <- isTRUE(d <= tol)
  .n <<- .n + 1L; if (!ok) .bad <<- .bad + 1L
  cat(sprintf("%-46s page=%-18.12g R=%-18.12g |diff|=%.1e %s\n", what, page, r, d, if (ok) "ok" else "<-- MISMATCH"))
}
# Tolerances relative to the units of each quantity. An absolute 1e-6 is vacuous once the effects are small
# (effects and SEs x 1e-8: every effect-scale value is ~1e-8, so any error passed). tol_in(u) = TOL * min(1, u)
# for a quantity whose natural unit is u: tighter below unit scale, the absolute TOL above it,
# and 1e-9 of u where that is larger (u > 1000): at x1e8 an absolute 1e-6 is below double precision.
# ESS, its ratio and P-scores are unit-free and keep TOL.
S_EFF <- max(abs(con$yi), con$sei)            # unit of the effects (largest |effect| or SE)
tol_in <- function(u) max(TOL * min(1, u), 1e-9 * u)

# 1. entropy balancing: w_i proportional to exp(lambda' Z_i), Z = X - target; Newton on F(lambda) = log sum exp(lambda' Z)
# Gauss-Jordan inverse with partial pivoting, refusing only an exactly-zero pivot (the page's rule)
gj_inverse <- function(M) { n <- nrow(M); A <- cbind(M, diag(n))
  for (c in 1:n) { pr <- c - 1 + which.max(abs(A[c:n, c]))
    if (!(abs(A[pr, c]) > 0)) return(NULL)
    tmp <- A[c, ]; A[c, ] <- A[pr, ]; A[pr, ] <- tmp; A[c, ] <- A[c, ] / A[c, c]
    for (r in setdiff(1:n, c)) A[r, ] <- A[r, ] - A[r, c] * A[c, ] }
  A[, (n + 1):(2 * n), drop = FALSE] }
Z <- sweep(X_cov, 2, target)
lam <- rep(0, ncol(Z)); converged <- FALSE
# stop rule in each covariate's own units, as the page: gradient relative to spread = max |Z| per covariate
spread <- apply(abs(Z), 2, max); spread[spread == 0] <- 1
for (it in 1:200) {
  eta <- drop(Z %*% lam); w <- exp(eta - max(eta)); w <- w / sum(w)
  g <- colSums(w * Z)
  if (sqrt(sum((g / spread)^2)) < 1e-12) { converged <- TRUE; break }
  Zc <- sweep(Z, 2, g); H <- crossprod(Zc * sqrt(w))
  Hi <- gj_inverse(H)
  if (is.null(Hi)) break                  # singular Hessian (constant/collinear covariate): stop, not converged, as the page does
  lam <- lam - drop(Hi %*% g)
}
ess <- 1 / sum(w^2); achieved <- colSums(w * X_cov)

# 2. random-effects NMA: contrast-level meta-regression on the basic parameters (no intercept), PM tau^2
p <- length(trts) - 1
Xd <- t(sapply(seq_len(nrow(con)), function(i) { r <- numeric(p)
  a <- match(con$trtA[i], trts); b <- match(con$trtB[i], trts)
  if (a > 1) r[a - 1] <- -1; if (b > 1) r[b - 1] <- 1; r }))
if (p == 1) Xd <- matrix(Xd, ncol = 1)
colnames(Xd) <- trts[-1]
# Paule-Mandel tau^2 written out in base R: solve the generalised Q(tau^2) = n - p (Paule & Mandel 1982).
# Not rma(method = "PM") here: metafor mean-centres yi for its Q/PM computations, which is only valid
# for models WITH an intercept; this contrast design has none, so rma's QE and PM tau^2 would be wrong.
# metafor then fits the model at that tau^2 (beta and (X'WX)^-1 do not depend on the centring).
Qgen <- function(t2, X, y, sei) { w <- 1 / (sei^2 + t2)
  b <- solve(crossprod(X * w, X), crossprod(X * w, y)); sum(w * (y - X %*% b)^2) }
# Bracket and root tolerance are relative to the data (the mean sampling variance), so the root is found to
# full precision whatever the units.
tau2_pm <- function(X, y, sei) { df <- max(1, length(y) - p); q0 <- Qgen(0, X, y, sei)
  if (q0 <= df) return(0)
  hi <- mean(sei^2) * max(1, q0 / df); while (Qgen(hi, X, y, sei) > df) hi <- 2 * hi
  # Q(tau^2) decreases, so halve hi while the root is still below hi/2: then the root is in [hi/2, hi] and a
  # tolerance of 4 eps * hi is relative to the ROOT. (uniroot's tol is absolute: with the initial bracket, which
  # can be 1e11 times tau^2 when SEs differ widely, it stopped far from the root.)
  # Stop halving at the smallest normal double: a root below it is 0 to double precision (and 4 eps hi would
  # underflow to a zero tol, which uniroot rejects); the tol is floored at that same smallest normal double.
  while (hi / 2 >= .Machine$double.xmin && Qgen(hi / 2, X, y, sei) <= df) hi <- hi / 2
  if (Qgen(hi / 2, X, y, sei) <= df) return(0)
  uniroot(function(t) Qgen(t, X, y, sei) - df, c(hi / 2, hi), tol = max(4 * .Machine$double.eps * hi, .Machine$double.xmin),
          maxiter = 2000)$root }
# The NMA is computed on the effects in units of S_EFF and scaled back (estimates x S_EFF, (X'WX)^-1 and
# tau^2 x S_EFF^2; P-scores are unit-free): the same model, with metafor's arithmetic at unit scale.
nma <- function(sei_all) {
  keep <- is.finite(sei_all) & sei_all > 0      # a weight of exactly 0 gives an infinite SE: the page drops that row
  X <- Xd[keep, , drop = FALSE]; y <- con$yi[keep] / S_EFF; sei <- sei_all[keep] / S_EFF
  t2 <- tau2_pm(X, y, sei)
  f <- rma(yi = y, sei = sei, mods = X, intercept = FALSE, tau2 = t2, test = "z")
  beta <- c(0, unname(coef(f))) * S_EFF; V <- matrix(0, p + 1, p + 1); V[-1, -1] <- unname(vcov(f)) * S_EFF^2
  df <- max(1, length(y) - p); tc <- qt(0.975, df)
  se <- sqrt(pmax(0, diag(V)))
  ps <- sapply(1:(p + 1), function(i) { s <- 0
    for (j in setdiff(1:(p + 1), i)) { est <- beta[i] - beta[j]; sd <- sqrt(max(0, V[i, i] + V[j, j] - 2 * V[i, j]))
      s <- s + if (sd > 0) pnorm((if (higher_is_better) est else -est) / sd) else 0.5 }
    s / p })
  list(tau2 = f$tau2 * S_EFF^2, beta = beta, lo = beta - tc * se, hi = beta + tc * se, ps = ps)
}
src <- nma(con$sei)
wn <- w[con$study] / mean(w)
tgt <- nma(con$sei / sqrt(wn))

cat("Transported NMA check -", nrow(con), "contrasts,", length(trts), "treatments, reference", trts[1], "\n")
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "| entropy balancing converged:", converged, "\n\n")
chk("effective sample size (Kish)", page_ess, ess)
chk("ESS ratio", page_ess_ratio, ess / length(w))
for (j in seq_along(target)) chk(paste0("achieved weighted mean: ", names(target)[j]), page_achieved[j], achieved[[j]],
  tol_in(max(abs(c(X_cov[, j], target[j])))))   # in that covariate's own units
chk("tau^2 source (PM)", page_tau2_src, src$tau2, tol_in(S_EFF^2))
chk("tau^2 transported (PM)", page_tau2_tgt, tgt$tau2, tol_in(S_EFF^2))
for (i in seq_along(trts)) chk(paste0("source P-score: ", trts[i]), page_ps_src[i], src$ps[i])
for (i in seq_along(trts)) chk(paste0("target P-score: ", trts[i]), page_ps_tgt[i], tgt$ps[i])
for (i in seq_along(trts)) chk(paste0("delta P-score: ", trts[i]), page_ps_tgt[i] - page_ps_src[i], tgt$ps[i] - src$ps[i])
for (i in seq_along(trts)) chk(paste0("source effect vs ", trts[1], ": ", trts[i]), page_eff_src[i], src$beta[i], tol_in(S_EFF))
for (i in seq_along(trts)[-1]) {
  chk(paste0("  source 95% CI lower: ", trts[i]), page_lo_src[i], src$lo[i], tol_in(S_EFF))
  chk(paste0("  source 95% CI upper: ", trts[i]), page_hi_src[i], src$hi[i], tol_in(S_EFF))
}
for (i in seq_along(trts)) chk(paste0("transported effect vs ", trts[1], ": ", trts[i]), page_eff[i], tgt$beta[i], tol_in(S_EFF))
for (i in seq_along(trts)[-1]) {
  chk(paste0("  95% CI lower: ", trts[i]), page_lo[i], tgt$lo[i], tol_in(S_EFF))
  chk(paste0("  95% CI upper: ", trts[i]), page_hi[i], tgt$hi[i], tol_in(S_EFF))
}
cat(if (.bad == 0L) sprintf("MATCH %d/%d\n", .n, .n) else sprintf("MISMATCH %d of %d checks differ\n", .bad, .n))
