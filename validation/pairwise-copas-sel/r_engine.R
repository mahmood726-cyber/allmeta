# R side of the Pairwiseai Copas / fixed-weight selection / CRVE comparison. Usage: Rscript r_engine.R in.json out.json
suppressPackageStartupMessages({ library(jsonlite); library(metafor); library(clubSandwich); library(meta); library(metasens) })
a <- commandArgs(TRUE); inp <- fromJSON(a[1], simplifyVector = FALSE)
q <- function(e) tryCatch(e, error = function(x) list(error = conditionMessage(x)))
lo <- c(0, .025, .05, .1, .5); up <- c(.025, .05, .1, .5, 1); wt <- c(1, .9, .7, .5, .4)

# independent R implementations of the page formulas (no page code involved)
page_step <- function(y, v, tau2, kind) {
  p <- 2 * pnorm(abs(y / sqrt(v)), lower.tail = FALSE)
  r <- if (kind == "step") sapply(p, function(pp) { j <- which(pp >= lo & pp < up); if (length(j)) 1 / wt[j[1]] else 1 })
       else ifelse(p >= .05, 2, 1)
  w <- r / (v + tau2); list(theta = sum(w * y) / sum(w), se = sqrt(1 / sum(w)))
}
copas_bounds <- function(y, v, tau2) {
  se <- sqrt(v); rows <- list()
  for (g0 in c(-2, -1, -.5, 0, .5, 1)) for (g1 in c(0, .5, 1, 1.5, 2)) {
    pr <- pnorm(g0 + g1 / se); if (any(pr < .01 | pr > .99)) next
    w <- (1 / pr) / (v + tau2); rows[[length(rows) + 1]] <- list(gamma0 = g0, gamma1 = g1, theta = sum(w * y) / sum(w), meanSelProb = mean(pr))
  }
  rows
}
copas_adj <- function(y, v, n = c(-2, 0), a = c(0, 2), s = 20) {
  se <- sqrt(v); best <- NULL; o <- Inf; l <- (n[2] - n[1]) / s; d <- (a[2] - a[1]) / s
  g0 <- n[1]; while (g0 <= n[2]) { g1 <- a[1]; while (g1 <= a[2]) {
    pr <- pnorm(g0 + g1 / se)
    if (!any(pr < .01 | pr > .99)) { w <- 1 / v * pr; S <- sum(w)
      if (S > 0) { c0 <- sum(w * y) / S; u <- sum(w * (y - c0)^2); if (u < o) { o <- u; best <- list(gamma0 = g0, gamma1 = g1, theta_adj = c0, se_adj = sqrt(1 / S)) } } }
    g1 <- g1 + d }; g0 <- g0 + l }
  best
}
crve_page <- function(y, v, steps = c(.025, .05, .5, 1)) {
  k <- length(y); p <- pnorm(y / sqrt(v), lower.tail = FALSE); lw <- c(0, steps[-length(steps)])
  bin <- sapply(p, function(pp) { j <- which(pp > lw & pp <= steps); if (length(j)) j[1] else NA })
  l <- rep(1, length(steps))
  for (j in seq_along(steps)) { cnt <- sum(bin == j, na.rm = TRUE); if (cnt > 0) l[j] <- max(.01, min(1, cnt / ((steps[j] - lw[j]) * k))) }
  wj <- 1 / (ifelse(is.na(bin), 1, l[bin]) * v)
  list(thetaAdjusted = sum(wj * y) / sum(wj), seAdjusted = sqrt(1 / sum(wj)), weights = l, wj = wj)
}
cr2_cs <- function(y, v, cl, w = 1 / v) {
  m <- lm(y ~ 1, weights = w); V <- vcovCR(m, cluster = cl, type = "CR2", target = v); ct <- coef_test(m, vcov = V, test = "Satterthwaite")
  list(theta = unname(coef(m)), se = ct$SE, df = ct$df_Satt, p = ct$p_Satt)
}

out <- list()
for (d in inp$datasets) {
  y <- unlist(d$yi); v <- unlist(d$vi); o <- list()
  re <- rma(y, v, method = "REML", control = list(threshold = 1e-12, maxiter = 1000)); o$tau2 <- re$tau2
  o$unadj <- list(theta = unname(coef(re)), se = re$se, ci_lower = re$ci.lb, ci_upper = re$ci.ub)
  o$step_formula <- page_step(y, v, re$tau2, "step"); o$beta_formula <- page_step(y, v, re$tau2, "beta")
  ml <- rma(y, v, method = "ML", control = list(threshold = 1e-12, maxiter = 1000))
  sm <- function(...) q({ f <- selmodel(ml, alternative = "two.sided", ..., control = list(rel.tol = 1e-14, iter.max = 5000, eval.max = 10000)); list(theta = unname(coef(f)[1]), se = f$se[1], tau2 = f$tau2, ll = as.numeric(logLik(f))) })
  o$step_selmodel <- sm(type = "stepfun", steps = up, delta = wt)
  o$beta_selmodel <- sm(type = "stepfun", steps = c(.05, 1), delta = c(1, .5))   # the page's 'beta' model is a one-step function
  o$beta_true_selmodel <- q({ f <- selmodel(ml, type = "beta", alternative = "two.sided"); list(theta = unname(coef(f)[1]), se = f$se[1], tau2 = f$tau2, delta = f$delta) })
  o$copas_bounds <- copas_bounds(y, v, re$tau2); o$copas_adj <- q(copas_adj(y, v))
  o$metasens <- q({ m <- metagen(y, sqrt(v), sm = "MD"); cp <- copas(m); list(TE_adjust = cp$TE.adjust, seTE_adjust = cp$seTE.adjust, TE_random = cp$TE.random, seTE_random = cp$seTE.random, pval_rsb = cp$pval.rsb, gamma0 = cp$gamma0, gamma1 = cp$gamma1) })
  o$hub_copas_dl <- q({ cp <- copas(metagen(y, sqrt(v), sm = "MD", method.tau = "DL")); list(TE_adjust = cp$TE.adjust, seTE_adjust = cp$seTE.adjust, TE_random = cp$TE.random) })
  o$hub_sel <- q({ f <- selmodel(ml, type = "stepfun", steps = c(.025, 1), control = list(rel.tol = 1e-14, iter.max = 5000, eval.max = 10000)); list(mu = unname(coef(f)[1]), tau2 = f$tau2, delta2 = f$delta[2], se = f$se[1]) })
  o$crve_formula <- list(); o$crve_cs <- list(); o$cr2 <- list(); o$cr2w <- list()
  for (nm in names(d$clusters)) { cl <- unlist(d$clusters[[nm]]); cf <- crve_page(y, v); o$crve_formula[[nm]] <- cf; o$crve_cs[[nm]] <- q(cr2_cs(y, v, cl, cf$wj))
    o$cr2[[nm]] <- q(cr2_cs(y, v, cl)); o$cr2w[[nm]] <- q(cr2_cs(y, v, cl, 1 / (v * (1 + (seq_along(y) - 1) %% 3)))) }
  o$crve_selmodel <- q({ f <- selmodel(ml, type = "stepfun", steps = c(.025, .05, .5, 1)); list(theta = unname(coef(f)[1]), se = f$se[1], delta = f$delta) })
  out[[d$id]] <- o
}
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, na = "null"), a[2])
cat("R", R.version.string, "| metafor", as.character(packageVersion("metafor")), "| metasens", as.character(packageVersion("metasens")),
    "| meta", as.character(packageVersion("meta")), "| clubSandwich", as.character(packageVersion("clubSandwich")), "\n")
