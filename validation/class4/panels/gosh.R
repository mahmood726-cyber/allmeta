source(file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE)[1])), "../lib.R"))
suppressPackageStartupMessages(library(metafor))
cat("metafor", as.character(packageVersion("metafor")), "\n")
ctl <- list(threshold = 1e-10, tol = 1e-10, maxiter = 1000)
mask_of <- function(incl) as.numeric(incl %*% (2^(seq_len(ncol(incl)) - 1)))
for (d in inp$datasets) {
  y <- num(d$y); se <- num(d$se); k <- length(y)
  for (m in unlist(inp$methods)) {
    fit <- try_(rma(y, sei = se, method = m, control = ctl))
    gs <- if (is.null(fit)) NULL else try_(gosh(fit, progbar = FALSE))
    if (is.null(gs)) { put(paste(d$id, m, "n", "nsub", sep = "|"), NULL); next }
    res <- gs$res; mk <- mask_of(gs$incl)
    put(paste(d$id, m, "n", "nsub", sep = "|"), nrow(res))
    for (i in seq_len(nrow(res))) {
      g <- paste(d$id, m, paste0("m", mk[i]), sep = "|")
      for (f in c("QE", "I2", "H2", "tau2", "estimate")) put(paste(g, f, sep = "|"), if (f %in% names(res)) res[[f]][i] else NULL)
      put(paste(g, "k", sep = "|"), res$k[i])
    }
  }
  for (model in c("FE", "DL")) {
    g <- paste(d$id, paste0("exact", model), sep = "|")
    fit <- try_(rma(y, sei = se, method = model, control = ctl)); gs <- if (is.null(fit)) NULL else try_(gosh(fit, progbar = FALSE))
    P <- function(f, v) put(paste(g, f, sep = "|"), if (is.null(gs)) NULL else v)
    if (is.null(gs)) { P("nsub", NULL); next }
    res <- gs$res; inc <- gs$incl; est <- res$estimate; i2 <- res$I2; q <- res$QE
    P("nsub", nrow(res))
    P("mean_est", mean(est)); P("min_est", min(est)); P("max_est", max(est)); P("mean_i2", mean(i2)); P("max_i2", max(i2)); P("mean_q", mean(q)); P("max_q", max(q))
    P("q25_est", quantile(est, .25, type = 7)); P("median_est", quantile(est, .5, type = 7)); P("q75_est", quantile(est, .75, type = 7))
    P("q25_i2", quantile(i2, .25, type = 7)); P("median_i2", quantile(i2, .5, type = 7)); P("q75_i2", quantile(i2, .75, type = 7))
    if (model == "DL") P("mean_tau2", mean(res$tau2))
    for (i in seq_len(k)) {
      w <- inc[, i]
      P(paste0("s", i, "_with_mean"), mean(est[w])); P(paste0("s", i, "_without_mean"), if (any(!w)) mean(est[!w]) else NULL)
      P(paste0("s", i, "_with_i2"), mean(i2[w])); P(paste0("s", i, "_without_i2"), if (any(!w)) mean(i2[!w]) else NULL)
    }
  }
}
save()
