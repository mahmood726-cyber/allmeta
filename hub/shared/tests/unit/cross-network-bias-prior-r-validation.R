# cross-network-bias-prior-r-validation.R -- R reference for the external bias prior of shared/cross-network-synthesis.js
# (opts.biasPrior). Model per contrast: y_j = mu + b_s + u_j + e_j, b_s ~ N(m_s, sd_s^2) shared by every row of stream s
# (observational, IPD), u_j ~ N(0, sigma2_s), e_j ~ N(0, v_j + tau2); RCT rows y_i = mu + e_i, e_i ~ N(0, v_i + tau2).
# tau2: DerSimonian-Laird on the RCT rows (metafor::rma). sigma2_s: DL of the stream's residuals about the RCT anchor
# with variances v + tau2 (as the unprior'd model). The estimate of mu is then GLS with the FULL covariance matrix
# (block diagonal, each stream's block D + sd_s^2 * 11'), fitted by metafor::rma.mv(y - m, V, method = "FE"): an
# independent route to the page's closed form (Sherman-Morrison on each block). Streams without a prior are left out.
# Output: one JSON object on stdout.
suppressMessages(library(metafor))
num <- function(x) { x <- as.numeric(x); ifelse(is.na(x) | !is.finite(x), "null", sprintf("%.17g", x)) }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
strs <- function(x) paste0("[", paste(sprintf('"%s"', x), collapse = ","), "]")
set.seed(2112)
cases <- character(0)
for (ci in 1:80) {
  sc <- c(1, 1, 1e-3, 1e4)[(ci - 1) %% 4 + 1]
  nr <- sample(1:6, 1); ni <- sample(0:3, 1); no <- sample(0:5, 1); if (ni + no == 0) no <- 2
  mk <- function(n, mu) { se2 <- round(runif(n, 0.01, 0.08), 4); round(rnorm(n, mu, sqrt(se2 + 0.01)), 4) -> y; list(y = y * sc, v = se2 * sc^2) }
  r <- mk(nr, -0.3); i <- if (ni) mk(ni, -0.3) else list(y = numeric(0), v = numeric(0)); o <- if (no) mk(no, -0.5) else list(y = numeric(0), v = numeric(0))
  d <- c(rep("rct", nr), rep("ipd", ni), rep("obs", no)); y <- c(r$y, i$y, o$y); v <- c(r$v, i$v, o$v)
  # priors: obs only / ipd only / both / none (case 4k+3 is "none": the page must equal the unprior'd model, not tested here)
  mode <- (ci - 1) %% 3
  pm <- list(obs = c(m = round(runif(1, -0.4, 0.3), 3) * sc, sd = c(0, 0.05, 0.3, 2)[sample(4, 1)] * sc),
             ipd = c(m = round(runif(1, -0.2, 0.2), 3) * sc, sd = c(0, 0.05, 0.3, 2)[sample(4, 1)] * sc))
  use <- c(obs = mode %in% c(0, 2) && no > 0, ipd = mode %in% c(1, 2) && ni > 0)
  if (!any(use)) { if (no > 0) use[["obs"]] <- TRUE else use[["ipd"]] <- TRUE }
  fr <- rma(r$y, r$v, method = "DL"); tau2 <- if (nr >= 2) fr$tau2 else 0; mu0 <- c(fr$beta)
  keep <- d == "rct"; shift <- rep(0, length(y)); blk <- rep(NA_character_, length(y))
  s2 <- c(obs = 0, ipd = 0)
  for (s in c("ipd", "obs")) { ss <- d == s
    if (sum(ss) >= 2) s2[[s]] <- rma(y[ss] - mu0, v[ss] + tau2, method = "DL")$tau2
    if (use[[s]] && sum(ss) >= 1) { keep <- keep | ss; shift[ss] <- pm[[s]]["m"] } }
  idx <- which(keep); n <- length(idx); V <- matrix(0, n, n)
  for (a in 1:n) { j <- idx[a]; V[a, a] <- v[j] + tau2 + (if (d[j] == "rct") 0 else s2[[d[j]]]) }
  for (s in c("ipd", "obs")) if (use[[s]]) { pos <- which(d[idx] == s); if (length(pos)) V[pos, pos] <- V[pos, pos] + pm[[s]]["sd"]^2 }
  f <- rma.mv(y[idx] - shift[idx], V, method = "FE")
  cases <- c(cases, paste0('{"id":"X', ci, '","scale":', num(sc), ',"yi":', arr(y), ',"vi":', arr(v), ',"design":', strs(d),
    ',"prior":{"obs":', if (use[["obs"]]) paste0("[", num(pm$obs["m"]), ",", num(pm$obs["sd"]), "]") else "null",
    ',"ipd":', if (use[["ipd"]]) paste0("[", num(pm$ipd["m"]), ",", num(pm$ipd["sd"]), "]") else "null",
    '},"tau2":', num(tau2), ',"sigma2_obs":', num(s2[["obs"]]), ',"sigma2_ipd":', num(s2[["ipd"]]), ',"mu":', num(f$beta), ',"se":', num(f$se),
    ',"mu_anchor":', num(mu0), ',"se_anchor":', num(fr$se), "}"))
}
cat(paste0('{"generator":"hub/shared/tests/unit/cross-network-bias-prior-r-validation.R","R":"', R.version.string, '","metafor":"',
  packageVersion("metafor"), '","cases":[', paste(cases, collapse = ","), "]}\n"))
