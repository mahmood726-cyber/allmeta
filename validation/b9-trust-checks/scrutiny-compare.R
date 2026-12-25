# Compare shared/trust-checks.js GRIM/GRIMMER with R scrutiny. Usage: Rscript scrutiny-compare.R cells.csv
suppressMessages(library(scrutiny))
a <- commandArgs(TRUE); d <- read.csv(a[1], stringsAsFactors = FALSE)
cat("scrutiny", as.character(packageVersion("scrutiny")), "R", R.version.string, "\n")
d$r_grim <- NA; d$r_grimmer <- NA
t0 <- Sys.time()
for (dm in unique(d$dM)) for (it in unique(d$items)) {
  i <- which(d$dM == dm & d$items == it); if (!length(i)) next
  d$r_grim[i] <- as.integer(grim(d$mean[i], d$n[i], dm, it, "integer"))
}
cat("grim done", format(Sys.time() - t0), "\n")
g <- which(d$sd != "" & !is.na(d$sd))
d$sdn <- suppressWarnings(as.numeric(d$sd))
for (dm in unique(d$dM[g])) for (ds in unique(d$dS[g])) {
  i <- g[d$dM[g] == dm & d$dS[g] == ds]; if (!length(i)) next
  d$r_grimmer[i] <- as.integer(grimmer(d$mean[i], d$sdn[i], d$n[i], dm, ds, 1, "integer"))
}
cat("grimmer done", format(Sys.time() - t0), "\n")
write.csv(d, sub("\\.csv$", "-r.csv", a[1]), row.names = FALSE)
# --- GRIM summary
cat("\n== GRIM: R scrutiny vs page (unbounded) ==\n")
for (s in unique(d$set)) { x <- d[d$set == s, ]; col <- if (s %in% c("grimmulti")) "page_grim" else "page_grim"
  cat(sprintf("%-10s cells=%6d  R-inconsistent=%6d page-inconsistent=%6d  disagree=%d\n", s, nrow(x), sum(x$r_grim == 0), sum(x$page_grim == 0), sum(x$r_grim != x$page_grim))) }
cat("\n== GRIM: bounded page (scale bounds, as in app) vs R ==\n")
for (s in unique(d$set)) { x <- d[d$set == s, ]; cat(sprintf("%-10s disagree=%d (page bounded rejects extra %d)\n", s, sum(x$r_grim != x$page_grim_bounded), sum(x$page_grim_bounded == 0 & x$r_grim == 1))) }
cat("\n== GRIMMER: R scrutiny vs page (unbounded / bounded) ==\n")
for (s in c("clean", "sdplant", "smalln", "randn")) { x <- d[d$set == s, ]
  cat(sprintf("%-8s cells=%d  R-fail=%d  page-fail(unb)=%d page-fail(bnd)=%d  both-fail(unb)=%d  R-only=%d page-only(unb)=%d disagree(unb)=%d\n", s, nrow(x), sum(x$r_grimmer == 0), sum(x$page_grimmer == 0), sum(x$page_grimmer_bounded == 0),
    sum(x$r_grimmer == 0 & x$page_grimmer == 0), sum(x$r_grimmer == 0 & x$page_grimmer == 1), sum(x$r_grimmer == 1 & x$page_grimmer == 0), sum(x$r_grimmer != x$page_grimmer))) }
x <- d[d$set == "smalln", ]
cat("\nsmalln vs brute-force truth (possible=1): R rejects possible:", sum(x$truth == 1 & x$r_grimmer == 0), "of", sum(x$truth == 1), "; page(unb) rejects possible:", sum(x$truth == 1 & x$page_grimmer == 0), "\n")
cat("impossible caught: R", sum(x$truth == 0 & x$r_grimmer == 0), "page(unb)", sum(x$truth == 0 & x$page_grimmer == 0), "page(bnd)", sum(x$truth == 0 & x$page_grimmer_bounded == 0), "of", sum(x$truth == 0), "\n")
