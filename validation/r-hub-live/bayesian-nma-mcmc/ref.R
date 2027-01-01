# Live R reference: gemtc (JAGS) random-effects binomial-logit consistency model on smoking. Posterior mean and SD of d[A, X] (relative.effect)
# and sd.d from JAGS draws; the tolerance for each key is 3 x sqrt(MCSE_page^2 + MCSE_JAGS^2) with spectral MCSEs (coda::spectrum0.ar per
# chain) from both samplers' draws, because both sides are Monte Carlo. Chains, adaptation, iterations, seeds printed (stderr).
suppressPackageStartupMessages({library(gemtc); library(rjags); library(coda); library(jsonlite)})
set.seed(20270101)
nAd <- 5000; nIt <- 40000; nCh <- 4
net <- mtc.network(data.ab = gemtc::smoking$data.ab)
mdl <- mtc.model(net, likelihood = "binom", link = "logit", linearModel = "random", n.chain = nCh)
res <- mtc.run(mdl, n.adapt = nAd, n.iter = nIt, thin = 1)
cat(sprintf("R %s gemtc %s rjags %s; JAGS chains %d, adapt %d, iter %d, thin 1, R seed 20270101 (JAGS RNG per chain from gemtc)\n",
  getRversion(), packageVersion("gemtc"), packageVersion("rjags"), nCh, nAd, nIt), file = stderr())
dr <- fromJSON(file.path(Sys.getenv("FRESH"), "draws.json"), simplifyVector = FALSE)
trts <- unlist(dr$trts)
mcse <- function(M) sqrt(sum(apply(M, 1, function(x) spectrum0.ar(x)$spec / ncol(M)))) / nrow(M)
mcse_sd <- function(M) { m <- mean(M); s <- sd(as.vector(M)); sqrt(sum(apply((M - m)^2, 1, function(x) spectrum0.ar(x)$spec / ncol(M)))) / nrow(M) / (2 * s) }
tomat <- function(l) do.call(rbind, lapply(l, function(x) as.numeric(unlist(x))))
out <- list()
put <- function(nm, Mp, Mr) {
  out[[nm]] <<- list(mean = mean(Mr), sd = sd(as.vector(Mr)),
    mean__tol = 3 * sqrt(mcse(Mp)^2 + mcse(Mr)^2), sd__tol = 3 * sqrt(mcse_sd(Mp)^2 + mcse_sd(Mr)^2))
  cat(sprintf("%s: page mean %.4f / JAGS %.4f (tol %.2e); sd %.4f / %.4f (tol %.2e)\n", nm, mean(Mp), mean(Mr), out[[nm]]$mean__tol, sd(as.vector(Mp)), sd(as.vector(Mr)), out[[nm]]$sd__tol), file = stderr())
}
for (t in trts[-1]) {
  nm <- paste0("d.", trts[1], ".", t)
  re <- relative.effect(res, trts[1], t)
  Mr <- do.call(rbind, lapply(re$samples, function(s) as.numeric(s[, 1])))
  put(nm, tomat(dr$rel[[nm]]), Mr)
}
Msd <- do.call(rbind, lapply(res$samples, function(s) as.numeric(s[, "sd.d"])))
put("sd.d", tomat(dr$sd), Msd)
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"), file.path(Sys.getenv("FRESH"), "ref.json"))
