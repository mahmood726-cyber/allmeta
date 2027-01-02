# Independent second implementation of the Pairwise AI bundle's meta-analytic Fragility Index, using metafor.
# The fragility package works on one 2x2 table (frag.study) and has no meta-analytic counterpart of this routine, so
# the comparison is with metafor: same algorithm written from its description (events move one at a time from the control
# to the treatment arm in the study with the most control events, until the random-effects (REML, Wald z) p-value reaches 0.05).
suppressPackageStartupMessages({library(metafor); library(jsonlite)})
cat("R", as.character(getRversion()), "metafor", as.character(packageVersion("metafor")), "\n")
set.seed(20270102)
pfit <- function(et, nt, ec, nc) {
  d <- escalc(measure = "OR", ai = et, bi = nt - et, ci = ec, di = nc - ec)
  r <- rma(yi, vi, data = d, method = "REML", test = "z"); r$pval
}
mk <- function(k, p0, or) {
  nc <- sample(60:300, k); nt <- sample(60:300, k)
  ec <- rbinom(k, nc, p0); p1 <- plogis(qlogis(p0) + log(or)); et <- rbinom(k, nt, p1)
  list(et = et, nt = nt, ec = ec, nc = nc)
}
fi_r <- function(s) {
  et <- s$et; ec <- s$ec; p <- pfit(et, s$nt, ec, s$nc)
  if (!(p < 0.05)) return(list(p0 = p, fi = NA))
  dir_treat_better <- sum(et) < sum(ec); n <- 0; trace <- c()
  for (it in 1:100) {
    if (dir_treat_better) { j <- which(ec == max(ec))[1]; if (ec[j] <= 0) break; ec[j] <- ec[j] - 1; et[j] <- et[j] + 1 }
    else { j <- which(et == max(et))[1]; if (et[j] <= 0) break; et[j] <- et[j] - 1; ec[j] <- ec[j] + 1 }
    n <- n + 1; pp <- pfit(et, s$nt, ec, s$nc); trace <- c(trace, pp)
    if (pp >= 0.05) return(list(p0 = p, fi = n, p_at_fi = pp, p_before = if (n > 1) trace[n - 1] else p))
  }
  list(p0 = p, fi = NA)
}
cases <- list(); tries <- 0
while (length(cases) < 8 && tries < 200) {
  tries <- tries + 1
  k <- sample(3:9, 1); s <- mk(k, runif(1, 0.08, 0.3), exp(runif(1, 0.45, 1.0)) ^ sample(c(-1, 1), 1))
  if (any(s$et == 0 | s$ec == 0 | s$et == s$nt | s$ec == s$nc)) next
  r <- fi_r(s); if (is.na(r$fi)) next
  cases[[length(cases) + 1]] <- c(s, r)
}
write_json(list(version = as.character(packageVersion("metafor")), cases = cases), "fragility_r.json", auto_unbox = TRUE, digits = NA)
cat(length(cases), "cases; FI:", sapply(cases, function(c) c$fi), "\n")
