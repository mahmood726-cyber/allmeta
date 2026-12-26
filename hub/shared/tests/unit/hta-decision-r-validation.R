# HTA Pro decision tree and budget impact engines (HTA/src/engine/decisionTree.js, budgetImpact.js):
# independent R reference.
#
# Decision trees: expected cost and QALYs by recursive roll-back (averaging out at chance nodes, folding
# back the best branch at decision nodes; Raiffa 1968; Briggs, Claxton, Sculpher 2006 ch. 2), written as a
# recursive base-R function.  The choice at a decision node is by net monetary benefit (QALY * WTP - cost),
# lowest cost, or most QALYs; the first branch wins ties.  Markov nodes: cohort trace with state
# membership counted at the start of each of N cycles, discounted (1 + r)^-cycle.
# (rdecision / heemod are not in the bundled webR: this is base R from the definition, not a package.)
#
# Budget impact: ISPOR BIA good-practice arithmetic (Sullivan et al., Value Health 2014): eligible
# population (rounded to whole patients, halves up), treated patients per year by uptake, budget with
# and without the new treatment, offsets, and discounting 1 / (1 + r)^(year - 1), in base R.
#
# Run:  Rscript hta-decision-r-validation.R > hta-decision-r-validation.json   (R >= 4.0, base only)
set.seed(20261219)
num <- function(x) { if (length(x) == 0) return(character(0)); x <- as.numeric(x); s <- trimws(formatC(x, digits = 17, format = "g")); s[!is.finite(x)] <- "null"; s }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(m) paste0("[", paste(apply(m, 1, arr), collapse = ","), "]")
rhalf <- function(x) floor(x + 0.5)

# ---- trees -------------------------------------------------------------------------------------
gen <- function(depth, dr) {
  u <- runif(1)
  if (depth == 0 || u < 0.25) {
    if (runif(1) < 0.04) {
      k <- sample(2:4, 1); P <- matrix(rgamma(k * k, 1), k, k); if (runif(1) < 0.5) P[1, 1] <- 0
      P <- P / rowSums(P); P[k, ] <- 0; P[k, k] <- 1
      return(list(t = "M", k = k, P = P, cost = c(round(runif(k - 1, 0, 5000), 2), 0), util = c(round(runif(k - 1, 0.3, 1), 3), 0), cycles = sample(c(1, 5, 20, 60), 1)))
    }
    return(list(t = "T", cost = round(runif(1, 0, 50000), 2), qaly = round(runif(1, 0, 15), 4)))
  }
  n <- sample(2:4, 1); ch <- lapply(1:n, function(i) gen(depth - 1, dr))
  if (u < 0.7) { p <- rgamma(n, 1); p <- p / sum(p); if (runif(1) < 0.15) p[1] <- 0; p <- p / sum(p); list(t = "C", p = p, ch = ch) } else list(t = "D", ch = ch)
}
roll <- function(nd, crit, wtp, dr) {
  if (nd$t == "T") return(c(nd$cost, nd$qaly))
  if (nd$t == "M") { x <- c(1, rep(0, nd$k - 1)); tc <- 0; tq <- 0
    for (cy in 0:(nd$cycles - 1)) { d <- (1 + dr)^(-cy); tc <- tc + sum(x * nd$cost) * d; tq <- tq + sum(x * nd$util) * d; x <- as.vector(x %*% nd$P) }
    return(c(tc, tq)) }
  v <- sapply(nd$ch, roll, crit = crit, wtp = wtp, dr = dr)
  if (nd$t == "C") return(as.vector(v %*% nd$p))
  val <- switch(crit, nmb = v[2, ] * wtp - v[1, ], cost = -v[1, ], qaly = v[2, ])
  v[, which.max(val)]
}
tojson <- function(nd) switch(nd$t,
  T = sprintf('{"t":"T","cost":%s,"qaly":%s}', num(nd$cost), num(nd$qaly)),
  M = sprintf('{"t":"M","P":%s,"cost":%s,"util":%s,"cycles":%d}', mat(nd$P), arr(nd$cost), arr(nd$util), nd$cycles),
  C = sprintf('{"t":"C","p":%s,"ch":[%s]}', arr(nd$p), paste(sapply(nd$ch, tojson), collapse = ",")),
  D = sprintf('{"t":"D","ch":[%s]}', paste(sapply(nd$ch, tojson), collapse = ",")))
trees <- character(0)
for (i in 1:150) {
  dr <- sample(c(0, 0.03, 0.035), 1); crit <- sample(c("nmb", "cost", "qaly"), 1); wtp <- sample(c(5000, 15800, 30000, 100000), 1)
  root <- list(t = "D", ch = lapply(1:sample(2:4, 1), function(j) gen(sample(1:4, 1), dr)))
  v <- sapply(root$ch, roll, crit = crit, wtp = wtp, dr = dr)
  val <- switch(crit, nmb = v[2, ] * wtp - v[1, ], cost = -v[1, ], qaly = v[2, ])
  trees <- c(trees, sprintf('{"id":"T%d","criterion":"%s","wtp":%s,"dr":%s,"root":%s,"strategy_cost":%s,"strategy_qaly":%s,"optimal":%d}',
    i, crit, num(wtp), num(dr), tojson(root), arr(v[1, ]), arr(v[2, ]), which.max(val) - 1))
}

# ---- budget impact -----------------------------------------------------------------------------
bia <- character(0)
for (i in 1:150) {
  H <- sample(1:10, 1); pop <- sample(c(1000, 54321, 4.5e6, 6.7e7, 3.3e8), 1); useInc <- runif(1) < 0.3
  prev <- signif(runif(1, 1e-5, 0.2), 4); inc <- round(runif(1, 10, 1e5)) + sample(c(0, 0.5), 1)
  elig <- if (useInc) inc else rhalf(pop * prev)
  uptake <- round(pmin(1, cumsum(runif(H, 0, 0.3))), 3); if (i %% 9 == 0) uptake <- rep(0, H)
  dr <- sample(c(0, 0.03, 0.035, 0.05), 1)
  new <- round(runif(4, 0, c(60000, 3000, 2000, 1500)), 2); cur <- round(runif(4, 0, c(20000, 3000, 2000, 1500)), 2)
  offs <- round(c(-runif(1, 0, 8000), runif(1, -2000, 500)), 2)
  pat <- rhalf(elig * uptake)
  without <- rep(elig * sum(cur), H); with <- pat * sum(new) + (elig - pat) * sum(cur)
  incr <- with - without + pat * sum(offs); df <- 1 / (1 + dr)^(0:(H - 1)); disc <- incr * df
  bia <- c(bia, sprintf('{"id":"B%d","config":{"population":%s,%s,"timeHorizon":%d,"uptake":%s,"discountRate":%s,"newTx":{"drugCost":%s,"adminCost":%s,"monitoringCost":%s,"aeCost":%s},"currentTx":{"drugCost":%s,"adminCost":%s,"monitoringCost":%s,"aeCost":%s},"offsets":{"hospitalization":%s,"productivity":%s}},"eligible":%s,"patients":%s,"incremental":%s,"discounted":%s,"total":%s,"total_discounted":%s,"peak_year":%d,"per_patient":%s}',
    i, num(pop), if (useInc) sprintf('"incidence":%s', num(inc)) else sprintf('"prevalence":%s', num(prev)), H, arr(uptake), num(dr),
    num(new[1]), num(new[2]), num(new[3]), num(new[4]), num(cur[1]), num(cur[2]), num(cur[3]), num(cur[4]), num(offs[1]), num(offs[2]),
    num(elig), arr(pat), arr(incr), arr(disc), num(sum(incr)), num(sum(disc)), which.max(disc), num(if (sum(pat) > 0) sum(incr) / sum(pat) else 0)))
}
cat('{"generator":"hta-decision-r-validation.R","r_version":"', R.version.string, '",\n"trees":[\n', paste(trees, collapse = ",\n"), '\n],\n"bia":[\n', paste(bia, collapse = ",\n"), "\n]}\n", sep = "")
