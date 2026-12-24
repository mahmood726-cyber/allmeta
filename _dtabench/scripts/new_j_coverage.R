## Part 3 (j): CI coverage by simulation (2000 replicates per setting): mada::reitsma summary CIs, glmer Wald CIs, madauni DOR CI
source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R")
suppressPackageStartupMessages({library(parallel); library(lme4)})
source(file.path(BENCH, "scripts", "lik_tools.R"))
NREP <- as.integer(Sys.getenv("NREP", "2000"))
mu <- c(1.5, 1.8); rho <- 0.3
one <- function(seed, k, tau2, nlo = 20, nhi = 200) {
  .libPaths(c("F:/claude-temp/dtabench/rlib", .libPaths())); suppressPackageStartupMessages({library(mada); library(lme4)})
  source("F:/claude-temp/dtabench/repo/_dtabench/scripts/lik_tools.R")
  set.seed(seed); tau <- sqrt(tau2) * c(1, 1)
  S <- matrix(c(tau[1]^2, rho * prod(tau), rho * prod(tau), tau[2]^2), 2); th <- if (tau2 == 0) matrix(rep(c(1.5, 1.8), each = k), k) else MASS::mvrnorm(k, c(1.5, 1.8), S)
  n1 <- sample(nlo:nhi, k, TRUE); n2 <- sample(nlo:nhi, k, TRUE)
  tp <- rbinom(k, n1, plogis(th[, 1])); tn <- rbinom(k, n2, plogis(th[, 2])); d <- data.frame(TP = tp, FN = n1 - tp, FP = n2 - tn, TN = tn)
  out <- c(rs_se = NA, rs_sp = NA, gl_se = NA, gl_sp = NA, dor = NA)
  r <- tryCatch(suppressWarnings(reitsma(d)), error = function(e) NULL)
  if (!is.null(r)) { s <- summary(r)$coefficients; ci <- s[1:2, c("95%ci.lb", "95%ci.ub")]
    ## reitsma models (logit sens, logit FPR): target logit sens = 1.5 ; logit FPR = -1.8
    out["rs_se"] <- as.numeric(ci[1, 1] <= 1.5 && 1.5 <= ci[1, 2]); out["rs_sp"] <- as.numeric(ci[2, 1] <= -1.8 && -1.8 <= ci[2, 2]) }
  g <- glmer_fit(d)
  if (!is.null(g$fit)) { se <- sqrt(diag(as.matrix(vcov(g$fit)))); f <- fixef(g$fit)
    out["gl_se"] <- as.numeric(abs(f[1] - 1.5) <= qnorm(.975) * se[1]); out["gl_sp"] <- as.numeric(abs(f[2] - 1.8) <= qnorm(.975) * se[2]) }
  m <- tryCatch(suppressWarnings(madauni(d)), error = function(e) NULL)
  if (!is.null(m)) { ci <- summary(m)$CIcoef["lnDOR", 2:3]; out["dor"] <- as.numeric(ci[1] <= 3.3 && 3.3 <= ci[2]) }
  out
}
settings <- expand.grid(k = c(5, 10, 20), tau2 = c(0, 0.25, 1))
cl <- makeCluster(NCORES); clusterExport(cl, c("one", "mu", "rho"))
res <- NULL
for (i in seq_len(nrow(settings))) {
  k <- settings$k[i]; t2 <- settings$tau2[i]
  r <- do.call(rbind, parLapplyLB(cl, 1:NREP + 100000 * i, function(s, k, t2) one(s, k, t2), k, t2))
  cov <- colMeans(r, na.rm = TRUE); nn <- colSums(!is.na(r)); se <- sqrt(cov * (1 - cov) / nn)
  res <- rbind(res, data.frame(k = k, tau2 = t2, nrep = NREP, est = names(cov), coverage = as.numeric(cov), mc_se = as.numeric(se), n_valid = as.integer(nn)))
  cat("setting", i, "k", k, "tau2", t2, "\n"); print(round(cov, 3))
  write.csv(res, file.path(BENCH, "results", "coverage_results.csv"), row.names = FALSE)
}
stopCluster(cl); cat("DONE\n")
