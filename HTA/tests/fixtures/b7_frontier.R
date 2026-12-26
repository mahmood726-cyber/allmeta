# B7: oracle for HTA's cost-effectiveness frontier (3 or more strategies).
#
# This file REIMPLEMENTS dampack::calculate_icers() in base R; it does not call dampack, which is not
# installable on the machine that wrote it. It follows dampack's published source (R/icers.R,
# calculate_icers() and compute_icers(), dampack 1.0.x):
#   1. sort strategies by Cost ascending, then Effect descending (stable: ties keep input order);
#   2. strong dominance: for every i < j in that order, j is dominated ("D") when Effect[j] <= Effect[i];
#   3. extended (weak) dominance, repeated until nothing changes: compute ICERs between adjacent
#      remaining strategies; every middle strategy i with ICER[i] > ICER[i + 1] is "ED" (all flagged in
#      one pass, as dampack does); stop when 2 or fewer remain or a pass flags nothing;
#   4. recompute ICERs between adjacent non-dominated ("ND") strategies; the first ND strategy has no ICER;
#   5. output order: ND, then ED, then D (arrange(desc(Status), Cost, desc(Effect))).
# A check against real dampack is still owed: run tests/fixtures/b7_frontier_dampack_pc2.R on a machine
# with dampack installed (pc2); it compares dampack::calculate_icers() with this file's JSON.
#
# Base R, plus jsonlite to write the JSON.  From HTA/:  Rscript --vanilla tests/fixtures/b7_frontier.R

compute_icers <- function(nd) {
  nd$Inc_Cost <- NA_real_; nd$Inc_Effect <- NA_real_; nd$ICER <- NA_real_
  if (nrow(nd) > 1) for (i in 2:nrow(nd)) {
    nd$Inc_Cost[i] <- nd$Cost[i] - nd$Cost[i - 1]
    nd$Inc_Effect[i] <- nd$Effect[i] - nd$Effect[i - 1]
    nd$ICER[i] <- nd$Inc_Cost[i] / nd$Inc_Effect[i]
  }
  nd
}

calculate_icers_base <- function(cost, effect, strategies) {
  df <- data.frame(Strategy = strategies, Cost = cost, Effect = effect, stringsAsFactors = FALSE)
  nstrat <- nrow(df)
  df <- df[order(df$Cost, -df$Effect), , drop = FALSE]   # order() is stable
  d <- character(0)
  for (i in 1:(nstrat - 1)) for (j in (i + 1):nstrat)
    if (df$Effect[j] <= df$Effect[i]) d <- c(d, df$Strategy[j])
  ed <- character(0)
  repeat {
    dom <- union(d, ed)
    nd_df <- compute_icers(df[!(df$Strategy %in% dom), , drop = FALSE])
    n_nd <- nrow(nd_df)
    if (n_nd <= 2) break
    new_ed <- 0
    for (i in 2:(n_nd - 1)) if (nd_df$ICER[i] > nd_df$ICER[i + 1]) { ed <- c(ed, nd_df$Strategy[i]); new_ed <- new_ed + 1 }
    if (new_ed == 0) break
  }
  dom <- union(d, ed)
  nd_out <- compute_icers(df[!(df$Strategy %in% dom), , drop = FALSE]); nd_out$Status <- rep("ND", nrow(nd_out))
  ed_out <- df[df$Strategy %in% ed, , drop = FALSE]
  d_out <- df[df$Strategy %in% d, , drop = FALSE]
  for (k in c("Inc_Cost", "Inc_Effect", "ICER")) { ed_out[[k]] <- rep(NA_real_, nrow(ed_out)); d_out[[k]] <- rep(NA_real_, nrow(d_out)) }
  ed_out$Status <- rep("ED", nrow(ed_out)); d_out$Status <- rep("D", nrow(d_out))
  out <- rbind(nd_out, ed_out, d_out)   # already ND, ED, D, each sorted by Cost then desc(Effect)
  rownames(out) <- NULL
  out[, c("Strategy", "Cost", "Effect", "Inc_Cost", "Inc_Effect", "ICER", "Status")]
}

cases <- list(
  # dampack-vignette-like: 5 strategies, one strongly dominated (E), one extendedly dominated (C)
  vignette5 = data.frame(Strategy = c("A", "B", "C", "D", "E"),
                         Cost = c(1000, 3000, 5000, 7000, 8000), Effect = c(5.00, 5.50, 5.60, 6.00, 5.90)),
  # extended dominance found only on the second pass (D first, then C)
  ed_two_passes = data.frame(Strategy = c("A", "B", "C", "D", "E"),
                             Cost = c(0, 100, 400, 500, 600), Effect = c(0, 1, 2, 2.2, 3)),
  # two middle strategies flagged ED in the same pass; input not in cost order
  ed_same_pass = data.frame(Strategy = c("S5", "S1", "S3", "S2", "S4"),
                            Cost = c(750, 0, 400, 100, 600), Effect = c(4, 0, 2, 1, 3)),
  # ties: exact duplicate (later one D), same cost lower effect (D), same effect higher cost (D)
  ties = data.frame(Strategy = c("Base", "Twin", "SameCostLess", "SameEffectDearer", "Top"),
                    Cost = c(100, 100, 500, 900, 500), Effect = c(1, 1, 1.5, 2, 2)),
  # one strategy is cheapest and most effective: every other strategy is dominated
  all_dominated = data.frame(Strategy = c("X", "Best", "Y", "Z"),
                             Cost = c(2000, 1000, 3000, 2500), Effect = c(4, 6, 5, 3)),
  # collinear frontier: equal ICERs are not extended dominance (strict >)
  collinear = data.frame(Strategy = c("A", "B", "C"), Cost = c(0, 100, 200), Effect = c(0, 1, 2)),
  # realistic non-round values (discounted Markov-type totals), 6 strategies
  realistic6 = data.frame(Strategy = c("SoC", "DrugA", "DrugB", "DrugA+B", "Surgery", "Watchful"),
                          Cost = c(12543.21, 18877.65, 21004.10, 30912.77, 27650.08, 9876.54),
                          Effect = c(7.1234, 7.5871, 7.6012, 8.0459, 7.5503, 6.9011))
)

res <- lapply(cases, function(cs) list(
  input = cs,
  output = calculate_icers_base(cs$Cost, cs$Effect, cs$Strategy)))
writeLines(jsonlite::toJSON(list(R = R.version.string,
  note = "base-R reimplementation of dampack::calculate_icers; real-dampack check owed (b7_frontier_dampack_pc2.R)",
  cases = res), digits = NA, na = "null", auto_unbox = TRUE, dataframe = "rows"),
  "tests/fixtures/b7_frontier.json")
for (n in names(res)) { cat("==", n, "\n"); print(res[[n]]$output) }
