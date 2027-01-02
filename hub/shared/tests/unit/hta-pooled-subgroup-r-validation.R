# Independent deterministic subgroup reference; all inputs are synthetic test
# fixtures, not clinical evidence. Only the four model functions below are
# copied from HTA/validation/pooled-model-reference.R (never sourced or run).
# Run from the repository root:
# Rscript --vanilla hub/shared/tests/unit/hta-pooled-subgroup-r-validation.R > hub/shared/tests/unit/hta-pooled-subgroup-r-validation.json
# Static: fixture inputs and model conventions. Dynamic: every expected value
# is calculated here using base R; jsonlite is used only for serialization.
# No file writes: JSON goes to stdout, case summaries to stderr.
if (!requireNamespace("jsonlite", quietly = TRUE)) stop("jsonlite is required")

apply_effect <- function(m, p0, r) switch(m, HR = 1 - (1 - p0)^r, RR = min(1, p0 * r), OR = p0 * r / (1 - p0 + p0 * r))
w_of <- function(counting, N) { t <- 0:N; switch(counting, "life-table" = ifelse(t == 0 | t == N, 0.5, 1), beginning = as.numeric(t < N), end = as.numeric(t >= 1)) }
arm <- function(pe, dBg, dProg, cW, cP, uW, uP, N, counting, rc, rq) {
  # the page refuses a transition row that leaves [0, 1] (progression + background death above 1); the reference stops rather than compute from negative occupancy
  if (!is.finite(pe) || pe < 0 || pe + dBg > 1) stop("invalid transition: progression + background death outside [0, 1]")
  P <- matrix(c(1 - pe - dBg, pe, dBg,  0, 1 - dProg, dProg,  0, 0, 1), 3, 3, byrow = TRUE)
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
  if (length(d)) p1 <- min(p1, 1 - dBg)   # as the page: a draw's risk is held at what is left after deaths
  a <- arm(p1, dBg, dP, cWell + g("drugInt", s$costs$drugInt), cP, uW, uP, st$horizon, st$counting, st$discountCosts, st$discountQalys)
  b <- arm(p0, dBg, dP, cWell + g("drugComp", s$costs$drugComp), cP, uW, uP, st$horizon, st$counting, st$discountCosts, st$discountQalys)
  list(costInt = a$cost, qalyInt = a$qaly, costComp = b$cost, qalyComp = b$qaly, dC = a$cost - b$cost, dQ = a$qaly - b$qaly, pInt = p1, year1Int = a$year1, year1Comp = b$year1, traceInt = a$trace)
}

spec <- function(measure = "HR", horizon = 20, counting = "life-table",
                 drugInt = 1800, drugComp = 500, rc = 0.035, rq = 0.035) {
  list(effect = list(measure = measure, logEst = log(0.7)),
       baseline = list(pEvent = 0.15, dBg = 0.02, dProg = 0.2),
       costs = list(drugInt = drugInt, drugComp = drugComp, well = 800, prog = 4000),
       utilities = list(well = 0.85, prog = 0.6),
       settings = list(horizon = horizon, counting = counting,
                       discountCosts = rc, discountQalys = rq))
}
sg <- function(name, ratio, width = 0.2, k = NULL) {
  list(name = name, ratio = ratio, lo = ratio * exp(-width),
       hi = ratio * exp(width), k = k)
}
groups <- function(ratios, ks = NULL, width = 0.2) {
  lapply(seq_along(ratios), function(i) {
    sg(paste0("subgroup-", i), ratios[i], width,
       if (is.null(ks)) NULL else ks[(i - 1L) %% length(ks) + 1L])
  })
}
case <- function(name, s, subgroups, ci = "z", wtps = c(0, 20000, 30000, 100000)) {
  list(name = name, spec = s, ci = ci, wtps = wtps, subgroups = subgroups)
}
cases <- list(
  case("hr-single", spec(), groups(0.7)),
  case("hr-boundary-two", spec(), groups(c(0.3, 0.98))),
  case("rr-five-years-three", spec("RR", 5), groups(c(0.4, 0.8, 1.2))),
  case("or-end-five", spec("OR", 20, "end"), groups(c(0.3, 0.5, 0.7, 0.95, 1.25))),
  case("hr-beginning-twelve", spec("HR", 20, "beginning"),
       groups(seq(0.25, 1.35, length.out = 12))),
  case("rr-one-year-life-table", spec("RR", 1), groups(c(0.4, 0.9))),
  case("or-one-year-beginning-zero-dq", spec("OR", 1, "beginning"), groups(c(0.5, 1.2))),
  case("hr-one-year-end-hk", spec("HR", 1, "end"), groups(c(0.45, 0.9), c(2, 3)), "hk"),
  case("rr-five-years-beginning-hk", spec("RR", 5, "beginning", rc = 0, rq = 0),
       groups(c(0.35, 0.7, 1.15), c(8, 40, 2)), "hk"),
  case("or-twenty-years-hk", spec("OR", 20, "life-table", rc = 0.06, rq = 0.015),
       groups(c(0.3, 0.55, 0.8, 1, 1.3), c(2, 3, 8, 40, 8)), "hk"),
  case("hr-tiny-se-large-q", spec(),
       list(sg("narrow", 0.7, 1e-7), sg("different", 0.9, 2e-7))),
  case("rr-identical-ratios", spec("RR", 5, "end"),
       list(sg("first", 1, 0.1), sg("second", 1, 0.2), sg("third", 1, 0.4))),
  case("or-harmful-cost-saving", spec("OR", 20, "end", drugInt = 0, drugComp = 3000),
       groups(c(0.6, 1.3))),
  case("hr-single-hk", spec("HR", 5, "end"), groups(0.65, 40), "hk")
)

evaluate <- function(cs) {
  stopifnot(cs$ci %in% c("z", "hk"))
  s <- cs$spec
  stopifnot(s$baseline$pEvent + s$baseline$dBg <= 1)
  rows <- lapply(cs$subgroups, function(g) {
    stopifnot(g$lo > 0, g$lo < g$ratio, g$ratio < g$hi)
    if (cs$ci == "hk") stopifnot(!is.null(g$k), g$k >= 2, g$k == as.integer(g$k))
    q <- if (cs$ci == "hk") qt(0.975, g$k - 1) else qnorm(0.975)
    se <- (log(g$hi) - log(g$lo)) / (2 * q)
    logRatio <- log(g$ratio)
    stopifnot(is.finite(se), se > 0)
    subgroup_spec <- s
    subgroup_spec$effect$logEst <- logRatio
    # Check the uncapped risk, including RR before its probability cap.
    raw_pe <- if (s$effect$measure == "RR") s$baseline$pEvent * exp(logRatio) else
      apply_effect(s$effect$measure, s$baseline$pEvent, exp(logRatio))
    stopifnot(is.finite(raw_pe), raw_pe >= 0, raw_pe + s$baseline$dBg <= 1)
    m <- model(subgroup_spec) # Deliberately NO draw.
    stopifnot(all(is.finite(unlist(m[c("costInt", "qalyInt", "costComp", "qalyComp", "dC", "dQ")]))))
    quadrant <- if (m$dC >= 0) { if (m$dQ >= 0) "NE" else "NW" } else {
      if (m$dQ >= 0) "SE" else "SW"
    }
    c(list(name = g$name, se = se, logRatio = logRatio),
      m[c("costInt", "qalyInt", "costComp", "qalyComp", "dC", "dQ")],
      list(icer = if (m$dQ == 0) NULL else m$dC / m$dQ,
           nmb = as.list(cs$wtps * m$dQ - m$dC), quadrant = quadrant))
  })
  test <- NULL
  if (length(rows) >= 2) {
    w <- 1 / vapply(rows, `[[`, numeric(1), "se")^2
    lr <- vapply(rows, `[[`, numeric(1), "logRatio")
    lbar <- sum(w * lr) / sum(w)
    Q <- sum(w * (lr - lbar)^2)
    df <- length(rows) - 1L
    test <- list(q = Q, df = df, p = pchisq(Q, df, lower.tail = FALSE))
  }
  cs$expected <- list(rows = rows, test = test)
  cs
}
cases <- lapply(cases, evaluate)
names_by_case <- vapply(cases, `[[`, character(1), "name")
lookup <- function(name) cases[[match(name, names_by_case)]]
stopifnot(length(cases) >= 10,
          all(c(1, 2, 3, 5, 12) %in% vapply(cases, function(x) length(x$subgroups), integer(1))))
boundary <- lookup("hr-boundary-two")
nmb30 <- vapply(boundary$expected$rows, function(r) r$nmb[[match(30000, boundary$wtps)]], numeric(1))
stopifnot(any(nmb30 < 0), any(nmb30 > 0),
          lookup("hr-tiny-se-large-q")$expected$test$q > 1e10,
          lookup("rr-identical-ratios")$expected$test$q == 0,
          lookup("rr-identical-ratios")$expected$test$p == 1,
          lookup("or-harmful-cost-saving")$expected$rows[[2]]$quadrant == "SW")
for (cs in cases) {
  if (length(cs$subgroups) == 1) stopifnot(is.null(cs$expected$test))
  for (i in seq_along(cs$subgroups)) {
    row <- cs$expected$rows[[i]]
    if (row$dQ == 0) stopifnot(is.null(row$icer))
    if (cs$subgroups[[i]]$ratio > 1 && cs$spec$settings$counting != "beginning") {
      stopifnot(row$quadrant %in% c("NW", "SW"))
    }
  }
}
out <- jsonlite::toJSON(list(R = R.version.string, cases = cases),
                        digits = NA, auto_unbox = TRUE, null = "null", pretty = TRUE)
stopifnot(jsonlite::validate(out))
decoded <- jsonlite::fromJSON(out, simplifyVector = FALSE)
stopifnot(length(decoded$cases) == length(cases))
for (cs in cases) {
  t <- cs$expected$test
  cat(sprintf("%s: subgroups=%d Q=%s p=%s\n", cs$name, length(cs$subgroups),
              if (is.null(t)) "null" else format(t$q, digits = 16),
              if (is.null(t)) "null" else format(t$p, digits = 16)), file = stderr())
}
cat(out, "\n", sep = "")
