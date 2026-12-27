# Golden Parity Harness Script (NMA Pro v8.1)
# Run this script in R, then import nma_golden_parity.json into the Golden Parity panel.
# NMA Pro v8.1 - External Benchmark Script (R netmeta + parity bridge)
if (!require("netmeta")) install.packages("netmeta")
if (!require("jsonlite")) install.packages("jsonlite")
library(jsonlite)
# NMA Pro v8.1 - R netmeta script reproducing the page's analysis
# effect measure OR, estimator REML, zero-cell haldane, correction none, level 0.95
library(netmeta)

# arm-level data: one row per study and arm (a k-arm study is ONE study with k arms)
arms <- data.frame(
  study = c("GUSTO-1", "GUSTO-1", "ASSENT-2", "ASSENT-2", "INJECT", "INJECT", "RAPID-2", "RAPID-2", "GISSI-2", "GISSI-2", "ISIS-3", "ISIS-3", "COBALT", "COBALT", "STAR", "STAR", "TIMI-10B", "TIMI-10B", "In-TIME", "In-TIME"),
  treat = c("SK", "tPA", "TNK", "tPA", "SK", "rPA", "rPA", "tPA", "SK", "tPA", "SK", "tPA", "Abb", "tPA", "rPA", "SK", "TNK", "tPA", "Lan", "tPA"),
  mean = c(52.3, 54.8, 55.1, 54.6, 51.8, 53.2, 53.5, 54.9, 51.2, 52.1, 50.9, 52.4, 56.2, 54.5, 53.8, 51.5, 55.4, 54.2, 54, 54.7),
  sd = c(12.1, 11.8, 11.5, 11.9, 12.4, 12, 11.2, 11.6, 12.8, 12.5, 13, 12.7, 10.8, 11.4, 11.6, 12.2, 11, 11.7, 11.3, 11.5),
  n = c(13780, 13746, 8461, 8488, 3004, 2992, 324, 325, 10372, 10396, 13773, 13746, 1457, 1470, 376, 374, 837, 421, 2506, 2503)
)
sp <- split(arms, factor(arms$study, levels = unique(arms$study)))
k <- max(sapply(sp, nrow))
wide <- function(v) lapply(seq_len(k), function(j) unname(sapply(sp, function(x) if (nrow(x) >= j) x[[v]][j] else NA)))
p1 <- pairwise(treat = wide("treat"), mean = wide("mean"), sd = wide("sd"), n = wide("n"),
               studlab = names(sp), sm = "OR")

net <- netmeta(TE, seTE, treat1, treat2, studlab, data = p1, sm = "OR",
               reference.group = "Abb", common = FALSE, random = TRUE, method.tau = "REML",
               level = 0.95, level.ma = 0.95)

sm <- "OR"

rank_obj <- tryCatch(netrank(net, small.values="desirable"), error=function(e) NULL)
p_scores <- if (!is.null(rank_obj)) { ps <- if (isTRUE(net$random)) rank_obj$ranking.random else rank_obj$ranking.common; setNames(as.numeric(ps), names(ps)) } else c()
parity_top <- if (length(p_scores)>0) names(sort(p_scores, decreasing=TRUE))[1] else NA
out <- list(
  source = "R-netmeta",
  timestamp = as.character(Sys.time()),
  tau2 = if (isTRUE(net$random)) as.numeric(net$tau^2) else 0,
  I2 = as.numeric(net$I2),
  Q = as.numeric(net$Q),
  pscores = as.list(p_scores),
  metadata = list(sm=sm, reference="Abb", method_tau="REML", reproducible=TRUE, crossnma_top=parity_top, mtrank_nclusters=NA, mid_rank_best=NA, nmaoutlier_flagged=NA, parity_note="Optionally fill parity fields from crossnma/mtrank/mid.nma.rank/NMAoutlier outputs")
)
write_json(out, "nma_external_benchmark.json", auto_unbox=TRUE, pretty=TRUE)
cat("Wrote benchmark file: nma_external_benchmark.json\n")
print(toJSON(out, auto_unbox=TRUE, pretty=TRUE))
