# multi-outcome-nma-r-validation.R -- R reference for shared/multi-outcome-nma.js (multi-outcome network
# meta-analysis after Achana et al. 2014, BMC Med Res Methodol 14:92; the page's closed-form version).
#
# No R package fits this model as the page states it (Achana's is a WinBUGS model), so the reference is an
# INDEPENDENT R implementation of each step, built on metafor / netmeta / Matrix:
#   1. tau2 per outcome        generalised DerSimonian-Laird about the consistency fit, written out in base R on that
#                              outcome's contrast rows: Q = y'Py, P = W - WX(X'WX)^-1X'W, tau2 = max(0, (Q - df)/tr(P));
#                              for a subset of outcomes whose studies all have two arms also netmeta(method.tau = "DL").
#                              (metafor::rma(mods = X, intercept = FALSE) is NOT used: metafor 4.8-0 mean-centres yi
#                              before computing QE and tau2, which is wrong for a contrast-coded design matrix.)
#   2. between-outcome corr.   uncentred correlation of the residuals of the common-effect consistency fits
#                              (weighted least squares), over rows reporting both outcomes; 0 with fewer than 3 such
#                              rows; limited to +-0.99; Matrix::nearPD(corr = TRUE) when not positive semidefinite
#   3. estimates               generalised least squares on the OBSERVED rows only, marginal covariance
#                              diag(se^2) + (between-outcome covariance) x (1 on the same row, 1/2 between rows of
#                              one study): beta = (X'V^-1X)^-1 X'V^-1 y in base R, and the same fit by
#                              metafor::rma.mv(y, V, mods = X, intercept = FALSE) (the two are required to agree)
# Output: one JSON object on stdout.  Rscript multi-outcome-nma-r-validation.R > multi-outcome-nma-r-validation.json
suppressMessages({ library(metafor); library(netmeta); library(Matrix) })
# netmeta is called through do.call with evaluated arguments (no name lookup in the calling frame).
nmfit <- function(...) suppressWarnings(do.call(netmeta::netmeta, list(...)))
num <- function(x) { x <- as.numeric(x); ifelse(is.na(x) | !is.finite(x), "null", sprintf("%.17g", x)) }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(M) paste0("[", paste(apply(M, 1, arr), collapse = ","), "]")
strs <- function(x) paste0("[", paste(sprintf('"%s"', x), collapse = ","), "]")

reference <- function(rows, trts, K, with_netmeta) {
  nb <- length(trts) - 1; n <- nrow(rows)
  Xr <- matrix(0, n, nb)
  for (i in 1:n) { a <- match(rows$tA[i], trts); b <- match(rows$tB[i], trts); if (a > 1) Xr[i, a - 1] <- -1; if (b > 1) Xr[i, b - 1] <- 1 }
  Y <- as.matrix(rows[, paste0("y", 1:K)]); S <- as.matrix(rows[, paste0("se", 1:K)])
  tau2 <- numeric(K); res <- matrix(NA, n, K); nm_tau2 <- rep(NA, K)
  for (k in 1:K) {
    ok <- !is.na(Y[, k]); df <- sum(ok) - nb
    if (sum(ok) >= 2 && df >= 1) {
      Xk <- Xr[ok, , drop = FALSE]; W <- diag(1 / S[ok, k]^2, sum(ok)); XtWXi <- solve(t(Xk) %*% W %*% Xk)
      P <- W - W %*% Xk %*% XtWXi %*% t(Xk) %*% W
      Q <- c(t(Y[ok, k]) %*% P %*% Y[ok, k])
      tau2[k] <- max(0, (Q - df) / sum(diag(P)))
      res[ok, k] <- Y[ok, k] - c(Xk %*% XtWXi %*% t(Xk) %*% W %*% Y[ok, k])
      if (with_netmeta && !any(duplicated(rows$study[ok])))
        nm_tau2[k] <- tryCatch(nmfit(TE = Y[ok, k], seTE = S[ok, k], treat1 = rows$tB[ok], treat2 = rows$tA[ok],
                            studlab = rows$study[ok], method.tau = "DL")$tau2, error = function(e) NA)
    } else res[ok, k] <- Y[ok, k]
  }
  R <- diag(K)
  if (K > 1) for (a in 1:(K - 1)) for (b in (a + 1):K) {
    both <- !is.na(Y[, a]) & !is.na(Y[, b]); r <- 0
    if (sum(both) >= 3) {
      ea <- res[both, a]; eb <- res[both, b]
      if (sum(ea^2) > 0 && sum(eb^2) > 0) r <- sum(ea * eb) / sqrt(sum(ea^2) * sum(eb^2))
      r <- max(-0.99, min(0.99, r))
    }
    R[a, b] <- R[b, a] <- r
  }
  live <- which(tau2 > 0); repaired <- FALSE
  if (length(live) > 1 && min(eigen(R[live, live], symmetric = TRUE)$values) < 0) {
    R[live, live] <- as.matrix(nearPD(R[live, live], corr = TRUE)$mat); repaired <- TRUE
  }
  Sig <- diag(sqrt(tau2), K) %*% R %*% diag(sqrt(tau2), K)
  for (a in 1:K) for (b in 1:K) if (a != b && !(a %in% live && b %in% live)) Sig[a, b] <- 0
  # stacked observed rows
  idx <- which(!is.na(t(Y)))                      # row-major (row, outcome)
  ri <- (idx - 1) %/% K + 1; ko <- (idx - 1) %% K + 1
  y <- t(Y)[idx]; v <- (t(S)[idx])^2; N <- length(y)
  X <- matrix(0, N, nb * K)
  for (j in 1:N) X[j, (ko[j] - 1) * nb + 1:nb] <- Xr[ri[j], ]
  V <- diag(v, N)
  for (i in 1:N) for (j in 1:N) if (rows$study[ri[i]] == rows$study[ri[j]])
    V[i, j] <- V[i, j] + Sig[ko[i], ko[j]] * (if (ri[i] == ri[j]) 1 else 0.5)
  Vi <- solve(V); cv <- solve(t(X) %*% Vi %*% X); beta <- c(cv %*% t(X) %*% Vi %*% y); se <- sqrt(diag(cv))
  f <- rma.mv(y, V, mods = X, intercept = FALSE, method = "FE")
  stopifnot(max(abs(c(f$beta) - beta) / pmax(abs(beta), sc * 1e-3)) < 1e-6, max(abs(f$se - se) / se) < 1e-6)
  list(tau2 = tau2, nm_tau2 = nm_tau2, R = R, Sig = Sig, beta = beta, se = se, repaired = repaired)
}

set.seed(8128)
cases <- character(0)
for (ci in 1:72) {
  nt <- c(3, 4, 5, 4)[(ci - 1) %% 4 + 1]; K <- c(2, 2, 3)[(ci - 1) %% 3 + 1]
  # cases 67-72 are built so that the three pairwise residual correlations cannot belong to one correlation matrix
  # (outcomes 1,2 move together, 2,3 move together, 1,3 move against each other, each pair seen on different rows):
  # the page and R must both replace them by the nearest correlation matrix
  frust <- ci >= 67; if (frust) K <- 3
  trts <- LETTERS[1:nt]; ns <- if (frust) 18 else sample(7:14, 1)
  # the scale cycles with period 7 and the missingness with period 6, so every scale meets every missingness level
  sc <- c(1, 1, 1e-3, 1e3, 1, 1e6, 1e8)[(ci - 1) %% 7 + 1]
  multi <- ci %% 2 == 0; miss <- c(0, 0.15, 0.3)[(ci %/% 2) %% 3 + 1]
  d <- rbind(0, matrix(rnorm((nt - 1) * K, 0, 0.5), nt - 1, K))
  L <- matrix(rnorm(K * K, 0, c(0, 0.2, 0.4)[(ci - 1) %% 3 + 1]), K, K)
  rows <- NULL
  for (s in 1:ns) {
    arms <- if (s < nt) c(1, s + 1) else sort(sample(nt, if (multi && runif(1) < 0.35) 3 else 2))
    u <- matrix(rnorm((length(arms) - 1) * K), ncol = K) %*% L        # study random effects per contrast row
    if (frust) { g <- s %% 3; z <- rnorm(length(arms) - 1, 0, 0.8)
      u <- if (g == 0) cbind(z, z, 0) else if (g == 1) cbind(0, z, z) else cbind(z, 0, -z) }
    for (j in 2:length(arms)) {
      se <- runif(K, 0.1, 0.4)
      y <- d[arms[j], ] - d[arms[1], ] + u[j - 1, ] + rnorm(K, 0, se)
      rows <- rbind(rows, data.frame(study = paste0("S", s), tA = trts[arms[1]], tB = trts[arms[j]],
                                     t(setNames(round(y, 4) * sc, paste0("y", 1:K))), t(setNames(round(se, 4) * sc, paste0("se", 1:K)))))
    }
  }
  # an outcome is removed from a row only if that outcome's network stays connected (design matrix of full rank)
  full_rank <- function(k) {
    ok <- !is.na(rows[[paste0("y", k)]]); X <- matrix(0, sum(ok), nt - 1); a <- match(rows$tA[ok], trts); b <- match(rows$tB[ok], trts)
    for (i in seq_len(sum(ok))) { if (a[i] > 1) X[i, a[i] - 1] <- -1; if (b[i] > 1) X[i, b[i] - 1] <- 1 }
    qr(X)$rank == nt - 1 && sum(ok) > nt
  }
  if (frust) { for (i in seq_len(nrow(rows))) { k <- c(3, 1, 2)[as.integer(sub("S", "", rows$study[i])) %% 3 + 1]
      rows[i, paste0("y", k)] <- NA; rows[i, paste0("se", k)] <- NA }
    stopifnot(full_rank(1), full_rank(2), full_rank(3))
  } else if (miss > 0) for (i in seq_len(nrow(rows))) {
    k <- sample(K, 1)
    if (runif(1) < miss) {
      keep <- rows[i, c(paste0("y", k), paste0("se", k))]
      rows[i, paste0("y", k)] <- NA; rows[i, paste0("se", k)] <- NA
      if (!full_rank(k)) rows[i, c(paste0("y", k), paste0("se", k))] <- keep
    }
  }
  ref <- reference(rows, trts, K, ci %% 6 == 2)
  rj <- sapply(seq_len(nrow(rows)), function(i) paste0('{"study":"', rows$study[i], '","tA":"', rows$tA[i], '","tB":"', rows$tB[i],
    '","y":', arr(unlist(rows[i, paste0("y", 1:K)])), ',"se":', arr(unlist(rows[i, paste0("se", 1:K)])), "}"))
  cases <- c(cases, paste0('{"id":"M', ci, '","K":', K, ',"scale":', num(sc), ',"treatments":', strs(trts), ',"rows":[', paste(rj, collapse = ","),
    '],"tau2":', arr(ref$tau2), ',"netmeta_tau2":', arr(ref$nm_tau2), ',"R":', mat(ref$R), ',"Sigma":', mat(ref$Sig),
    ',"repaired":', if (ref$repaired) "true" else "false", ',"beta":', arr(ref$beta), ',"se":', arr(ref$se), "}"))
}
cat(paste0('{"generator":"hub/shared/tests/unit/multi-outcome-nma-r-validation.R","R":"', R.version.string, '","metafor":"',
  packageVersion("metafor"), '","netmeta":"', packageVersion("netmeta"), '","Matrix":"', packageVersion("Matrix"),
  '","cases":[', paste(cases, collapse = ","), "]}\n"))
