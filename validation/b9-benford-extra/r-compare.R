# Compare shared/benford-extra.js with R BenfordTests / benford.analysis / base chisq.test.  Usage: Rscript r-compare.R r-cases.json
suppressMessages({library(jsonlite); library(BenfordTests); library(benford.analysis)})
a <- commandArgs(TRUE); J <- fromJSON(a[1], simplifyVector = FALSE)
cat("R", R.version.string, "| BenfordTests", as.character(packageVersion("BenfordTests")), "| benford.analysis", as.character(packageVersion("benford.analysis")), "\n")
p2 <- sapply(0:9, function(d) p.this.digit.at.n(d, 2))   # benford.analysis second-digit probabilities
p1 <- sapply(1:9, function(d) p.this.digit.at.n(d, 1))
cat("max |page second-digit probs - benford.analysis| :", "see per-case; probs from page table compared below\n")
sigstr <- function(x) { s <- sprintf("%.14e", abs(x)); m <- sub("e.*", "", s); gsub("\\.", "", sub("0+$", "", m)) }  # significant digit string (trailing zeros stripped)
exactP <- function(counts, probs) {  # independent enumeration (compositions via combn bars), Pearson chi-square, tol 1e-9 relative
  n <- sum(counts); k <- length(counts); ex <- n * probs
  obs <- sum((counts - ex)^2 / ex)
  bars <- combn(n + k - 1, k - 1); m <- ncol(bars)
  tot <- 0; lp <- log(probs); lf <- lgamma(1:(n + 1))
  # build tables in chunks
  idx <- seq_len(m); chunks <- split(idx, ceiling(idx / 200000)); pt <- 0; mass <- 0
  for (ch in chunks) {
    b <- bars[, ch, drop = FALSE]
    tab <- rbind(b[1, ] - 1, apply(b, 2, diff) - 1, (n + k - 1) - b[k - 1, ])
    st <- colSums((tab - ex)^2 / ex)
    lg <- lgamma(n + 1) + colSums(tab * lp) - colSums(matrix(lgamma(tab + 1), nrow = k))
    pr <- exp(lg); mass <- mass + sum(pr)
    pt <- pt + sum(pr[st >= obs - 1e-9 * (1 + abs(obs))])
  }
  list(p = pt, mass = mass)
}
rows <- list(); issues <- character()
for (cs in J$cases) {
  v <- unlist(cs$values); n <- cs$n
  # ---- first digit
  d1 <- signifd(v, 1); c1 <- tabulate(d1, 9)
  pg <- cs$tests$first; pgc <- unlist(pg$counts)
  cnt_eq <- all(c1 == pgc)
  pBT <- chisq.benftest(v, digits = 1)$p.value
  bo <- tryCatch(benford(v, number.of.digits = 1, discrete = cs$allInt)$stats$chisq$p.value, error = function(e) NA)
  pR <- suppressWarnings(chisq.test(c1, p = p1)$p.value)
  rows[[length(rows) + 1]] <- data.frame(id = cs$id, test = "first", n = n, counts_equal = cnt_eq, page_asym = pg$pAsym, R_BenfordTests = pBT, R_benford.analysis = bo, R_chisq.test = pR)
  # ---- second digit (independent digits from significant-digit string)
  ss <- vapply(v, sigstr, ""); ok <- nchar(ss) > 1 | (v == round(v) & abs(v) >= 10)
  d2 <- ifelse(nchar(ss) > 1, as.integer(substr(ss, 2, 2)), 0L)[ok]; c2 <- tabulate(d2 + 1, 10)
  pg <- cs$tests$second
  rows[[length(rows) + 1]] <- data.frame(id = cs$id, test = "second", n = sum(c2), counts_equal = all(c2 == unlist(pg$counts)), page_asym = pg$pAsym, R_BenfordTests = NA, R_benford.analysis = NA,
        R_chisq.test = suppressWarnings(chisq.test(c2, p = p2)$p.value))
  # ---- last digit (>=3 significant digits; integers keep trailing zeros; decimals: last non-zero digit)
  pg <- cs$tests$last
  if (cs$allInt) { s <- as.character(abs(v)); s <- s[nchar(s) >= 3]; l <- as.integer(substr(s, nchar(s), nchar(s))); cl <- tabulate(l + 1, 10); pu <- rep(.1, 10) }
  else { s <- ss[nchar(ss) >= 3]; l <- as.integer(substr(s, nchar(s), nchar(s))); cl <- tabulate(l, 9); pu <- rep(1/9, 9) }
  rows[[length(rows) + 1]] <- data.frame(id = cs$id, test = "last", n = sum(cl), counts_equal = all(cl == unlist(pg$counts)), page_asym = if (pg$n >= 5) pg$pAsym else NA, R_BenfordTests = NA, R_benford.analysis = NA,
        R_chisq.test = if (sum(cl) >= 5) suppressWarnings(chisq.test(cl, p = pu)$p.value) else NA)
}
D <- do.call(rbind, rows)
D$maxdiff <- mapply(function(p, a, b, c) { x <- c(a, b, c); if (is.na(p)) NA else max(abs(x - p), na.rm = TRUE) }, D$page_asym, D$R_BenfordTests, D$R_benford.analysis, D$R_chisq.test)
write.csv(D, sub("\\.json$", "-asym.csv", a[1]), row.names = FALSE)
cat("\n== Asymptotic p: page vs R ==\n")
for (t in c("first", "second", "last")) { x <- D[D$test == t, ]
  cat(sprintf("%-6s cases=%d counts-identical=%d/%d  max |page - R| = %.3g  (cases with diff > 1e-6: %d)\n", t, nrow(x), sum(x$counts_equal), nrow(x), max(x$maxdiff, na.rm = TRUE), sum(x$maxdiff > 1e-6, na.rm = TRUE))) }
bad <- D[!D$counts_equal | (!is.na(D$maxdiff) & D$maxdiff > 1e-6), ]
if (nrow(bad)) { cat("\nDisagreeing rows:\n"); print(bad, digits = 4) }
# first-digit max diff by package
x <- D[D$test == "first", ]; cat("\nfirst digit  max|page-BenfordTests| =", format(max(abs(x$page_asym - x$R_BenfordTests), na.rm = TRUE)), " max|page-benford.analysis| =", format(max(abs(x$page_asym - x$R_benford.analysis), na.rm = TRUE)), " max|page-chisq.test| =", format(max(abs(x$page_asym - x$R_chisq.test), na.rm = TRUE)), "\n")
# second-digit probability table
cat("\nsecond-digit probs: max |page - benford.analysis::p.this.digit.at.n| =", format(max(abs(unlist(J$cases[[1]]$tests$second$probs) - p2))), "\n")
cat("first-digit probs : max |page - benford.analysis| =", format(max(abs(unlist(J$cases[[1]]$tests$first$probs) - p1))), "\n")
# ---- exact p (n <= 20, first digit)
cat("\n== Exact multinomial p (first digit, n<=20) ==\n")
ex <- list()
seen20 <- FALSE
for (cs in J$cases) { pg <- cs$tests$first; if (cs$n == 20) { if (seen20) next; seen20 <- TRUE }; if (!is.null(pg$pExact)) { r <- exactP(unlist(pg$counts), unlist(pg$probs)); ex[[length(ex) + 1]] <- data.frame(id = cs$id, n = cs$n, page = pg$pExact, R = r$p, R_mass = r$mass, asym = pg$pAsym) } }
E <- do.call(rbind, ex); E$diff <- abs(E$page - E$R); print(E, digits = 6); cat("exact cases:", nrow(E), " max |page-R| =", format(max(E$diff)), " max|mass-1| =", format(max(abs(E$R_mass - 1))), "\n")
write.csv(E, sub("\\.json$", "-exact.csv", a[1]), row.names = FALSE)
# ---- Monte Carlo p (page B=200000) vs R chisq.test(simulate) B=200000
cat("\n== Monte-Carlo p (page B=2e5, seed fixed) vs R chisq.test(simulate.p.value, B=2e5) ==\n")
set.seed(1); mc <- list()
for (cs in J$cases) for (t in c("first", "second", "last")) { pg <- cs$tests[[t]]; if (cs$n %in% c(30, 100, 300) && !is.null(pg$mc)) {
  pr <- unlist(pg$probs); cn <- unlist(pg$counts); r <- suppressWarnings(chisq.test(cn, p = pr, simulate.p.value = TRUE, B = 200000))$p.value
  se <- sqrt(max(pg$mc, r) * (1 - max(pg$mc, r)) / 200000 * 2); mc[[length(mc) + 1]] <- data.frame(id = cs$id, test = t, n = pg$n, page_mc = pg$mc, R_sim = r, diff = pg$mc - r, z = (pg$mc - r) / (se + 1e-12)) } }
M <- do.call(rbind, mc); write.csv(M, sub("\\.json$", "-mc.csv", a[1]), row.names = FALSE)
cat("MC cases:", nrow(M), " max|diff| =", format(max(abs(M$diff))), " max|z| =", format(max(abs(M$z))), " cases |z|>3:", sum(abs(M$z) > 3), " mean z =", format(mean(M$z)), "\n")
# ---- n=300 genuine cell
s <- J$n300; cat("\n== n=300 genuine cell, R(replicates) =", s$reps, "==\n")
ph <- s$asymFirst / s$reps; cat(sprintf("page first-digit asymptotic type I: %.4f (SE %.4f); second: %.4f; last: %.4f; control multinomial-from-exact-Benford: %.4f; page MC-first (B=199, %d reps): %.4f\n", ph, sqrt(.05*.95/s$reps), s$asymSecond / s$reps, s$asymLast / s$reps, s$control$asymFirst / s$reps, s$mcReps, s$mcFirst / s$mcReps))
# analytic first-digit probabilities of round(10^(1+4U)) vs Benford; true rejection prob at n=300 via R simulation
k <- 10:100000; mass <- log10((k + .5) / (k - .5)) / 4; mass[1] <- log10(10.5 / 10) / 4; mass[length(k)] <- log10(100000 / 99999.5) / 4
fd <- as.integer(substr(as.character(k), 1, 1)); pa <- as.numeric(tapply(mass, fd, sum)); pa <- pa / sum(pa)
cat("analytic first-digit probs of generator:", format(round(pa, 5)), "\nBenford:", format(round(p1, 5)), "\nmax abs deviation:", format(max(abs(pa - p1))), "\n")
set.seed(2); cc <- rmultinom(200000, 300, pa); st <- colSums((cc - 300 * p1)^2 / (300 * p1)); cat("true rejection probability at n=300 of the page's nominal-5% first-digit test on this generator (R, 2e5 multinomial draws from analytic probs):", mean(pchisq(st, 8, lower.tail = FALSE) < 0.05), "\n")
set.seed(3); ncp <- 300 * sum((pa - p1)^2 / p1); cat("noncentrality =", format(ncp), " => rejection prob =", format(pchisq(qchisq(.95, 8), 8, ncp, lower.tail = FALSE)), "\n")
# independent R replicate of the 20,000-rep cell using R's own RNG
set.seed(20261223); rej <- 0; for (r in 1:20000) { v <- round(10^(1 + 4 * runif(300))); d <- v %/% 10^floor(log10(v)); st <- sum((tabulate(d, 9) - 300 * p1)^2 / (300 * p1)); rej <- rej + (pchisq(st, 8, lower.tail = FALSE) < .05) }; cat("independent R replicate (20000 reps, own R RNG, first digit via floor(log10), chi-square p via pchisq):", rej / 20000, "\n")
set.seed(5); rej2 <- 0; for (r in 1:1000) rej2 <- rej2 + (chisq.benftest(round(10^(1 + 4 * runif(300))), 1)$p.value < .05); cat("same via BenfordTests::chisq.benftest (1000 reps):", rej2 / 1000, "\n")
