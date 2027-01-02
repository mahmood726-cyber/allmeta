# B10 cross-network page vs R: INDEPENDENT R implementation built from metafor pieces (no R package fits this estimator);
# the function bodies below (stream, synth, one) are the repo's reference construction, hub/shared/tests/unit/cross-network-r-validation.R, unchanged.
suppressMessages({library(metafor); library(jsonlite)})
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "\n")
num <- function(x) { x <- as.numeric(x); ifelse(is.na(x) | !is.finite(x), "null", sprintf("%.17g", x)) }
stream <- function(y, v, mu, tau2) {
  if (!length(y)) return(list(delta = 0, sigma2 = 0, k = 0))
  r <- y - mu; ve <- v + tau2
  delta <- c(rma(r, ve, method = "FE")$beta)
  sigma2 <- if (length(y) >= 2) rma(r, ve, method = "DL")$tau2 else 0
  list(delta = delta, sigma2 = sigma2, k = length(y))
}
synth <- function(y, v, design, tau2, s2) {         # linear in y once tau2 and the sigma2 are fixed
  R <- design == "rct"; wR <- 1 / (v[R] + tau2); mu <- sum(wR * y[R]) / sum(wR)
  yy <- y[R]; vv <- v[R] + tau2
  for (s in c("ipd", "obs")) {
    S <- design == s
    if (sum(S) >= 2) {
      u <- 1 / (v[S] + tau2); delta <- sum(u * (y[S] - mu)) / sum(u)
      yy <- c(yy, y[S] - delta); vv <- c(vv, v[S] + tau2 + s2[[s]])
    }
  }
  sum(yy / vv) / sum(1 / vv)
}
one <- function(y, v, design) {
  R <- design == "rct"
  if (!any(R)) {
    f <- if (length(y) >= 2) rma(y, v, method = "DL") else rma(y, v, method = "FE")
    return(paste0('"k_rct":0,"mu_anchor":null,"mu_synthesis":', num(f$beta), ',"se_synthesis":', num(f$se)))
  }
  a <- if (sum(R) >= 2) rma(y[R], v[R], method = "DL") else rma(y[R], v[R], method = "FE")
  mu <- c(a$beta); se <- a$se; tau2 <- if (sum(R) >= 2) a$tau2 else 0
  si <- stream(y[design == "ipd"], v[design == "ipd"], mu, tau2)
  so <- stream(y[design == "obs"], v[design == "obs"], mu, tau2)
  s2 <- list(ipd = si$sigma2, obs = so$sigma2)
  ms <- synth(y, v, design, tau2, s2)
  coef <- sapply(seq_along(y), function(i) { e <- numeric(length(y)); e[i] <- 1; synth(e, v, design, tau2, s2) })
  vary <- v + tau2 + ifelse(design == "ipd", s2$ipd, ifelse(design == "obs", s2$obs, 0))
  ses <- sqrt(sum(coef^2 * vary))
  gls <- "null"
  ds <- factor(design, levels = c("rct", "ipd", "obs"))
  if (length(unique(design)) > 1) {
    g <- rma(y, v + tau2, mods = ~ droplevels(ds), method = "FE")
    gls <- paste0('{"mu":', num(g$beta[1]), ',"se":', num(g$se[1]), "}")
  }
  k <- sum(R)
  pi <- if (k >= 2) mu + c(-1, 1) * qt(0.975, k - 1) * sqrt(tau2 + se^2) else c(NA, NA)
  paste0('"k_rct":', k, ',"mu_anchor":', num(mu), ',"se_anchor":', num(se), ',"tau2_rct":', num(tau2),
    ',"pi_lo":', num(pi[1]), ',"pi_hi":', num(pi[2]),
    ',"delta_ipd":', num(si$delta), ',"sigma2_ipd":', num(si$sigma2), ',"delta_obs":', num(so$delta),
    ',"sigma2_obs":', num(so$sigma2), ',"mu_synthesis":', num(ms), ',"se_synthesis":', num(ses), ',"gls":', gls)
}


pg <- fromJSON("cross_page.json", simplifyVector=TRUE)
ref <- fromJSON(paste0("{", one(pg$yi, pg$vi, pg$design), "}"))
P <- pg$r
q <- c("mu_anchor","se_anchor","tau2_rct","pi_lo","pi_hi","delta_ipd","sigma2_ipd","delta_obs","sigma2_obs","mu_synthesis","se_synthesis")
res <- data.frame(quantity=q, page=sapply(q, function(k) P[[k]]), R=sapply(q, function(k) ref[[k]]))
res$absdiff <- abs(res$page-res$R); res$ok <- res$absdiff <= 1e-8
options(width=200); print(res, digits=12, row.names=FALSE); cat(sprintf("AGREE %d/%d (tolerance 1e-8)\n", sum(res$ok), nrow(res)))
