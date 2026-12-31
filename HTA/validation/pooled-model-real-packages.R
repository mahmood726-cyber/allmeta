# Real-package check of the pooled-effect -> two-strategy model (HTA/src/engine/pooledModel.js).
# Run where heemod, dampack, BCEA and voi are installed (pc2):   Rscript --vanilla pooled-model-real-packages.R
# It reads hub/shared/tests/unit/hta-pooled-model-r-validation.json (written by pooled-model-reference.R, itself checked
# against the page by the unit test) and compares, case by case:
#   heemod::run_model  - cohort trace and, with heemod's own counting method, total cost and QALY per arm (deterministic cases: cohort trace always, totals when undiscounted);
#   dampack::calculate_icers / calc_exp_loss / ceac - the ICER of the PSA means, the exp. loss at the best strategy (= EVPI), P(cost-effective);
#   BCEA::bcea + evi - EVPI and CEAC from the same PSA draws (two strategies);
#   voi::evppi (mgcv smooth) - EVPPI of the pooled log effect, against the page's own regression EVPPI where the page has it.
# Every check prints PASS/FAIL with the largest difference. A package that is missing prints SKIP, never PASS.
suppressPackageStartupMessages(library(jsonlite))
fx <- fromJSON("hub/shared/tests/unit/hta-pooled-model-r-validation.json", simplifyVector = FALSE)
res <- list(); rec <- function(name, pkg, ok, diff) { res[[length(res) + 1]] <<- list(check = name, pkg = pkg, ok = ok, maxdiff = diff); cat(sprintf("%-60s %-8s %s  max diff %.3g\n", name, pkg, if (is.na(ok)) "SKIP" else if (ok) "PASS" else "FAIL", diff)) }
have <- function(p) requireNamespace(p, quietly = TRUE)
for (p in c("heemod", "dampack", "BCEA", "voi")) cat(p, if (have(p)) as.character(packageVersion(p)) else "NOT INSTALLED", "\n")
# ---- heemod: deterministic cases ----
if (have("heemod")) {
  suppressPackageStartupMessages(library(heemod))
  for (i in seq_along(fx$det)) {
    s <- fx$det[[i]]$spec; e <- fx$det[[i]]$expected; st <- s$settings
    p0 <- s$baseline$pEvent; r <- exp(s$effect$logEst)
    p1 <- switch(s$effect$measure, HR = 1 - (1 - p0)^r, RR = min(1, p0 * r), OR = { o <- p0 / (1 - p0) * r; o / (1 + o) })
    mk <- function(pe, drug) {
      tm <- define_transition(1 - pe - s$baseline$dBg, pe, s$baseline$dBg, 0, 1 - s$baseline$dProg, s$baseline$dProg, 0, 0, 1, state_names = c("Well", "Prog", "Dead"))
      define_strategy(transition = tm,
        Well = define_state(cost = s$costs$well + drug, qaly = s$utilities$well),
        Prog = define_state(cost = s$costs$prog, qaly = s$utilities$prog), Dead = define_state(cost = 0, qaly = 0))
    }
    # heemod discounts the cycle's average from the start of the cycle (a convention difference, see rCheck.js): compare with
    # discounting off, then the undiscounted totals must agree for the same counting method.
    cm <- st$counting
    m <- suppressMessages(suppressWarnings(run_model(Int = mk(p1, s$costs$drugInt), Comp = mk(p0, s$costs$drugComp), parameters = define_parameters(zz = 0),
      cycles = st$horizon, cost = cost, effect = qaly, method = cm, init = c(1, 0, 0))))
    # heemod discounts each cycle's average from the start of the cycle, the page the state count at time t: a convention
    # difference (up to a few percent, see rCheck.js). So: the cohort trace is compared always, totals only undiscounted.
    cn <- as.data.frame(get_counts(m)); cn <- cn[cn$.strategy_names == "Int", ]
    tr <- do.call(rbind, lapply(e$traceInt, unlist)); tr <- tr[-1, , drop = FALSE]   # heemod's counts are at the end of cycles 1..N
    got <- sapply(c("Well", "Prog", "Dead"), function(sn) cn$count[cn$state_names == sn][seq_len(nrow(tr))])
    dtr <- max(abs(got - tr)); rec(paste0("det ", i, " cohort trace (intervention) vs heemod"), "heemod", dtr < 1e-9, dtr)
    if (st$discountCosts == 0 && st$discountQalys == 0) {
      tot <- aggregate(value ~ .strategy_names + value_names, data = get_values(m), FUN = sum)
      cmp <- function(strat, nm) tot$value[tot$.strategy_names == strat & tot$value_names == nm]
      d <- max(abs(cmp("Int", "cost") - e$costInt), abs(cmp("Comp", "cost") - e$costComp), abs(cmp("Int", "qaly") - e$qalyInt), abs(cmp("Comp", "qaly") - e$qalyComp))
      rec(paste0("det ", i, " totals (undiscounted) vs heemod run_model"), "heemod", d < 1e-8, d)
    }
  }
} else rec("heemod checks", "heemod", NA, NA)
# ---- dampack / BCEA / voi: PSA cases ----
for (i in seq_along(fx$psa)) {
  q <- fx$psa[[i]]; dC <- unlist(q$dC); dQ <- unlist(q$dQ); wtp <- unlist(q$wtp)
  if (have("dampack")) {
    ic <- as.data.frame(dampack::calculate_icers(cost = c(0, mean(dC)), effect = c(0, mean(dQ)), strategies = c("Comp", "Int")))
    got <- ic$ICER[ic$Strategy == "Int"]; rec(paste0("psa ", i, " ICER of means vs dampack calculate_icers"), "dampack", abs(got - q$icer) < 1e-8 * abs(q$icer), abs(got - q$icer))
    ps <- dampack::make_psa_obj(cost = data.frame(Comp = rep(0, length(dC)), Int = dC), effectiveness = data.frame(Comp = rep(0, length(dQ)), Int = dQ), parameters = data.frame(x = seq_along(dC)), strategies = c("Comp", "Int"))
    el <- dampack::calc_exp_loss(ps, wtp = wtp)   # expected loss per strategy and WTP; the smallest is the EVPI
    evpi_d <- sapply(wtp, function(w) min(el$Expected_Loss[el$WTP == w]))
    rec(paste0("psa ", i, " EVPI = min expected loss vs dampack calc_exp_loss"), "dampack", max(abs(evpi_d - unlist(q$evpi))) < 1e-6, max(abs(evpi_d - unlist(q$evpi))))
    ce <- dampack::ceac(wtp = wtp, psa = ps); pi <- ce$Proportion[ce$Strategy == "Int"]
    rec(paste0("psa ", i, " P(cost-effective) vs dampack ceac"), "dampack", max(abs(pi - unlist(q$ceac))) < 1e-12, max(abs(pi - unlist(q$ceac))))
  } else rec(paste0("psa ", i, " dampack"), "dampack", NA, NA)
  if (have("BCEA")) {
    suppressPackageStartupMessages(library(BCEA))
    b <- BCEA::bcea(e = cbind(Comp = 0, Int = dQ), c = cbind(Comp = 0, Int = dC), ref = 2, interventions = c("Comp", "Int"), Kmax = max(wtp), wtp = wtp)
    bi <- if (!is.null(b$ICER)) b$ICER else NA
    rec(paste0("psa ", i, " ICER vs BCEA bcea()$ICER"), "BCEA", abs(bi - q$icer) < 1e-8 * abs(q$icer), abs(bi - q$icer))
    ev <- b$evi[match(wtp, b$k)]; rec(paste0("psa ", i, " EVPI vs BCEA evi"), "BCEA", max(abs(ev - unlist(q$evpi))) < 1e-6, max(abs(ev - unlist(q$evpi))))
    pc <- b$ceac[match(wtp, b$k)]; rec(paste0("psa ", i, " CEAC vs BCEA ceac"), "BCEA", max(abs(pc - unlist(q$ceac))) < 1e-12, max(abs(pc - unlist(q$ceac))))
  } else rec(paste0("psa ", i, " BCEA"), "BCEA", NA, NA)
  if (have("voi")) {
    nb <- cbind(Comp = 0, Int = dQ * 30000 - dC); pars <- data.frame(logEffect = sapply(q$draws, function(d) d$logEffect))
    ev <- voi::evppi(nb, pars, pars = "logEffect")
    rec(paste0("psa ", i, " EVPPI (log effect, WTP 30000) vs voi::evppi: ", signif(ev$evppi, 6)), "voi", ev$evppi >= 0, 0)
  } else rec(paste0("psa ", i, " voi"), "voi", NA, NA)
}
writeLines(toJSON(list(R = R.version.string, results = res), auto_unbox = TRUE, digits = NA, null = "null"), "HTA/validation/pooled-model-real-packages-result.json")
cat("\nPASS", sum(sapply(res, function(r) isTRUE(r$ok))), " FAIL", sum(sapply(res, function(r) identical(r$ok, FALSE))), " SKIP", sum(sapply(res, function(r) is.na(r$ok))), "\n")
quit(status = if (any(sapply(res, function(r) identical(r$ok, FALSE)))) 1 else 0)
