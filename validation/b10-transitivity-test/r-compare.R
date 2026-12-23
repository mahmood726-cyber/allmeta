# Compare shared/transitivity-test.js permutation p-values with R: coin::independence_test (quadratic, approximate) and independent enumeration.
# Usage: Rscript r-compare.R r-cases.json
suppressMessages({library(jsonlite); library(coin)})
a <- commandArgs(TRUE); J <- fromJSON(a[1], simplifyVector = FALSE)
cat("R", R.version.string, "| coin", as.character(packageVersion("coin")), "\n")
stat <- function(x, w, g) { m <- sum(w * x) / sum(w); s <- 0; for (l in unique(g)) { i <- g == l; s <- s + sum(i) * (sum(w[i] * x[i]) / sum(w[i]) - m)^2 }; s }
# independent exact enumeration of distinct label assignments (multiset permutations) via combinatorial recursion on group-size vector
exact_p <- function(x, w, g, cap = 1.5e6) {
  lv <- unique(g); k <- as.integer(table(factor(g, levels = lv))); N <- length(x); gi <- match(g, lv)
  tot <- exp(lgamma(N + 1) - sum(lgamma(k + 1))); if (tot > cap) return(NA_real_)
  obs <- stat(x, w, gi); tol <- 1e-9 * max(1, abs(obs)); ge <- 0; cnt <- 0
  rec <- function(avail, remk, cur) { # assign groups to positions via choose-subsets: group 1 picks k1 positions among available, etc.
    if (length(remk) == 1) { lab <- cur; lab[avail] <- length(k); cnt <<- cnt + 1; if (stat(x, w, lab) >= obs - tol) ge <<- ge + 1; return(invisible()) }
    cs <- combn(length(avail), remk[1])
    for (j in seq_len(ncol(cs))) { pos <- avail[cs[, j]]; lab <- cur; lab[pos] <- length(k) - length(remk) + 1; rec(avail[-cs[, j]], remk[-1], lab) }
  }
  rec(seq_len(N), k, integer(N)); stopifnot(abs(cnt - tot) < 0.5); ge / cnt
}
rows <- list()
for (cs in J$cases) {
  x <- unlist(lapply(cs$groups, function(gr) vapply(gr, function(s) s$value, 0)))
  w <- if (cs$weighted) unlist(lapply(cs$groups, function(gr) vapply(gr, function(s) s$n, 0))) else rep(1, length(x))
  g <- rep(names(cs$groups), vapply(cs$groups, length, 1L)); gf <- factor(g, levels = names(cs$groups))
  N <- length(x); tot <- exp(lgamma(N + 1) - sum(lgamma(as.integer(table(gf)) + 1)))
  pe <- exact_p(x, w, g)
  set.seed(42)
  pc <- NA; pc_se <- NA
  if (!cs$weighted) { it <- independence_test(x ~ gf, distribution = approximate(nresample = 2e5), teststat = "quadratic"); pc <- as.numeric(pvalue(it)); pc_se <- as.numeric(attr(pvalue(it), "conf.int")) }
  # independent R Monte Carlo of the page's statistic (1e6 shuffles, (1+ge)/(B+1)) -- covers the weighted cases coin cannot do
  obs <- stat(x, w, g); B <- 2e5; ge <- 0; xi <- x; wi <- w
  # vectorised in blocks
  gi <- match(g, unique(g)); ug <- unique(gi); k <- tabulate(gi)
  for (blk in 1:20) { n1 <- B / 20; res <- vapply(seq_len(n1), function(i) { l <- sample(gi); m <- sum(w * x) / sum(w); s <- 0; for (q in ug) { ii <- l == q; s <- s + sum(ii) * (sum(w[ii] * x[ii]) / sum(w[ii]) - m)^2 }; s }, 0); ge <- ge + sum(res >= obs - 1e-9 * max(1, abs(obs))) }
  pm <- (1 + ge) / (B + 1)
  rows[[length(rows) + 1]] <- data.frame(id = cs$id, weighted = cs$weighted, N = N, assignments = tot, page_exact = cs$page$exactP, page_exact_method = cs$page$exactMethod, page_mc1e6 = cs$page$mc1e6, page_default = cs$page$default$p, page_default_method = cs$page$default$method, R_exact = pe, R_coin_approx2e5 = pc, R_mc2e5 = pm)
}
D <- do.call(rbind, rows)
D$ref <- ifelse(!is.na(D$R_exact), D$R_exact, D$R_mc2e5)
D$page_best <- ifelse(D$page_exact_method == "exact", D$page_exact, D$page_mc1e6)
D$d_page_vs_ref <- D$page_best - D$ref
D$mcse <- sqrt(pmax(D$ref, 1e-4) * (1 - pmax(D$ref, 1e-4)) * (1 / 2e5 + 1 / 1e6))
D$z <- ifelse(!is.na(D$R_exact) & D$page_exact_method == "exact", NA, D$d_page_vs_ref / D$mcse)
D$d_coin <- D$page_best - D$R_coin_approx2e5
print(D[, c("id", "weighted", "N", "assignments", "page_best", "page_exact_method", "R_exact", "R_coin_approx2e5", "R_mc2e5", "page_default", "page_default_method")], digits = 5, row.names = FALSE)
write.csv(D, sub("\\.json$", "-compare.csv", a[1]), row.names = FALSE)
ex <- D[!is.na(D$R_exact) & D$page_exact_method == "exact", ]
cat("\nexact-vs-exact cases:", nrow(ex), " max |page - R| =", format(max(abs(ex$page_exact - ex$R_exact))), "\n")
cat("coin approx(2e5) vs page (exact where enumerable, else MC 1e6 (page) vs 2e5 (R)), unweighted cases:", sum(!is.na(D$R_coin_approx2e5)), " max|diff| =", format(max(abs(D$d_coin), na.rm = TRUE)), " max |diff|/MCSE =", format(max(abs(D$d_coin / D$mcse), na.rm = TRUE)), "\n")
mcc <- D[D$page_exact_method != "exact", ]; cat("MC-vs-MC (page MC vs independent R MC / exact), cases:", nrow(mcc), " max|z| =", format(max(abs(mcc$z), na.rm = TRUE)), "\n")
