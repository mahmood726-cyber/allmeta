# Real-package check of the pooled-effect -> two-strategy model (HTA/src/engine/pooledModel.js).
# Run where heemod, dampack, BCEA and voi are installed (pc2):   Rscript --vanilla pooled-model-real-packages.R
# It reads hub/shared/tests/unit/hta-pooled-model-r-validation.json (written by pooled-model-reference.R, itself checked
# against the page by the unit test) and compares, case by case:
#   heemod::run_model  - cohort trace (method "end": heemod's get_counts() are the counts AFTER the counting-method correction, so the
#                        raw end-of-cycle trace t = 1..N is only seen with method = "end") and total cost and QALY per arm with the
#                        page's own counting method, undiscounted cases only (heemod discounts from the start of the cycle);
#   dampack::calculate_icers / calc_exp_loss / ceac - the ICER of the PSA means, the exp. loss at the best strategy (= EVPI), P(cost-effective);
#   BCEA::bcea + evi - EVPI and CEAC from the same PSA draws (two strategies);
#   voi::evppi         - EVPPI of the pooled log effect (WTP 30000), against an independent hand-coded mgcv regression EVPPI
#                        (voi's default is gam te(x, bs = "cr")), against the
#                        page's own evppi.js on the same draws (loose: with 400 draws the page's estimate alone varies by an SD of 6 to 15% of the EVPI), and bounded 0 <= EVPPI <= EVPI.
# Every check prints PASS/FAIL with the largest difference. A package that is missing or will not load prints SKIP, never PASS;
# a comparison that cannot be computed (NA) is a FAIL.
suppressPackageStartupMessages(library(jsonlite))
fx <- fromJSON("hub/shared/tests/unit/hta-pooled-model-r-validation.json", simplifyVector = FALSE)
res <- list(); rec <- function(name, pkg, ok, diff) { res[[length(res) + 1]] <<- list(check = name, pkg = pkg, ok = ok, maxdiff = diff); cat(sprintf("%-60s %-8s %s  max diff %.3g\n", name, pkg, if (is.na(ok)) "SKIP" else if (ok) "PASS" else "FAIL", diff)) }
why <- list()
have <- function(p) tryCatch({ loadNamespace(p); TRUE }, error = function(e) { why[[p]] <<- conditionMessage(e); FALSE })
ok_if <- function(d, tol) isTRUE(is.finite(d) && d < tol)   # NA / NaN / Inf is a failure, never a pass
installed <- function(p) tryCatch(as.character(packageVersion(p)), error = function(e) "not installed")
cat(R.version.string, "\n")
for (p in c("heemod", "dampack", "BCEA", "voi", "mgcv", "jsonlite")) cat(sprintf("%-9s installed %-12s %s\n", p, installed(p), if (have(p)) "loads" else paste0("DOES NOT LOAD: ", gsub("[A-Za-z]:[^' ]*/(?=[^/]+/libs/)", "<R library>/", gsub("\\s+", " ", why[[p]]), perl = TRUE))))
cat("heemod counting names \"beginning\"/\"end\"/\"life-table\" are the ones used below; they are right from heemod 0.14.0 (installed:", installed("heemod"), ")\n")
# ---- heemod: deterministic cases ----
if (have("heemod")) {
  suppressPackageStartupMessages(library(heemod))
  for (i in seq_along(fx$det)) {
    s <- fx$det[[i]]$spec; e <- fx$det[[i]]$expected; st <- s$settings
    p0 <- s$baseline$pEvent; r <- exp(s$effect$logEst)
    p1 <- switch(s$effect$measure, HR = 1 - (1 - p0)^r, RR = min(1, p0 * r), OR = p0 * r / (1 - p0 + p0 * r))
    mk <- function(pe, drug) {
      tm <- define_transition(1 - pe - s$baseline$dBg, pe, s$baseline$dBg, 0, 1 - s$baseline$dProg, s$baseline$dProg, 0, 0, 1, state_names = c("Well", "Prog", "Dead"))
      define_strategy(transition = tm,
        Well = define_state(cost = s$costs$well + drug, qaly = s$utilities$well),
        Prog = define_state(cost = s$costs$prog, qaly = s$utilities$prog), Dead = define_state(cost = 0, qaly = 0))
    }
    # heemod's get_counts() are the counts AFTER the counting-method correction (n_t for "end", n_{t-1} for "beginning", the mean for
    # "life-table"), one row per cycle 1..N, so the raw trace of the page (t = 0..N) is compared under method = "end" (rows 1..N = t 1..N).
    # heemod never discounts unless a state value uses discount(), which the page's convention differs from anyway, so totals are
    # compared only where the page itself is undiscounted, with the page's own counting method.
    run <- function(method) suppressMessages(suppressWarnings(run_model(Int = mk(p1, s$costs$drugInt), Comp = mk(p0, s$costs$drugComp),
      parameters = define_parameters(zz = 0), cycles = st$horizon, cost = cost, effect = qaly, method = method, init = c(1, 0, 0))))
    m_end <- run("end")
    cn <- as.data.frame(get_counts(m_end)); cn <- cn[cn$.strategy_names == "Int", ]
    tr <- do.call(rbind, lapply(e$traceInt, unlist)); tr <- tr[-1, , drop = FALSE]   # page trace t = 1..N
    # explicit keys: every state must have exactly the cycles 1..N once each, then compare by cycle number
    got <- tryCatch(sapply(c("Well", "Prog", "Dead"), function(sn) {
      z <- cn[cn$state_names == sn, ]; stopifnot(identical(sort(z$model_time), as.integer(seq_len(st$horizon))) || identical(sort(as.numeric(z$model_time)), as.numeric(seq_len(st$horizon))))
      z$count[match(seq_len(st$horizon), z$model_time)] }, simplify = FALSE), error = function(e) NULL)
    if (!is.null(got)) got <- matrix(unlist(got), nrow = st$horizon, ncol = 3)   # a one-cycle horizon would otherwise give a bare vector
    dtr <- if (!is.null(got) && nrow(got) == nrow(tr) && all(is.finite(got))) max(abs(got - tr)) else NA
    rec(paste0("det ", i, " cohort trace t=1..N (intervention) vs heemod"), "heemod", ok_if(dtr, 1e-9), dtr)
    if (st$discountCosts == 0 && st$discountQalys == 0) {
      m <- run(st$counting)
      tot <- aggregate(value ~ .strategy_names + value_names, data = as.data.frame(get_values(m)), FUN = sum)
      # each of the four totals must exist exactly once, else the check is a failure (a missing group must not shrink the comparison)
      cmp <- function(strat, nm) { z <- tot$value[tot$.strategy_names == strat & tot$value_names == nm]; if (length(z) == 1 && is.finite(z)) z else NA_real_ }
      dd <- abs(c(cmp("Int", "cost") - e$costInt, cmp("Comp", "cost") - e$costComp, cmp("Int", "qaly") - e$qalyInt, cmp("Comp", "qaly") - e$qalyComp))
      d <- if (any(is.na(dd))) NA_real_ else max(dd)
      rec(paste0("det ", i, " totals (undiscounted, ", st$counting, ") vs heemod run_model"), "heemod", ok_if(d, 1e-8), d)
    }
  }
} else rec("heemod checks (package not available; nothing compared)", "heemod", NA, NA)
# ---- the page's own EVPPI on the stored draws (node; the engine is JavaScript) ----
page_evppi <- tryCatch(fromJSON(paste(system2("node", c("HTA/validation/pooled-model-page-evppi.mjs", "30000"), stdout = TRUE, stderr = FALSE), collapse = ""), simplifyVector = FALSE), error = function(e) NULL)
if (!is.null(page_evppi) && length(page_evppi) != length(fx$psa)) page_evppi <- NULL
if (is.null(page_evppi)) page_evppi <- vector("list", length(fx$psa))
# ---- dampack / BCEA / voi: PSA cases ----
for (i in seq_along(fx$psa)) {
  q <- fx$psa[[i]]; dC <- unlist(q$dC); dQ <- unlist(q$dQ); wtp <- unlist(q$wtp); evpi <- unlist(q$evpi); ceac_page <- unlist(q$ceac)
  if (have("dampack")) {
    ic <- as.data.frame(dampack::calculate_icers(cost = c(0, mean(dC)), effect = c(0, mean(dQ)), strategies = c("Comp", "Int")))
    got <- ic$ICER[ic$Strategy == "Int"]; d <- if (length(got) == 1) abs(got - q$icer) / abs(q$icer) else NA
    rec(paste0("psa ", i, " ICER of means vs dampack calculate_icers (relative)"), "dampack", ok_if(d, 1e-8), d)
    ps <- dampack::make_psa_obj(cost = data.frame(Comp = rep(0, length(dC)), Int = dC), effectiveness = data.frame(Comp = rep(0, length(dQ)), Int = dQ), parameters = data.frame(x = seq_along(dC)), strategies = c("Comp", "Int"))
    el <- dampack::calc_exp_loss(ps, wtp = wtp)   # expected loss per strategy and WTP; the smallest over strategies is the EVPI
    evpi_d <- sapply(wtp, function(w) { z <- el$Expected_Loss[abs(el$WTP - w) < 1e-9]; if (length(z) == 0) NA else min(z) })
    d <- max(abs(evpi_d - evpi)); rec(paste0("psa ", i, " EVPI = min expected loss vs dampack calc_exp_loss"), "dampack", ok_if(d, 1e-6), d)
    ce <- dampack::ceac(wtp = wtp, psa = ps)
    pi <- sapply(wtp, function(w) { z <- ce$Proportion[ce$Strategy == "Int" & abs(ce$WTP - w) < 1e-9]; if (length(z) == 1) z else NA })
    d <- max(abs(pi - ceac_page)); rec(paste0("psa ", i, " P(cost-effective, Int) vs dampack ceac"), "dampack", ok_if(d, 1e-12), d)
  } else rec(paste0("psa ", i, " dampack (package not available; nothing compared)"), "dampack", NA, NA)
  if (have("BCEA")) {
    suppressPackageStartupMessages(library(BCEA))
    b <- BCEA::bcea(e = cbind(Comp = 0, Int = dQ), c = cbind(Comp = 0, Int = dC), ref = 2, interventions = c("Comp", "Int"), Kmax = max(wtp), k = wtp)
    bi <- if (!is.null(b$ICER)) as.numeric(b$ICER)[1] else NA; d <- abs(bi - q$icer) / abs(q$icer)
    rec(paste0("psa ", i, " ICER vs BCEA bcea()$ICER (relative)"), "BCEA", ok_if(d, 1e-8), d)
    ev <- b$evi[match(wtp, b$k)]; d <- max(abs(ev - evpi)); rec(paste0("psa ", i, " EVPI vs BCEA evi"), "BCEA", ok_if(d, 1e-6), d)
    pc <- b$ceac[match(wtp, b$k)]; d <- max(abs(pc - ceac_page)); rec(paste0("psa ", i, " CEAC vs BCEA ceac"), "BCEA", ok_if(d, 1e-12), d)
  } else rec(paste0("psa ", i, " BCEA (package not available; nothing compared)"), "BCEA", NA, NA)
  if (have("voi")) {
    # EVPPI of the pooled log effect at WTP 30000. First reference: the same regression estimator
    # coded by hand (voi's default for one parameter is mgcv::gam(nb ~ te(x, bs = "cr")), fitted per strategy), and the value must lie
    # between 0 and the EVPI at the same WTP.
    k0 <- 30000; ik <- match(k0, wtp)
    nb <- cbind(Comp = 0, Int = dQ * k0 - dC); pars <- data.frame(logEffect = sapply(q$draws, function(dr) dr$logEffect))
    ev <- voi::evppi(nb, pars, pars = "logEffect")
    fit <- sapply(1:2, function(j) fitted(mgcv::gam(y ~ te(x, bs = "cr"), data = data.frame(y = nb[, j], x = pars$logEffect))))
    ref <- mean(apply(fit, 1, max)) - max(colMeans(fit)); d <- abs(ev$evppi - ref)
    rec(paste0("psa ", i, " EVPPI (log effect, WTP 30000) vs hand-coded mgcv regression: ", signif(ev$evppi, 6)), "voi", ok_if(d, 1e-6 * max(1, abs(ref))), d)
    # the page's own EVPPI (HTA/src/engine/evppi.js, an unpenalised cubic regression spline, 400 draws) on the same draws. A different smoother from voi's
    # penalised gam, so the two are two estimates of one quantity from the same sample: agreement is judged against the EVPI at that WTP, not at machine precision.
    pg <- page_evppi[[i]]
    if (is.null(pg)) rec(paste0("psa ", i, " EVPPI voi vs page evppi.js (node not available; nothing compared)"), "voi", NA, NA)
    else { d <- abs(ev$evppi - pg$evppi)
      rec(paste0("psa ", i, " EVPPI voi ", signif(ev$evppi, 5), " vs page evppi.js ", signif(pg$evppi, 5), " (within 10% of EVPI ", signif(evpi[ik], 5), ")"), "voi", pg$n == length(dC) && pg$wtp == k0 && ok_if(d, 0.10 * evpi[ik]), d) }
    ub <- evpi[ik]; viol <- max(0, -ev$evppi, ev$evppi - ub)
    rec(paste0("psa ", i, " 0 <= EVPPI <= EVPI at WTP 30000 (EVPI ", signif(ub, 6), ")"), "voi", is.finite(ub) && is.finite(ev$evppi) && viol <= 1e-6 * max(1, ub), viol)
  } else rec(paste0("psa ", i, " voi (package not available; nothing compared)"), "voi", NA, NA)
}
writeLines(toJSON(list(R = R.version.string, results = res), auto_unbox = TRUE, digits = NA, null = "null"), "HTA/validation/pooled-model-real-packages-result.json")
cat("\nPASS", sum(sapply(res, function(r) isTRUE(r$ok))), " FAIL", sum(sapply(res, function(r) identical(r$ok, FALSE))), " SKIP", sum(sapply(res, function(r) is.na(r$ok))), "\n")
quit(status = if (any(sapply(res, function(r) identical(r$ok, FALSE)))) 1 else 0)
