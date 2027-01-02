# B10 transitivity page: independent R implementation (base R, not a package) vs page values (transitivity_page.json)
suppressMessages(library(jsonlite))
cat(R.version.string, "\n")
pg <- fromJSON("transitivity_page.json", simplifyVector = FALSE)
lines <- strsplit(pg$source, "\n")[[1]]; lines <- lines[!grepl("^#", lines)]
con <- textConnection(lines); d <- read.csv(con, strip.white = TRUE, check.names = FALSE); close(con)
mods <- names(d)[3:5]
res <- NULL
for (m in mods) {
  nm <- tapply(d[[m]], d$node, mean)
  cv <- sd(nm) / mean(nm)                      # sd(): n-1 denominator, as the page's engine
  p <- Filter(function(x) x$name == m, pg$transit)[[1]]
  res <- rbind(res, data.frame(quantity = paste("CV", m), page = p$cv, R = cv))
}
rl <- strsplit(pg$repSource, "\n")[[1]]; rl <- rl[!grepl("^#", rl)]
for (l in rl) { f <- trimws(strsplit(l, ",")[[1]]); tm <- as.numeric(f[2]); gm <- as.numeric(f[3]); gs <- as.numeric(f[4])
  p <- Filter(function(x) x$name == f[1], pg$rep)[[1]]
  res <- rbind(res, data.frame(quantity = paste("stdDiff", f[1]), page = p$stdDiff, R = (tm - gm) / gs)) }
res$absdiff <- abs(res$page - res$R); res$ok <- res$absdiff <= 1e-12
print(res, digits = 12, row.names = FALSE)
cat(sprintf("AGREE %d/%d (tolerance 1e-12)\n", sum(res$ok), nrow(res)))
