# nma-global-inconsistency-r-validation.R -- R reference for nma-global-inconsistency/index.html
# (design-by-treatment inconsistency test for networks of two-arm studies; Higgins et al. 2012).
#
# Reference, every case (base R, independent implementation): weighted least squares for the consistency model
#   (treatment design matrix) and for the full design model (one mean per design), Q = weighted residual sum of
#   squares of each, generalised DerSimonian-Laird tau2 = max(0, (Q - df) / tr(P)), I2 = max(0, (Q - df) / Q),
#   between-designs Q = Q_cons - Q_full on df_cons - df_full with pchisq(lower.tail = FALSE); per-design
#   inverse-variance mean minus the consistency prediction.
# Reference, every 5th case: netmeta(common = TRUE, method.tau = "DL") and decomp.design(): Q total, within
#   designs, between designs and its p-value; tau2 of the consistency model.
# Output: one JSON object on stdout.
suppressMessages(library(netmeta))
num <- function(x) { x <- as.numeric(x); ifelse(is.na(x) | !is.finite(x), "null", sprintf("%.17g", x)) }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
strs <- function(x) paste0("[", paste(sprintf('"%s"', x), collapse = ","), "]")
wfit <- function(y, v, X) {
  W <- diag(1 / v, length(y)); Xi <- solve(t(X) %*% W %*% X, tol = 1e-30)
  P <- W - W %*% X %*% Xi %*% t(X) %*% W; Q <- c(t(y) %*% P %*% y); df <- length(y) - ncol(X)
  list(beta = c(Xi %*% t(X) %*% W %*% y), Q = Q, df = df, tau2 = if (df > 0) max(0, (Q - df) / sum(diag(P))) else 0,
       I2 = if (Q > df) 100 * (Q - df) / Q else 0)
}
set.seed(27182)
cases <- character(0)
for (ci in 1:60) {
  nt <- c(3, 4, 5, 6)[(ci - 1) %% 4 + 1]; trts <- LETTERS[1:nt]
  allp <- t(combn(nt, 2))
  keep <- if (ci %% 6 == 0) 1:(nt - 1) else unique(c(1:(nt - 1), sample(nrow(allp), sample((nt):nrow(allp), 1))))  # star (no loop) or loops
  pairs <- allp[sort(keep), , drop = FALSE]
  reps <- sample(1:3, nrow(pairs), replace = TRUE)
  pr <- pairs[rep(seq_len(nrow(pairs)), reps), , drop = FALSE]
  sc <- c(1, 1e-4, 1, 1e7, 1)[(ci - 1) %% 5 + 1]
  inc <- c(0, 0.4, 0, 0.8)[(ci - 1) %% 4 + 1]; het <- c(0, 0.2)[(ci %/% 3) %% 2 + 1]
  d <- c(0, rnorm(nt - 1, 0, 0.5)); pe <- rnorm(nrow(allp), 0, inc)        # design-specific inconsistency
  se <- runif(nrow(pr), 0.08, 0.35)
  pid <- match(paste(pr[, 1], pr[, 2]), paste(allp[, 1], allp[, 2]))
  te <- d[pr[, 1]] - d[pr[, 2]] + pe[pid] + rnorm(nrow(pr), 0, sqrt(se^2 + het^2))
  te <- round(te, 4) * sc; se <- round(se, 4) * sc
  t1 <- trts[pr[, 1]]; t2 <- trts[pr[, 2]]; design <- paste0(t1, t2)
  Xc <- matrix(0, length(te), nt - 1)
  for (i in seq_along(te)) { if (pr[i, 1] > 1) Xc[i, pr[i, 1] - 1] <- 1; if (pr[i, 2] > 1) Xc[i, pr[i, 2] - 1] <- -1 }
  ds <- unique(design); Xf <- outer(design, ds, "==") * 1
  cons <- wfit(te, se^2, Xc); full <- wfit(te, se^2, Xf)
  dQ <- max(0, cons$Q - full$Q); dDf <- cons$df - full$df
  p <- if (dDf > 0) pchisq(dQ, dDf, lower.tail = FALSE) else NA
  pred <- c(Xc %*% cons$beta)
  resid <- sapply(ds, function(g) { s <- design == g; sum(te[s] / se[s]^2) / sum(1 / se[s]^2) - mean(pred[s]) })
  nmj <- "null"
  if (ci %% 5 == 1) {
    nm <- suppressWarnings(netmeta(te, se, treat1 = t1, treat2 = t2, studlab = paste0("s", seq_along(te)), common = TRUE,
                                   random = TRUE, method.tau = "DL", reference.group = "A"))
    qd <- decomp.design(nm)$Q.decomp
    nmj <- paste0('{"Q_total":', num(qd["Total", "Q"]), ',"df_total":', num(qd["Total", "df"]), ',"Q_within":', num(qd["Within designs", "Q"]),
      ',"df_within":', num(qd["Within designs", "df"]), ',"Q_between":', num(qd["Between designs", "Q"]), ',"df_between":', num(qd["Between designs", "df"]),
      ',"p_between":', num(qd["Between designs", "pval"]), ',"tau2":', num(nm$tau2), ',"est":', arr(nm$TE.common[, "A"]), "}")
  }
  cases <- c(cases, paste0('{"id":"G', ci, '","scale":', num(sc), ',"t1":', strs(t1), ',"t2":', strs(t2), ',"te":', arr(te), ',"se":', arr(se),
    ',"trts":', strs(trts), ',"est":', arr(c(0, cons$beta)), ',"cons":{"Q":', num(cons$Q), ',"df":', cons$df, ',"tau2":', num(cons$tau2), ',"I2":', num(cons$I2),
    '},"full":{"Q":', num(full$Q), ',"df":', full$df, ',"tau2":', num(full$tau2), ',"I2":', num(full$I2), '},"dQ":', num(dQ), ',"dDf":', dDf,
    ',"p":', num(p), ',"designs":', strs(ds), ',"resid":', arr(resid), ',"netmeta":', nmj, "}"))
}
cat(paste0('{"generator":"hub/shared/tests/unit/nma-global-inconsistency-r-validation.R","R":"', R.version.string, '","netmeta":"',
  packageVersion("netmeta"), '","cases":[', paste(cases, collapse = ","), "]}\n"))
