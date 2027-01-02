# Independent deterministic base-R sensitivity reference; jsonlite only for JSON.
# Run from the repository root:
# Rscript --vanilla hub/shared/tests/unit/hta-pooled-sensitivity-r-validation.R > hub/shared/tests/unit/hta-pooled-sensitivity-r-validation.json
# Only stdout is written; diagnostics go to stderr. No source script is executed.
# The four model functions below are copied from the permitted R reference.
# Disclosure: all specs/ranges are synthetic test fixtures, not research data.
# Static: model equations, fixture settings/ranges, grids and coverage contracts.
# Dynamic: calibrated fixture costs, all outcomes, roots, ranks and decisions.
suppressPackageStartupMessages(library(jsonlite))

apply_effect <- function(m, p0, r) switch(m, HR = 1 - (1 - p0)^r, RR = min(1, p0 * r), OR = p0 * r / (1 - p0 + p0 * r))
w_of <- function(counting, N) { t <- 0:N; switch(counting, "life-table" = ifelse(t == 0 | t == N, 0.5, 1), beginning = as.numeric(t < N), end = as.numeric(t >= 1)) }
arm <- function(pe, dBg, dProg, cW, cP, uW, uP, N, counting, rc, rq) {
  if (!is.finite(pe) || pe < 0 || pe + dBg > 1) stop("invalid transition: progression + background death outside [0, 1]")
  P <- matrix(c(1 - pe - dBg, pe, dBg, 0, 1 - dProg, dProg, 0, 0, 1), 3, 3, byrow = TRUE)
  x <- c(1, 0, 0); X <- matrix(0, N + 1, 3)
  for (t in 0:N) { X[t + 1, ] <- x; x <- as.vector(x %*% P) }
  w <- w_of(counting, N); tt <- 0:N
  cost <- sum(w * (1 + rc)^-tt * (X[, 1] * cW + X[, 2] * cP)); qaly <- sum(w * (1 + rq)^-tt * (X[, 1] * uW + X[, 2] * uP))
  list(cost = cost, qaly = qaly, year1 = X[1, 1] * cW + X[1, 2] * cP, trace = X)
}
model <- function(s, d = list()) {
  g <- function(k, def) if (!is.null(d[[k]])) d[[k]] else def
  r <- exp(g("logEffect", s$effect$logEst)); p0 <- g("pEvent", s$baseline$pEvent)
  dBg <- g("dBg", s$baseline$dBg); dP <- g("dProg", s$baseline$dProg); cWell <- g("cWell", s$costs$well); cP <- g("cProg", s$costs$prog)
  uW <- g("uWell", s$utilities$well); uP <- g("uProg", s$utilities$prog)
  p1 <- apply_effect(s$effect$measure, p0, r); st <- s$settings
  if (length(d)) p1 <- min(p1, 1 - dBg)
  a <- arm(p1, dBg, dP, cWell + g("drugInt", s$costs$drugInt), cP, uW, uP, st$horizon, st$counting, st$discountCosts, st$discountQalys)
  b <- arm(p0, dBg, dP, cWell + g("drugComp", s$costs$drugComp), cP, uW, uP, st$horizon, st$counting, st$discountCosts, st$discountQalys)
  list(costInt = a$cost, qalyInt = a$qaly, costComp = b$cost, qalyComp = b$qaly, dC = a$cost - b$cost, dQ = a$qaly - b$qaly, pInt = p1, year1Int = a$year1, year1Comp = b$year1, traceInt = a$trace)
}

keys <- c("ratio", "pEvent", "dBg", "dProg", "drugInt", "drugComp", "cWell", "cProg", "uWell", "uProg")
grid <- function(lo, hi, n) {
  stopifnot(is.finite(lo), is.finite(hi), lo < hi, n >= 2, n == as.integer(n))
  x <- c(seq(lo, hi, length.out = n)); x[n] <- hi; x
}
range_of <- function(key, lo, hi) { stopifnot(key %in% keys); list(key = key, lo = lo, hi = hi) }
draw_of <- function(values) {
  stopifnot(all(names(values) %in% keys), !anyDuplicated(names(values)))
  if ("ratio" %in% names(values)) {
    stopifnot(values$ratio > 0)
    values$logEffect <- log(values$ratio); values$ratio <- NULL
  }
  values
}
nmb <- function(s, w, values = list()) {
  d <- draw_of(values)
  g <- function(k, default) if (is.null(d[[k]])) default else d[[k]]
  pe <- g("pEvent", s$baseline$pEvent); bg <- g("dBg", s$baseline$dBg)
  pn <- apply_effect(s$effect$measure, pe, exp(g("logEffect", s$effect$logEst)))
  # Every base, grid, scan and root evaluation is uncapped: pe_new + dBg <= 1.
  # No additional cap is applied; the model's draw-list cap never changes a cell.
  stopifnot(pe >= 0, bg >= 0, pe + bg <= 1, pn >= 0, pn + bg <= 1)
  z <- model(s, d)
  ni <- w * z$qalyInt - z$costInt; nc <- w * z$qalyComp - z$costComp
  stopifnot(all(is.finite(c(ni, nc))))
  c(nmbInt = ni, nmbComp = nc, delta = ni - nc)
}
thresholds <- function(f, lo, hi) {
  xs <- grid(lo, hi, 401); ys <- vapply(xs, f, numeric(1)); roots <- numeric()
  for (i in seq_along(xs)) {
    if (ys[i] == 0) roots <- c(roots, xs[i])
    if (i > 1 && ys[i - 1] != 0 && ys[i] != 0 && sign(ys[i - 1]) != sign(ys[i])) {
      roots <- c(roots, uniroot(f, c(xs[i - 1], xs[i]), tol = 1e-14 * (hi - lo), maxiter = 1000)$root)
    }
  }
  roots
}
one_way <- function(s, w, ranges, n) {
  params <- lapply(ranges, function(r) {
    f <- function(x) nmb(s, w, setNames(list(x), r$key))
    xs <- grid(r$lo, r$hi, n); z <- vapply(xs, f, numeric(3)); delta <- z["delta", ]
    roots <- thresholds(function(x) unname(f(x)["delta"]), r$lo, r$hi)
    list(key = r$key, values = I(xs), nmbInt = I(unname(z["nmbInt", ])),
         nmbComp = I(unname(z["nmbComp", ])), delta = I(unname(delta)),
         deltaLo = unname(delta[1]), deltaHi = unname(delta[n]),
         swing = unname(abs(delta[n] - delta[1])), thresholds = I(roots))
  })
  swings <- vapply(params, `[[`, numeric(1), "swing")
  stopifnot(!anyDuplicated(swings))
  ord <- order(-swings, seq_along(swings)) # explicit stable input-order tie break
  list(baseDelta = unname(nmb(s, w)["delta"]), params = params,
       tornado = I(vapply(params[ord], `[[`, character(1), "key")))
}
two_way <- function(s, w, a, b, n, m) {
  stopifnot(a$key != b$key)
  ax <- grid(a$lo, a$hi, n); bx <- grid(b$lo, b$hi, m)
  z <- matrix(NA_real_, n, m)
  for (i in seq_len(n)) for (j in seq_len(m)) {
    z[i, j] <- nmb(s, w, setNames(list(ax[i], bx[j]), c(a$key, b$key)))["delta"]
  }
  decisions <- ifelse(z > 0, "adopt", ifelse(z < 0, "comparator", "tie"))
  list(a = a, b = b, n = n, m = m,
       expected = list(delta = lapply(seq_len(n), function(i) I(unname(z[i, ]))),
                       decision = lapply(seq_len(n), function(i) I(unname(decisions[i, ]))),
                       shareAdopt = mean(z > 0)))
}
base <- list(effect = list(measure = "HR", logEst = log(0.65)),
             baseline = list(pEvent = 0.18, dBg = 0.015, dProg = 0.22),
             costs = list(drugInt = 1800, drugComp = 350, well = 750, prog = 6500),
             utilities = list(well = 0.88, prog = 0.48),
             settings = list(horizon = 20, counting = "life-table", discountCosts = 0.035, discountQalys = 0.025))
spec <- function(measure = "HR", counting = "life-table", horizon = 20) {
  s <- base; s$effect$measure <- measure; s$settings$counting <- counting
  s$settings$horizon <- horizon; s
}
all_ranges <- list(range_of("ratio", 0.3, 1.4), range_of("pEvent", 0.025, 0.48),
                   range_of("dBg", 0.002, 0.11), range_of("dProg", 0.06, 0.65),
                   range_of("drugInt", 0, 12000), range_of("drugComp", 20, 2700),
                   range_of("cWell", 100, 4100), range_of("cProg", 200, 24000),
                   range_of("uWell", 0.52, 0.99), range_of("uProg", 0.05, 0.83))
# Derive a fixture's drug cost giving indifference at a selected input value.
# This calibrates inputs only; expected outcomes are always evaluated afresh.
calibrate <- function(s, w, key, value) {
  d <- setNames(list(value), key)
  s$costs$drugInt <- 0; f0 <- nmb(s, w, d)["delta"]
  s$costs$drugInt <- 1; f1 <- nmb(s, w, d)["delta"]
  s$costs$drugInt <- unname(f0 / (f0 - f1))
  stopifnot(is.finite(s$costs$drugInt), s$costs$drugInt >= 0); s
}
cases <- list()
add_case <- function(name, s, w, n, ranges, tw = list()) {
  cases[[length(cases) + 1L]] <<- list(name = name, spec = s, wtp = w, n = n,
    ranges = ranges, expected = one_way(s, w, ranges, n),
    twsa = lapply(tw, function(t) two_way(s, w, t$a, t$b, t$n, t$m)))
}
tw <- function(a, b, n, m) list(a = a, b = b, n = n, m = m)
add_case("HR_all_inputs", spec(), 30000, 21, all_ranges,
         list(tw(all_ranges[[1]], all_ranges[[5]], 3, 5),
              tw(all_ranges[[2]], all_ranges[[9]], 9, 9)))
add_case("RR_all_inputs", spec("RR", "end", 5), 20000, 11, all_ranges,
         list(tw(all_ranges[[8]], all_ranges[[4]], 5, 3),
              tw(all_ranges[[6]], all_ranges[[7]], 25, 4),
              tw(all_ranges[[3]], all_ranges[[2]], 3, 5)))
add_case("OR_beginning", spec("OR", "beginning", 20), 100000, 7, all_ranges[c(1, 5, 10)])
add_case("zero_wtp", spec("OR", "end", 5), 0, 3, all_ranges[c(1, 5, 8)])
add_case("one_year_life_table", spec("RR", "life-table", 1), 30000, 11, all_ranges[c(1, 5, 10)])
add_case("one_year_end", spec("OR", "end", 1), 20000, 7, all_ranges[c(1, 2, 5)])
s <- spec("HR", "beginning", 1); s$costs$drugComp <- 500
add_case("exact_scan_root_and_two_way_ties", s, 0, 3,
         list(range_of("drugInt", 100, 900)),
         list(tw(range_of("ratio", 0.4, 1.2), range_of("drugInt", 100, 900), 3, 5)))
for (target in list(list("ratio", 0.72, 0.35, 1.25), list("pEvent", 0.14, 0.02, 0.32),
                    list("cProg", 9000, 1000, 17000), list("uProg", 0.45, 0.1, 0.8))) {
  s <- calibrate(spec(), 30000, target[[1]], target[[2]])
  add_case(paste0("interior_threshold_", target[[1]]), s, 30000, 7,
           list(range_of(target[[1]], target[[3]], target[[4]])))
}
# Same spec/range at two WTPs exposes WTP-dependent threshold movement.
for (w in c(20000, 100000)) {
  add_case(sprintf("drug_threshold_wtp_%.0f", w), spec("OR", "beginning", 20), w, 11,
           list(range_of("drugInt", 0, 30000)))
}
s <- spec("RR", "life-table", 5); s$costs$drugInt <- 100000
add_case("no_threshold", s, 0, 3,
         list(range_of("ratio", 0.6, 0.9), range_of("drugInt", 80000, 120000)))

# A bounded search found this non-monotone HR/life-table/5-year fixture.
# Break-even drug cost peaks inside the interval: choose a cost between that
# peak and both endpoints, then independently scan delta for its two roots.
s <- spec("HR", "life-table", 5); s$baseline$dProg <- 0.02
xs <- grid(0.001, 0.95, 101)
break_even <- vapply(xs, function(x) calibrate(s, 30000, "pEvent", x)$costs$drugInt, numeric(1))
edge <- max(break_even[c(1, length(xs))]); peak <- max(break_even)
stopifnot(peak > edge)
s$costs$drugInt <- (edge + peak) / 2
add_case("two_pEvent_thresholds", s, 30000, 21, list(range_of("pEvent", 0.001, 0.95)))
found_two <- length(cases[[length(cases)]]$expected$params[[1]]$thresholds) == 2
stopifnot(found_two)

# Fail closed on coverage, dimensions, numerical roots and serialization.
has_roots <- vapply(cases, function(cs) any(vapply(cs$expected$params, function(p) length(p$thresholds) > 0, logical(1))), logical(1))
stopifnot(length(cases) >= 12, sum(has_roots) >= 6,
          all(c("HR", "RR", "OR") %in% vapply(cases, function(x) x$spec$effect$measure, character(1))),
          all(c("life-table", "beginning", "end") %in% vapply(cases, function(x) x$spec$settings$counting, character(1))),
          all(c(1, 5, 20) %in% vapply(cases, function(x) x$spec$settings$horizon, numeric(1))),
          all(c(0, 20000, 30000, 100000) %in% vapply(cases, `[[`, numeric(1), "wtp")),
          all(c(3, 7, 11, 21) %in% vapply(cases, `[[`, numeric(1), "n")),
          sum(vapply(cases, function(x) setequal(keys, vapply(x$ranges, `[[`, character(1), "key")), logical(1))) >= 2)
for (cs in cases) {
  for (k in seq_along(cs$ranges)) {
    r <- cs$ranges[[k]]; p <- cs$expected$params[[k]]
    stopifnot(length(p$values) == cs$n, p$values[1] == r$lo, p$values[cs$n] == r$hi,
              length(p$nmbInt) == cs$n, length(p$nmbComp) == cs$n, length(p$delta) == cs$n,
              all(p$delta == p$nmbInt - p$nmbComp))
    for (root in p$thresholds) {
      z <- nmb(cs$spec, cs$wtp, setNames(list(root), r$key))
      stopifnot(root >= r$lo, root <= r$hi, abs(z["delta"]) < 1e-7)
    }
  }
}
threshold_keys <- unique(unlist(lapply(cases, function(cs) vapply(Filter(function(p) length(p$thresholds) > 0, cs$expected$params), `[[`, character(1), "key"))))
stopifnot(all(c("ratio", "pEvent", "drugInt", "cProg", "uProg") %in% threshold_keys),
          !has_roots[which(vapply(cases, `[[`, character(1), "name") == "no_threshold")])
wtp_cases <- Filter(function(cs) grepl("^drug_threshold_wtp_", cs$name), cases)
stopifnot(identical(wtp_cases[[1]]$spec, wtp_cases[[2]]$spec),
          length(wtp_cases[[1]]$expected$params[[1]]$thresholds) == 1,
          length(wtp_cases[[2]]$expected$params[[1]]$thresholds) == 1,
          wtp_cases[[1]]$expected$params[[1]]$thresholds < wtp_cases[[2]]$expected$params[[1]]$thresholds)
result <- list(R = R.version.string, cases = cases)
json <- toJSON(result, digits = NA, auto_unbox = TRUE, pretty = TRUE)
stopifnot(validate(json))
decoded <- fromJSON(json, simplifyVector = FALSE)
stopifnot(length(decoded$cases) == length(cases))
for (cs in decoded$cases) {
  stopifnot(is.list(cs$twsa), is.list(cs$expected$tornado))
  for (p in cs$expected$params) stopifnot(is.list(p$thresholds), length(p$delta) == cs$n)
  for (t in cs$twsa) {
    stopifnot(length(t$expected$delta) == t$n, length(t$expected$decision) == t$n)
    for (i in seq_len(t$n)) {
      z <- unlist(t$expected$delta[[i]]); d <- unlist(t$expected$decision[[i]])
      stopifnot(length(z) == t$m, length(d) == t$m,
                all(d == ifelse(z > 0, "adopt", ifelse(z < 0, "comparator", "tie"))))
    }
    stopifnot(abs(t$expected$shareAdopt - mean(unlist(t$expected$delta) > 0)) < 1e-14)
  }
}
cat(json, "\n", sep = "")
message(sprintf("PASS: valid JSON; %d cases; %d cases with thresholds; two-threshold case: %s; no capped cells; unique tornado swings; grid, root and serialization checks passed.",
                length(cases), sum(has_roots), found_two))
