## limitmeta CI coverage under the model of ?limitmeta: y_i = beta + sqrt(s_i^2 + tau^2) * (alpha + eps_i); target = beta + tau * alpha
## beta0 CI: limitmeta(m) itself. betalim and mulim CIs: the package's formulas (R/limitmeta.R:233-246, R/radialregression.R:11) applied to
## limitmeta(m)$TE.limit, checked against limitmeta(m, method.adjust=) on the first 5 replicates of every scenario (saves two metagen() calls per replicate).
suppressMessages({library(meta); library(metasens)}); options(warn = -1)
simlim <- function(al, k, tau2, nrep, tmax.min, seed) { set.seed(seed); tau <- sqrt(tau2); beta <- 0.3; target <- beta + tau * al; z <- qnorm(.975)
  cv <- matrix(NA, nrep, 4, dimnames = list(NULL, c("beta0", "betalim", "mulim", "RE"))); est <- cv; tauhat <- rep(NA_real_, nrep); nf <- nl <- 0; chk <- 0; t0 <- Sys.time(); done <- 0
  for (i in 1:nrep) { if (as.numeric(difftime(Sys.time(), t0, units = "mins")) > tmax.min) break
    s <- runif(k, .1, .5); y <- beta + sqrt(s^2 + tau2) * (al + rnorm(k)); done <- i
    m <- try(metagen(y, s, method.tau.ci = ""), silent = TRUE); if (inherits(m, "try-error")) { nf <- nf + 1; next }
    l <- try(limitmeta(m), silent = TRUE); if (inherits(l, "try-error")) { nl <- nl + 1; next }
    tauhat[i] <- m$tau; x <- 1 / s; yl <- l$TE.limit / s
    bl <- unname(coef(lm(yl ~ x))[2]); sbl <- 1 / sd(x) / sqrt(k - 1); ml <- sum(l$TE.limit * x^2) / sum(x^2); sml <- 1 / sqrt(sum(x^2))
    if (i <= 5) { a <- limitmeta(m, method.adjust = "betalim"); b <- limitmeta(m, method.adjust = "mulim"); chk <- max(chk, abs(a$TE.adjust - bl), abs(a$seTE.adjust - sbl), abs(b$TE.adjust - ml), abs(b$seTE.adjust - sml)) }
    est[i, ] <- c(l$TE.adjust, bl, ml, m$TE.random)
    cv[i, ] <- c(l$lower.adjust <= target && target <= l$upper.adjust, abs(bl - target) <= z * sbl, abs(ml - target) <= z * sml, m$lower.random <= target && target <= m$upper.random) }
  n <- sum(!is.na(cv[, 1])); t0s <- which(tauhat == 0); tp <- which(tauhat > 0)
  data.frame(alpha = al, k = k, tau2 = tau2, target = target, reps = n, cov.beta0 = mean(cv[, 1], na.rm = TRUE), cov.betalim = mean(cv[, 2], na.rm = TRUE), cov.mulim = mean(cv[, 3], na.rm = TRUE), cov.unadj.RE = mean(cv[, 4], na.rm = TRUE),
    mcse.beta0 = sqrt(mean(cv[, 1], na.rm = TRUE) * (1 - mean(cv[, 1], na.rm = TRUE)) / n), bias.beta0 = mean(est[, 1], na.rm = TRUE) - target, bias.betalim = mean(est[, 2], na.rm = TRUE) - target, bias.mulim = mean(est[, 3], na.rm = TRUE) - target,
    share.tauhat0 = length(t0s) / n, cov.beta0.tauhat0 = if (length(t0s)) mean(cv[t0s, 1]) else NA, cov.beta0.tauhat.pos = if (length(tp)) mean(cv[tp, 1]) else NA,
    metagen.fail = nf, limitmeta.fail = nl, formula.check.maxdiff = chk, minutes = round(as.numeric(difftime(Sys.time(), t0, units = "mins")), 1)) }
cat(R.version.string, 'meta', as.character(packageVersion('meta')), 'metasens', as.character(packageVersion('metasens')), 'metafor', as.character(packageVersion('metafor')), '\n')
res <- NULL
res <- rbind(res, simlim(0, 10, 0.05, 1000, 11.5, 101)); print(res[nrow(res), ], digits = 3)
res <- rbind(res, simlim(1, 10, 0.05, 1000, 11.5, 102)); print(res[nrow(res), ], digits = 3)
cat('\nall scenarios:\n'); print(res, digits = 3)
cat('columns: cov.* = share of 95% CIs containing beta + tau*alpha (expected 0.95); reps = replicates used; share.tauhat0 = share with estimated tau = 0; *.fail = replicates where metagen()/limitmeta() stopped with an error\n')
