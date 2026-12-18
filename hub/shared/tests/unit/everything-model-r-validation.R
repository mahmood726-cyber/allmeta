# everything-model vs R: reference for shared/everything-model.js.
# Model: y = mu_outcome + gamma_time + delta_study + e,  delta ~ N(0, tau2),  e ~ N(0, v), ML;
#   metafor::rma.mv(yi, vi, mods = X, intercept = FALSE, random = ~ 1 | study, method = "ML"),
#   X = one indicator column per outcome, then one per time period after the first (the page's reference period)
# Self-contained; needs metafor (run with 4.8-0 on R 4.5.1). Prints everything-model-r-validation.json:
#   Rscript everything-model-r-validation.R > everything-model-r-validation.json
#
# Two references are written for each dataset:
#   "exact"  the ML optimum found from the exact score. With delta integrated out, study s has
#            V_s = diag(v) + tau2 J, and at the GLS beta the profile score is
#              d logLik / d tau2 = -1/2 sum_s [ S_s / (1 + tau2 S_s) - (r_s / (1 + tau2 S_s))^2 ],
#            S_s = sum 1/v, r_s = sum e/v. All its roots on a fine grid are polished by uniroot
#            (tol 1e-15 relative) and the one with the highest log-likelihood is kept (0 when no interior
#            point beats tau2 = 0). Estimates, SEs ((X'V^-1 X)^-1), logLik and BLUPs follow in closed form.
#   "rma"    what rma.mv returns (its optimiser stops within about 1e-6 of the optimum).
# The page is held to "exact"; "rma" shows that the package agrees with it to its own tolerance.
suppressMessages(library(metafor))
set.seed(20261216)
num <- function(x) { if (is.null(x) || length(x) == 0 || is.na(x)) "null" else format(x, digits = 17) }
arr <- function(x) paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")
sarr <- function(x) paste0("[", paste0('"', x, '"', collapse = ","), "]")

gen <- function(id) {
  repeat {
    nS <- sample(c(1, 2, 3, 4, 6, 8, 12, 20), 1); nT <- sample(1:4, 1); nO <- sample(1:3, 1)
    scale <- 10^sample(c(-4, -2, 0, 0, 0, 2, 4), 1)
    tau <- sample(c(0, 0, 0.05, 0.15, 0.4, 1), 1)
    full <- expand.grid(s = seq_len(nS), t = seq_len(nT), o = seq_len(nO))
    keep <- runif(nrow(full)) < sample(c(1, 0.8, 0.5, 0.3), 1)
    d <- full[keep, , drop = FALSE]
    d <- d[order(d$s, d$t, d$o), ]
    if (nrow(d) < 3) next
    d$study <- paste0("S", d$s); d$time <- paste0("T", d$t); d$outcome <- paste0("O", d$o)
    tl <- unique(d$time); ol <- unique(d$outcome)
    X <- cbind(outer(d$outcome, ol, "==") * 1, outer(d$time, tl[-1], "==") * 1)
    if (qr(X)$rank < ncol(X) || nrow(d) <= ncol(X) + 1) next
    d$v <- signif(runif(nrow(d), 0.004, 0.15) * sample(c(1, 1, 10), nrow(d), replace = TRUE) * scale^2, 12)
    dl <- rnorm(nS, 0, tau)
    d$y <- signif((c(-0.3, -0.1, 0.2)[d$o] + c(0, -0.1, 0.15, 0.05)[d$t] + dl[d$s]) * scale + rnorm(nrow(d), 0, sqrt(d$v)), 12)
    return(list(d = d, X = X, tl = tl, ol = ol))
  }
}

exact <- function(d, X) {
  st <- split(seq_len(nrow(d)), factor(d$study, levels = unique(d$study)))
  S <- vapply(st, function(i) sum(1 / d$v[i]), 0)
  gls <- function(t2) {
    A <- matrix(0, ncol(X), ncol(X)); B <- numeric(ncol(X))
    for (k in seq_along(st)) { i <- st[[k]]; Xi <- X[i, , drop = FALSE]; w <- 1 / d$v[i]; cc <- t2 / (1 + t2 * S[k])
      u <- colSums(Xi * w); A <- A + crossprod(Xi * sqrt(w)) - cc * tcrossprod(u); B <- B + colSums(Xi * w * d$y[i]) - cc * u * sum(w * d$y[i]) }
    cov <- solve(A); list(beta = drop(cov %*% B), cov = cov)
  }
  parts <- function(t2) {
    g <- gls(t2); e <- d$y - drop(X %*% g$beta)
    r <- vapply(st, function(i) sum(e[i] / d$v[i]), 0); q <- vapply(st, function(i) sum(e[i]^2 / d$v[i]), 0)
    ll <- -0.5 * (nrow(d) * log(2 * pi) + sum(log(d$v)) + sum(log1p(t2 * S)) + sum(q - t2 / (1 + t2 * S) * r^2))
    sc <- -0.5 * sum(S / (1 + t2 * S) - (r / (1 + t2 * S))^2)
    list(ll = ll, sc = sc, g = g, r = r)
  }
  U <- 100 * (diff(range(d$y))^2 + max(d$v))
  grid <- c(0, U * 10^seq(-14, 0, length.out = 281))
  sc <- vapply(grid, function(t) parts(t)$sc, 0)
  cand <- 0
  for (j in seq_len(length(grid) - 1)) if (sc[j] > 0 && sc[j + 1] <= 0)
    cand <- c(cand, uniroot(function(t) parts(t)$sc, c(grid[j], grid[j + 1]), tol = 1e-15 * grid[j + 1], maxiter = 1000)$root)
  lls <- vapply(cand, function(t) parts(t)$ll, 0)
  t2 <- cand[which.max(lls)]; p <- parts(t2)
  list(tau2 = t2, ll = p$ll, beta = p$g$beta, se = sqrt(diag(p$g$cov)), blup = t2 * p$r / (1 + t2 * S), score = p$sc, nroot = length(cand) - 1)
}

N <- 240; rows <- character(0)
for (id in seq_len(N)) {
  cs <- gen(id); d <- cs$d; ex <- exact(d, cs$X)
  f <- tryCatch(suppressWarnings(rma.mv(d$y, d$v, mods = cs$X, intercept = FALSE, random = ~ 1 | study, data = d, method = "ML")), error = function(e) { message("case ", id, ": ", conditionMessage(e)); NULL })
  rm <- if (is.null(f)) '"rma":null' else paste0('"rma":{"tau2":', num(f$sigma2), ',"ll":', num(as.numeric(logLik(f))),
        ',"beta":', arr(drop(f$beta)), ',"se":', arr(f$se), "}")
  rows <- c(rows, paste0('{"id":', id, ',"study":', sarr(d$study), ',"time":', sarr(d$time), ',"outcome":', sarr(d$outcome),
    ',"y":', arr(d$y), ',"v":', arr(d$v), ',"outcomes":', sarr(cs$ol), ',"times":', sarr(cs$tl), ',"studies":', sarr(unique(d$study)),
    ',"exact":{"tau2":', num(ex$tau2), ',"ll":', num(ex$ll), ',"beta":', arr(ex$beta), ',"se":', arr(ex$se), ',"blup":', arr(ex$blup),
    ',"score":', num(ex$score), ',"nroot":', ex$nroot, "},", rm, "}"))
}
cat('{"r":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")), '","cases":[\n', paste(rows, collapse = ",\n"), "\n]}\n", sep = "")
