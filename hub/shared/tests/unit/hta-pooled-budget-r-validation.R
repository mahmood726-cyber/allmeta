# Independent deterministic reference from the supplied Markov/BIA specification.
# Run from the repository root (base R + jsonlite only):
# Rscript --vanilla hub/shared/tests/unit/hta-pooled-budget-r-validation.R > hub/shared/tests/unit/hta-pooled-budget-r-validation.json
# Synthetic test inputs below are fixtures, not empirical research findings.
# Annual costs are undiscounted currency per initial cohort member per year.
# Calendar costs follow each starting cohort through its own model years.
# patientsOnNew counts cumulative starts, not survivors; patientYears sums those counts.
# Eligible is a whole number; only allocation to the new arm is rounded half up.
suppressPackageStartupMessages(library(jsonlite))

check <- function(ok, message) {
  if (!isTRUE(ok)) stop(message, call. = FALSE)
}
near <- function(actual, expected, message) {
  check(length(actual) == length(expected) && all(is.finite(actual)) &&
    all(is.finite(expected)) && all(abs(actual - expected) <= 1e-6), message)
}
scalar <- function(x) is.numeric(x) && length(x) == 1L && is.finite(x)
rhalf <- function(x) {
  check(is.numeric(x) && all(is.finite(x)) && all(x >= 0), "invalid rounding input")
  floor(x + 0.5)
}
apply_effect <- function(measure, p, ratio) {
  check(measure %in% c("HR", "RR", "OR"), "invalid effect measure")
  check(scalar(ratio) && ratio > 0, "invalid effect ratio")
  switch(measure, HR = 1 - (1 - p)^ratio, RR = min(1, p * ratio),
    OR = p * ratio / (1 - p + p * ratio))
}

annual_cost <- function(p, dBg, dProg, cWell, cProg, N, counting) {
  check(all(is.finite(c(p, dBg, dProg))) && all(c(p, dBg, dProg) >= 0) &&
    p + dBg <= 1 && dProg <= 1, "invalid transition probabilities")
  check(scalar(N) && N >= 1 && N == floor(N), "invalid model horizon")
  check(counting %in% c("beginning", "end", "life-table"), "invalid counting method")
  check(all(is.finite(c(cWell, cProg))) && all(c(cWell, cProg) >= 0), "invalid costs")
  P <- matrix(c(1 - p - dBg, p, dBg, 0, 1 - dProg, dProg, 0, 0, 1),
    nrow = 3, byrow = TRUE)
  X <- matrix(0, nrow = N + 1, ncol = 3)
  X[1, ] <- c(1, 0, 0)
  for (y in seq_len(N)) X[y + 1, ] <- as.vector(X[y, ] %*% P)
  near(rowSums(X), rep(1, N + 1), "cohort mass conservation failed")
  check(all(X >= 0), "negative state occupancy")
  start <- X[seq_len(N), , drop = FALSE]
  end <- X[seq_len(N) + 1, , drop = FALSE]
  counts <- switch(counting, beginning = start, end = end, "life-table" = (start + end) / 2)
  yearly <- as.vector(counts %*% c(cWell, cProg, 0))
  # Independent whole-trace weighting checks the sum of cycle-specific costs.
  t <- 0:N
  weights <- switch(counting, beginning = as.numeric(t < N),
    end = as.numeric(t > 0), "life-table" = ifelse(t == 0 | t == N, 0.5, 1))
  total <- sum(weights * (X[, 1] * cWell + X[, 2] * cProg))
  near(sum(yearly), total, "annual costs do not sum to undiscounted arm cost")
  yearly
}

reference <- function(spec, budget) {
  N <- spec$settings$horizon
  H <- budget$years
  check(scalar(H) && H >= 1 && H == floor(H) && H <= min(N, 10), "invalid budget horizon")
  check(scalar(budget$eligible) && budget$eligible >= 0 &&
    budget$eligible == floor(budget$eligible), "invalid eligible population")
  check(length(budget$mode) == 1L && budget$mode %in% c("new", "one"), "invalid budget mode")
  check(is.numeric(budget$uptake) && length(budget$uptake) == H &&
    all(is.finite(budget$uptake)) && all(budget$uptake >= 0 & budget$uptake <= 1), "invalid uptake")
  dr <- if (is.null(budget$discountRate)) 0 else budget$discountRate
  check(scalar(dr) && dr >= 0, "invalid budget discount rate")
  b <- spec$baseline
  c <- spec$costs
  p1 <- apply_effect(spec$effect$measure, b$pEvent, exp(spec$effect$logEst))
  costs <- function(p, drug) annual_cost(p, b$dBg, b$dProg, c$well + drug,
    c$prog, N, spec$settings$counting)
  yi <- costs(p1, c$drugInt)
  yc <- costs(b$pEvent, c$drugComp)
  starters <- if (budget$mode == "new") rep(budget$eligible, H) else c(budget$eligible, rep(0, H - 1))
  patients <- rhalf(starters * budget$uptake)
  without <- with <- incremental_check <- numeric(H)
  for (y in seq_len(H)) {
    cohorts <- seq_len(y)
    k <- y - cohorts + 1L
    without[y] <- sum(starters[cohorts] * yc[k])
    with[y] <- sum(patients[cohorts] * yi[k] + (starters[cohorts] - patients[cohorts]) * yc[k])
    incremental_check[y] <- sum(patients[cohorts] * (yi[k] - yc[k]))
  }
  incremental <- with - without
  discounted <- incremental / (1 + dr)^(seq_len(H) - 1)
  on_new <- cumsum(patients)
  year1_at100 <- budget$eligible * (yi[1] - yc[1])
  near(incremental, incremental_check, "cohort budget reconciliation failed")
  near(discounted[1], incremental[1], "year 1 must not be discounted")
  if (budget$uptake[1] == 1) near(incremental[1], year1_at100, "full uptake year1 mismatch")
  # I() preserves JSON arrays even for a one-year budget.
  list(yearlyCostInt = I(yi), yearlyCostComp = I(yc),
    patientsStarted = I(patients), patientsOnNew = I(on_new),
    worldWithout = I(without), worldWith = I(with),
    incremental = I(incremental), discounted = I(discounted),
    total = sum(incremental), totalDiscounted = sum(discounted),
    year1 = incremental[1], year1At100 = year1_at100,
    peakYear = which.max(discounted), patientYears = sum(on_new))
}

base <- list(effect = list(measure = "HR", logEst = log(0.7), se = 0.1),
  baseline = list(pEvent = 0.15, dBg = 0.02, dProg = 0.2),
  costs = list(drugInt = 6000, drugComp = 500, well = 800, prog = 4000),
  utilities = list(well = 0.85, prog = 0.6),
  settings = list(horizon = 20, counting = "life-table", discountCosts = 0.035, discountQalys = 0.035))
vary <- function(...) {
  s <- base
  changes <- list(...)
  for (key in names(changes)) {
    path <- strsplit(key, ".", fixed = TRUE)[[1]]
    s[[path[1]]][[path[2]]] <- changes[[key]]
  }
  s
}
make_case <- function(spec, eligible, uptake, dr = 0, mode = "new") {
  budget <- list(eligible = eligible, mode = mode, uptake = I(uptake),
    years = length(uptake), discountRate = dr)
  list(spec = spec, budget = budget, expected = reference(spec, budget))
}

cases <- list()
add <- function(cs) {
  cases[[length(cases) + 1L]] <<- cs
  cs$expected
}
methods <- c("beginning", "end", "life-table")
measures <- c("HR", "RR", "OR")
for (counting in methods) for (measure in measures) for (N in c(5, 10, 20)) {
  s <- vary(settings.counting = counting, effect.measure = measure, settings.horizon = N)
  H <- if (N == 5) 5 else 10
  uptake <- if (N == 10) rep(1, H) else seq(0.1, 0.9, length.out = H)
  dr <- if (measure == "RR") 0 else 0.035
  for (mode in c("new", "one")) invisible(add(make_case(s, 1000, uptake, dr, mode)))
}
# Zero uptake leaves comparator spending intact, but all treatment counts and impacts are zero.
for (mode in c("new", "one")) {
  e <- add(make_case(base, 1000, rep(0, 3), 0.035, mode))
  check(all(e$patientsStarted == 0) && all(e$patientsOnNew == 0) &&
    all(e$incremental == 0) && all(e$discounted == 0) && e$total == 0 &&
    e$totalDiscounted == 0 && e$year1 == 0 && e$patientYears == 0 && e$peakYear == 1,
    "exact zero uptake/tie failed")
  near(e$worldWith, e$worldWithout, "zero uptake world costs differ")
}
# No events or deaths: each model year costs 20 on new treatment and 10 on comparator.
tiny <- vary(settings.horizon = 3, baseline.pEvent = 0, baseline.dBg = 0,
  baseline.dProg = 0, costs.well = 0, costs.drugInt = 20, costs.drugComp = 10)
hand <- add(make_case(tiny, 25, c(0.1, 0.5, 1), 0.035))
# Starts: 3,13,25. Year 3 follows cohorts at model years 3,2,1:
# without = 25*10 + 25*10 + 25*10 = 750;
# with = (3*20+22*10) + (13*20+12*10) + 25*20 = 1160.
near(hand$yearlyCostInt, rep(20, 3), "hand-derived new costs failed")
near(hand$yearlyCostComp, rep(10, 3), "hand-derived comparator costs failed")
near(hand$patientsStarted, c(3, 13, 25), "hand-derived starts failed")
near(hand$patientsOnNew, c(3, 16, 41), "hand-derived cumulative starts failed")
near(hand$worldWithout, c(250, 500, 750), "hand-derived comparator budget failed")
near(hand$worldWith, c(280, 660, 1160), "hand-derived treatment budget failed")
near(hand$incremental, c(30, 160, 410), "hand-derived incremental failed")
near(hand$discounted, c(30, 160 / 1.035, 410 / 1.035^2), "discount exponent failed")
near(hand$total, 600, "hand-derived total failed")
near(hand$totalDiscounted, 30 + 160 / 1.035 + 410 / 1.035^2, "hand-derived discounted total failed")
near(hand$patientYears, 60, "hand-derived patient years failed")
near(hand$year1, 30, "hand-derived year1 failed")
near(hand$year1At100, 250, "hand-derived full uptake failed")
check(hand$peakYear == 3, "hand-derived peak failed")

round25 <- add(make_case(base, 25, 0.1))
round45 <- add(make_case(vary(effect.measure = "RR", effect.logEst = log(1.3),
  settings.counting = "end"), 45, c(0.5, 0.1, 1), 0.035))
check(round25$patientsStarted[1] == 3 && round45$patientsStarted[1] == 23,
  "fixture half-up cases failed")
# A single followed group accrues costs for ten years, with no later starts/switches.
follow_spec <- tiny
follow_spec$settings$horizon <- 10
follow <- add(make_case(follow_spec, 25, c(0.1, rep(1, 9)), 0, "one"))
near(follow$patientsStarted, c(3, rep(0, 9)), "later starts in one mode")
near(follow$patientsOnNew, rep(3, 10), "one mode switched patients")
near(follow$worldWithout, rep(250, 10), "followed comparator costs failed")
near(follow$worldWith, rep(280, 10), "followed treatment costs failed")
near(follow$incremental, rep(30, 10), "followed costs stopped")
near(follow$patientYears, 30, "followed patient years failed")
check(follow$peakYear == 1 && follow$total == 300, "positive peak tie failed")
follow_budget <- cases[[length(cases)]]$budget
follow_budget$uptake <- c(0.1, rep(0, 9))
near(unlist(follow), unlist(reference(follow_spec, follow_budget)), "later uptake caused switching")
negative_spec <- tiny
negative_spec$costs$drugInt <- 5
negative <- add(make_case(negative_spec, 25, rep(1, 3), 0.035, "one"))
near(negative$incremental, rep(-125, 3), "negative impact failed")
check(negative$peakYear == 3, "negative discounted peak failed")
zero <- add(make_case(vary(costs.drugInt = 0, costs.drugComp = 0,
  costs.well = 0, costs.prog = 0), 25, c(0.1, 0.5, 1), 0.035))
check(all(unlist(zero[c("worldWithout", "worldWith", "incremental", "discounted",
  "total", "totalDiscounted", "year1", "year1At100")]) == 0), "zero costs failed")
invisible(add(make_case(base, 0, c(0.1, 0.5, 1), 0.035)))
# Nonconstant annual costs expose a model/calendar offset even for a late first adopter.
late <- add(make_case(base, 25, c(0, 1, 0), 0.035))
near(late$incremental, c(0, 25 * (late$yearlyCostInt[1] - late$yearlyCostComp[1]),
  25 * (late$yearlyCostInt[2] - late$yearlyCostComp[2])), "late cohort model-year offset failed")

# Retained hand-derived checks of state timing and effect transforms.
near(rhalf(c(2.5, 4.5, 12.5, 22.5)), c(3, 5, 13, 23), "half-up rounding failed")
near(apply_effect("HR", 0.36, 0.5), 0.2, "HR transform failed")
near(apply_effect("RR", 0.6, 3), 1, "RR cap failed")
near(apply_effect("OR", 0.2, 2), 1 / 3, "OR transform failed")
for (i in seq_along(methods)) {
  near(annual_cost(0.2, 0.1, 0.5, 100, 300, 2, methods[i]),
    list(c(100, 130), c(130, 121), c(115, 125.5))[[i]], "hand-derived state timing failed")
}
# Model discount settings must have no effect on undiscounted annual/budget costs.
near(unlist(reference(base, cases[[1]]$budget)),
  unlist(reference(vary(settings.discountCosts = 0.8, settings.discountQalys = 0.7), cases[[1]]$budget)),
  "model discount settings leaked into budget costs")
default_budget <- cases[[1]]$budget
default_budget$discountRate <- NULL
explicit_budget <- default_budget
explicit_budget$discountRate <- 0
near(unlist(reference(base, default_budget)), unlist(reference(base, explicit_budget)),
  "default budget discount failed")
reject <- function(budget) {
  check(inherits(tryCatch(reference(base, budget), error = identity), "error"),
    "invalid budget accepted")
}
bad <- explicit_budget; bad$eligible <- 25.5; reject(bad)
bad <- explicit_budget; bad$years <- 11; bad$uptake <- rep(1, 11); reject(bad)
bad <- explicit_budget; bad$mode <- "switch"; reject(bad)
check(length(cases) >= 28, "insufficient cases")
check(all(is.finite(unlist(lapply(cases, function(x) x$expected)))), "non-finite fixture output")
json <- toJSON(list(R = R.version.string, cases = cases), digits = NA, auto_unbox = TRUE)
parsed <- fromJSON(json, simplifyVector = FALSE)
check(length(parsed$cases) == length(cases), "JSON round-trip case count failed")
for (cs in parsed$cases) {
  check(length(cs$expected$yearlyCostInt) == cs$spec$settings$horizon &&
    length(cs$expected$yearlyCostComp) == cs$spec$settings$horizon, "JSON annual cost length failed")
  for (field in c("patientsStarted", "patientsOnNew", "incremental", "discounted", "worldWithout", "worldWith"))
    check(is.list(cs$expected[[field]]) && length(cs$expected[[field]]) == cs$budget$years,
      paste("JSON budget array failed:", field))
  check(is.list(cs$budget$uptake) && length(cs$budget$uptake) == cs$budget$years, "JSON uptake array failed")
}
cat(json)
