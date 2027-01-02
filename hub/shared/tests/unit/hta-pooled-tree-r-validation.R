# Independent reference: specification supplied in the task, no JavaScript inputs.
# Run from repo root: Rscript --vanilla hub/shared/tests/unit/hta-pooled-tree-r-validation.R
# stdout is one compact JSON document. All inputs below are synthetic test scenarios,
# not clinical estimates. No research identifiers or empirical claims are asserted.
# Disclosure: static = scenario inputs, seed, WTP grid, draw count and sampling modes;
# dynamic = sampled parameters, leaf roll-backs and all reported model summaries.
suppressPackageStartupMessages(library(jsonlite))
set.seed(20261231)

event_risk <- function(measure, p, ratio) {
  stopifnot(measure %in% c('HR', 'RR', 'OR'), is.finite(p), !is.na(ratio), ratio >= 0)
  if (p <= 0) return(0)
  if (p >= 1) return(if (measure == 'RR') min(1, ratio) else 1)   # a risk ratio still scales a risk of 1
  if (is.infinite(ratio)) return(1)
  switch(measure, HR = -expm1(ratio * log1p(-p)), RR = min(1, p * ratio),
         OR = if (ratio == 0) 0 else plogis(qlogis(p) + log(ratio)))
}

# A chance node holds two terminal nodes. Roll back by traversing each edge,
# multiplying its probability by each terminal payoff, then adding contributions.
rollback <- function(node) {
  if (identical(node$type, 'leaf')) return(node$payoff)
  stopifnot(node$type == 'chance', abs(sum(vapply(node$edges, `[[`, 0, 'p')) - 1) < 1e-14)
  total <- c(cost = 0, qaly = 0)
  for (edge in node$edges) {
    stopifnot(is.finite(edge$p), edge$p >= 0, edge$p <= 1)
    child <- rollback(edge$child)
    for (outcome in names(total)) total[outcome] <- total[outcome] + edge$p * child[outcome]
  }
  total
}
model <- function(s, draw = list()) {
  t <- s$tree
  get <- function(key, default) if (is.null(draw[[key]])) default else draw[[key]]
  p0 <- get('pEvent', t$pEvent)
  p1 <- event_risk(s$effect$measure, p0, exp(get('logEffect', s$effect$logEst)))
  u <- get('utility', t$utility); loss <- get('qalyLoss', t$qalyLoss)
  leaf <- function(cost, qaly) list(type = 'leaf', payoff = c(cost = cost, qaly = qaly))
  arm <- function(p, drug) {
    event <- leaf(drug + get('cEvent', t$costs$event), u * t$timeFrame - loss)
    no_event <- leaf(drug + get('cNoEvent', t$costs$noEvent), u * t$timeFrame)
    rollback(list(type = 'chance', edges = list(list(p = p, child = event), list(p = 1-p, child = no_event))))
  }
  a <- arm(p1, get('drugInt', t$costs$drugInt)); b <- arm(p0, get('drugComp', t$costs$drugComp))
  list(costInt = unname(a['cost']), qalyInt = unname(a['qaly']),
       costComp = unname(b['cost']), qalyComp = unname(b['qaly']),
       dC = unname(a['cost'] - b['cost']), dQ = unname(a['qaly'] - b['qaly']), pInt = p1, pComp = p0)
}
base <- list(effect = list(measure = 'HR', logEst = log(0.7), se = 0.18, tau2 = 0.04),
  tree = list(pEvent = 0.15, timeFrame = 1, utility = 0.85, qalyLoss = 0.6,
              costs = list(drugInt = 900, drugComp = 300, event = 4000, noEvent = 100)),
  uncertainty = list(pEvent = 0, utility = 0, qalyLoss = 0, drugInt = 0, drugComp = 0, cEvent = 0, cNoEvent = 0))
vary <- function(measure = 'HR', p = 0.15, T = 1, logEffect = log(0.7), loss = 0.6, zero = FALSE, equal = FALSE) {
  s <- base; s$effect$measure <- measure; s$effect$logEst <- logEffect
  s$tree$pEvent <- p; s$tree$timeFrame <- T; s$tree$qalyLoss <- loss
  if (zero) s$tree$costs <- lapply(s$tree$costs, function(x) 0)
  if (equal) s$tree$costs$drugInt <- s$tree$costs$drugComp
  s
}
det_specs <- list(base, vary('RR'), vary('OR'), vary('HR', 0.0001, 0.25),
  vary('OR', 0.5, 2), vary('HR', 0.9, 2), vary('OR', 1), vary('HR', 1), vary('RR', 1),
  vary('RR', 0.9, logEffect = log(2)), vary(logEffect = 0, equal = TRUE),
  vary('OR', 0.5, 0.25, loss = 2), vary('RR', zero = TRUE), vary('OR', logEffect = 5),
  vary('HR', 0), vary('OR', 0), vary('RR', 0), vary('OR', logEffect = 800),
  vary('HR', logEffect = 800), vary('RR', logEffect = 800))
det <- lapply(det_specs, function(s) list(spec = s, expected = model(s)))

sample_parameter <- function(mean, se, family) {
  if (is.null(se) || se == 0) return(mean)
  stopifnot(is.finite(se), se > 0, is.finite(mean))
  if (family == 'beta') {
    stopifnot(mean > 0, mean < 1, se^2 < mean * (1-mean))
    k <- mean * (1-mean) / se^2 - 1
    return(rbeta(1, mean*k, (1-mean)*k))
  }
  stopifnot(mean > 0)
  rgamma(1, shape = mean^2/se^2, scale = se^2/mean)
}
# Case order fixes the sampling interpretation without extending the agreed schema:
# HR/mean, OR/mean, RR/prediction, weak HR/mean. Independent marginal draws.
psa <- lapply(seq_len(4), function(i) {
  s <- switch(i, base, vary('OR'), vary('RR'), vary(logEffect = log(0.98)))
  s$uncertainty <- list(pEvent = 0.025, utility = 0.04, qalyLoss = 0.12,
                       drugInt = 180, drugComp = 60, cEvent = 800, cNoEvent = 20)
  sd <- if (i == 3) sqrt(s$effect$se^2 + s$effect$tau2) else s$effect$se
  t <- s$tree
  means <- list(pEvent = t$pEvent, utility = t$utility, qalyLoss = t$qalyLoss,
                drugInt = t$costs$drugInt, drugComp = t$costs$drugComp, cEvent = t$costs$event, cNoEvent = t$costs$noEvent)
  draws <- lapply(seq_len(500), function(j) {
    d <- list(logEffect = rnorm(1, s$effect$logEst, sd))
    for (key in names(means)) d[[key]] <- sample_parameter(means[[key]], s$uncertainty[[key]],
      if (key %in% c('pEvent', 'utility')) 'beta' else 'gamma')
    d
  })
  outcomes <- lapply(draws, function(d) model(s, d))
  dc <- vapply(outcomes, `[[`, 0, 'dC'); dq <- vapply(outcomes, `[[`, 0, 'dQ')
  wtp <- c(0, 5000, 20000, 30000, 50000, 100000)
  inb <- lapply(wtp, function(w) w*dq - dc)
  list(spec = s, draws = draws, wtp = wtp, dC = dc, dQ = dq, meanDC = mean(dc), meanDQ = mean(dq),
       icer = if (mean(dq) == 0) NULL else mean(dc)/mean(dq),
       ceac = vapply(inb, function(x) mean(x >= 0), 0), meanInb = vapply(inb, mean, 0),
       evpi = vapply(inb, function(x) mean(pmax(x, 0)) - max(mean(x), 0), 0))
})
# Small hand-worked controls check the roll-back and missing-key fallback directly.
hand <- model(vary('RR', 0.5, 1, logEffect = log(0.5)))
stopifnot(abs(hand$costInt - 1975) < 1e-12, abs(hand$qalyInt - 0.7) < 1e-12,
          identical(model(base), model(base, list(logEffect = base$effect$logEst))),
          det[[11]]$expected$dC == 0, abs(det[[11]]$expected$dQ) < 1e-15,
          det[[12]]$expected$qalyInt < 0, det[[13]]$expected$costInt == 0)
cat(toJSON(list(R = R.version.string, det = det, psa = psa), digits = NA, auto_unbox = TRUE, null = 'null'))
