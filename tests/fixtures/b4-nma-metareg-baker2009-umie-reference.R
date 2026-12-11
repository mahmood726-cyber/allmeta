# [B4] C15 review: is the baker2009 UMIE design (fitted after C15, refused by origin/main and by netmetareg)
# genuinely rank-deficient, or only ill-conditioned? Reads the design from b4-nma-metareg-baker2009-umie.json
# (the page engine's UMIE design: 7 effect columns, 11 per-comparison slopes on the uncentred year), reports its
# rank and singular values, and fits FE / ML / REML WITHOUT the normal equations (QR of the whitened design), so
# the ill-conditioning (singular-value ratio ~3e-8) costs ~1e-8 relative, not the squared 1e-15 that makes
# metafor refuse it. Writes baker2009_umie_reference.json (the "reference" block of the fixture).
# Run from the repo root: Rscript --vanilla tests/fixtures/b4-nma-metareg-baker2009-umie-reference.R
suppressMessages(library(jsonlite))
fx <- fromJSON("tests/fixtures/b4-nma-metareg-baker2009-umie.json", simplifyVector = TRUE, simplifyMatrix = TRUE)
b <- fx$design; tr <- fx$treatments
X <- b$x; y <- b$y; v <- b$v; p <- length(tr) - 1; slope <- (p + 1):ncol(X); n <- nrow(X)
cov <- rowSums(X[, slope, drop = FALSE]); sdx <- sd(cov[cov != 0]); mx <- mean(cov[cov != 0])
xs <- X; xs[, slope] <- X[, slope] / sdx                 # scaled only: the same model, slopes reparametrised
xc <- X; for (j in slope) { nz <- X[, j] != 0; xc[nz, j] <- (X[nz, j] - mx) / sdx }   # centred: a DIFFERENT UMIE model
rep1 <- function(nm, M) { s <- svd(M)$d; cat(sprintf("%-22s qr rank %d/%d (tol 1e-7), %d (tol 1e-12); singular values max %.4g min %.4g ratio %.3g\n",
  nm, qr(M, tol = 1e-7)$rank, ncol(M), qr(M, tol = 1e-12)$rank, max(s), min(s), min(s) / max(s))) }
rep1("raw (uncentred year)", X); rep1("scaled (same model)", xs); rep1("centred+scaled", xc)
cat("metafor's check: min eigenvalue of X'X =", min(eigen(crossprod(X), only.values = TRUE)$values), "(refused when <= evtol 1e-7)\n")
V <- diag(v); C <- diag(n)
for (h in seq_along(b$blocks)) { ids <- unlist(b$blocks[[h]]) + 1
  if (length(ids) > 1) for (i in ids) for (j in ids) if (i != j) { V[i, j] <- b$offDiag[h]; C[i, j] <- 0.5 } }
gls <- function(t2) { L <- t(chol(V + t2 * C)); Xw <- forwardsolve(L, xs); yw <- forwardsolve(L, y)
  Q <- qr(Xw, tol = 1e-12); stopifnot(Q$rank == ncol(xs)); beta <- qr.coef(Q, yw); r <- yw - Xw %*% beta
  R <- qr.R(Q); Rinv <- backsolve(R, diag(ncol(xs)))
  list(beta = beta, se = sqrt(rowSums(Rinv^2)), ld = 2 * sum(log(diag(L))), rss = sum(r^2), ldR = 2 * sum(log(abs(diag(R))))) }
ll <- function(t2, m) { g <- gls(t2); -0.5 * (g$ld + g$rss + if (m == "REML") g$ldR else 0) }
out <- list()
for (m in c("FE", "ML", "REML")) {
  t2 <- 0
  if (m != "FE") { o <- optimize(function(t) -ll(t, m), c(0, 5), tol = 1e-12); t2 <- if (ll(0, m) >= -o$objective) 0 else o$minimum }
  g <- gls(t2); est <- g$beta; se <- g$se; est[slope] <- est[slope] / sdx; se[slope] <- se[slope] / sdx
  out[[m]] <- list(tau2 = t2, slope = setNames(as.list(est[slope]), b$slopeKeys), slope_se = setNames(as.list(se[slope]), b$slopeKeys),
                   d0 = setNames(as.list(est[1:p]), tr[-1]), d0_se = setNames(as.list(se[1:p]), tr[-1]))
}
s <- svd(X)$d
out$design <- list(rows = nrow(X), columns = ncol(X), qr_rank_tol1e12 = qr(X, tol = 1e-12)$rank, sv_ratio = min(s) / max(s),
                   metafor_min_eig_XtX = min(eigen(crossprod(X), only.values = TRUE)$values))
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, pretty = TRUE), "baker2009_umie_reference.json")
