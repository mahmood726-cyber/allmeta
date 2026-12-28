# Base R only; run from the repository root after node benford-screen/tests/r-check-dump.mjs.
source("benford-screen/tests/r-check-input.R")
near <- function(a, b, tol = 1e-8) stopifnot(max(abs(a - b)) <= tol)
p1 <- log10(1 + 1/(1:9))
p2 <- sapply(0:9, function(d) sum(log10(1 + 1/(10*(1:9) + d))))
exact <- function(counts, probs) {
  n <- sum(counts); k <- length(counts); ex <- n*probs
  bars <- combn(n + k - 1, k - 1)
  tables <- rbind(bars[1, ] - 1, apply(bars, 2, diff) - 1, n + k - 1 - bars[k - 1, ])
  stat <- colSums((tables - ex)^2/ex)
  observed <- sum((counts - ex)^2/ex)
  weights <- exp(lgamma(n + 1) + colSums(tables*log(probs) - lgamma(tables + 1)))
  near(sum(weights), 1)
  sum(weights[stat >= observed - 1e-9*(1 + abs(observed))])
}
set.seed(1309)
max_asym <- 0; max_exact <- 0; max_mc <- 0; max_pi <- 0
methods <- c(exact = 0, mc = 0, asymptotic = 0)
for (cs in cases) {
  x <- abs(unlist(cs$values)); pg <- cs$result; n <- length(x)
  near(pg$gate$n, n)
  near(pg$gate$orders, log10(max(x)) - log10(min(x)))
  stopifnot(pg$gate$rangeOk == (max(x)/min(x) >= 1000))
  stopifnot(pg$gate$nOk == (n >= 100))
  # Synthetic cases use modest integers or at most two decimal places; no rounding boundaries.
  sig <- sub("0+$", "", gsub("\\.", "", sub("e.*", "", sprintf("%.14e", x))))
  first <- as.integer(substr(sig, 1, 1))
  second <- ifelse(nchar(sig) > 1, as.integer(substr(sig, 2, 2)), ifelse(x >= 10 & x == floor(x), 0, NA))
  all_int <- all(x == floor(x))
  last_str <- if (all_int) sprintf("%.0f", x) else sig
  last_str <- last_str[nchar(last_str) >= 3]
  last <- as.integer(substr(last_str, nchar(last_str), nchar(last_str)))
  counts <- list(tabulate(first, 9), tabulate(second + 1, 10), tabulate(last + if (all_int) 1 else 0, if (all_int) 10 else 9))
  probs <- list(p1, p2, rep(if (all_int) .1 else 1/9, if (all_int) 10 else 9))
  raw <- numeric(0); adjusted <- numeric(0)
  for (j in 1:3) {
    t <- pg$tests[[j]]; c <- counts[[j]]; pr <- probs[[j]]
    near(unlist(t$counts), c, 0); near(unlist(t$probs), pr, 1e-14); near(t$n, sum(c), 0)
    if (!t$evaluable) next
    ct <- suppressWarnings(chisq.test(c, p = pr))
    near(t$chi2, unname(ct$statistic)); near(t$pAsymptotic, ct$p.value)
    near(t$mad, mean(abs(c/sum(c) - pr)))
    max_asym <- max(max_asym, abs(t$pAsymptotic - ct$p.value))
    methods[t$method] <- methods[t$method] + 1
    if (t$method == "exact") {
      ref <- exact(c, pr); near(t$p, ref)
      max_exact <- max(max_exact, abs(t$p - ref))
    } else if (t$method == "mc") {
      # Independent RNG: compare estimates within six combined Monte Carlo standard errors.
      ref <- chisq.test(c, p = pr, simulate.p.value = TRUE, B = 100000)$p.value
      se <- sqrt(ref*(1-ref)*(1/t$B + 1/100000))
      near(t$p, ref, 6*se + 1/(t$B + 1))
      max_mc <- max(max_mc, abs(t$p - ref))
    } else near(t$p, ct$p.value)
    if (t$interpretable) {
      raw <- c(raw, t$p); adjusted <- c(adjusted, t$pHolm)
      stopifnot(t$flag == (t$pHolm < pg$alpha))
    }
  }
  near(adjusted, p.adjust(raw, "holm"))
  near(pg$familySize, length(raw), 0)
  cal <- pg$calibration
  near(cal$alpha, .05/max(1, length(raw)))
  crit <- qchisq(1 - cal$alpha, 8)
  lambda <- uniroot(function(z) pchisq(crit, 8, ncp = z, lower.tail = FALSE) - .8, c(0, 100), tol = 1e-12)$root
  pi_min <- sqrt(lambda/(n*sum((1/9-p1)^2/p1)))
  near(cal$crit, crit); near(cal$lambda, lambda); near(cal$piMin, pi_min)
  near(cal$madAtPiMin, pi_min*mean(abs(1/9-p1)))
  stopifnot(cal$detectable == (pi_min <= 1))
  max_pi <- max(max_pi, abs(cal$piMin - pi_min))
}
cat(R.version.string, "\n")
cat("PASS:", length(cases), "synthetic page cases; digit counts, range, probabilities, statistics, Holm and calibration.\n")
cat("Methods checked:", paste(names(methods), methods, collapse = ", "), "\n")
cat(sprintf("Maximum absolute differences: asymptotic p %.3g; exact p %.3g; MC p %.3g (independent RNG, within six SE); calibration mixture %.3g.\n", max_asym, max_exact, max_mc, max_pi))
