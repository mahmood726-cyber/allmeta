# Page (frequentist joint fit, MLE) vs MBNMAdose (JAGS, common-effect, vague priors) on the same data and model.
# usage: Rscript r_bayes.R cases.json out.json
suppressPackageStartupMessages({ library(jsonlite); library(MBNMAdose); library(coda) })
source(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)[1])), "r_fit.R"))
a <- commandArgs(TRUE); inp <- fromJSON(a[1], simplifyVector = FALSE)
N_CHAIN <- 4L
settings <- list(bayes_loglin = list(iter = 20000L, seed = 20270101L), bayes_emax = list(iter = 60000L, seed = 20270102L), bayes_hill = list(iter = 120000L, seed = 20270103L))
mcse <- function(x) { # x: iterations x chains; spectral-density (AR) MCSE of the mean, pooled over chains
  n <- nrow(x); sp <- mean(apply(x, 2, function(z) spectrum0.ar(z)$spec)); sqrt(sp / (n * ncol(x))) }

# Exact (up to importance-sampling error) posterior mean of the curve under the SAME likelihood and MBNMAdose's priors, by
# importance sampling over the nonlinear parameters with the linear ones (study intercepts, Emax) integrated out analytically:
# p(ED50, hill | y) ∝ |X'WX|^(-1/2) exp(-RSS/2) prior(ED50, hill); E[f | ED50, hill] = GLS estimate (flat prior on the linear parameters).
posterior_mean_is <- function(cs, doses, nsamp, seed) {
  set.seed(seed); P <- prep_case(cs); w <- 1 / P$d$v; ag <- nl_agents(P); hill <- cs$bayes == "hill"; sz <- if (hill) 2 else 1
  mkpar <- function(x) { par <- setNames(rep(list(numeric(0)), length(P$trts)), P$trts); for (k in seq_along(ag)) par[[ag[k]]] <- exp(x[(k - 1) * sz + seq_len(sz)]); par }
  evalx <- function(x) {   # density on the log scale of (ED50[, hill]): includes the Jacobian; priors: ED50 ~ N(0, 100^2) T(0,), hill ~ U(0.1, 100)
    r <- tryCatch(wfit(P, mkpar(x), w), error = function(e) NULL); if (is.null(r) || r$f$rank < ncol(r$D$X)) return(list(lp = -Inf))
    R <- qr.R(qr(sqrt(w) * r$D$X)); pr <- exp(x); ed <- pr[(seq_along(ag) - 1) * sz + 1]
    if (hill) { h <- pr[(seq_along(ag) - 1) * sz + 2]; if (any(h < 0.1 | h > 100)) return(list(lp = -Inf)) }   # hill ~ U(0.1, 100)
    list(lp = -0.5 * r$rss - sum(log(abs(diag(R)))) - 0.5 * sum(ed^2) / 100^2 + sum(x), r = r) }
  logpost <- function(x) evalx(x)$lp
  fit <- fit_joint(P, w); x0 <- fit$x
  o <- optim(x0, function(x) -logpost(x), method = "BFGS", hessian = TRUE, control = list(reltol = 1e-14, maxit = 500)); xm <- o$par
  V <- tryCatch(solve(o$hessian), error = function(e) diag(0.01, length(xm))); V <- (V + t(V)) / 2
  L <- t(chol(V * 1.5^2)); nu <- 6; dim <- length(xm)
  Z <- matrix(rnorm(nsamp * dim), nsamp, dim); g <- rchisq(nsamp, nu) / nu
  X <- matrix(xm, nsamp, dim, byrow = TRUE) + (Z %*% t(L)) / sqrt(g)
  ldq <- function(xs) { z <- solve(L, xs - xm); -0.5 * (nu + dim) * log1p(sum(z^2) / nu) - sum(log(diag(L))) }
  lw <- numeric(nsamp); f <- matrix(NA_real_, nsamp, length(ag) * length(doses), dimnames = list(NULL, NULL)); cols <- list()
  for (i in seq_len(nsamp)) {
    ev <- evalx(X[i, ]); lp <- ev$lp; if (!is.finite(lp)) { lw[i] <- -Inf; next }
    lw[i] <- lp - ldq(X[i, ]); par <- mkpar(X[i, ]); r <- ev$r
    for (k in seq_along(ag)) { cf <- r$f$coefficients[which(r$D$owner == ag[k])]; pos <- par[[ag[k]]]
      g1 <- function(d) if (hill) 1 / (1 + exp(pos[2] * (log(pos[1]) - log(d)))) else d / (pos[1] + d)
      f[i, (k - 1) * length(doses) + seq_along(doses)] <- cf[length(cf)] * sapply(doses, g1) }
  }
  wts <- exp(lw - max(lw[is.finite(lw)])); wts[!is.finite(wts)] <- 0; sw <- sum(wts); ess <- sw^2 / sum(wts^2)
  m <- colSums(wts * f, na.rm = TRUE) / sw; se <- sqrt(colSums((wts * (sweep(f, 2, m)))^2, na.rm = TRUE)) / sw
  list(mean = m, mcse = se, ess = ess, ag = ag, doses = doses, seed = seed, nsamp = nsamp, mode_log = xm)
}
res <- list()
for (cs in inp$cases) {
  if (is.null(cs$bayes) || !is.null(cs$error)) next
  st <- settings[[cs$name]]; set.seed(st$seed)
  res[[cs$name]] <- tryCatch({
  d <- read.csv(text = cs$csv, stringsAsFactors = FALSE)
  pg <- cs$page
  scale <- rep(1, nrow(d))
  if (cs$bayes == "loglin") { # MBNMAdose's log-linear is log(dose + 1): give each agent its dose in units of the page's shift (0.5 x smallest positive dose)
    for (t in unique(d$treatment)) { dt <- d$dose[d$treatment == t]; pos <- dt[dt > 0]; if (length(pos)) scale[d$treatment == t] <- 0.5 * min(pos) }
  }
  df <- data.frame(studyID = d$study, agent = d$treatment, dose = d$dose / scale, y = d$effect, se = d$se)
  net <- mbnma.network(df)
  fun <- switch(cs$bayes, loglin = dloglin(), emax = demax(emax = "rel", ed50 = "rel"), hill = demax(emax = "rel", ed50 = "rel", hill = "rel"))
  t0 <- Sys.time()
  fit <- mbnma.run(net, fun = fun, method = "common", n.iter = st$iter, n.burnin = st$iter %/% 2, n.thin = 2, n.chains = N_CHAIN, priors = if (cs$bayes == "hill") list(hill = "dunif(0.1, 100)") else NULL)
  cat(sprintf("== %s: MBNMAdose %s, R %s, JAGS chains=%d iter=%d burnin=%d thin=2 seed(set.seed)=%d, %.0fs\n", cs$name, as.character(packageVersion("MBNMAdose")), R.version.string, N_CHAIN, st$iter, st$iter %/% 2, st$seed, as.numeric(difftime(Sys.time(), t0, units = "secs"))))
  print(fit$model.arg$priors); stopifnot(!is.null(fit$BUGSoutput))
  arr <- fit$BUGSoutput$sims.array; nm <- dimnames(arr)[[3]]
  cat("monitored:", paste(head(nm, 40), collapse = " "), "\n")
  agents <- as.character(net$agents); cat("agents:", paste(agents, collapse = ","), "\n")
  getp <- function(stem, ag) { i <- match(ag, agents); for (st in stem) { k <- match(paste0(st, "[", i, "]"), nm); if (!is.na(k)) return(arr[, , k]) }; NULL }
  tgt <- cs$target; rows <- list()
  rhat <- fit$BUGSoutput$summary[, "Rhat"]; neff <- fit$BUGSoutput$summary[, "n.eff"]
  draws_eff <- list()
  for (ag in setdiff(agents, "Placebo")) {
    sc <- unique(scale[d$treatment == ag])
    doses <- unlist(pg$doses)
    eff <- function(dose) { x <- dose / sc
      if (cs$bayes == "loglin") { b <- getp(c("rate", "beta.1"), ag); return(b * log1p(x)) }
      em <- getp("emax", ag); ed <- getp("ed50", ag); if (is.null(ed)) ed <- exp(getp("log.ed50", ag))
      if (cs$bayes == "emax") return(em * x / (ed + x))
      h <- getp("hill", ag); if (is.null(h)) h <- exp(getp("log.hill", ag))
      if (x > 0) em / (1 + exp(h * (log(ed) - log(x)))) else em * 0 }
    for (k in seq_along(doses)) if (doses[k] > 0) {
      e <- eff(doses[k]); rows[[length(rows) + 1]] <- list(agent = ag, dose = doses[k], post_mean = mean(e), post_sd = sd(as.vector(e)), mcse = mcse(e),
        page = pg$curves[[ag]][[k]], rhat_max = max(rhat[grep(paste0("\\[", match(ag, agents), "\\]"), names(rhat))]), n_eff_min = min(neff[grep(paste0("\\[", match(ag, agents), "\\]"), names(neff))])) }
    draws_eff[[ag]] <- eff(tgt)
  }
  isres <- NULL
  if (cs$bayes %in% c("emax", "hill")) {
    pd <- unlist(pg$doses); pd <- pd[pd > 0]; isres <- posterior_mean_is(cs, pd, 100000L, st$seed + 7L)
    cat(sprintf("importance sampling (exact-likelihood posterior mean): n=%d seed=%d ESS=%.0f\n", isres$nsamp, isres$seed, isres$ess))
    for (i in seq_along(rows)) { k <- match(rows[[i]]$agent, isres$ag); j <- match(rows[[i]]$dose, pd); rows[[i]]$is_mean <- isres$mean[(k - 1) * length(pd) + j]; rows[[i]]$is_mcse <- isres$mcse[(k - 1) * length(pd) + j] }
  }
  # posterior ranks at the target dose (higher is better) and SUCRA, for information (different estimand from the page's bootstrap)
  A <- setdiff(agents, "Placebo"); M <- sapply(A, function(ag) as.vector(draws_eff[[ag]])); ranks <- t(apply(-M, 1, base::rank))
  rp <- sapply(seq_along(A), function(j) tabulate(ranks[, j], length(A)) / nrow(M)); colnames(rp) <- A
  sucra <- colSums((length(A) - row(rp)) * rp) / (length(A) - 1)
  list(rows = rows, chains = N_CHAIN, iter = st$iter, seed = st$seed, rankProb = as.data.frame(rp), sucra = as.list(sucra), package = as.character(packageVersion("MBNMAdose")))
  }, error = function(e) { cat("ERROR", cs$name, conditionMessage(e), "\n"); list(error = conditionMessage(e)) })
}
write_json(res, a[2], auto_unbox = TRUE, digits = NA, na = "string")
