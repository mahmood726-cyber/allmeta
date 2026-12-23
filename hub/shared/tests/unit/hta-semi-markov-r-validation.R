# Independent R reference for HTA semiMarkov.js (semi-Markov cohort model with tunnel states).
# A cohort that has spent t cycles in a state leaves it during the next cycle with the exact probabilities
#   to j = integral_a^b h_j(u) exp(-sum_k [H_k(u) - H_k(a)]) du,  a = t L, b = (t + 1) L   (stats::integrate)
# from the sojourn-time distributions (constant, Weibull, gamma, log-normal: pweibull, pgamma, plnorm).
# New arrivals start at time-in-state 0 at the cycle boundary; costs and utilities are per cycle on the
# start-of-cycle occupancy, discounted by cycle number: the page's cohort conventions, mirrored here.
num <- function(x) ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null")
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(M) paste0("[", paste(apply(M, 1, arr), collapse = ","), "]")
H <- function(sp, u) switch(sp$type, constant = sp$rate * u, weibull = (u / sp$scale)^sp$shape,
  gamma = -pgamma(u, sp$shape, scale = sp$scale, lower.tail = FALSE, log.p = TRUE), lognormal = -plnorm(u, sp$meanlog, sp$sdlog, lower.tail = FALSE, log.p = TRUE))
h <- function(sp, u) switch(sp$type, constant = rep(sp$rate, length(u)), weibull = (sp$shape / sp$scale) * (u / sp$scale)^(sp$shape - 1),
  gamma = exp(dgamma(u, sp$shape, scale = sp$scale, log = TRUE) - pgamma(u, sp$shape, scale = sp$scale, lower.tail = FALSE, log.p = TRUE)),
  lognormal = exp(dlnorm(u, sp$meanlog, sp$sdlog, log = TRUE) - plnorm(u, sp$meanlog, sp$sdlog, lower.tail = FALSE, log.p = TRUE)))
defect <- 0
cyc <- function(ex, t, L) { a <- t * L; b <- a + L
  tot <- 1 - exp(-sum(sapply(ex, function(e) H(e$spec, b) - H(e$spec, a))))
  p <- sapply(seq_along(ex), function(j) integrate(function(u) h(ex[[j]]$spec, u) * exp(-Reduce(`+`, lapply(ex, function(e) H(e$spec, u) - H(e$spec, a)))), a, b, rel.tol = 1e-13, abs.tol = 0, subdivisions = 5000L, stop.on.error = FALSE)$value)
  defect <<- max(defect, abs(sum(p) - tot)); list(total = tot, p = p) }
run <- function(cfg) { ns <- length(cfg$states); Tn <- cfg$horizon; L <- cfg$L; maxT <- min(Tn, 100)
  exits <- lapply(1:ns, function(s) Filter(function(e) e$from == s, cfg$trans))
  soj <- sapply(exits, function(ex) any(sapply(ex, function(e) e$spec$type != "constant")))
  pop <- lapply(1:ns, function(s) { v <- rep(0, if (soj[s]) maxT + 1 else 1); v[1] <- cfg$init[s]; v })
  cache <- list(); trace <- matrix(0, Tn + 1, ns); trace[1, ] <- cfg$init; prev <- cfg$init; tc <- 0; tq <- 0
  for (c in 0:(Tn - 1)) { agg <- sapply(pop, sum); eff <- if (cfg$hcc) 0.5 * (agg + prev) else agg
    tc <- tc + sum(eff * cfg$cost) / (1 + cfg$rc)^c; tq <- tq + sum(eff * cfg$util) / (1 + cfg$ro)^c
    new <- lapply(pop, function(v) v * 0)
    for (s in 1:ns) for (t in seq_along(pop[[s]]) - 1) { p <- pop[[s]][t + 1]; if (p < 1e-15) next
      nt <- if (soj[s]) min(t + 1, maxT) else 0
      if (length(exits[[s]]) == 0) { new[[s]][nt + 1] <- new[[s]][nt + 1] + p; next }
      key <- paste(s, t); if (is.null(cache[[key]])) cache[[key]] <- cyc(exits[[s]], if (soj[s]) t else 0, L); cp <- cache[[key]]
      new[[s]][nt + 1] <- new[[s]][nt + 1] + p * (1 - cp$total)
      for (j in seq_along(exits[[s]])) { to <- exits[[s]][[j]]$to; new[[to]][1] <- new[[to]][1] + p * cp$p[j] } }
    pop <- new; trace[c + 2, ] <- sapply(pop, sum); prev <- agg }
  list(trace = trace, tc = tc, tq = tq) }
W <- function(k, l) list(type = "weibull", shape = k, scale = l); C <- function(r) list(type = "constant", rate = r)
G <- function(a, b) list(type = "gamma", shape = a, scale = b); LN <- function(m, s) list(type = "lognormal", meanlog = m, sdlog = s)
tr <- function(from, to, spec) list(from = from, to = to, spec = spec)
nets <- list(
  list(st = c("A", "D"), tr = list(tr(1, 2, W(1.6, 8)))),
  list(st = c("A", "D"), tr = list(tr(1, 2, W(0.6, 12)))),
  list(st = c("A", "D"), tr = list(tr(1, 2, G(2.5, 3)))),
  list(st = c("A", "D"), tr = list(tr(1, 2, LN(2, 0.8)))),
  list(st = c("H", "S", "D"), tr = list(tr(1, 2, W(1.4, 6)), tr(1, 3, C(0.03)), tr(2, 3, W(2.2, 4)))),
  list(st = c("H", "S", "D"), tr = list(tr(1, 2, C(0.15)), tr(1, 3, C(0.02)), tr(2, 3, G(1.5, 2.5)), tr(2, 1, C(0.1)))),
  list(st = c("H", "S", "D"), tr = list(tr(1, 2, W(0.7, 9)), tr(1, 3, LN(3, 1)), tr(2, 3, W(0.8, 5)), tr(2, 1, G(0.6, 20)))),
  list(st = c("H", "S", "R", "D"), tr = list(tr(1, 2, LN(1.5, 0.6)), tr(1, 4, C(0.01)), tr(2, 3, W(1.8, 3)), tr(2, 4, W(1.2, 10)), tr(3, 2, G(3, 2)), tr(3, 4, C(0.02)))),
  list(st = c("H", "S", "D"), tr = list(tr(1, 2, C(0.2)), tr(1, 3, C(0.05)), tr(2, 3, C(0.3)))),
  list(st = c("H", "S", "D"), tr = list(tr(1, 2, W(3, 15)), tr(1, 3, W(1.1, 40)), tr(2, 3, LN(1, 1.2)))))
out <- character(0); id <- 0
for (ni in seq_along(nets)) for (v in 1:3) { id <- id + 1; net <- nets[[ni]]; ns <- length(net$st)
  L <- c(1, 0.25, 1 / 12)[v]; horizon <- c(30, 60, 120)[v]; hcc <- (id %% 2 == 0)
  init <- rep(0, ns); init[1] <- if (ni %% 2 == 0) 0.8 else 1; if (ni %% 2 == 0) init[min(2, ns - 1)] <- init[min(2, ns - 1)] + 0.2
  if (ns == 2 && ni %% 2 == 0) init <- c(1, 0)
  cost <- c(1000, 5000, 2500, 0)[c(1:(ns - 1), 4)]; util <- c(0.9, 0.6, 0.75, 0)[c(1:(ns - 1), 4)]
  cfg <- list(states = net$st, trans = net$tr, init = init, horizon = horizon, L = L, hcc = hcc, rc = c(0.035, 0, 0.003)[v], ro = c(0.035, 0.015, 0.003)[v], cost = cost, util = util)
  r <- run(cfg); keep <- unique(c(1, 2, 3, 6, round(horizon / 2), horizon + 1))
  trj <- paste(sapply(net$tr, function(e) sprintf('{"from":"%s","to":"%s","spec":{%s}}', net$st[e$from], net$st[e$to],
    paste(sprintf('"%s":%s', names(e$spec), sapply(e$spec, function(x) if (is.character(x)) sprintf('"%s"', x) else num(x))), collapse = ","))), collapse = ",")
  out <- c(out, sprintf('{"id":"S%d","states":[%s],"transitions":[%s],"initial":%s,"timeHorizon":%d,"cycleLength":%s,"hcc":%s,"rc":%s,"ro":%s,"cost":%s,"util":%s,"rows":%s,"trace":%s,"totalCosts":%s,"totalQALYs":%s}',
    id, paste(sprintf('"%s"', net$st), collapse = ","), trj, arr(init), horizon, num(L), tolower(hcc), num(cfg$rc), num(cfg$ro), arr(cost), arr(util), arr(keep - 1), mat(r$trace[keep, , drop = FALSE]), num(r$tc), num(r$tq)))
}
writeLines(paste0('{"source":"base R 4.5.1 (webR): tunnel-state cohort with exact per-cycle probabilities by stats::integrate; largest |sum of exit probabilities - (1 - S(b)/S(a))| = ', num(defect), '","cases":[', paste(out, collapse = ",\n"), "]}"), "hta-semi-markov-r-validation.json")
cat("done", length(out), "defect", defect, "\n")
