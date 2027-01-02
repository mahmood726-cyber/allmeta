# Independent PSA reference; run from repository root with Rscript --vanilla.
# Writes ONLY hta-pooled-budget-psa-r-validation.json. No JavaScript is read.
# Static/dynamic disclosure:
# Item                      Static                         Dynamic
# Inputs                    Synthetic scenarios, SEs       Seeded R draws
# Model                     Deterministic R conventions    Draw-specific arm traces
# Expected outputs          None                           Rounded-draw calculations
# These are software fixtures, not empirical research findings.
# Cost/utility SEs live in generation recipes below, not in the consumer schema.
# Independent model parameters; only shared uptake has imposed dependence.
# t scaling uses Gamma(shape=df/2, scale=2), i.e. a chi-square(df).
# Utilities are sampled but do not enter budget costs. Model discount settings
# likewise do not enter annual costs; budget discounting starts in year 2.
suppressPackageStartupMessages(library(jsonlite))

# Load function definitions only: never execute the deterministic generator.
det <- new.env(parent = globalenv())
keep <- c("check", "near", "scalar", "rhalf", "apply_effect", "annual_cost", "reference")
for (expr in parse("hub/shared/tests/unit/hta-pooled-budget-r-validation.R")) {
  if (is.call(expr) && identical(expr[[1]], as.name("<-")) && is.symbol(expr[[2]]) &&
      as.character(expr[[2]]) %in% keep) eval(expr, det)
}
stopifnot(all(vapply(keep, exists, logical(1), envir = det, inherits = FALSE)))
check <- det$check
near <- det$near

beta_parameters <- function(mean, se) {
  check(det$scalar(mean) && mean > 0 && mean < 1 && det$scalar(se) &&
    se > 0 && se^2 < mean * (1 - mean), "invalid beta moments")
  nu <- mean * (1 - mean) / se^2 - 1
  c(a = mean * nu, b = (1 - mean) * nu)
}
gamma_parameters <- function(mean, se) {
  check(det$scalar(mean) && mean > 0 && det$scalar(se) && se > 0,
    "invalid gamma moments")
  c(shape = (mean / se)^2, scale = se^2 / mean)
}
beta_draw <- function(n, mean, se, u = NULL) {
  check(det$scalar(mean) && mean >= 0 && mean <= 1 &&
    det$scalar(se) && se >= 0, "invalid beta input")
  if (se == 0 || mean %in% c(0, 1)) return(rep(mean, n))
  ab <- beta_parameters(mean, se)
  if (is.null(u)) rbeta(n, ab[1], ab[2]) else qbeta(u, ab[1], ab[2])
}
gamma_draw <- function(n, mean, se) {
  check(det$scalar(mean) && mean >= 0 && det$scalar(se) && se >= 0,
    "invalid gamma input")
  if (se == 0) return(rep(mean, n))
  p <- gamma_parameters(mean, se)
  rgamma(n, shape = p[1], scale = p[2])
}
typed_values <- function(spec) c(pEvent = spec$baseline$pEvent,
  dBg = spec$baseline$dBg, dProg = spec$baseline$dProg,
  uWell = spec$utilities$well, uProg = spec$utilities$prog,
  cWell = spec$costs$well, cProg = spec$costs$prog,
  drugInt = spec$costs$drugInt, drugComp = spec$costs$drugComp,
  logEffect = spec$effect$logEst)

psa_annual_cost <- function(p, dBg, dProg, cWell, cProg, N, counting) {
  check(p >= 0 && dBg >= 0 && p + dBg <= 1 && dProg >= 0 && dProg <= 1,
    "invalid annual transitions")
  check(det$scalar(N) && N >= 1 && N == floor(N), "invalid model horizon")
  check(counting %in% c("beginning", "end", "life-table"), "invalid counting")
  # At the exact cap, 1-p-dBg can be a tiny negative from cancellation.
  stay <- max(0, 1 - p - dBg)
  state <- c(1, 0, 0)
  answer <- numeric(N)
  for (k in seq_len(N)) {
    next_state <- c(state[1] * stay, state[1] * p + state[2] * (1 - dProg),
      state[3] + state[1] * dBg + state[2] * dProg)
    near(sum(next_state), 1, "annual mass conservation")
    check(all(next_state >= 0), "negative annual occupancy")
    counts <- switch(counting, beginning = state, end = next_state,
      "life-table" = (state + next_state) / 2)
    answer[k] <- sum(counts * c(cWell, cProg, 0))
    state <- next_state
  }
  answer
}

draw_reference <- function(spec, budget, draw) {
  v <- typed_values(spec)
  check(is.list(draw) && all(c("uptake", "eligible") %in% names(draw)) &&
    !anyDuplicated(names(draw)) && all(names(draw) %in% c(names(v), "uptake", "eligible")),
    "invalid draw keys")
  for (key in intersect(names(v), names(draw))) {
    check(det$scalar(draw[[key]]), paste("invalid draw value", key))
    v[key] <- draw[[key]]
  }
  check(all(is.finite(v)), "nonfinite model inputs")
  check(all(v[c("pEvent", "dBg", "dProg", "uWell", "uProg")] >= 0 &
    v[c("pEvent", "dBg", "dProg", "uWell", "uProg")] <= 1), "invalid probability/utility")
  check(all(v[c("cWell", "cProg", "drugInt", "drugComp")] >= 0), "negative cost")
  check(v["pEvent"] + v["dBg"] <= 1, "invalid comparator transitions")
  H <- budget$years
  check(det$scalar(H) && H == floor(H) && H >= 1 && H <= min(10, spec$settings$horizon),
    "invalid budget horizon")
  check(length(budget$mode) == 1 && budget$mode %in% c("new", "one"), "invalid mode")
  check(det$scalar(budget$discountRate) && budget$discountRate >= 0, "invalid discount")
  check(det$scalar(draw$eligible) && draw$eligible >= 1 &&
    draw$eligible == floor(draw$eligible), "invalid draw eligible")
  check(is.numeric(draw$uptake) && length(draw$uptake) == H &&
    all(is.finite(draw$uptake)) && all(draw$uptake >= 0 & draw$uptake <= 1), "invalid draw uptake")
  pe <- det$apply_effect(spec$effect$measure, v["pEvent"], exp(v["logEffect"]))
  if (pe + v["dBg"] > 1) pe <- 1 - v["dBg"]
  yi <- psa_annual_cost(pe, v["dBg"], v["dProg"], v["cWell"] + v["drugInt"],
    v["cProg"], spec$settings$horizon, spec$settings$counting)
  yc <- psa_annual_cost(v["pEvent"], v["dBg"], v["dProg"], v["cWell"] + v["drugComp"],
    v["cProg"], spec$settings$horizon, spec$settings$counting)
  starters <- if (budget$mode == "new") rep(draw$eligible, H) else c(draw$eligible, rep(0, H - 1))
  patients <- floor(starters * draw$uptake + 0.5)
  check(all(patients <= starters & patients >= 0), "patients exceed starters")
  without <- with <- delta <- numeric(H)
  for (s in seq_len(H)) for (y in s:H) {
    k <- y - s + 1L
    without[y] <- without[y] + starters[s] * yc[k]
    with[y] <- with[y] + patients[s] * yi[k] + (starters[s] - patients[s]) * yc[k]
    delta[y] <- delta[y] + patients[s] * (yi[k] - yc[k])
  }
  incremental <- with - without
  near(incremental, delta, "budget reconciliation")
  if (draw$uptake[1] == 1) near(incremental[1], draw$eligible * (yi[1] - yc[1]), "year1 handoff")
  list(incremental = incremental, worldWithout = without, worldWith = with,
    total = sum(incremental), totalDiscounted = sum(incremental / (1 + budget$discountRate)^(0:(H - 1))),
    year1 = incremental[1])
}

# Production summaries use explicit sort/interpolation; tests use stats::quantile.
summary_vector <- function(x) {
  x <- sort(as.numeric(x))
  h <- 1 + (length(x) - 1) * c(0.025, 0.5, 0.975)
  lo <- floor(h); hi <- ceiling(h)
  q <- x[lo] + (h - lo) * (x[hi] - x[lo])
  list(mean = sum(x) / length(x), q025 = q[1], q50 = q[2], q975 = q[3])
}
summarize_draws <- function(pd, threshold) {
  check(det$scalar(threshold), "invalid threshold")
  H <- ncol(pd$incremental)
  years <- lapply(seq_len(H), function(y) c(summary_vector(pd$incremental[, y]),
    list(probNegative = sum(pd$incremental[, y] < 0) / nrow(pd$incremental))))
  peaks <- vapply(seq_len(nrow(pd$incremental)), function(i) which.max(pd$incremental[i, ]), integer(1))
  list(years = years, total = summary_vector(pd$total),
    totalDiscounted = summary_vector(pd$totalDiscounted), pExceed = mean(pd$total > threshold),
    peakYearMode = which.max(tabulate(peaks, nbins = H)))
}
check_summary <- function(pd, summary, threshold) {
  route <- function(x) c(mean(x), unname(stats::quantile(x, c(.025, .5, .975), type = 7)))
  ys <- apply(pd$incremental, 2, route)
  for (y in seq_len(ncol(pd$incremental))) {
    near(unlist(summary$years[[y]][1:4]), ys[, y], "independent yearly summary")
    near(summary$years[[y]]$probNegative, mean(pd$incremental[, y] < 0), "negative probability")
  }
  for (key in c("total", "totalDiscounted")) near(unlist(summary[[key]]), route(pd[[key]]), "independent total summary")
  near(summary$pExceed, length(which(pd$total > threshold)) / length(pd$total), "strict exceedance")
  peaks <- apply(pd$incremental, 1, function(x) which(x == max(x))[1])
  counts <- vapply(seq_len(ncol(pd$incremental)), function(y) sum(peaks == y), integer(1))
  check(summary$peakYearMode == which(counts == max(counts))[1], "independent peak mode")
}

generate_draws <- function(spec, budget, ses, seed, S = 300L) {
  set.seed(seed)
  v <- typed_values(spec)
  columns <- list()
  for (key in names(ses)) {
    check(key %in% names(v) && key != "logEffect", "unknown uncertainty key")
    columns[[key]] <- if (key %in% c("pEvent", "dBg", "dProg", "uWell", "uProg"))
      beta_draw(S, v[key], ses[[key]]) else gamma_draw(S, v[key], ses[[key]])
  }
  check(det$scalar(spec$effect$se) && spec$effect$se >= 0, "invalid effect SE")
  if (spec$effect$se > 0) {
    z <- rnorm(S, spec$effect$logEst, spec$effect$se)
    if (!is.null(spec$effect$df)) {
      check(det$scalar(spec$effect$df) && spec$effect$df > 0, "invalid df")
      z <- spec$effect$logEst + (z - spec$effect$logEst) /
        sqrt(rgamma(S, shape = spec$effect$df / 2, scale = 2) / spec$effect$df)
    }
    columns$logEffect <- z
  }
  check(budget$uptakeCorrelation %in% c("independent", "shared"), "invalid uptake correlation")
  u <- if (budget$uptakeCorrelation == "shared") runif(S) else NULL
  uptake <- vapply(budget$uptake, function(m) beta_draw(S, m, budget$uptakeSe, u), numeric(S))
  eligible <- pmax(1, floor(gamma_draw(S, budget$eligible, budget$eligibleSe) + 0.5))
  # Evaluate expectations from these rounded values, never unrounded latent draws.
  lapply(seq_len(S), function(i) {
    d <- lapply(columns, function(x) signif(x[i], 12))
    c(d, list(uptake = I(signif(uptake[i, ], 12)), eligible = eligible[i]))
  })
}

base_spec <- function() list(effect = list(measure = "HR", logEst = log(.7), se = .15),
  baseline = list(pEvent = .15, dBg = .02, dProg = .2),
  costs = list(drugInt = 6000, drugComp = 500, well = 800, prog = 4000),
  utilities = list(well = .85, prog = .6),
  settings = list(horizon = 20, counting = "life-table", discountCosts = .035, discountQalys = .035))

build_fixture <- function() {
  for (method in c("beginning", "end", "life-table")) {
    near(psa_annual_cost(.2, .1, .5, 100, 300, 10, method),
      det$annual_cost(.2, .1, .5, 100, 300, 10, method), "annual deterministic parity")
  }
  near(psa_annual_cost(.8, .2, .5, 100, 300, 2, "end"), c(240, 120), "hand-derived cap trace")
  # Capped RR effect: comparator year-1 end cost 200, new cost 240.
  capspec <- base_spec(); capspec$baseline <- list(pEvent = .6, dBg = .2, dProg = .5)
  capspec$costs <- list(well = 100, prog = 300, drugInt = 0, drugComp = 0)
  capspec$effect <- list(measure = "RR", logEst = log(4), se = 0)
  capspec$settings$counting <- "end"
  capbudget <- list(years = 1, mode = "new", discountRate = .035)
  near(draw_reference(capspec, capbudget, list(eligible = 25, uptake = 1))$year1,
    1000, "hand-derived capped budget")
  cases <- list()
  all_se <- c(pEvent = .015, dBg = .003, dProg = .025, uWell = .025,
    uProg = .04, cWell = 100, cProg = 600, drugInt = 900, drugComp = 80)
  for (j in 1:16) {
    spec <- base_spec()
    spec$effect$measure <- c("HR", "RR", "OR")[(j - 1) %% 3 + 1]
    spec$settings$counting <- c("beginning", "end", "life-table")[(j - 1) %/% 3 %% 3 + 1]
    H <- c(1L, 3L, 5L, 10L)[(j - 1) %% 4 + 1]
    budget <- list(eligible = 1000, mode = if (j %% 2) "new" else "one",
      uptake = I(seq(.2, .8, length.out = H)), years = H,
      discountRate = if (j %% 3) .035 else 0, threshold = 1e6,
      uptakeSe = if (j %% 4 == 0) 0 else .05,
      uptakeCorrelation = if (j %% 3 == 0) "shared" else "independent",
      eligibleSe = if (j %% 3 == 1) 0 else 100)
    ses <- all_se
    if (j == 10) spec$effect$df <- 5
    if (j == 11) { # All fixed, exact strict-threshold equality.
      ses <- numeric(); spec$effect$se <- 0
      budget$uptakeSe <- 0; budget$eligibleSe <- 0
    }
    if (j == 12) { # Effect-only uncertainty; all model keys but logEffect absent.
      ses <- numeric(); budget$uptakeSe <- 0; budget$eligibleSe <- 0
    }
    if (j == 13) { # Cheaper typed new drug, uncertain costs cross zero impact.
      spec$costs$drugInt <- 450; spec$settings$counting <- "beginning"
      ses["drugInt"] <- 200
    }
    if (j == 14) budget$uptake <- I(c(1, 0, .5))
    if (j == 15) { # Comparator valid; adverse RR saturates and needs dBg cap.
      spec$effect$measure <- "RR"; spec$effect$logEst <- log(4)
      spec$baseline$pEvent <- .6; spec$baseline$dBg <- .2
      ses <- numeric(); budget$uptakeCorrelation <- "shared"
    }
    if (j == 16) { # All-zero uptake tests earliest peak and strict negativity.
      budget$uptake <- I(rep(0, H)); budget$threshold <- 0
    }
    draws <- generate_draws(spec, budget, ses, seed = 8100 + j)
    results <- lapply(draws, function(d) draw_reference(spec, budget, d))
    pd <- lapply(c("incremental", "worldWithout", "worldWith"), function(key)
      do.call(rbind, lapply(results, `[[`, key)))
    names(pd) <- c("incremental", "worldWithout", "worldWith")
    for (key in c("total", "totalDiscounted", "year1")) pd[[key]] <- I(vapply(results, `[[`, numeric(1), key))
    if (j == 11) budget$threshold <- pd$total[1]
    summary <- summarize_draws(pd, budget$threshold)
    check_summary(pd, summary, budget$threshold)
    if (j == 11) {
      check(all(apply(pd$incremental, 2, function(x) diff(range(x))) == 0) &&
        diff(range(pd$total)) == 0 && diff(range(pd$totalDiscounted)) == 0 && summary$pExceed == 0,
        "all-fixed spread/strict threshold")
      db <- budget; db$uptake <- as.numeric(db$uptake)
      old <- det$reference(spec, db)
      for (key in names(pd)) near(results[[1]][[key]], old[[key]], "deterministic parity")
    }
    if (j == 12) check(all(vapply(draws, function(d) setequal(names(d), c("logEffect", "uptake", "eligible")), logical(1))), "effect-only draw keys")
    if (j == 13) check(any(vapply(summary$years, function(y) y$probNegative > 0 && y$probNegative < 1, logical(1))), "missing mixed-sign case")
    if (j == 14) check(all(vapply(draws, function(d) d$uptake[1] == 1 && d$uptake[2] == 0, logical(1))), "fixed boundary uptake")
    if (j == 15) check(any(vapply(draws, function(d) det$apply_effect("RR", .6, exp(d$logEffect)) + .2 > 1, logical(1))), "cap never exercised")
    if (j == 16) check(summary$peakYearMode == 1 && summary$pExceed == 0 && all(pd$incremental == 0), "zero uptake ties")
    if (budget$uptakeCorrelation == "shared" && budget$uptakeSe > 0) {
      uncertain <- which(budget$uptake > 0 & budget$uptake < 1)
      if (length(uncertain) > 1) {
        mat <- do.call(rbind, lapply(draws, `[[`, "uptake"))[, uncertain, drop = FALSE]
        near(as.vector(cor(mat, method = "spearman")), rep(1, length(uncertain)^2), "shared ranks")
      }
    }
    check(all(is.finite(unlist(pd))), "nonfinite expected output")
    cases[[j]] <- list(spec = spec, budget = budget, draws = draws,
      expected = list(perDraw = pd, summary = summary))
  }
  # Explicit failure cases and ties; no resampling of invalid transitions.
  s <- base_spec(); b <- cases[[2]]$budget
  d <- list(uptake = I(rep(.5, b$years)), eligible = 25)
  for (bad in list(modifyList(d, list(eligible = 0)), modifyList(d, list(eligible = 1.5)),
    modifyList(d, list(uptake = rep(1.1, b$years))), modifyList(d, list(pEvent = .99, dBg = .1)),
    modifyList(d, list(cWell = NA_real_)))) {
    check(inherits(tryCatch(draw_reference(s, b, bad), error = identity), "error"), "invalid draw accepted")
  }
  # One cohort never switches when later uptake changes.
  first <- draw_reference(s, b, d); d$uptake[-1] <- 1
  near(unlist(first), unlist(draw_reference(s, b, d)), "one cohort switched")
  ties <- list(incremental = rbind(c(3, 3), c(1, 2)), total = c(6, 3), totalDiscounted = c(6, 3))
  check(summarize_draws(ties, 3)$peakYearMode == 1 && summarize_draws(ties, 3)$pExceed == .5, "peak-frequency tie/strict exceedance")
  list(R = R.version.string, cases = cases)
}

write_fixture <- function() {
  fixture <- build_fixture()
  json <- jsonlite::toJSON(fixture, digits = NA, auto_unbox = TRUE, matrix = "rowmajor")
  check(nchar(json, type = "bytes") < 5e6, "fixture exceeds 5 MB")
  parsed <- jsonlite::fromJSON(json, simplifyVector = FALSE)
  check(length(parsed$cases) == 16, "roundtrip cases")
  for (cs in parsed$cases) {
    check(length(cs$draws) == 300 && is.list(cs$budget$uptake), "roundtrip draws/uptake")
    for (key in c("total", "totalDiscounted"))
      check(all(vapply(cs$expected$summary[[key]], det$scalar, logical(1))), "summary scalar schema")
    for (key in c("incremental", "worldWithout", "worldWith")) {
      rows <- cs$expected$perDraw[[key]]
      check(length(rows) == 300 && all(vapply(rows, length, integer(1)) == cs$budget$years), "roundtrip matrix shape")
    }
    # Verify serialized draws reproduce every stored per-draw result.
    for (i in seq_along(cs$draws)) {
      d <- cs$draws[[i]]; d$uptake <- unlist(d$uptake)
      actual <- draw_reference(cs$spec, cs$budget, d)
      for (key in names(actual)) near(actual[[key]], unlist(cs$expected$perDraw[[key]][[i]]), "serialized replay")
    }
  }
  path <- "hub/shared/tests/unit/hta-pooled-budget-psa-r-validation.json"
  con <- file(path, open = "wb")
  tryCatch(writeBin(charToRaw(enc2utf8(json)), con), finally = close(con))
  cat(sprintf("PASS: %d cases x 300 draws; self-tests and serialized replay; %d bytes\n", length(fixture$cases), nchar(json, type = "bytes")))
  invisible(fixture)
}
if (sys.nframe() == 0L) write_fixture()
