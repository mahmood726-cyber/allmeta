# EVPI / EVPPI reference on synthetic PSA draws: voi package plus an independent linear-metamodel calculation.
suppressPackageStartupMessages({library(voi); library(jsonlite)})
cat("R", as.character(getRversion()), "voi", as.character(packageVersion("voi")), "\n")
set.seed(20270101)
n <- 2000; lambda <- 20000
th1 <- rnorm(n, 0.30, 0.10); th2 <- rnorm(n, 1000, 400); th3 <- rnorm(n, 0, 1)
sets <- list(
  # net benefit an exact linear function of th1 only: the voi GAM and the linear metamodel coincide (th2 is irrelevant, EVPPI 0)
  linear_pos = list(effect = 0.05 + 0.10 * th1, cost = rep(1500, n)),
  linear_neg = list(effect = 0.02 + 0.05 * th1, cost = rep(3000, n)),
  # noise not explained by the parameter of interest (th3 is unobserved for the partial EVPPI of th1)
  noisy = list(effect = 0.05 + 0.10 * th1 + 0.02 * th3, cost = 1800 + 0.8 * th2 + 100 * th3))
out <- list()
for (nm in names(sets)) {
  s <- sets[[nm]]; nmb <- lambda * s$effect - s$cost
  nb <- cbind(comparator = 0, treatment = nmb)
  evpi_ref <- mean(pmax(nmb, 0)) - max(mean(nmb), 0)
  evpi_voi <- as.numeric(voi::evpi(nb))
  res <- list(name = nm, lambda = lambda, theta1 = th1, theta2 = th2, effect = s$effect, cost = s$cost, evpi_manual = evpi_ref, evpi_voi = evpi_voi)
  for (p in c("th1", "th2")) {
    x <- get(p); g <- fitted(lm(nmb ~ x))
    lin <- mean(pmax(g, 0)) - max(mean(g), 0)
    ev <- tryCatch(as.numeric(voi::evppi(nb, data.frame(th1 = th1, th2 = th2), pars = p, method = "gam")$evppi), error = function(e) NA_real_)
    res[[paste0("evppi_lm_", p)]] <- lin; res[[paste0("evppi_voi_", p)]] <- ev
    res[[paste0("r2_", p)]] <- summary(lm(nmb ~ x))$r.squared
  }
  res$meanNMB <- mean(nmb); res$sdNMB <- sd(nmb)
  out[[nm]] <- res
}
write_json(list(version = as.character(packageVersion("voi")), sets = out), "evppi_r.json", auto_unbox = TRUE, digits = NA, na = "string")
for (nm in names(out)) cat(nm, "EVPI", out[[nm]]$evpi_voi, "EVPPI_lm th1", out[[nm]]$evppi_lm_th1, "voi", out[[nm]]$evppi_voi_th1, "\n")
