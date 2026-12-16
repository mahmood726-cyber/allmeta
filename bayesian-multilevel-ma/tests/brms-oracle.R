# brms Monte Carlo reference (VALIDATION_PROTOCOL.md Part 3, beats-R R1/R2/R5).
# Usage: Rscript --vanilla brms-oracle.R corpus.json brms-oracle.json
# Heavy (Stan compilation + 40,000-draw runs): run on a node with brms, never on the orchestrator.
args <- commandArgs(trailingOnly = TRUE)
stopifnot(length(args) == 2)
suppressPackageStartupMessages({ library(brms); library(posterior) })
corpus <- jsonlite::fromJSON(args[1], simplifyVector = TRUE)$corpus
toDF <- function(rows) { d <- as.data.frame(rows, stringsAsFactors = FALSE); d$sei <- sqrt(d$v); d$cluster <- factor(d$cluster, levels = unique(d$cluster)); d$es <- factor(d$es); d }
vtyp <- function(v) { w <- 1 / v; k <- length(v); (k - 1) * sum(w) / (sum(w)^2 - sum(w^2)) }
form <- bf(y | se(sei) ~ 1 + (1 | cluster/es))
priors <- list(
  P1 = c(prior(normal(0, 10), class = Intercept), prior(normal(0, 0.5), class = sd, group = cluster), prior(normal(0, 0.5), class = sd, group = cluster:es)),
  P2 = c(prior(normal(0, 10), class = Intercept), prior(cauchy(0, 0.5), class = sd, group = cluster), prior(cauchy(0, 0.5), class = sd, group = cluster:es)),
  P3 = c(prior(normal(0, 1), class = Intercept), prior(student_t(3, 0, 1), class = sd, group = cluster), prior(student_t(3, 0, 1), class = sd, group = cluster:es)))
plan <- list(c("K","P1"), c("A","P1"), c("B","P1"), c("C","P1"), c("S1","P1"), c("S2","P1"), c("K","P2"), c("A","P2"), c("K","P3"), c("A","P3"))
SMOKE <- Sys.getenv("SMOKE") == "1"
if (SMOKE) plan <- plan[c(1, 10)]
IT <- if (SMOKE) c(600, 200) else c(12000, 2000)
compiled <- list()
getBase <- function(p, d) {
  if (is.null(compiled[[p]])) compiled[[p]] <<- brm(form, data = d, prior = priors[[p]], chains = 1, iter = 200, warmup = 100, refresh = 0, seed = 1, silent = 2)
  compiled[[p]]
}
nDiv <- function(fit) { np <- nuts_params(fit); sum(np$Value[np$Parameter == "divergent__"]) }
qs <- c(0.025, 0.5, 0.975)
summ <- function(fit, d, seed) {
  m <- function(v) extract_variable_matrix(as_draws_array(fit), v)
  mu <- m("b_Intercept"); sb <- m("sd_cluster__Intercept"); sw <- m("sd_cluster:es__Intercept")
  lev1 <- levels(d$cluster)[1]
  rc <- m(paste0("r_cluster[", lev1, ",Intercept]"))
  set.seed(seed + 99)
  z <- function() array(rnorm(length(mu)), dim = dim(mu))
  pnew <- mu + sb * z() + sw * z()
  pold <- mu + rc + sw * z()
  icc <- sb^2 / (sb^2 + sw^2); i2b <- sb^2 / (sb^2 + sw^2 + vtyp(d$v))
  q <- function(x, nm) {
    out <- list()
    out[[paste0(nm, "_mean")]] <- list(est = mean(x), mcse = mcse_mean(x))
    for (p in qs) out[[sprintf("%s_q%03d", nm, round(p * 1000))]] <- list(est = unname(quantile(x, p)), mcse = mcse_quantile(x, probs = p))
    out
  }
  res <- c(q(mu, "mu"), list(mu_sd = list(est = sd(mu), mcse = tryCatch(mcse_sd(mu), error = function(e) NA))),
           q(sb, "sb"), q(sw, "sw"),
           list(pnew_q025 = list(est = unname(quantile(pnew, .025)), mcse = mcse_quantile(pnew, .025)),
                pnew_q975 = list(est = unname(quantile(pnew, .975)), mcse = mcse_quantile(pnew, .975)),
                pold_q025 = list(est = unname(quantile(pold, .025)), mcse = mcse_quantile(pold, .025)),
                pold_q975 = list(est = unname(quantile(pold, .975)), mcse = mcse_quantile(pold, .975)),
                icc_mean = list(est = mean(icc), mcse = mcse_mean(icc)),
                i2b_mean = list(est = mean(i2b), mcse = mcse_mean(i2b))))
  dg <- list(divergences = nDiv(fit), draws = length(mu))
  for (v in list(list("mu", mu), list("sb", sb), list("sw", sw))) dg[[v[[1]]]] <- list(rhat = rhat(v[[2]]), ess_bulk = ess_bulk(v[[2]]), ess_tail = ess_tail(v[[2]]))
  list(q = res, diag = dg)
}
gate <- function(dg) dg$divergences == 0 && all(sapply(dg[c("mu", "sb", "sw")], function(z) z$rhat <= 1.01 && z$ess_bulk >= 400 && z$ess_tail >= 400))
long <- list()
for (pl in plan) {
  key <- paste(pl, collapse = "_"); d <- toDF(corpus[[pl[1]]]); t0 <- Sys.time()
  fit <- update(getBase(pl[2], d), newdata = d, recompile = FALSE, chains = 4, cores = 4, iter = IT[1], warmup = IT[2], control = list(adapt_delta = 0.95), seed = 1, refresh = 0, silent = 2)
  s <- summ(fit, d, 1); s$settings <- "iter=12000,warmup=2000,adapt_delta=0.95"
  if (!SMOKE && !gate(s$diag)) {
    fit <- update(fit, newdata = d, recompile = FALSE, chains = 4, cores = 4, iter = 24000, warmup = 4000, control = list(adapt_delta = 0.99), seed = 2, refresh = 0, silent = 2)
    s <- summ(fit, d, 2); s$settings <- "rerun iter=24000,warmup=4000,adapt_delta=0.99"
  }
  s$gate <- gate(s$diag); s$seconds <- as.numeric(difftime(Sys.time(), t0, units = "secs"))
  long[[key]] <- s; cat(key, "gate", s$gate, "sec", round(s$seconds), "\n")
}
# R1/R2: default settings (4 chains x 1000 post-warmup, adapt_delta 0.8), 5 seeds, K and A under P1
defaults <- list()
for (ds in c("K", "A")) for (sd in if (SMOKE) 1 else 1:5) {
  d <- toDF(corpus[[ds]])
  fit <- update(getBase("P1", d), newdata = d, recompile = FALSE, chains = 4, cores = 4, iter = 2000, warmup = 1000, seed = 100 + sd, refresh = 0, silent = 2)
  s <- summ(fit, d, 100 + sd); defaults[[paste0(ds, "_P1_seed", 100 + sd)]] <- s
  cat(ds, sd, "div", s$diag$divergences, "\n")
}
# R5: single cluster (S3), long run under P1
d3 <- toDF(corpus$S3)
f3 <- update(getBase("P1", toDF(corpus$K)), newdata = d3, recompile = FALSE, chains = 4, cores = 4, iter = IT[1], warmup = IT[2], control = list(adapt_delta = 0.95), seed = 3, refresh = 0, silent = 2)
s3 <- summ(f3, d3, 3)
s3$warnings <- "see console log"
jsonlite::write_json(list(
  versions = list(R = R.version.string, brms = as.character(packageVersion("brms")), rstan = as.character(packageVersion("rstan")), posterior = as.character(packageVersion("posterior"))),
  long = long, defaults = defaults, singleCluster = s3), args[2], digits = NA, auto_unbox = TRUE, pretty = TRUE)
cat("DONE\n")
