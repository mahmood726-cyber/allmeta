# Benefit-risk MCDA (SMAA + EVPI) - independent R check of the allmeta benefit-risk page.
# Generated from the page's CURRENT inputs. Runs in base R (no packages needed).
# Method (published formulas, written out in base R): linear partial value functions on each
# criterion's range (benefit: higher better; harm: lower better; equal endpoints -> +-0.5). Where worst and
# best are not entered, the range spans the treatments' 95% intervals, mean -/+ qnorm(0.975)*SE (JSMAA/ADDIS).
# Normalised weights, total value = sum w_j v_j; SMAA (Tervonen & Lahdelma 2007) P(best) with ties
# sharing the best rank (smaa::smaa.ranks convention); EVPI = E[max_t V_t] - max_t E[V_t].
# The Monte Carlo replays the page's seeded generator exactly (mulberry32 + Box-Muller), so P(best)
# and EVPI are compared to the page at 1e-9, not to Monte Carlo error.
TOL <- 1e-9   # tighter than the page's display precision (P(best) 0 dp in %, value 3 dp, EVPI 4 dp)

crit_id   <- c("wl", "na")
crit_type <- c("benefit", "harm")
crit_w    <- c(0.6, 0.4)
crit_worst <- c(NA_real_, NA_real_)
crit_best <- c(NA_real_, NA_real_)
trt       <- c("Tirzepatide", "Semaglutide", "Liraglutide")
# performance matrices: rows = treatments (as entered), cols = criteria; SE NA = no uncertainty
perf_mean <- matrix(c(17.8, 24, 12.4, 20, 5.4, 18), nrow = 3, byrow = TRUE)
perf_se   <- matrix(c(0.7, 2, 0.6, 2, 0.5, 2), nrow = 3, byrow = TRUE)
iters <- 10000; seed <- 12345

# page values (full precision, as computed by the page)
page_det_value <- c(0.6574921540241334, 0.5534684139237952, 0.32656449136676236)
page_det_rank  <- c(1, 2, 3)
page_pbest     <- c(0.8778, 0.1222, 0)
page_evpi      <- 0.005364691873756877

.n <- 0L; .bad <- 0L
chk <- function(what, page, r, tol = TOL) {
  d <- abs(page - r)
  ok <- isTRUE(d <= tol)
  .n <<- .n + 1L; if (!ok) .bad <<- .bad + 1L
  cat(sprintf("%-44s page=%-18.12g R=%-18.12g |diff|=%.1e %s\n", what, page, r, d, if (ok) "ok" else "<-- MISMATCH"))
}

K <- length(trt); C <- length(crit_id)
# criterion ranges: entered endpoints, else the span of the treatments' 95% intervals (the mean where no SE)
Z95 <- 1.959963984540054   # qnorm(0.975)
se0 <- ifelse(is.na(perf_se), 0, perf_se)
worst <- best <- numeric(C)
entered <- is.finite(crit_worst) & is.finite(crit_best)   # only endpoints entered by the user bound the simulated draws
for (j in 1:C) {
  if (is.finite(crit_worst[j]) && is.finite(crit_best[j])) { worst[j] <- crit_worst[j]; best[j] <- crit_best[j]; next }
  lo <- min(perf_mean[, j] - Z95 * se0[, j]); hi <- max(perf_mean[, j] + Z95 * se0[, j])
  if (lo == hi) { lo <- lo - 0.5; hi <- hi + 0.5 }
  if (crit_type[j] == "harm") { worst[j] <- hi; best[j] <- lo } else { worst[j] <- lo; best[j] <- hi }
}
wpos <- ifelse(is.finite(crit_w), pmax(0, crit_w), 0)
w <- if (sum(wpos) > 0) pmax(0, ifelse(is.na(crit_w), 0, crit_w)) / sum(wpos) else rep(1 / C, C)
pv <- function(x, wo, be) if (be == wo) 0.5 else min(1, max(0, (x - wo) / (be - wo)))
value <- function(xrow) { v <- 0; for (j in 1:C) v <- v + w[j] * pv(xrow[j], worst[j], best[j]); v }

# deterministic MCDA at the mean performance; ties share the best rank
det <- sapply(1:K, function(k) value(perf_mean[k, ]))
det_rank <- sapply(1:K, function(k) 1 + sum(det > det[k]))

# ---- exact replay of the page's generator, mulberry32 + Box-Muller ----
# mulberry32's state is a Weyl sequence (seed + n * 0x6D2B79F5 mod 2^32) and each output is a pure
# function of the state, so the whole stream is computed vectorised with exact 32-bit arithmetic on doubles.
M32 <- 4294967296
xr  <- function(a, b) bitwXor(a %/% 65536, b %/% 65536) * 65536 + bitwXor(a %% 65536, b %% 65536)
imul <- function(a, b) (a %% 65536 * b + ((a %/% 65536) * (b %% 65536)) %% 65536 * 65536) %% M32
or_lo <- function(a, m) (a %/% 65536) * 65536 + bitwOr(a %% 65536, m)
mulberry32 <- function(seed, n) {
  a <- (seed %% M32 + imul(1:n, 1831565813)) %% M32  # state after each call; split product stays exact past 2^53
  t <- imul(xr(a, a %/% 32768), or_lo(a, 1))               # imul(a ^ a>>>15, 1 | a)
  t <- xr((t + imul(xr(t, t %/% 128), or_lo(t, 61))) %% M32, t)
  xr(t, t %/% 16384) / M32
}
unc <- which(!is.na(t(perf_se)))          # uncertain cells, in the page's draw order (treatment, then criterion)
S <- length(unc); need <- 2 * iters * S
U <- if (need > 0) mulberry32(seed, need + 64) else numeric(0)
U <- U[U != 0]                            # Box-Muller's 'while (u === 0)' redraws = skipping exact zeros
if (length(U) < need) stop("generator stream too short")
Z <- if (S > 0) matrix(sqrt(-2 * log(U[seq(1, need, 2)])) * cos(2 * pi * U[seq(2, need, 2)]), nrow = iters, byrow = TRUE) else matrix(0, iters, 0)
pvv <- function(x, wo, be, cut) { if (be == wo) return(rep(0.5, length(x))); y <- (x - wo) / (be - wo); if (cut) pmin(1, pmax(0, y)) else y }
Vmat <- matrix(0, iters, K); col <- 0
for (k in 1:K) {
  v <- numeric(iters)
  for (j in 1:C) {
    x <- if (!is.na(perf_se[k, j])) { col <- col + 1; perf_mean[k, j] + perf_se[k, j] * Z[, col] } else rep(perf_mean[k, j], iters)
    v <- v + w[j] * pvv(x, worst[j], best[j], entered[j])
  }
  Vmat[, k] <- v
}
wins <- sapply(1:K, function(k) sum(rowSums(Vmat > Vmat[, k]) == 0))   # no strictly better alternative
sumV <- colSums(Vmat); sumPerfect <- sum(do.call(pmax, as.data.frame(Vmat)))
pbest <- wins / iters
evpi <- max(0, sumPerfect / iters - max(sumV / iters))

cat("Benefit-risk MCDA check -", K, "treatments,", C, "criteria,", iters, "iterations, seed", seed, "\n")
cat(R.version.string, "\n\n")
for (k in 1:K) chk(paste0("deterministic value: ", trt[k]), page_det_value[k], det[k])
for (k in 1:K) chk(paste0("deterministic rank: ", trt[k]), page_det_rank[k], det_rank[k], 0)
for (k in 1:K) chk(paste0("SMAA P(best): ", trt[k]), page_pbest[k], pbest[k])
chk("EVPI (value scale)", page_evpi, evpi)

# optional cross-check of the rank tally with the smaa package (not in WebR; desktop R only)
if (requireNamespace("smaa", quietly = TRUE)) {
  ra <- smaa::smaa.ra(smaa::smaa.ranks(Vmat))   # smaa.ranks: a rank per draw; smaa.ra: P(rank r), rows = treatments
  for (k in 1:K) chk(paste0("smaa::smaa.ra P(rank 1): ", trt[k]), page_pbest[k], unname(ra[k, 1]))
} else cat("(smaa package not installed: optional smaa.ra cross-check skipped; base-R checks above stand)\n")

cat(if (.bad == 0L) sprintf("MATCH %d/%d\n", .n, .n) else sprintf("MISMATCH %d of %d checks differ\n", .bad, .n))
