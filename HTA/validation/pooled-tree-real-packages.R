# Package validation of the independent, synthetic decision-tree fixtures.
# Run from repo root. Optional args: fixture.json output-prefix (negative controls).
# Writes <prefix>-output.txt and <prefix>-result.json; defaults below.
# PASS requires a finite, nonempty, shape-matched comparison; NA is FAIL.
# Only missing/unloadable dependencies are SKIP. heemod is deliberately not used.
# API sources: https://cran.r-project.org/web/packages/rdecision/refman/rdecision.html
# https://cran.r-project.org/web/packages/rdecision/vignettes/DT00-DecisionTreeTutorial.html
# Static: tolerances, package adapters, WTP 30000 for EVPPI.
# Dynamic: fixture inputs, package outputs, comparisons and verdicts.
main <- function() {
  suppressPackageStartupMessages(library(jsonlite))
  args <- commandArgs(trailingOnly = TRUE)
  fixture <- if (length(args)) args[1] else 'hub/shared/tests/unit/hta-pooled-tree-r-validation.json'
  prefix <- if (length(args) >= 2) args[2] else 'HTA/validation/pooled-tree-real-packages'
  log <- file(paste0(prefix, '-output.txt'), open = 'wt', encoding = 'UTF-8')
  sink(log, split = TRUE); sink(log, type = 'message')
  on.exit({sink(type = 'message'); sink(); close(log)}, add = TRUE)
  res <- list(); why <- list()
  rec <- function(name, pkg, status, diff = NA_real_, reason = '') {
    res[[length(res)+1L]] <<- list(check = name, pkg = pkg, status = status,
      ok = if (status == 'SKIP') NA else status == 'PASS', maxdiff = diff, reason = reason)
    cat(sprintf('%-65s %-10s %s  max diff %.6g%s\n', name, pkg, status, diff,
                if (nzchar(reason)) paste0('  ', reason) else ''))
  }
  have <- function(p) tryCatch({suppressPackageStartupMessages(loadNamespace(p)); TRUE},
    error = function(e) {why[[p]] <<- conditionMessage(e); FALSE})
  version <- function(p) tryCatch(as.character(packageVersion(p)), error = function(e) 'not installed')
  # A verification script does not install packages: one that is missing or will not load is a SKIP with the reason.
  pkgs <- c('jsonlite', 'dampack', 'BCEA', 'voi', 'mgcv', 'rdecision')
  available <- setNames(vapply(pkgs, function(p) {
    have(p)
  }, TRUE), pkgs)
  versions <- setNames(lapply(pkgs, version), pkgs)
  cat(R.version.string, '\nFixture:', fixture, '\n')
  for (p in pkgs) cat(p, versions[[p]], if (available[[p]]) 'loads' else paste('SKIP:', why[[p]]), '\n')
  cat('Synthetic verification inputs; no clinical estimates. No heemod calls.\n')
  check <- function(name, pkg, expr, dependencies = pkg) {
    missing <- dependencies[!available[dependencies]]
    if (length(missing)) {
      rec(name, pkg, 'SKIP', reason = paste(vapply(missing, function(p) paste(p, why[[p]]), ''), collapse = '; '))
      return(invisible(NULL))
    }
    tryCatch({d <- force(expr)
      stopifnot(is.numeric(d), length(d) == 1, is.finite(d), d >= 0)
      rec(name, pkg, if (d <= 1) 'PASS' else 'FAIL', d, 'difference / tolerance')
    }, error = function(e) rec(name, pkg, 'FAIL', reason = conditionMessage(e)))
  }
  difference <- function(got, expected, tolerance) {
    stopifnot(is.numeric(got), is.numeric(expected), length(got) > 0,
              length(got) == length(expected), all(is.finite(got)), all(is.finite(expected)))
    max(abs(got-expected)) / tolerance
  }
  scalar <- function(x) {stopifnot(length(x) == 1, is.numeric(x), is.finite(x)); x}
  cached <- function(expr) tryCatch(force(expr), error = function(e) e)
  get_cache <- function(x) {if (inherits(x, 'error')) stop(conditionMessage(x)); x}
  tryCatch({
    fx <- fromJSON(fixture, simplifyVector = FALSE)
    stopifnot(length(fx$det) >= 12, length(fx$psa) == 4)
    # Separately expressed probability transform; never use fixture expected pInt
    # as a model input and never source the fixture generator or the JS engine.
    risk <- function(s) {
      p <- s$tree$pEvent; r <- exp(s$effect$logEst)
      if (p <= 0) return(0)
      if (p >= 1) return(if (s$effect$measure == 'RR') min(1, r) else 1)
      if (is.infinite(r)) return(1)
      switch(s$effect$measure, HR = 1-(1-p)^r, RR = min(1,p*r), OR = p*r/(1-p+p*r))
    }
    for (i in seq_along(fx$det)) {
      check(paste('det', i, 'cost and QALY per strategy'), 'rdecision', {
        s <- fx$det[[i]]$spec; t <- s$tree; e <- fx$det[[i]]$expected
        root <- rdecision::DecisionNode$new('Treatment')
        vertices <- list(root); edges <- list()
        for (arm in c('Int', 'Comp')) {
          chance <- rdecision::ChanceNode$new(paste0(arm, 'Outcome'))
          # LeafNode utility is a weight <= 1, not absolute QALYs. Using the
          # actual duration permits T=2 and negative utility without clipping.
          interval <- as.difftime(365.25 * t$timeFrame, units = 'days')
          event <- rdecision::LeafNode$new(paste0(arm, 'Event'),
            utility = as.numeric(t$utility - t$qalyLoss/t$timeFrame), interval = interval, ru = 0)
          noevent <- rdecision::LeafNode$new(paste0(arm, 'NoEvent'),
            utility = as.numeric(t$utility), interval = interval, ru = 0)
          p <- if (arm == 'Int') risk(s) else t$pEvent
          vertices <- c(vertices, list(chance, event, noevent))
          edges <- c(edges, list(
            rdecision::Action$new(root, chance, label = arm, cost = as.numeric(t$costs[[paste0('drug', arm)]])),
            rdecision::Reaction$new(chance, event, p = as.numeric(p), cost = as.numeric(t$costs$event)),
            rdecision::Reaction$new(chance, noevent, p = as.numeric(1-p), cost = as.numeric(t$costs$noEvent))))
        }
        out <- rdecision::DecisionTree$new(V = vertices, E = edges)$evaluate()
        stopifnot(nrow(out) == 2, setequal(out$Treatment, c('Int', 'Comp')),
                  all(is.finite(out$Probability)), all(abs(out$Probability-1) < 1e-12))
        a <- out[out$Treatment == 'Int', ]; b <- out[out$Treatment == 'Comp', ]
        difference(c(a$Cost, a$QALY, b$Cost, b$QALY),
          unlist(e[c('costInt','qalyInt','costComp','qalyComp')]), 1e-8)
      })
    }
    for (i in seq_along(fx$psa)) {
      q <- fx$psa[[i]]; dc <- unlist(q$dC); dq <- unlist(q$dQ); w <- unlist(q$wtp)
      stopifnot(length(q$draws) == 500, length(dc) == 500, length(dq) == 500,
                all(is.finite(dc)), all(is.finite(dq)), identical(as.numeric(w), c(0,5000,20000,30000,50000,100000)))
      tag <- paste('psa', i)
      ps <- if (available[['dampack']]) cached(dampack::make_psa_obj(
        cost = data.frame(Comp = rep(0,length(dc)), Int = dc),
        effectiveness = data.frame(Comp = rep(0,length(dq)), Int = dq),
        parameters = data.frame(logEffect = vapply(q$draws, function(d) d$logEffect, 0)),
        strategies = c('Comp','Int'))) else NULL
      check(paste(tag, 'ICER of means'), 'dampack', {
        ic <- as.data.frame(dampack::calculate_icers(cost = c(0,mean(dc)), effect = c(0,mean(dq)), strategies = c('Comp','Int')))
        # Fixtures are selected with positive mean increments so the Int frontier
        # ICER exists. Dominated/undefined ICER (NA) must fail, not disappear.
        difference(scalar(ic$ICER[ic$Strategy == 'Int']), scalar(q$icer), 1e-8 * max(1,abs(q$icer)))
      })
      check(paste(tag, 'EVPI via minimum expected loss'), 'dampack', {
        el <- dampack::calc_exp_loss(get_cache(ps), wtp = w)
        got <- vapply(w, function(k) {
          z <- el[el$WTP == k, ]; stopifnot(nrow(z) == 2, setequal(z$Strategy,c('Comp','Int')))
          min(z$Expected_Loss)
        }, 0)
        difference(got, unlist(q$evpi), 1e-6)
      })
      check(paste(tag, 'CEAC'), 'dampack', {
        ce <- dampack::ceac(wtp = w, psa = get_cache(ps))
        got <- vapply(w, function(k) scalar(ce$Proportion[ce$Strategy == 'Int' & ce$WTP == k]), 0)
        difference(got, unlist(q$ceac), 1e-12)
      })
      b <- if (available[['BCEA']]) cached(BCEA::bcea(e = cbind(Comp = 0, Int = dq), c = cbind(Comp = 0, Int = dc),
        ref = 2, interventions = c('Comp','Int'), Kmax = max(w), k = w)) else NULL
      check(paste(tag, 'ICER of means'), 'BCEA', {
        difference(scalar(as.numeric(get_cache(b)$ICER)), scalar(q$icer), 1e-8 * max(1,abs(q$icer)))
      })
      check(paste(tag, 'EVPI via evi'), 'BCEA', {
        bb <- get_cache(b); difference(as.numeric(bb$evi[match(w,bb$k)]), unlist(q$evpi), 1e-6)
      })
      check(paste(tag, 'CEAC'), 'BCEA', {
        bb <- get_cache(b); difference(as.numeric(bb$ceac[match(w,bb$k)]), unlist(q$ceac), 1e-12)
      })
      nb <- cbind(Comp = 0, Int = 30000*dq-dc)
      pars <- data.frame(logEffect = vapply(q$draws, function(d) d$logEffect, 0))
      ev <- if (available[['voi']]) cached(voi::evppi(nb, pars, pars = 'logEffect')) else NULL
      check(paste(tag, 'EVPPI vs hand-coded mgcv te(x, bs=cr)'), 'voi', {
        fit <- sapply(seq_len(2), function(j) fitted(mgcv::gam(y ~ te(x, bs = 'cr'),
          data = data.frame(y = nb[,j], x = pars$logEffect))))
        ref <- mean(apply(fit,1,max)) - max(colMeans(fit))
        difference(scalar(get_cache(ev)$evppi), ref, 1e-6*max(1,abs(ref)))
      }, dependencies = c('voi','mgcv'))
      check(paste(tag, 'EVPPI bounded by zero and EVPI at 30000'), 'voi', {
        v <- scalar(get_cache(ev)$evppi); upper <- scalar(unlist(q$evpi)[match(30000,w)])
        max(0,-v,v-upper) / (1e-6*max(1,abs(upper)))
      })
    }
  }, error = function(e) rec('fixture / validation execution', 'reference', 'FAIL', reason = conditionMessage(e)))
  counts <- setNames(lapply(c('PASS','FAIL','SKIP'), function(s) sum(vapply(res, function(r) r$status == s, TRUE))), c('PASS','FAIL','SKIP'))
  writeLines(toJSON(list(R = R.version.string, fixture = fixture, packages = versions, counts = counts, results = res),
    auto_unbox = TRUE, digits = NA, null = 'null'), paste0(prefix,'-result.json'), useBytes = TRUE)
  cat('\nPASS', counts$PASS, ' FAIL', counts$FAIL, ' SKIP', counts$SKIP, '\n')
  if (counts$FAIL > 0) 1L else 0L
}
quit(status = main())
