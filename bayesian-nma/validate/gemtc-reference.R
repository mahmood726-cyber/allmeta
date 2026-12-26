# Reference material for bayesian-nma/mcmc-engine.js, taken from the R package gemtc (CRAN 1.1-2, GPL-3):
#   1. the networks gemtc ships (data/*.rdata),
#   2. the posterior summaries gemtc ships for its own regression tests (tests/data/*.summaries.txt): means, SDs,
#      time-series standard errors, quantiles, rank probabilities and DIC from long JAGS runs,
#   3. the log posterior density of gemtc's JAGS model, written out in base R (dbinom, dpois, dnorm, dgamma, and
#      gemtc's chain of conditional normals for multi-arm studies), at random parameter values. The page's
#      logPosterior() must differ from it by a constant only.
# JAGS itself is not needed. GEMTC_SRC: path of the gemtc source tree.
#   Rscript gemtc-reference.R > out.txt && node gemtc-reference-build.mjs out.txt exact.txt
f <- function(v) { v <- as.numeric(v); ifelse(is.finite(v), sprintf("%.17g", v), "null") }
j <- function(v) paste0("[", paste(f(v), collapse = ","), "]")
s <- function(v) paste0("[", paste0('"', gsub('"', '\\\\"', as.character(v)), '"', collapse = ","), "]")
mat <- function(M) paste0("[", paste(apply(as.matrix(M), 1, j), collapse = ","), "]")
root <- Sys.getenv("GEMTC_SRC", "gemtc")
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), read.dcf(file.path(root, "DESCRIPTION"))[, "Version"], "\n")

use <- c("smoking", "thrombolytic", "depression", "dietfat", "parkinson", "parkinson_diff", "parkinson_shared")
nets <- list()
for (fn in list.files(file.path(root, "data"), pattern = "rdata$")) {
  e <- new.env(); nm <- load(file.path(root, "data", fn), envir = e)
  for (n in nm) if (n %in% use) { x <- get(n, envir = e); nets[[n]] <- x
    if (!is.null(x$data.ab)) { d <- x$data.ab; cat("ALMAB", n, paste0('{"study":', s(d$study), ',"treatment":', s(d$treatment), paste0(sapply(setdiff(names(d), c("study", "treatment")), function(cn) paste0(',"', cn, '":', j(d[[cn]]))), collapse = ""), '}'), "\n") }
    if (!is.null(x$data.re)) { d <- x$data.re; cat("ALMRE", n, paste0('{"study":', s(d$study), ',"treatment":', s(d$treatment), ',"diff":', j(d$diff), ',"std.err":', j(d$std.err), '}'), "\n") }
  }
}
sums <- c("luades-smoking", "luades-thrombolytic", "cipriani-efficacy", "dietfat.re", "dietfat.fe", "parkinson", "parkinson-diff", "parkinson-shared")
for (nm in sums) {
  x <- dget(file.path(root, "tests/data", paste0(nm, ".summaries.txt"))); st <- x$summary$statistics; if (is.vector(st)) st <- t(st); q <- x$summary$quantiles; if (is.vector(q)) q <- t(q)
  cat("ALMSUM", nm, paste0('{"params":', s(names(x$effectiveSize)), ',"ess":', j(x$effectiveSize), ',"stat_cols":', s(colnames(st)), ',"statistics":', mat(st), ',"q_cols":', s(colnames(q)), ',"quantiles":', mat(q),
    ',"start":', x$summary$start, ',"end":', x$summary$end, ',"thin":', x$summary$thin, ',"nchain":', x$summary$nchain, ',"cov":', mat(x$cov),
    if (!is.null(x$ranks)) paste0(',"rank_names":', s(rownames(x$ranks)), ',"ranks":', mat(x$ranks)) else "",
    if (!is.null(x$dic)) paste0(',"dic":', j(unlist(x$dic[c("Dbar", "pD", "DIC", "data points")]))) else "", '}'), "\n")
}

# ---- log posterior of the JAGS model in base R ----
# basic parameters: d[first treatment, k] (a star from the alphabetically first treatment)
logpost <- function(net, lik, linear, st, om) {
  ab <- net$data.ab; re <- net$data.re
  trts <- sort(unique(c(as.character(ab$treatment), as.character(re$treatment))))
  d1 <- c(0, st$beta); names(d1) <- trts; prior.sd <- 15 * om
  lp <- sum(dnorm(st$beta, 0, prior.sd, log = TRUE))
  if (linear == "random") lp <- lp + dunif(st$sd, 0, om, log = TRUE)
  i <- 0; imu <- 0
  one <- function(tr, K, delta) {       # gemtc.randomeffects.txt: conditional normals with w and sw
    v <- 0; w <- numeric(K)
    for (k in 2:K) {
      dk <- d1[tr[k]] - d1[tr[1]]; sw <- sum(w[1:(k - 1)]) / (k - 1)
      v <- v + dnorm(delta[k], dk + sw, st$sd * sqrt(k / (2 * (k - 1))), log = TRUE); w[k] <- delta[k] - dk
    }
    v
  }
  if (!is.null(ab)) for (sid in unique(ab$study)) {
    i <- i + 1; imu <- imu + 1; d <- ab[ab$study == sid, ]; tr <- as.character(d$treatment); K <- nrow(d); mu <- st$mu[imu]
    delta <- if (linear == "random") c(0, st$delta[[i]]) else unname(d1[tr] - d1[tr[1]])
    if (linear == "random") lp <- lp + one(tr, K, delta)
    th <- mu + delta
    if (lik == "binom") lp <- lp + dnorm(mu, 0, prior.sd, log = TRUE) + sum(dbinom(d$responders, d$sampleSize, plogis(th), log = TRUE))
    else if (lik == "poisson") lp <- lp + dgamma(exp(mu), 0.001, 0.001, log = TRUE) + mu + sum(dpois(d$responders, d$exposure * exp(th), log = TRUE))   # + mu: density of mu = log(lambda.base)
    else { se <- if (!is.null(d$std.err)) d$std.err else d$std.dev / sqrt(d$sampleSize); lp <- lp + dnorm(mu, 0, prior.sd, log = TRUE) + sum(dnorm(d$mean, th, se, log = TRUE)) }
  }
  if (!is.null(re)) for (sid in unique(re$study)) {
    i <- i + 1; d <- re[re$study == sid, ]; b <- which(is.na(d$diff)); d <- rbind(d[b, ], d[-b, ]); tr <- as.character(d$treatment); K <- nrow(d)
    delta <- if (linear == "random") c(0, st$delta[[i]]) else unname(d1[tr] - d1[tr[1]])
    if (linear == "random") lp <- lp + one(tr, K, delta)
    S <- matrix(if (is.na(d$std.err[1])) 0 else d$std.err[1]^2, K - 1, K - 1); diag(S) <- d$std.err[-1]^2
    r <- d$diff[-1] - delta[-1]; lp <- lp - 0.5 * sum(r * solve(S, r)) - 0.5 * as.numeric(determinant(S)$modulus) - (K - 1) / 2 * log(2 * pi)
  }
  lp
}
set.seed(20261216)
cases <- list(c("smoking", "binom"), c("thrombolytic", "binom"), c("dietfat", "poisson"), c("parkinson", "normal"), c("parkinson_diff", "normal"), c("parkinson_shared", "normal"))
for (cs in cases) for (linear in c("random", "fixed")) {
  net <- nets[[cs[1]]]; ab <- net$data.ab; re <- net$data.re
  trts <- sort(unique(c(as.character(ab$treatment), as.character(re$treatment))))
  sizes <- c(if (!is.null(ab)) as.vector(table(factor(ab$study, levels = unique(ab$study)))), if (!is.null(re)) as.vector(table(factor(re$study, levels = unique(re$study)))))
  nmu <- if (is.null(ab)) 0 else length(unique(ab$study)); om <- 1.7
  for (rep in 1:6) {
    st <- list(beta = rnorm(length(trts) - 1, 0, 0.6), sd = runif(1, 0.05, om), mu = rnorm(nmu, if (cs[2] == "normal") -1 else -2, 0.8), delta = lapply(sizes, function(K) rnorm(K - 1, 0, 0.7)))
    lp <- logpost(net, cs[2], linear, st, om)
    cat("ALMLP", cs[1], cs[2], linear, paste0('{"om_scale":', f(om), ',"beta":', j(st$beta), ',"sd":', f(st$sd), ',"mu":', j(st$mu), ',"delta":[', paste(sapply(st$delta, j), collapse = ","), '],"lp":', f(lp), '}'), "\n")
  }
}
cat("ALMEND\n")
