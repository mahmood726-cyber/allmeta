# HTA Base Case (allmeta HTA page) — independent check in R.
# Generated 2026-12-23T21:13:25.632Z from the page's CURRENT model and its last base-case run.
# Markov cohort re-implemented in base R following the page's documented conventions:
#   rewards at time points t = 0..N, weights by within-cycle method (trapezoidal: 0.5 at t = 0 and N),
#   discount factor (1 + r)^-(t * cycle_length) per time point, transition-matrix clamp/complement/
#   row-sum rules. The P43 pack validated discounted totals against this formula in R and the cohort
#   traces against heemod 1.1.0 at 1e-9. heemod discounts each cycle's average from the start of the
#   cycle, so heemod's own discounted totals differ by design (up to 2.9% in the pack). This script
#   does not compute them: its optional heemod section (if heemod is installed) rebuilds the cohort
#   traces only, with zero-reward states, and compares them with the page at 1e-9.
# Expressions are translated from the page's own parse tree (fully parenthesised).
# Run with: Rscript --vanilla hta-basecase-check.R

tol_engine <- 1.0000000000000001e-9   # the page engine's mass/normalisation tolerance
settings <- list(time_horizon = 40, cycle_length = 1, r_costs = 0.035000000000000003, r_qalys = 0.035000000000000003, starting_age = 55, within_cycle = "trapezoidal")

# ---- the model (parameters, states, transitions, strategies) ----
params <- list(
  "p_progression_drugA" = list(kind = "num", value = 0.14999999999999999),
  "p_progression_soc" = list(kind = "num", value = 0.25000000000000000),
  "p_death_stable" = list(kind = "num", value = 0.020000000000000000),
  "p_death_progressed" = list(kind = "num", value = 0.14999999999999999),
  "c_drugA" = list(kind = "num", value = 5000),
  "c_soc" = list(kind = "num", value = 1000),
  "c_progressed" = list(kind = "num", value = 8000),
  "u_stable" = list(kind = "num", value = 0.84999999999999998),
  "u_progressed" = list(kind = "num", value = 0.59999999999999998)
)
names(params) <- c("p_progression_drugA", "p_progression_soc", "p_death_stable", "p_death_progressed", "c_drugA", "c_soc", "c_progressed", "u_stable", "u_progressed")
states <- list(
  list(id = "stable", label = "Stable Disease", init = 1, cost = list(kind = "id", value = "c_drugA"), utility = list(kind = "id", value = "u_stable")),
  list(id = "progressed", label = "Progressed Disease", init = 0, cost = list(kind = "id", value = "c_progressed"), utility = list(kind = "id", value = "u_progressed")),
  list(id = "dead", label = "Dead", init = 0, cost = list(kind = "num", value = 0), utility = list(kind = "num", value = 0))
)
transitions <- list(
  list(id = "stable_to_stable", from = "stable", to = "stable", p = list(kind = "expr", value = function() ((((1) - (.v("p_progression_drugA")))) - (.v("p_death_stable"))))),
  list(id = "stable_to_progressed", from = "stable", to = "progressed", p = list(kind = "id", value = "p_progression_drugA")),
  list(id = "stable_to_dead", from = "stable", to = "dead", p = list(kind = "id", value = "p_death_stable")),
  list(id = "progressed_to_progressed", from = "progressed", to = "progressed", p = list(kind = "expr", value = function() ((1) - (.v("p_death_progressed"))))),
  list(id = "progressed_to_dead", from = "progressed", to = "dead", p = list(kind = "id", value = "p_death_progressed")),
  list(id = "dead_to_dead", from = "dead", to = "dead", p = list(kind = "num", value = 1))
)
strategies <- list(
  "drug_a" = list(label = "Drug A", comparator = FALSE, overrides = list("p_progression_drugA" = list(kind = "str", value = list(kind = "id", value = "p_progression_drugA")))),
  "soc" = list(label = "Standard of Care", comparator = TRUE, overrides = list("c_drugA" = list(kind = "str", value = list(kind = "id", value = "c_soc")), "p_progression_drugA" = list(kind = "str", value = list(kind = "id", value = "p_progression_soc"))))
)

# ---- what the page computed / displayed ----
page <- list(
  strategies = list(
    "drug_a" = list(total_costs = 55413.387422670647, total_qalys = 6.3163584890627575, trace = list("stable" = c(1, 0.82999999999999996, 0.68889999999999996, 0.57178699999999993, 0.47458320999999992, 0.39390406429999991, 0.32694037336899989, 0.27136050989626992, 0.22522922321390401, 0.18694025526754032, 0.15516041187205845, 0.12878314185380851, 0.10689000773866106, 0.088718706423088670, 0.073636526331163590, 0.061118316854865774, 0.050728202989538590, 0.042104408481317031, 0.034946659039493136, 0.029005727002779303, 0.024074753412306821, 0.019982045332214662, 0.016585097625738170, 0.013765631029362679, 0.011425473754371022, 0.0094831432161279483, 0.0078710088693861972, 0.0065329373615905430, 0.0054223380101201509, 0.0045005405483997249, 0.0037354486551717716, 0.0031004223837925705, 0.0025733505785478332, 0.0021358809801947016, 0.0017727812135616022, 0.0014714084072561296, 0.0012212689780225876, 0.0010136532517587477, 0.00084133219895976053, 0.00069830572513660124, 0.00057959375186337895), "progressed" = c(0, 0.14999999999999999, 0.25200000000000000, 0.31753500000000001, 0.35567280000000001, 0.37350936149999997, 0.37656856691999996, 0.36912433788734994, 0.35445976368868792, 0.33507518261747032, 0.31285494351498083, 0.28920076376854248, 0.26513812048133234, 0.24140090356993163, 0.21849857399790518, 0.19676926684789392, 0.17642162434893968, 0.15756761114502951, 0.14024813074547263, 0.12445290998957570, 0.11013583254155623, 0.097226670672168822, 0.085639976871175708, 0.075281744984360077, 0.066054327891110459, 0.057859999770599538, 0.050603471287428793, 0.044193601924722402, 0.038544502240252625, 0.033576177605732754, 0.029214832047132801, 0.025392924538338645, 0.022049049215156734, 0.019127694419665397, 0.016578922403744794, 0.014358001225217316, 0.012425012302523138, 0.010744450803848055, 0.0092848311710346590, 0.0080183063252234239, 0.0069203062352104008), "dead" = c(0, 0.020000000000000000, 0.059100000000000000, 0.11067800000000000, 0.16974399000000001, 0.23258657420000001, 0.29649105971099998, 0.35951515221637997, 0.42031101309740787, 0.47798456211498913, 0.53198464461296047, 0.58201609437764878, 0.62797187178000635, 0.66988039000697941, 0.70786489967093091, 0.74211241629724001, 0.77285017266152145, 0.80032798037365316, 0.82480521021503395, 0.84654136300764471, 0.86578941404613663, 0.88279128399561624, 0.89777492550308591, 0.91095262398627708, 0.92252019835451837, 0.93265685701327239, 0.94152551984318489, 0.94927346071368690, 0.95603315974962710, 0.96192328184586740, 0.96704971929769534, 0.97150665307786865, 0.97537760020629527, 0.97873642460013976, 0.98164829638269346, 0.98417059036752641, 0.98635371871945410, 0.98824189594439305, 0.98987383663000539, 0.99128338794963977, 0.99250010001292599))),
    "soc" = list(total_costs = 39547.129662717132, total_qalys = 5.2084508254467696, trace = list("stable" = c(1, 0.72999999999999998, 0.53289999999999993, 0.38901699999999995, 0.28398240999999996, 0.20730715929999996, 0.15133422628899998, 0.11047398519096999, 0.080646009189408091, 0.058871586708267906, 0.042976258297035573, 0.031372668556835966, 0.022902048046490254, 0.016718495073937883, 0.012204501403974655, 0.0089092860249014982, 0.0065037787981780939, 0.0047477585226700083, 0.0034658637215491061, 0.0025300805167308474, 0.0018469587772135185, 0.0013482799073658684, 0.00098424433237708398, 0.00071849836263527124, 0.00052450380472374798, 0.00038288777744833601, 0.00027950807753728528, 0.00020404089660221826, 0.00014894985451961932, 0.00010873339379932209, 0.000079375377473505122, 0.000057944025555658738, 0.000042299138655630878, 0.000030878371218610537, 0.000022541210989585690, 0.000016455084022397554, 0.000012012211336350214, 0.0000087689142755356554, 0.0000064013074211410282, 0.0000046729544174329508, 0.0000034112567247260542), "progressed" = c(0, 0.25000000000000000, 0.39500000000000002, 0.46897499999999998, 0.49588299999999996, 0.49249615249999995, 0.47044851944999994, 0.43771479810474995, 0.39967607468677996, 0.35988616578111499, 0.32062113759101468, 0.28327203152662139, 0.24862439393683716, 0.21705624685793415, 0.18867743359772848, 0.16342694390906287, 0.14114022382892880, 0.12159513495413400, 0.10454280434168139, 0.089727849620816466, 0.076901192306876712, 0.065827753155148591, 0.056290660158717767, 0.048093122218004374, 0.041058778475962530, 0.035031087655749082, 0.029872146451748804, 0.025461201503370803, 0.021693031502015736, 0.018476314240343281, 0.015732050452741619, 0.013392086729198753, 0.011397759726207855, 0.0096986705519405848, 0.0082515895619541500, 0.0070194864304084234, 0.0059706772368527594, 0.0050780787041589332, 0.0043185591271039771, 0.0036723755848936655, 0.0031226874857639736), "dead" = c(0, 0.020000000000000000, 0.072099999999999997, 0.14200800000000000, 0.22013458999999999, 0.30019668820000001, 0.37821725426100000, 0.45181121670427998, 0.51967791612381187, 0.58124224751061704, 0.63640260411194960, 0.68535529991654254, 0.72847355801667246, 0.76622525806812780, 0.79911806499829674, 0.82766377006603553, 0.85235599737289303, 0.87365710652319595, 0.89199133193676949, 0.90774206986245265, 0.92125184891590972, 0.93282396693748548, 0.94272509550890504, 0.95118837941936030, 0.95841671771931369, 0.96458602456680254, 0.96984834547071386, 0.97433475760002697, 0.97815801864346463, 0.98141495236585741, 0.98418857416978489, 0.98654996924524563, 0.98855994113513657, 0.99027045107684086, 0.99172586922705630, 0.99296405848556923, 0.99401731055181097, 0.99491315238156564, 0.99567503956547498, 0.99632295146068905, 0.99687390125751141)))
  ),
  shown_int = "drug_a", shown_comp = "soc",
  icer = 14320.920669660536, dominance = "none",
  icer_strategy = "drug_a", comparator = "soc",
  text = list(icer = "GBP 14,321", costs_int = "GBP 55,413", costs_comp = "GBP 39,547", qalys_int = "6.316", qalys_comp = "5.208"),
  num = list(icer = 14321, costs_int = 55413, costs_comp = 39547)
)

# ---- expression helpers (page semantics: JavaScript numbers) ----
.ctx <- NULL
.undef <- function(n) structure(class = c("undefined_variable", "error", "condition"), list(message = paste("Undefined variable:", n), call = NULL))
.v <- function(n) { if (!exists(n, envir = .ctx, inherits = FALSE)) stop(.undef(n)); get(n, envir = .ctx, inherits = FALSE) }
.truthy <- function(x) !is.na(x) && x != 0
.js_div <- function(a, b) { if (b == 0) stop("Division by zero"); a / b }
.js_mod <- function(a, b) if (b == 0 || !is.finite(a)) NaN else if (!is.finite(b)) a else a - b * trunc(a / b)
.js_pow <- function(a, b) if (is.nan(b) || (abs(a) == 1 && is.infinite(b))) NaN else a^b
.js_and <- function(a, b) if (.truthy(a)) as.numeric(.truthy(b)) else 0
.js_or <- function(a, b) if (.truthy(a)) 1 else as.numeric(.truthy(b))
.js_round <- function(x) { if (!is.finite(x)) return(x); r <- floor(x); if (x - r >= 0.5) r + 1 else r }   # Math.round, exact (floor(x + 0.5) is not)
.js_min <- function(...) { x <- c(...); if (any(is.nan(x))) NaN else min(x) }
.js_max <- function(...) { x <- c(...); if (any(is.nan(x))) NaN else max(x) }
.rate_to_prob <- function(rate, time = 1) 1 - exp(-rate * time)
.prob_to_rate <- function(prob, time = 1) -log(1 - prob) / time
.odds_to_prob <- function(odds) odds / (1 + odds)
.prob_to_odds <- function(prob) prob / (1 - prob)
.clamp <- function(x, lo, hi) .js_max(lo, .js_min(hi, x))
# evaluate one expression item; returns list(ok, value, retry)
.eval_item <- function(it) {
  if (it$kind == "num") return(list(ok = TRUE, value = it$value, retry = FALSE))
  if (it$kind == "id") {
    if (exists(it$value, envir = .ctx, inherits = FALSE)) return(list(ok = TRUE, value = get(it$value, envir = .ctx), retry = FALSE))
    return(list(ok = FALSE, value = 0, retry = TRUE))
  }
  if (it$kind == "expr") {
    f <- it$value
    return(tryCatch(list(ok = TRUE, value = suppressWarnings(as.numeric(f())), retry = FALSE),
      undefined_variable = function(e) list(ok = FALSE, value = 0, retry = TRUE),
      error = function(e) list(ok = FALSE, value = 0, retry = FALSE)))
  }
  list(ok = FALSE, value = 0, retry = FALSE)   # empty / unparseable / not an expression
}
# parameter maps: repeated passes, unresolved -> 0, non-finite -> 0 (page rule for parameters)
.resolve_map <- function(items) {
  pending <- names(items)
  for (pass in seq_len(max(1, 2 * length(items)))) {
    if (!length(pending)) break
    progress <- FALSE
    for (id in pending) {
      r <- .eval_item(items[[id]])
      if (r$ok && items[[id]]$kind == "expr" && !is.finite(r$value)) r <- list(ok = FALSE, value = 0, retry = FALSE)
      if (r$ok || !r$retry) { assign(id, if (r$ok) r$value else 0, envir = .ctx); pending <- setdiff(pending, id); progress <- TRUE }
    }
    if (!progress) break
  }
  for (id in pending) assign(id, 0, envir = .ctx)
}
.context <- function(strategy, cycle) {
  .ctx <<- new.env(parent = emptyenv())
  cl <- settings$cycle_length
  assign("cycle", cycle, .ctx); assign("time", cycle * cl, .ctx)
  age0 <- settings$starting_age
  assign("age", age0 + cycle * cl, .ctx)
  ov <- strategy$overrides
  base_str <- list()
  for (id in names(params)) {
    p <- params[[id]]
    if (p$kind == "num") assign(id, p$value, .ctx) else if (!(id %in% names(ov))) base_str[[id]] <- p$value
  }
  if (length(base_str)) .resolve_map(base_str)
  ov_str <- list()
  for (id in names(ov)) { o <- ov[[id]]; if (o$kind == "num") assign(id, o$value, .ctx) else if (o$kind == "str") ov_str[[id]] <- o$value }
  if (length(ov_str)) .resolve_map(ov_str)
}
.state_value <- function(it, fallback) {
  if (it$kind == "num") return(it$value)
  if (it$kind == "default") return(fallback)
  if (it$kind %in% c("id", "expr")) {
    if (it$kind == "id") { if (exists(it$value, envir = .ctx, inherits = FALSE)) return(get(it$value, envir = .ctx)); return(fallback) }
    r <- .eval_item(it); return(if (r$ok) r$value else fallback)
  }
  fallback
}
.matrix <- function(sn) {
  k <- length(sn); M <- matrix(0, k, k, dimnames = list(sn, sn))
  for (t in transitions) {
    if (t$p$kind == "complement") next
    r <- if (t$p$kind == "num") t$p$value else { e <- .eval_item(t$p); if (e$ok) e$value else 0 }
    r <- max(0, min(1, r))
    if (t$from %in% sn && t$to %in% sn) M[t$from, t$to] <- r
  }
  for (t in transitions) if (t$p$kind == "complement" && t$from %in% sn && t$to %in% sn)
    M[t$from, t$to] <- max(0, 1 - sum(M[t$from, setdiff(sn, t$to)]))
  for (i in sn) {
    M[i, which(M[i, ] < 0)] <- 0
    s <- sum(M[i, ])
    if (isTRUE(s < 1e-6)) { M[i, ] <- 0; M[i, i] <- 1 }
    else if (isTRUE(abs(s - 1) > 1e-6)) { if (s > 1) M[i, ] <- M[i, ] / s else M[i, i] <- M[i, i] + (1 - s) }
    s2 <- sum(M[i, ])
    if (isTRUE(s2 > 1e-6) && isTRUE(abs(s2 - 1) > tol_engine)) M[i, ] <- M[i, ] / s2
  }
  M
}
run_strategy <- function(sid) {
  strat <- strategies[[sid]]; sn <- vapply(states, function(s) s$id, "")
  N <- min(ceiling(settings$time_horizon / settings$cycle_length), 10000)
  d <- vapply(states, function(s) s$init, 0); names(d) <- sn
  tot <- sum(d); if (abs(tot - 1) > 1e-9 && tot > 0) d <- d / tot; if (tot == 0) d[1] <- 1
  cl <- settings$cycle_length; trace <- matrix(NA_real_, N + 1, length(sn), dimnames = list(NULL, sn))
  cost <- 0; qaly <- 0; mats <- list()
  for (cyc in 0:N) {
    .context(strat, cyc)
    trace[cyc + 1, ] <- d
    w <- switch(settings$within_cycle,
      trapezoidal = if (cyc == 0 || cyc == N) 0.5 else 1,
      end = if (cyc == 0) 0 else 1,
      if (cyc == N) 0 else 1)   # start / none / other
    cc <- 0; qq <- 0
    for (s in states) {
      occ <- d[[s$id]]; if (isTRUE(occ <= 0)) next   # page skips unoccupied states (NaN is not skipped)
      cc <- cc + occ * .state_value(s$cost, 0) * cl * w
      qq <- qq + occ * .state_value(s$utility, 1) * cl * w
    }
    df_c <- if (settings$r_costs <= 0) 1 else (1 + settings$r_costs)^-(cyc * cl)
    df_q <- if (settings$r_qalys <= 0) 1 else (1 + settings$r_qalys)^-(cyc * cl)
    cost <- cost + cc * df_c; qaly <- qaly + qq * df_q
    if (cyc < N) {
      M <- .matrix(sn); mats[[cyc + 1]] <- M
      nd <- as.vector(d %*% M); names(nd) <- sn
      m <- sum(nd); if (m > tol_engine && abs(m - 1) > tol_engine) nd <- nd / m
      d <- nd
    }
  }
  list(total_costs = cost, total_qalys = qaly, trace = trace, mats = mats, N = N)
}

# ---- run every strategy ----
cat(R.version.string, "\n")
R <- lapply(setNames(names(strategies), names(strategies)), run_strategy)
comp_id <- names(strategies)[vapply(strategies, function(s) isTRUE(s$comparator), TRUE)][1]
icer_id <- setdiff(names(strategies), comp_id)[1]
dc <- R[[icer_id]]$total_costs - R[[comp_id]]$total_costs; de <- R[[icer_id]]$total_qalys - R[[comp_id]]$total_qalys
icer <- NA_real_; dom <- "none"
if (abs(de) < 1e-10) dom <- if (dc > 0) "more_costly_equal_effect" else if (dc < 0) "less_costly_equal_effect" else "equivalent" else
if (de > 0) { if (dc > 0) icer <- dc / de else dom <- "dominant" } else { if (dc > 0) dom <- "dominated" else icer <- dc / de }

# ---- compare ----
n_ok <- 0L; n_all <- 0L
chk <- function(name, pg, rv, ok, d = NA) {
  n_all <<- n_all + 1L; if (isTRUE(ok)) n_ok <<- n_ok + 1L
  cat(sprintf("%-40s page=%-18s R=%-18s |diff|=%-9s %s\n", name, pg, rv, if (is.na(d)) "-" else format(d, digits = 3), if (isTRUE(ok)) "OK" else "DIFF"))
}
rel_ok <- function(a, b) is.finite(a) && is.finite(b) && abs(a - b) <= 1e-9 * max(1, abs(b))
num <- function(x, dg = 10) format(x, digits = dg)
for (sid in names(R)) {
  pg <- page$strategies[[sid]]; rr <- R[[sid]]
  if (is.null(pg)) { chk(paste0(sid, ": strategy present"), "absent", "present", FALSE); next }
  chk(paste0(sid, ": total costs"), num(pg$total_costs), num(rr$total_costs), rel_ok(pg$total_costs, rr$total_costs), abs(pg$total_costs - rr$total_costs))
  chk(paste0(sid, ": total QALYs"), num(pg$total_qalys), num(rr$total_qalys), rel_ok(pg$total_qalys, rr$total_qalys), abs(pg$total_qalys - rr$total_qalys))
  dmax <- -Inf; okt <- TRUE
  for (s in colnames(rr$trace)) {
    v <- pg$trace[[s]]
    if (length(v) != nrow(rr$trace)) { okt <- FALSE; next }
    dmax <- max(dmax, abs(v - rr$trace[, s]))
  }
  chk(paste0(sid, ": trace (", nrow(rr$trace), " x ", ncol(rr$trace), ") max"), "page trace", "R trace", okt && dmax <= 1e-9, if (is.finite(dmax)) dmax else NA)
}
si <- page$shown_int; sc <- page$shown_comp
js_round <- .js_round
# The page shows QALYs with (x).toFixed(3): the exact binary value rounded, an exact tie going AWAY from
# zero ((2.0625).toFixed(3) = "2.063"); R's sprintf rounds an exact tie to even ("2.062"). Round the page's way.
js_to_fixed <- function(x, d) {
  if (is.na(x)) return("NaN")
  if (is.infinite(x)) return(if (x > 0) "Infinity" else "-Infinity")
  s <- if (x < 0) "-" else ""; a <- abs(x)
  t <- sprintf(paste0("%.", d + 1, "f"), a)
  tie <- substring(t, nchar(t)) == "5" && sprintf(paste0("%.", d + 40, "f"), a) == paste0(t, strrep("0", 39))
  if (!tie) return(paste0(s, sprintf(paste0("%.", d, "f"), a)))
  ch <- strsplit(substr(t, 1, nchar(t) - 1), "")[[1]]; i <- length(ch); carry <- TRUE
  while (carry && i >= 1) {
    if (ch[i] == ".") { i <- i - 1; next }
    if (ch[i] == "9") { ch[i] <- "0"; i <- i - 1 } else { ch[i] <- as.character(as.integer(ch[i]) + 1L); carry <- FALSE }
  }
  u <- paste0(if (carry) "1" else "", paste(ch, collapse = ""))
  paste0(s, sub("\\.$", "", u))
}
chk("shown: Total Costs (Intervention)", page$text$costs_int, js_round(R[[si]]$total_costs), isTRUE(page$num$costs_int == js_round(R[[si]]$total_costs)))
chk("shown: Total Costs (Comparator)", page$text$costs_comp, js_round(R[[sc]]$total_costs), isTRUE(page$num$costs_comp == js_round(R[[sc]]$total_costs)))
chk("shown: Total QALYs (Intervention)", page$text$qalys_int, js_to_fixed(R[[si]]$total_qalys, 3), page$text$qalys_int == js_to_fixed(R[[si]]$total_qalys, 3))
chk("shown: Total QALYs (Comparator)", page$text$qalys_comp, js_to_fixed(R[[sc]]$total_qalys, 3), page$text$qalys_comp == js_to_fixed(R[[sc]]$total_qalys, 3))
chk("ICER: strategy vs comparator", paste(page$icer_strategy, "vs", page$comparator), paste(icer_id, "vs", comp_id), page$icer_strategy == icer_id && page$comparator == comp_id)
chk("ICER: dominance", page$dominance, dom, page$dominance == dom)
if (!is.na(icer) || !is.na(page$icer)) {
  chk("ICER (full precision)", num(page$icer), num(icer), rel_ok(page$icer, icer), abs(page$icer - icer))
  chk("shown: ICER", page$text$icer, js_round(icer), isTRUE(page$num$icer == js_round(icer)))
} else chk("shown: ICER label", page$text$icer, dom, page$text$icer == dom)

# ---- heemod (P43 pack reference for the cohort trace), when installed ----
if (requireNamespace("heemod", quietly = TRUE)) {
  suppressPackageStartupMessages(library(heemod))   # heemod 1.1.0 run_model() fails unless the package is attached
  cat("heemod", as.character(packageVersion("heemod")), "installed: rebuilding the cohort traces with heemod\n")
  for (sid in names(R)) {
    rr <- R[[sid]]; sn <- colnames(rr$trace); k <- length(sn)
    const <- length(rr$mats) > 0 && all(vapply(rr$mats, function(M) isTRUE(all(M == rr$mats[[1]])), TRUE))
    if (!const) { cat("  ", sid, ": transition matrix changes over time; heemod trace check not run\n"); next }
    if (k < 2) { cat("  ", sid, ": heemod refuses a one-state model; heemod trace check not run\n"); next }
    hs <- paste0("S", seq_len(k))
    tm <- do.call(heemod::define_transition, c(as.list(as.vector(t(rr$mats[[1]]))), list(state_names = hs)))
    st <- lapply(hs, function(h) heemod::define_state(cost = 0, effect = 0)); names(st) <- hs
    strat <- do.call(heemod::define_strategy, c(list(transition = tm), st))
    # method = "end": heemod's counts at the end of cycles 1..N (the start vector is t = 0)
    res <- suppressMessages(suppressWarnings(heemod::run_model(s = strat, parameters = heemod::define_parameters(alm_unused = 0),
      cycles = rr$N, init = unname(rr$trace[1, ]), cost = cost, effect = effect, method = "end")))
    cn <- as.data.frame(heemod::get_counts(res))
    ht <- sapply(hs, function(h) { x <- cn[cn$state_names == h, ]; c(rr$trace[1, which(hs == h)], x$count[order(x$model_time)]) })
    dmax <- max(abs(ht - page$strategies[[sid]]$trace[sn] |> as.data.frame() |> as.matrix()))
    chk(paste0(sid, ": trace vs heemod (", nrow(ht), " x ", k, ") max"), "page trace", "heemod trace", dmax <= 1e-9, dmax)
  }
} else cat("heemod is not installed here: the heemod trace check did not run (install heemod 1.1.0 to run it).\n")
cat(if (n_ok == n_all) sprintf("MATCH %d/%d\n", n_ok, n_all) else sprintf("MISMATCH %d/%d\n", n_ok, n_all))

