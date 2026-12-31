# Independent base-R reference for HTA/src/engine/pooledModel.js (pooled effect -> two-strategy Markov model).
#   Rscript --vanilla pooled-model-reference.R > ../../hub/shared/tests/unit/hta-pooled-model-r-validation.json   (needs jsonlite)
# The model is the one written in the header of pooledModel.js; here it is a matrix recursion x_{t+1} = x_t P, with the
# three state-counting conventions of heemod ("life-table", "beginning", "end") and discounting (1 + r)^-t.
# The probabilistic cases make their own draws (rnorm / rbeta / rgamma) and feed them to the page unchanged, so the test
# checks the page's model per draw and the CEAC / EVPI / ICER summaries, not the page's random numbers.
suppressPackageStartupMessages(library(jsonlite))
set.seed(20261231)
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
base <- list(effect = list(measure = "HR", logEst = log(0.7), se = 0.1), baseline = list(pEvent = 0.15, dBg = 0.02, dProg = 0.2),
  costs = list(drugInt = 6000, drugComp = 500, well = 800, prog = 4000), utilities = list(well = 0.85, prog = 0.6),
  settings = list(horizon = 20, counting = "life-table", discountCosts = 0.035, discountQalys = 0.035))
vary <- function(...) { s <- base; a <- list(...); for (k in names(a)) { path <- strsplit(k, "\\.")[[1]]; s[[path[1]]][[path[2]]] <- a[[k]] }; s }
det_specs <- list(base,
  vary(effect.measure = "RR", effect.logEst = log(0.8)), vary(effect.measure = "OR", effect.logEst = log(0.6)),
  vary(settings.counting = "beginning"), vary(settings.counting = "end"), vary(settings.horizon = 1), vary(settings.horizon = 5, settings.discountCosts = 0, settings.discountQalys = 0),
  vary(effect.logEst = log(1.2), costs.drugInt = 200), vary(baseline.pEvent = 0.5, baseline.dBg = 0.3, effect.measure = "OR", effect.logEst = log(0.3)),
  vary(settings.discountCosts = 0.06, settings.discountQalys = 0.015, settings.horizon = 40))
det <- lapply(det_specs, function(s) list(spec = s, expected = model(s)))
unc <- list(pEvent = 0.02, dProg = 0.03, dBg = 0.005, uWell = 0.03, uProg = 0.05, cWell = 100, cProg = 600, drugInt = 600, drugComp = 50)
bt <- function(m, se) { k <- m * (1 - m) / se^2 - 1; c(m * k, (1 - m) * k) }
gm <- function(m, se) c(m^2 / se^2, se^2 / m)
psa_cases <- lapply(list(list(base, "mean"), list(vary(effect.measure = "OR", effect.logEst = log(0.6), settings.counting = "end"), "mean"), list(base, "prediction")), function(cs) {
  s <- cs[[1]]; n <- 400; tau2 <- 0.01; sd <- if (cs[[2]] == "prediction") sqrt(s$effect$se^2 + tau2) else s$effect$se
  s$effect$tau2 <- tau2; s$uncertainty <- unc
  bp <- bt(s$baseline$pEvent, unc$pEvent); bd <- bt(s$baseline$dProg, unc$dProg); bb <- bt(s$baseline$dBg, unc$dBg); bw <- bt(s$utilities$well, unc$uWell); bq <- bt(s$utilities$prog, unc$uProg)
  gw <- gm(s$costs$well, unc$cWell); gp <- gm(s$costs$prog, unc$cProg); gi <- gm(s$costs$drugInt, unc$drugInt); gc <- gm(s$costs$drugComp, unc$drugComp)
  draws <- lapply(1:n, function(i) list(logEffect = rnorm(1, s$effect$logEst, sd), pEvent = rbeta(1, bp[1], bp[2]), dProg = rbeta(1, bd[1], bd[2]), dBg = rbeta(1, bb[1], bb[2]),
    uWell = rbeta(1, bw[1], bw[2]), uProg = rbeta(1, bq[1], bq[2]), cWell = rgamma(1, shape = gw[1], scale = gw[2]), cProg = rgamma(1, shape = gp[1], scale = gp[2]),
    drugInt = rgamma(1, shape = gi[1], scale = gi[2]), drugComp = rgamma(1, shape = gc[1], scale = gc[2])))
  res <- lapply(draws, function(d) model(s, d)); dC <- sapply(res, `[[`, "dC"); dQ <- sapply(res, `[[`, "dQ")
  wtp <- c(0, 5000, 20000, 30000, 50000, 100000)
  ceac <- sapply(wtp, function(w) mean(w * dQ - dC >= 0)); minb <- sapply(wtp, function(w) mean(w * dQ - dC))
  evpi <- sapply(wtp, function(w) { inb <- w * dQ - dC; mean(pmax(inb, 0)) - max(mean(inb), 0) })
  list(spec = s, draws = draws, wtp = wtp, dC = dC, dQ = dQ, meanDC = mean(dC), meanDQ = mean(dQ), icer = mean(dC) / mean(dQ), ceac = ceac, meanInb = minb, evpi = evpi)
})
cat(toJSON(list(R = R.version.string, det = det, psa = psa_cases), digits = NA, auto_unbox = TRUE, null = "null"))
