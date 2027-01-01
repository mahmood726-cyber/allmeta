# usage: Rscript r_det.R cases.json out.json
source(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)[1])), "r_fit.R"))
a <- commandArgs(TRUE); inp <- fromJSON(a[1], simplifyVector = FALSE)
res <- list()
for (cs in inp$cases) {
  if (!is.null(cs$error)) { res[[cs$name]] <- list(error = paste0("page failed: ", cs$error)); next }
  t0 <- Sys.time()
  res[[cs$name]] <- tryCatch(solve_case(cs), error = function(e) list(error = conditionMessage(e)))
  if (isTRUE(cs$dosresmeta) && is.null(res[[cs$name]]$error)) res[[cs$name]]$dosresmeta <- tryCatch({
    suppressPackageStartupMessages(library(dosresmeta))
    d <- read.csv(text = cs$csv, stringsAsFactors = FALSE); sh <- res[[cs$name]]$info$A$shift
    ref <- ave(seq_len(nrow(d)), d$study, FUN = function(i) d$effect[i][which(d$dose[i] == 0)[1]])  # study's dose-0 arm
    d2 <- data.frame(id = d$study, dose = d$dose, y = ifelse(d$dose == 0, 0, d$effect - ref), sd = d$se * 10, n = 100)
    d2$lg <- log1p(d2$dose / sh)
    m <- dosresmeta(formula = y ~ lg, id = id, sd = sd, n = n, covariance = "md", method = "fixed", data = d2)
    cat("dosresmeta object components:", paste(names(m), collapse = " "), "\n"); cat("first study data:\n"); print(d2[d2$id == d2$id[1], ]); cat("first study covariance matrix used by dosresmeta:\n"); print(tryCatch(m$Slist[[1]], error = function(e) "n/a"))
    cat("mine (y-variance + shared reference variance):\n"); print({ k <- sum(d2$id == d2$id[1]) - 1; diag(d2$sd[d2$id == d2$id[1]][-1]^2 / 100, k) + (d2$sd[d2$id == d2$id[1]][1]^2 / 100) })
    # what dosresmeta's covariance='md' approximates: one pooled variance per study (mean of the arm variances, reference included) for every arm
    num <- 0; den <- 0
    for (i in unique(d2$id)) { g <- d2[d2$id == i, ]; vb <- mean(g$sd^2 / g$n); g1 <- g[-1, ]; k <- nrow(g1); S <- vb * (diag(k) + matrix(1, k, k)); Si <- solve(S); num <- num + sum(g1$lg * (Si %*% g1$y)); den <- den + sum(g1$lg * (Si %*% g1$lg)) }
    list(slope_pooled_variance_gls = num / den, version = as.character(packageVersion("dosresmeta")), coef = as.numeric(coef(m))[1], vcov = as.numeric(vcov(m))[1], call = "dosresmeta(y ~ lg, id, sd, n, covariance = 'md', method = 'fixed'), y relative to each study's dose-0 arm")
  }, error = function(e) list(error = conditionMessage(e)))
  cat(sprintf("%-28s %6.1fs %s\n", cs$name, as.numeric(difftime(Sys.time(), t0, units = "secs")), if (!is.null(res[[cs$name]]$error)) paste("ERROR", res[[cs$name]]$error) else sprintf("rss_fe=%.10g df=%d tau2=%s", res[[cs$name]]$rss_fe, res[[cs$name]]$df_fe, format(res[[cs$name]]$tau2))))
}
cat("R", R.version.string, "dosresmeta", tryCatch(as.character(packageVersion("dosresmeta")), error = function(e) "not installed"), "metafor", as.character(packageVersion("metafor")), "Hmisc", as.character(packageVersion("Hmisc")), "\n")
write_json(res, a[2], auto_unbox = TRUE, digits = NA, na = "string")
