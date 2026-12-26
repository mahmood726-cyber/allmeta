# HTA Pro discrete-event simulation (HTA/src/engine/des.js): exact reference values.
# Self-contained; prints JSON. Run: Rscript hta-des-r-validation.R > hta-des-r-validation.json
#
# No R package is used as the simulator (simmer / hesim are compiled and do not run in webR).
# The reference is the exact expectation of what the simulation estimates:
#   * "ctmc": models whose clocks are all exponential are continuous-time Markov chains. With generator Q,
#     initial distribution p0, horizon T and continuous discount rate delta = log(1 + r):
#       expected time in state i            = [p0 %*% int_0^T exp(Qt) dt]_i
#       expected discounted cost of states  = sum_i c_i [p0 %*% int_0^T exp((Q - delta I)t) dt]_i
#       expected number of i -> j events    = q_ij * expected time in i
#       expected sum of i -> j event times  = q_ij * [p0 %*% int_0^T t exp(Qt) dt]_i
#     The integrals are blocks of a matrix exponential (Van Loan 1978), computed with expm::expm.
#   * "fixed": models with fixed sojourn times have one deterministic path; discounted totals in closed form.
#   * "quantiles": inverse-CDF values of the time-to-event distributions at given probabilities.
library(expm)
set.seed(20261216)
num <- function(x) ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null")
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(m) paste0("[", paste(apply(m, 1, arr), collapse = ","), "]")

int_exp <- function(A, T) {                       # int_0^T exp(A t) dt
  n <- nrow(A); M <- rbind(cbind(A, diag(n)), matrix(0, n, 2 * n)); expm(M * T)[1:n, (n + 1):(2 * n)]
}
int_t_exp <- function(A, T) {                     # int_0^T t exp(A t) dt
  n <- nrow(A); Z <- matrix(0, n, n)
  M <- rbind(cbind(A, diag(n), Z), cbind(Z, Z, diag(n)), cbind(Z, Z, Z))
  T * int_exp(A, T) - expm(M * T)[1:n, (2 * n + 1):(3 * n)]   # top-right block is int_0^T (T - u) exp(A u) du
}

ctmc <- character(0)
for (i in 1:40) {
  n <- sample(3:5, 1); T <- c(5, 20, 50)[1 + i %% 3]
  terminal <- if (i %% 8 == 0) rep(FALSE, n) else c(rep(FALSE, n - 1), TRUE)
  R <- matrix(0, n, n)                                            # R[i, j] = rate of the i -> j clock
  for (a in 1:n) for (b in 1:n) if (a != b && !terminal[a]) {
    back <- b < a
    keep <- if (i %% 4 == 1) !back else if (back) runif(1) < 0.6 else runif(1) < 0.8   # every fourth model has no way back
    if (keep) R[a, b] <- signif(exp(runif(1, log(0.01), log(0.6))), 4)
  }
  if (!any(terminal)) R[n, 1] <- max(R[n, 1], 0.05)
  cost <- signif(c(runif(n - 1, 100, 9000), if (terminal[n]) 0 else runif(1, 100, 9000)), 4)
  util <- signif(c(sort(runif(n - 1, 0.2, 1), decreasing = TRUE), if (terminal[n]) 0 else runif(1, 0.1, 0.5)), 3)
  ecost <- matrix(0, n, n); if (i %% 2 == 0) ecost[R > 0] <- signif(runif(sum(R > 0), 0, 5000), 4)   # one-off cost of each event
  rc <- c(0.035, 0, 0.06, 0.015)[1 + i %% 4]; rq <- c(0.035, 0.035, 0, 0.015)[1 + i %% 4]
  Q <- R; diag(Q) <- -rowSums(R); p0 <- c(1, rep(0, n - 1))
  occ <- as.vector(p0 %*% int_exp(Q, T)); tocc <- as.vector(p0 %*% int_t_exp(Q, T))
  dc <- as.vector(p0 %*% int_exp(Q - log(1 + rc) * diag(n), T)); dq <- as.vector(p0 %*% int_exp(Q - log(1 + rq) * diag(n), T))
  alive <- !terminal
  ev_count <- R * occ; ev_time <- R * tocc                         # row i scaled by occ[i]
  entries <- colSums(ev_count) + p0
  ctmc <- c(ctmc, sprintf('{"id":"C%d","n":%d,"T":%s,"terminal":[%s],"rate":%s,"cost":%s,"utility":%s,"event_cost":%s,"rc":%s,"rq":%s,"mean_ly":%s,"mean_cost":%s,"mean_qaly":%s,"mean_disc_cost":%s,"mean_disc_qaly":%s,"state_time":%s,"state_entries":%s,"event_count":%s,"event_time_sum":%s}',
    i, n, num(T), paste(tolower(terminal), collapse = ","), mat(R), arr(cost), arr(util), mat(ecost), num(rc), num(rq),
    num(sum(occ[alive])), num(sum((cost * occ)[alive]) + sum(ecost * ev_count)), num(sum((util * occ)[alive])),
    num(sum((cost * dc)[alive]) + sum(ecost * R * dc)), num(sum((util * dq)[alive])),
    arr(occ), arr(entries), mat(ev_count), mat(ev_time)))
}

# ---- deterministic paths: state k lasts d_k years, then the next state; the last state is terminal ----
fixed <- character(0)
for (i in 1:12) {
  n <- sample(2:5, 1); d <- signif(runif(n, 0.3, 9), 4); T <- if (i %% 3 == 0) signif(sum(d) * runif(1, 0.3, 0.9), 4) else 100
  cost <- signif(runif(n, 0, 9000), 4); util <- signif(runif(n, 0, 1), 3); ecost <- signif(runif(n, 0, 3000), 4); udec <- signif(runif(n, 0, 0.2), 2)
  rc <- c(0.035, 0, 0.06)[1 + i %% 3]; rq <- c(0.015, 0.035, 0)[1 + i %% 3]
  start <- c(0, cumsum(d))[1:n]; end <- pmin(cumsum(d), T); stay <- pmax(0, end - pmin(start, T)); fired <- cumsum(d) <= T
  dd <- function(t0, t1, r) { del <- log(1 + r); if (del == 0) t1 - t0 else (exp(-del * t0) - exp(-del * t1)) / del }
  dcost <- sum(cost * mapply(dd, pmin(start, T), end, rc)) + sum((ecost * (1 + rc)^(-cumsum(d)))[fired])
  dqaly <- sum(util * mapply(dd, pmin(start, T), end, rq)) - sum((udec * (1 + rq)^(-cumsum(d)))[fired])
  fixed <- c(fixed, sprintf('{"id":"F%d","duration":%s,"T":%s,"cost":%s,"utility":%s,"event_cost":%s,"utility_decrement":%s,"rc":%s,"rq":%s,"ly":%s,"cost_total":%s,"qaly_total":%s,"disc_cost":%s,"disc_qaly":%s}',
    i, arr(d), num(T), arr(cost), arr(util), arr(ecost), arr(udec), num(rc), num(rq),
    num(sum(stay)), num(sum(cost * stay) + sum(ecost[fired])), num(sum(util * stay) - sum(udec[fired])), num(dcost), num(dqaly)))
}

# ---- inverse CDFs ----
u <- c(1e-6, 0.001, 0.02, 0.1, 0.3, 0.5, 0.7, 0.9, 0.98, 0.999, 1 - 1e-6)
q <- character(0)
for (i in 1:8) {
  rate <- signif(exp(runif(1, log(0.01), log(3))), 5); q <- c(q, sprintf('{"dist":"exponential","par":{"rate":%s},"q":%s}', num(rate), arr(qexp(u, rate))))
  sh <- signif(runif(1, 0.4, 3), 5); sc <- signif(runif(1, 0.5, 30), 5); q <- c(q, sprintf('{"dist":"weibull","par":{"shape":%s,"scale":%s},"q":%s}', num(sh), num(sc), arr(qweibull(u, sh, sc))))
  mu <- signif(runif(1, -1, 3), 5); sg <- signif(runif(1, 0.2, 1.5), 5); q <- c(q, sprintf('{"dist":"lognormal","par":{"mu":%s,"sigma":%s},"q":%s}', num(mu), num(sg), arr(qlnorm(u, mu, sg))))
  al <- signif(runif(1, 0.5, 30), 5); be <- signif(runif(1, 0.6, 4), 5); q <- c(q, sprintf('{"dist":"loglogistic","par":{"alpha":%s,"beta":%s},"q":%s}', num(al), num(be), arr(al * exp(qlogis(u) / be))))
  a <- signif(runif(1, 0.01, 0.15), 5); b <- signif(runif(1, 0.005, 0.1), 5)       # hazard b exp(a t): S = exp(-(b/a)(exp(a t) - 1))
  q <- c(q, sprintf('{"dist":"gompertz","par":{"a":%s,"b":%s},"q":%s}', num(a), num(b), arr(log1p(-(a / b) * log1p(-u)) / a)))
  lo <- signif(runif(1, 0, 5), 5); hi <- lo + signif(runif(1, 0.5, 20), 5); q <- c(q, sprintf('{"dist":"uniform","par":{"min":%s,"max":%s},"q":%s}', num(lo), num(hi), arr(qunif(u, lo, hi))))
}
gam <- character(0)                                # gamma is sampled by rejection: probabilities at fixed points for a binned comparison
for (i in 1:6) { sh <- c(0.3, 0.8, 1, 2.5, 7, 40)[i]; sc <- signif(runif(1, 0.5, 5), 4); cuts <- qgamma(c(0.05, 0.25, 0.5, 0.75, 0.95), sh, scale = sc)
  gam <- c(gam, sprintf('{"shape":%s,"scale":%s,"cuts":%s,"p":%s,"mean":%s,"sd":%s}', num(sh), num(sc), arr(cuts), arr(pgamma(cuts, sh, scale = sc)), num(sh * sc), num(sqrt(sh) * sc))) }

# ---- per-cycle probabilities -> exponential clock rates (competing exits), as the page converts a cohort model ----
# rate_j = -log(1 - P) / L * p_j / P with P = sum(p). Check in R: the chain with these rates leaves the state within one
# cycle with probability P (1 - exp(-sum(rate) L)) and the exits split as p_j / P.
conv <- character(0)
for (i in 1:30) {
  m <- 1 + i %% 4; P <- runif(1, 0.01, 0.95); p <- signif(P * prop.table(runif(m)), 6); P <- sum(p); L <- c(1, 0.25, 1 / 12, 2)[1 + i %% 4]
  rate <- -log1p(-P) / L * p / P
  stopifnot(abs((1 - exp(-sum(rate) * L)) - P) < 1e-14, max(abs(rate / sum(rate) - p / P)) < 1e-14)
  conv <- c(conv, sprintf('{"p":%s,"cycle_length":%s,"rate":%s}', arr(p), num(L), arr(rate)))
}

cat('{"reference":"exact expectations in R (expm ', as.character(packageVersion("expm")), '): continuous-time Markov chain integrals, closed forms for fixed paths, R quantile functions","r_version":"', R.version.string, '",\n"u":', arr(u),
    ',\n"ctmc":[\n', paste(ctmc, collapse = ",\n"), '\n],\n"fixed":[\n', paste(fixed, collapse = ",\n"), '\n],\n"quantiles":[\n', paste(q, collapse = ",\n"), '\n],\n"gamma":[\n', paste(gam, collapse = ",\n"),
    '\n],\n"conversion":[\n', paste(conv, collapse = ",\n"), '\n]}\n', sep = "")
