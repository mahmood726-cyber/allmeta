# pc2 R comparison, step 1: write 5 RoB 2 input datasets (ratings + yi/vi) as CSV.
suppressMessages(library(robvis))
dir <- commandArgs(TRUE)[1]
lv <- c("Low","Some concerns","High")
mk <- function(id, rob, seed, yi_sd=0.3, tau=0.15) {
  set.seed(seed); k <- nrow(rob)
  vi <- runif(k, 0.01, 0.15)
  yi <- 0.3 + rnorm(k, 0, tau) + rnorm(k, 0, sqrt(vi)) + ifelse(rob$Overall=="High", 0.25, 0)
  d <- data.frame(Study=rob$Study, rob[, c("D1","D2","D3","D4","D5","Overall")], yi=round(yi,6), vi=round(vi,6))
  write.csv(d, file.path(dir, paste0("ds", id, ".csv")), row.names=FALSE)
}
# ds1: robvis::data_rob2 ratings (REAL RoB 2 example ratings shipped with robvis; yi/vi SYNTHETIC)
r1 <- data_rob2[, c("Study","D1","D2","D3","D4","D5","Overall")]; mk(1, r1, 101)
# ds2-5: fully SYNTHETIC ratings and effects
synth <- function(k, seed, probs, noinfo=FALSE) {
  set.seed(seed); L <- c("Low","Some concerns","High", if (noinfo) "No information")
  p <- probs[seq_along(L)]
  d <- data.frame(Study=paste0("S", seq_len(k)))
  for (j in 1:5) d[[paste0("D",j)]] <- sample(L, k, TRUE, p)
  ov <- apply(d[,2:6], 1, function(x) if (any(x=="High")) "High" else if (any(x %in% c("Some concerns","No information"))) "Some concerns" else "Low")
  d$Overall <- ov; d }
mk(2, synth(8, 202, c(.5,.3,.2)), 202)
mk(3, synth(12, 303, c(.4,.3,.3)), 303, tau=0.3)
mk(4, synth(20, 404, c(.5,.25,.2,.05), TRUE), 404, tau=0.05)
mk(5, synth(30, 505, c(.35,.35,.3)), 505, tau=0.4)
