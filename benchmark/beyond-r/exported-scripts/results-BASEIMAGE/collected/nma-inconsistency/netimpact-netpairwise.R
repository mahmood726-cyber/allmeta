# Impact of single studies and pairwise meta-analyses, as shown on the allmeta nma-inconsistency page
library(netmeta)
d <- data.frame(
  studlab = c("row_1", "row_2", "row_3", "row_4", "row_5", "row_6", "row_7", "row_8", "row_9", "row_10", "row_11"),
  treat1 = c("A", "A", "A", "A", "A", "B", "B", "A", "B", "C", "A"),
  treat2 = c("B", "B", "B", "C", "C", "C", "C", "D", "D", "D", "D"),
  TE = c(-0.3, -0.32, -0.28, -0.2, -0.22, 0.1, 0.08, -0.5, -0.25, -0.35, -0.48),
  seTE = c(0.1, 0.08, 0.09, 0.12, 0.1, 0.11, 0.13, 0.15, 0.18, 0.14, 0.14))
net <- netmeta(TE, seTE, treat1, treat2, studlab, data = d)
ni <- netimpact(net)
round(ni$impact.common, 4)   # rows: study removed; columns: comparison
# Keep full treatment labels for matching, regardless of settings.meta(nchar.trts).
np <- netpairwise(net, method.tau = "DL", common = TRUE, random = TRUE, nchar.trts = max(nchar(c(d$treat1, d$treat2))))
# netpairwise labels and signs each comparison by netmeta's own internal order (e.g. "B:A" for rows entered A,B or B,A).
# The page shows first minus second with the two names in code-unit order ("A vs B"); the next lines turn the R table into that.
page_treatments <- c("A", "B", "C", "D")
lev <- strsplit(np$subgroup.levels, net$sep.trts, fixed = TRUE)
flip <- sapply(lev, function(x) match(x[1], page_treatments) > match(x[2], page_treatments))
sgn <- ifelse(flip, -1, 1)
comparison <- sapply(seq_along(lev), function(i) paste(if (flip[i]) lev[[i]][2:1] else lev[[i]], collapse = " vs "))
data.frame(comparison = comparison, k = np$k.w, common = sgn * np$TE.common.w, se.common = np$seTE.common.w,
           random = sgn * np$TE.random.w, se.random = np$seTE.random.w, tau2 = np$tau2.w, Q = np$Q.w, I2 = np$I2.w, row.names = NULL)
