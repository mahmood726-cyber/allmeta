# Independent seeded study-bootstrap of the joint Emax network fit: P(best) and SUCRA at the target dose (higher is better),
# the page's own bootstrap re-implemented in R (not the page's code). usage: Rscript r_boot.R cases.json out.json B seed
source(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)[1])), "r_fit.R"))
a <- commandArgs(TRUE); inp <- fromJSON(a[1], simplifyVector = FALSE); B <- as.integer(a[3]); seed <- as.integer(a[4])
cs <- inp$rank; d0 <- read.csv(text = cs$csv, stringsAsFactors = FALSE); ref <- cs$reference; tgt <- cs$target
agents <- setdiff(unique(d0$treatment), ref); K <- length(agents)
mkP <- function(d) { trts <- unique(d$treatment); d$v <- d$se^2; info <- list()
  for (t in trts) { dt <- d$dose[d$treatment == t]; pos <- dt[dt > 0]
    info[[t]] <- list(type = "emax", npos = length(pos), lo = if (length(pos)) 0.01 * min(pos) else NA, hi = if (length(pos)) 5 * max(pos) else NA, shift = 1, doseScale = 1) }
  list(d = d, trts = trts, info = info, fb = FALSE, cov = FALSE) }
P0 <- mkP(d0); fit0 <- fit_joint(P0, 1 / P0$d$v)
cat("full-data fit: ED50", paste(names(fit0$par), sapply(fit0$par, function(x) if (length(x)) format(x, digits = 8) else "-"), collapse = " "), " rss", format(fit0$rss, digits = 12), "\n")
point <- sapply(agents, function(t) curve_fun(P0, fit0, t)(tgt)); cat("point effects at dose", tgt, ":", paste(agents, format(point, digits = 8), collapse = " "), "\n")
set.seed(seed, kind = "Mersenne-Twister")
studies <- unique(d0$study); split_rows <- split(d0, factor(d0$study, levels = studies))
rankc <- matrix(0, K, K, dimnames = list(agents, NULL)); scores <- list(); valid <- 0; attempted <- 0
for (b in seq_len(B)) {
  pick <- sample.int(length(studies), length(studies), replace = TRUE)
  db <- do.call(rbind, lapply(seq_along(pick), function(i) { x <- split_rows[[pick[i]]]; x$study <- paste0("b", i); x }))
  if (!all(agents %in% db$treatment[db$dose > 0])) next
  P <- mkP(db)
  start <- unlist(lapply(nl_agents(P), function(t) log(fit0$par[[t]])))
  r <- tryCatch(fit_joint(P, 1 / P$d$v, start, quick = TRUE), error = function(e) NULL)
  if (is.null(r)) next
  X <- jac_design(P, r); if (qr(X, tol = 1e-8)$rank < ncol(X)) next
  eff <- sapply(agents, function(t) curve_fun(P, r, t)(tgt)); ord <- order(-eff)
  for (i in seq_along(ord)) rankc[agents[ord[i]], i] <- rankc[agents[ord[i]], i] + 1
  sc <- numeric(K); names(sc) <- agents; sc[agents[ord]] <- (K - seq_len(K)) / (K - 1); scores[[length(scores) + 1]] <- sc
  valid <- valid + 1
}
S <- do.call(rbind, scores)
out <- list(B = B, seed = seed, valid = valid, generator = "Mersenne-Twister / Inversion / Rejection", R = R.version.string,
  pBest = as.list(rankc[, 1] / valid), sucra = as.list(colMeans(S)), sucraSd = as.list(apply(S, 2, sd)), rankProb = as.list(as.data.frame(t(rankc / valid))), point = as.list(point))
write_json(out, a[2], auto_unbox = TRUE, digits = NA)
cat(sprintf("R bootstrap: B=%d seed=%d valid=%d\n", B, seed, valid)); print(rankc / valid)
