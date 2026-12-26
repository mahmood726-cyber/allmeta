# Independent R reference for HTA/src/engine/expectedLoss.js (expected loss curve, as dampack::calc_exp_loss
# defines it: expected loss of the strategy with the highest mean net benefit = EVPI; probability that
# strategy is best = cost-effectiveness acceptability frontier). Base R only; prints JSON.
# Run: Rscript hta-expectedloss-r-validation.R > hta-expectedloss-r-validation.json
set.seed(20261218)
num <- function(x) ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null")
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(m) paste0("[", paste(apply(m, 1, arr), collapse = ","), "]")
sarr <- function(x) paste0("[", paste0("\"", x, "\"", collapse = ","), "]")
wtp <- seq(0, 100000, 5000); out <- character(0)
Ks <- c(2, 3, 3, 4, 5, 2, 4, 3)
for (s in seq_along(Ks)) {
  K <- Ks[s]; n <- 300
  mc <- sort(runif(K, 5000, 40000)); mq <- 5 + (mc - 5000) / 30000 * runif(K, 0.3, 2) + rnorm(K, 0, 0.15)
  C <- round(sapply(1:K, function(k) rnorm(n, mc[k], mc[k] * 0.15)), 2); Q <- round(sapply(1:K, function(k) rnorm(n, mq[k], 0.4)), 4)
  if (s == 6) { C[, 2] <- C[, 1] + 1500; Q[, 2] <- Q[, 1] - 0.05 }      # a dominated strategy
  el <- opt <- popt <- numeric(0); mnmb <- NULL
  for (w in wtp) {
    NMB <- w * Q - C; m <- colMeans(NMB); o <- which.max(m)
    el <- c(el, mean(apply(NMB, 1, max)) - max(m)); opt <- c(opt, o - 1)
    popt <- c(popt, mean(max.col(NMB, ties.method = "first") == o)); mnmb <- rbind(mnmb, m)
  }
  mC <- colMeans(C); mQ <- colMeans(Q)
  dom <- sapply(1:K, function(i) any(sapply(setdiff(1:K, i), function(j) mC[j] <= mC[i] && mQ[j] >= mQ[i] && (mC[j] < mC[i] || mQ[j] > mQ[i]))))
  budget <- sort(mC)[max(1, K - 1)] + 1                                  # the dearest strategy is over budget
  oc <- sapply(wtp, function(w) { m <- colMeans(w * Q - C); max(m) - max(m[mC <= budget]) })
  ocopt <- sapply(wtp, function(w) { m <- colMeans(w * Q - C); m[mC > budget] <- -Inf; which.max(m) - 1 })
  pop <- 25000; H <- 7; r <- 0.035; df <- sum((1 + r)^-(0:(H - 1)))
  out <- c(out, sprintf('{"costs":%s,"qalys":%s,"el":%s,"opt":%s,"popt":%s,"meanNMB":%s,"meanCost":%s,"meanQaly":%s,"dominated":%s,"budget":%s,"oppCost":%s,"oppOpt":%s,"pop":%d,"horizon":%d,"rate":%s,"discountFactor":%s,"popLoss":%s}',
    mat(C), mat(Q), arr(el), arr(opt), arr(popt), mat(mnmb), arr(mC), arr(mQ), arr(as.numeric(dom)), num(budget), arr(oc), arr(ocopt), pop, H, num(r), num(df), arr(el * pop * df)))
}
cat('{"reference":"base R: net benefit from the draws, expected loss = mean of row maxima minus highest column mean (dampack definition)","r_version":"', R.version.string, '","wtp":', arr(wtp), ',\n"sets":[\n', paste(out, collapse = ",\n"), '\n]}\n', sep = "")
