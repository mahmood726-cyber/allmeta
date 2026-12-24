## copas() adjusted CI coverage: (a) no selection (random-effects model), (b) Copas selection model
suppressMessages({library(meta); library(metasens)}); options(warn = -1)
cat(R.version.string, "meta", as.character(packageVersion("meta")), "metasens", as.character(packageVersion("metasens")), "\n")
set.seed(20261225)
gen <- function(k, mu, tau, g0, g1, rho) { y <- s <- numeric(0)
  while (length(y) < k) { si <- runif(1, 0.1, 0.6); e <- rnorm(1); d <- rho * e + sqrt(1 - rho^2) * rnorm(1)
    yi <- mu + tau * rnorm(1) + si * e
    if (is.na(g0) || g0 + g1 / si + d > 0) { y <- c(y, yi); s <- c(s, si) } }
  list(y = y, s = s) }
scen <- rbind(data.frame(k = 10, tau = 0.1, g0 = NA, g1 = NA, rho = 0), data.frame(k = 20, tau = 0.2, g0 = NA, g1 = NA, rho = 0),
              data.frame(k = 10, tau = 0.1, g0 = -1, g1 = 0.3, rho = 0.8), data.frame(k = 20, tau = 0.2, g0 = -1, g1 = 0.3, rho = 0.8), data.frame(k = 20, tau = 0, g0 = -1, g1 = 0.3, rho = 0.8))
nrep <- 400; mu <- 0.3; out <- NULL; t0 <- Sys.time()
set.seed(20261225 + utf8ToInt('B')); nfail <- 0
for (sc in 3:4) { S <- scen[sc, ]
  R <- matrix(NA, nrep, 9, dimnames = list(NULL, c("adjNA", "covAdj", "estAdj", "covRan", "estRan", "seAdj", "err", "nSEdup", "pRSB1")))
  for (r in 1:nrep) { d <- gen(S$k, mu, S$tau, S$g0, S$g1, S$rho); m <- try(metagen(d$y, d$s, method.tau.ci = ""), silent = TRUE); if (inherits(m, "try-error")) { nfail <- nfail + 1; next }
    cc <- try(copas(m), silent = TRUE)
    R[r, "covRan"] <- m$lower.random <= mu && mu <= m$upper.random; R[r, "estRan"] <- m$TE.random
    if (inherits(cc, "try-error")) { R[r, "err"] <- 1; next }
    R[r, "err"] <- 0; R[r, "adjNA"] <- is.na(cc$TE.adjust); R[r, "estAdj"] <- cc$TE.adjust; R[r, "seAdj"] <- cc$seTE.adjust
    R[r, "covAdj"] <- cc$lower.adjust <= mu && mu <= cc$upper.adjust
    R[r, "nSEdup"] <- sum(diff(cc$seTE.slope) == 0, na.rm = TRUE) + sum(is.na(cc$seTE.slope)); R[r, "pRSB1"] <- cc$pval.rsb[1] }
  ok <- which(R[, "err"] == 0 & !R[, "adjNA"] & !is.na(R[, "covAdj"]))
  out <- rbind(out, cbind(S, nrep = nrep, errors = sum(R[, "err"], na.rm = TRUE), adjNA = mean(R[, "adjNA"], na.rm = TRUE), covAdj = mean(R[ok, "covAdj"]), n.cov = length(ok), mcse = sqrt(mean(R[ok, "covAdj"]) * (1 - mean(R[ok, "covAdj"])) / length(ok)),
     biasAdj = mean(R[ok, "estAdj"]) - mu, sdAdj = sd(R[ok, "estAdj"]), meanSEadj = mean(R[ok, "seAdj"], na.rm = TRUE), covRan = mean(R[, "covRan"], na.rm = TRUE), biasRan = mean(R[, "estRan"], na.rm = TRUE) - mu,
     share.SEreused = mean(R[, "nSEdup"] > 0, na.rm = TRUE), rejRSB1.at.10pct = mean(R[, "pRSB1"] <= 0.1, na.rm = TRUE)))
  cat("done scenario", sc, format(Sys.time() - t0), "\n") }
print(out, digits = 3)
cat("covAdj = coverage of the 95% CI of TE.adjust among replicates where it is not NA; adjNA = share with TE.adjust NA;\nshare.SEreused = share of fits in which at least one seTE.slope equals its predecessor exactly or is NA (fallback at R/copas.R:785-787);\nrejRSB1 = rejection rate of the residual-selection-bias test at the no-selection point (a funnel asymmetry test; nominal 0.10 in the no-selection scenarios)\n")
cat("metagen failures skipped:", nfail, "\n")
