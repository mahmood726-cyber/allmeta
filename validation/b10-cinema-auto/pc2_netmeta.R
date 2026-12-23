# pc2 R comparison, step 2: netmeta numbers (random-effects NMA, prediction t quantiles, netsplit, global design-by-treatment)
# for the four fixture networks written by pc2_export.cjs. Usage: Rscript pc2_netmeta.R <dir>
suppressMessages({library(netmeta); library(jsonlite)})
dir <- commandArgs(TRUE)[1]; cat("netmeta", as.character(packageVersion("netmeta")), "\n")
out <- list()
for (id in c("baker", "linde", "senn", "fixture")) {
  d <- read.csv(file.path(dir, paste0("net_", id, ".csv")), stringsAsFactors = FALSE)
  trts <- sort(unique(c(d$treat1, d$treat2)), method = "radix")
  K <- length(unique(d$studlab))
  for (tm in c("REML", "DL", "PM", "ML", "FE")) {
    args <- list(TE = d$TE, seTE = d$seTE, treat1 = d$treat1, treat2 = d$treat2, studlab = d$studlab, common = FALSE, random = TRUE, prediction = FALSE, reference.group = trts[1])
    if (tm == "FE") args$tau.preset <- 0 else args$method.tau <- tm
    n <- tryCatch(suppressWarnings(do.call(netmeta, args)), error = function(e) e)
    if (inherits(n, "error")) { cat(id, tm, "netmeta error:", conditionMessage(n), "\n"); next }
    tau <- n$tau; tau2 <- tau^2; dfQ <- n$df.Q
    ns <- suppressWarnings(netsplit(n, common = FALSE, random = TRUE))
    dd <- suppressWarnings(decomp.design(n, tau.preset = tau))
    gq <- dd$Q.inc.random.preset; gp <- if (is.data.frame(gq) && nrow(gq) > 0) gq$pval[1] else NA; gdf <- if (is.data.frame(gq) && nrow(gq) > 0) gq$df[1] else NA
    comps <- list()
    for (i in seq_along(trts)) for (j in seq_along(trts)) if (i < j) {
      a <- trts[i]; b <- trts[j]
      te <- n$TE.random[a, b]; se <- n$seTE.random[a, b]
      lab <- paste0(a, ":", b); lab2 <- paste0(b, ":", a)
      k <- match(lab, ns$comparison); flip <- FALSE; if (is.na(k)) { k <- match(lab2, ns$comparison); flip <- TRUE }
      ex <- function(blk) { if (is.na(k)) return(NULL); tt <- blk$TE[k]; if (is.na(tt)) return(NULL); lo <- blk$lower[k]; hi <- blk$upper[k]
        if (flip) { tt <- -tt; l2 <- -hi; hi <- -lo; lo <- l2 }; list(mean = tt, se = blk$seTE[k], lower = lo, upper = hi) }
      comps[[length(comps) + 1]] <- list(key = paste(a, "vs", b), a = a, b = b, est = te, se = se, ci = c(n$lower.random[a, b], n$upper.random[a, b]),
        direct = ex(ns$direct.random), indirect = ex(ns$indirect.random), p_side = if (is.na(k)) NA else ns$compare.random$p[k])
    }
    out[[paste(id, tm, sep = "|")]] <- list(net = id, tau_method = tm, tau2 = tau2, dfQ = dfQ, nStudies = K, global = list(p = gp, df = gdf), comparisons = comps)
    cat(sprintf("%s %-4s tau2=%.6f dfQ=%d studies=%d globalP=%s\n", id, tm, tau2, dfQ, K, format(gp, digits = 6)))
  }
}
write_json(out, file.path(dir, "r_cinema.json"), auto_unbox = TRUE, digits = NA, na = "null")
