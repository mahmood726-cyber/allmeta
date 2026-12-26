# bayesian-nma-r-validation.R -- R reference for bayesian-nma/index.html (contrast-based NMA, DL tau2, SUCRA).
#
# Reference, every case: the page's model written out in base R (independent implementation): weighted least squares
#   on the treatment design matrix, generalised DerSimonian-Laird tau2 = max(0, (Q - df) / tr(P)) with
#   P = W - WX(X'WX)^-1X'W, I2 = max(0, (Q - df) / Q), random-effects refit; ranking = P-score, the mean over the other
#   treatments of pnorm(+-(d_i - d_j) / se_ij). With a multivariate-normal posterior the expected SUCRA IS the P-score
#   (Ruecker & Schwarzer, BMC Med Res Methodol 2015;15:58), so this is the exact value of the page's ranking, with no
#   Monte Carlo error. P(better than reference) = pnorm(-estimate / SE).
# Reference, every 6th case (netmeta takes about 10 s a fit under webR): netmeta(random = TRUE, method.tau = "DL";
#   every row its own two-arm study, as the page reads them): TE.random, seTE.random, tau2, Q, I2, and
#   netrank(random = TRUE)$ranking.random in both directions. Reported under "netmeta".
# (metafor::rma(mods = X, intercept = FALSE) is NOT used for the network fit: metafor 4.8-0 mean-centres yi before
#  computing QE and tau2, which is wrong for a contrast-coded design matrix.)
# Output: one JSON object on stdout.   Rscript bayesian-nma-r-validation.R > bayesian-nma-r-validation.json
suppressMessages(library(netmeta))
# netmeta is called through do.call with evaluated arguments (no name lookup in the calling frame).
nmfit <- function(...) suppressWarnings(do.call(netmeta::netmeta, list(...)))
num <- function(x) { x <- as.numeric(x); ifelse(is.na(x) | !is.finite(x), "null", sprintf("%.17g", x)) }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
strs <- function(x) paste0("[", paste(sprintf('"%s"', x), collapse = ","), "]")
set.seed(31415)
shapes <- list(
  star = function(nt) cbind(1, 2:nt),
  line = function(nt) cbind(1:(nt - 1), 2:nt),
  loop = function(nt) cbind(1:nt, c(2:nt, 1)),
  full = function(nt) t(combn(nt, 2)))
cases <- character(0)
for (ci in 1:96) {
  nt <- c(3, 4, 5, 6, 8, 3)[(ci - 1) %% 6 + 1]
  sh <- names(shapes)[(ci - 1) %% 4 + 1]
  pairs <- shapes[[sh]](nt)
  reps <- sample(1:3, nrow(pairs), replace = TRUE)
  if (sh == "star" && ci %% 8 == 1) reps[] <- 1                     # no residual df at all
  pr <- pairs[rep(seq_len(nrow(pairs)), reps), , drop = FALSE]
  flip <- runif(nrow(pr)) < 0.4; pr[flip, ] <- pr[flip, 2:1]         # rows entered in either direction
  sc <- c(1, 1e-4, 1, 1e4, 1, 1e9, 1)[(ci - 1) %% 7 + 1]
  het <- c(0, 0.15, 0.5)[(ci - 1) %% 3 + 1]
  trts <- if (ci %% 5 == 0) c("Placebo", "Drug X", "drug-y", "Zeta 10mg", "B2", "alpha", "Q", "M")[1:nt] else LETTERS[1:nt]
  d <- c(0, rnorm(nt - 1, 0, 0.5))
  if (ci %% 11 == 0) d[] <- 0                                        # all treatments equal
  se <- runif(nrow(pr), 0.08, 0.4)
  te <- d[pr[, 1]] - d[pr[, 2]] + rnorm(nrow(pr), 0, sqrt(se^2 + het^2))
  te <- round(te, 4) * sc; se <- round(se, 4) * sc
  t1 <- trts[pr[, 1]]; t2 <- trts[pr[, 2]]
  ref <- trts[(ci - 1) %% nt + 1]
  tr <- sort(unique(c(t1, t2))); nb <- nt - 1; nonref <- setdiff(tr, ref)
  X <- matrix(0, length(te), nb)
  for (i in seq_along(te)) { a <- match(t1[i], nonref); b <- match(t2[i], nonref); if (!is.na(a)) X[i, a] <- 1; if (!is.na(b)) X[i, b] <- -1 }
  W <- diag(1 / se^2, length(te)); XtWXi <- solve(t(X) %*% W %*% X, tol = 1e-30)
  P <- W - W %*% X %*% XtWXi %*% t(X) %*% W
  Q <- c(t(te) %*% P %*% te); df <- length(te) - nb
  tau2 <- if (df > 0) max(0, (Q - df) / sum(diag(P))) else 0
  I2 <- if (df > 0) max(0, (Q - df) / Q) else NA
  Wr <- diag(1 / (se^2 + tau2), length(te)); cv <- solve(t(X) %*% Wr %*% X, tol = 1e-30); beta <- c(cv %*% t(X) %*% Wr %*% te)
  d <- setNames(c(0, beta), c(ref, nonref))[tr]
  V <- matrix(0, nt, nt, dimnames = list(c(ref, nonref), c(ref, nonref))); V[-1, -1] <- cv; V <- V[tr, tr]
  sd <- sqrt(pmax(outer(diag(V), diag(V), "+") - 2 * V, 0))
  ps <- function(sign) sapply(seq_len(nt), function(i) mean(pnorm(sign * (d[-i] - d[i]) / sd[i, -i])))
  est <- d; ses <- sd[, ref]
  nmj <- "null"
  if (ci %% 6 == 1) {
    # netmeta stops on some inputs the page (and base R) can fit: with effects of order 1e9 it reports
    # "Lapack routine dgesv: system is exactly singular". Those cases carry the message instead of numbers.
    nmj <- tryCatch({
      nm <- nmfit(TE = te, seTE = se, treat1 = t1, treat2 = t2, studlab = paste0("s", seq_along(te)),
                  common = FALSE, random = TRUE, method.tau = "DL", reference.group = ref)
      stopifnot(identical(nm$trts, tr))
      paste0('{"est":', arr(nm$TE.random[, ref]), ',"se_est":', arr(nm$seTE.random[, ref]), ',"tau2":', num(nm$tau2),
        ',"Q":', num(nm$Q), ',"I2":', num(nm$I2),
        ',"pscore_small":', arr(netrank(nm, small.values = "desirable", random = TRUE)$ranking.random[tr]),
        ',"pscore_large":', arr(netrank(nm, small.values = "undesirable", random = TRUE)$ranking.random[tr]), "}")
    }, error = function(e) paste0('{"error":"', gsub('["\n\\\\]', " ", conditionMessage(e)), '"}'))
  }
  cases <- c(cases, paste0('{"id":"N', ci, '","shape":"', sh, '","scale":', num(sc), ',"ref":"', ref, '","t1":', strs(t1),
    ',"t2":', strs(t2), ',"te":', arr(te), ',"se":', arr(se), ',"trts":', strs(tr), ',"est":', arr(est), ',"se_est":', arr(ses),
    ',"tau2":', num(tau2), ',"Q":', num(Q), ',"df":', num(df), ',"I2":', num(I2),
    ',"pscore_small":', arr(ps(1)), ',"pscore_large":', arr(ps(-1)),
    ',"p_lower_than_ref":', arr(pnorm(-est / ses)), ',"netmeta":', nmj, "}"))
}
cat(paste0('{"generator":"hub/shared/tests/unit/bayesian-nma-r-validation.R","R":"', R.version.string, '","netmeta":"',
  packageVersion("netmeta"), '","cases":[', paste(cases, collapse = ","), "]}\n"))
