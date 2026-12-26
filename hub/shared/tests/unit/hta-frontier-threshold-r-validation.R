# R reference for HTA frontierMeta.js ThresholdAnalysis.
# voiThreshold: willingness-to-pay values at which the strategy with the highest net benefit changes.
#   Independent base-R method: all pairwise crossing points of the net-benefit lines are candidates;
#   the best strategy is evaluated between neighbouring candidates and a switch recorded where it changes.
# nmaThreshold: distance of each treatment from the best one, and that distance in standard errors.
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 15, format = "g", width = 1))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
set.seed(20261221); out <- c()
for (i in 1:40) {
  k <- sample(2:7, 1)
  cost <- round(sort(runif(k, 1000, 60000))); qaly <- round(sort(runif(k, 2, 9)) + rnorm(k, 0, c(0, 0.4, 1.2)[1 + i %% 3]), 3)
  o <- sample(k); cost <- cost[o]; qaly <- qaly[o]
  cand <- c()
  for (a in 1:(k - 1)) for (b in (a + 1):k) if (qaly[a] != qaly[b]) cand <- c(cand, (cost[a] - cost[b]) / (qaly[a] - qaly[b]))
  cand <- sort(unique(cand[cand > 0 & cand <= 1e5]))
  grid <- c(0, cand, 1e5)
  best_at <- function(w) { nb <- qaly * w - cost; which(nb == max(nb))[1] }
  sw <- c(); sb <- c(); cur <- best_at(if (length(cand)) cand[1] / 2 else 1)
  first <- cur
  if (length(cand)) for (j in seq_along(cand)) {
    upper <- if (j < length(cand)) cand[j + 1] else 1e5   # switches above 100000 are not listed (the page stops there)
    nb <- best_at((cand[j] + upper) / 2)
    if (nb != cur) { sw <- c(sw, cand[j]); sb <- c(sb, nb); cur <- nb }
  }
  eff <- round(rnorm(k, 0, 1), 3); se <- round(runif(k, 0.05, 0.6), 3)
  bi <- which.max(eff); second <- max(eff[-bi])
  thr <- ifelse(seq_len(k) == bi, eff[bi] - second, eff[bi] - eff)
  out <- c(out, paste0('{"id":"T', i, '","cost":', arr(cost), ',"qaly":', arr(qaly), ',"first":', first - 1, ',"switch_wtp":', arr(sw), ',"switch_best":', arr(sb - 1),
    ',"eff":', arr(eff), ',"se":', arr(se), ',"best":', bi - 1, ',"thr":', arr(thr), ',"ratio":', arr(thr / se), '}'))
}
cat('{"reference":"base R ', as.character(getRversion()), '","cases":[\n', sep = ""); cat(paste(out, collapse = ",\n")); cat("\n]}\n")
