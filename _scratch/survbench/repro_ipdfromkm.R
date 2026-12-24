# Reproduction of the IPDfromKM 0.1.10 rows of ipdfromkm_survival_flexsurv_register.md (K1-K13),
# the comparison with the original Guyot (2012) algorithm (G rows) and faults the audit did not list (M rows).
# Run:  Rscript repro_ipdfromkm.R [outdir]
# Native R: uses the installed IPDfromKM. Without it (webR development only) set IPDFROMKM_SRC to the package's
# R/ folder; survfit is then a small stand-in and the rows that need survival/ggplot2 are skipped.
args <- commandArgs(trailingOnly = TRUE)
outdir <- if (length(args) >= 1) args[1] else Sys.getenv("SURV_OUT", ".")
dir.create(outdir, showWarnings = FALSE, recursive = TRUE)
options(width = 150, warn = 1)
suppressMessages(library(dplyr))
native <- requireNamespace("IPDfromKM", quietly = TRUE)
if (native) {
  suppressMessages(library(survival)); suppressMessages(library(IPDfromKM))
  cat("IPDfromKM", as.character(packageVersion("IPDfromKM")), "| survival", as.character(packageVersion("survival")), "|", R.version.string, "\n")
} else {
  src <- Sys.getenv("IPDFROMKM_SRC"); stopifnot(nzchar(src))
  Surv <- function(time, status) list(time = time, status = status)
  survfit <- function(formula, data) {
    o <- order(data$time); t <- data$time[o]; s <- data$status[o]
    ut <- sort(unique(t)); n <- sapply(ut, function(x) sum(t >= x)); d <- sapply(ut, function(x) sum(t == x & s == 1))
    list(time = ut, surv = cumprod(1 - d / n))
  }
  source(file.path(src, "preprocess.R")); source(file.path(src, "getIPD.R"))
  cat("DEVELOPMENT MODE (sourced IPDfromKM R files, stand-in survfit) |", R.version.string, "\n")
}
res <- list()
row <- function(id, status, text) {
  cat(sprintf("\n[%s] %s\n    %s\n", id, status, text))
  res[[length(res) + 1]] <<- data.frame(row = id, status = status, detail = text, stringsAsFactors = FALSE)
}
try_msg <- function(expr) tryCatch({ force(expr); "no error" }, error = function(e) paste("ERROR:", conditionMessage(e)))
quiet <- function(expr) suppressWarnings(suppressMessages(expr))

# ---------------------------------------------------------------- fixture: one simulated arm with known truth
set.seed(20261224)
N <- 200
ev <- rexp(N, rate = 0.035); ce <- runif(N, 0, 60); adm <- 36
time <- round(pmin(ev, ce, adm), 2); status <- as.integer(ev <= pmin(ce, adm))
time[time == 0] <- 0.01
truth <- data.frame(time = time, status = status)
km_true <- function(d) {
  ut <- sort(unique(d$time[d$status == 1])); n <- sapply(ut, function(x) sum(d$time >= x)); dd <- sapply(ut, function(x) sum(d$time == x & d$status == 1))
  data.frame(time = ut, surv = cumprod(1 - dd / n))
}
km <- km_true(truth)
# "digitised" curve: the exact Kaplan-Meier value after each drop, plus the end of follow-up
curve <- rbind(data.frame(time = 0, surv = 1), km, data.frame(time = max(truth$time), surv = min(km$surv)))
curve <- curve[!duplicated(curve), ]
nar <- function(tt) sapply(tt, function(x) sum(truth$time >= x))
t_even <- seq(0, 36, 6); t_uneven <- c(0, 3, 6, 36)
true_events <- sum(truth$status); true_cens <- N - true_events
cens_in <- function(a, b) sum(truth$status == 0 & truth$time >= a & truth$time < b)
cat(sprintf("\nFixture: N %d, events %d, censored %d (of which %d at or after month 6, %d reach month 36); curve points %d\n",
            N, true_events, true_cens, sum(truth$status == 0 & truth$time >= 6), sum(truth$time >= 36), nrow(curve)))
cat("At risk, even table  :", paste(t_even, nar(t_even), sep = ":", collapse = "  "), "\n")
cat("At risk, uneven table:", paste(t_uneven, nar(t_uneven), sep = ":", collapse = "  "), "\n")
fix <- list(N = N, events = true_events, curve = curve, t_even = t_even, n_even = nar(t_even), t_uneven = t_uneven, n_uneven = nar(t_uneven))
num <- function(x) paste0("[", paste(format(x, digits = 15, trim = TRUE), collapse = ","), "]")
writeLines(c("{", sprintf('"N": %d, "events": %d, "censored": %d,', N, true_events, true_cens),
             sprintf('"curve_time": %s,', num(curve$time)), sprintf('"curve_surv": %s,', num(curve$surv)),
             sprintf('"truth_time": %s,', num(truth$time)), sprintf('"truth_status": %s,', num(truth$status)),
             sprintf('"t_even": %s, "n_even": %s,', num(t_even), num(nar(t_even))),
             sprintf('"t_uneven": %s, "n_uneven": %s', num(t_uneven), num(nar(t_uneven))), "}"),
           file.path(outdir, "fixture_arm.json"))
cat("fixture checksum (sum of time*surv, 12 digits):", format(sum(curve$time * curve$surv), digits = 12), "\n")

run <- function(trisk, nrisk, tot = NULL, totalpts = NULL, cv = curve, maxy = 1) {
  prep <- quiet(preprocess(cv, trisk = trisk, nrisk = nrisk, totalpts = totalpts, maxy = maxy))
  quiet(getIPD(prep, armID = 1, tot.events = tot))
}
sm <- function(g) c(n = nrow(g$IPD), events = sum(g$IPD$status == 1), censored = sum(g$IPD$status == 0))
out_table <- list()
note <- function(label, g) { s <- sm(g); out_table[[length(out_table) + 1]] <<- data.frame(case = label, n = s[1], events = s[2], censored = s[3]); s }

# ---------------------------------------------------------------- K1 tot.events
k1 <- sapply(c(105, true_events, 135), function(te) note(paste0("K1 even table tot.events=", te), run(t_even, nar(t_even), tot = te))["events"])
k1n <- note("K1 even table tot.events=NULL", run(t_even, nar(t_even)))["events"]
k1b <- sapply(c(105, true_events, 135), function(te) note(paste0("K1 no table totalpts=200 tot.events=", te), run(NULL, NULL, tot = te, totalpts = N))["events"])
row("K1", if (length(unique(k1)) == 1 && k1b[1] != 105) "ran: reproduced" else "ran: differs from the register",
    sprintf("True events %d. With the 7-row risk table, tot.events = 105 / %d / 135 gave %s reconstructed events (NULL gave %d). Without a risk table (totalpts = 200) the same three gave %s.",
            true_events, true_events, paste(k1, collapse = " / "), k1n, paste(k1b, collapse = " / ")))

# ---------------------------------------------------------------- K2 last-interval censoring, uneven table
g_even <- run(t_even, nar(t_even)); g_un <- run(t_uneven, nar(t_uneven))
s_even <- note("K2 even table", g_even); s_un <- note("K2 uneven table 0,3,6,36", g_un)
last_un <- tail(g_un$riskmat, 1); prev <- g_un$riskmat
row("K2", if (abs(s_un["censored"] - true_cens) > abs(s_even["censored"] - true_cens)) "ran: reproduced in kind (see K2b for the rule in isolation)" else "ran: differs from the register",
    sprintf("True censored %d (events %d). Even table 0,6,..,36: %d censored, %d events. Uneven table 0,3,6,36: %d censored, %d events. In the uneven run the intervals hold censor.hat = %s; the last-interval rule is mean(earlier censor counts) x (last curve time - last risk time) / (width of the one preceding interval).",
            true_cens, true_events, s_even["censored"], s_even["events"], s_un["censored"], s_un["events"], paste(prev$censor.hat, collapse = ", ")))
# a cleaner demonstration: risk table that stops early, intervals of different width (0, 3, 6 then curve to 36)
t_stop <- c(0, 3, 6); g_stop <- run(t_stop, nar(t_stop)); s_stop <- note("K2 table 0,3,6 (curve runs to 36)", g_stop)
t_stop2 <- c(0, 2, 4, 6); g_stop2 <- run(t_stop2, nar(t_stop2)); s_stop2 <- note("K2 table 0,2,4,6 (curve runs to 36)", g_stop2)
t_stop3 <- c(0, 5, 6); g_stop3 <- run(t_stop3, nar(t_stop3)); s_stop3 <- note("K2 table 0,5,6 (curve runs to 36)", g_stop3)
row("K2b", "ran: extra evidence",
    sprintf("Same curve, risk table ending at month 6 (true censored after month 6: %d; true events %d). Table 0,3,6: %d events, last-interval censored %s. Table 0,2,4,6: %d events, %s. Table 0,5,6: %d events, %s. The last interval is the same in all three (month 6 to 36, same number at risk); only the width of the preceding interval differs (3, 2, 1).",
            sum(truth$status == 0 & truth$time >= 6), true_events, s_stop["events"], tail(g_stop$riskmat$censor.hat, 1), s_stop2["events"], tail(g_stop2$riskmat$censor.hat, 1),
            s_stop3["events"], tail(g_stop3$riskmat$censor.hat, 1)))

# ---------------------------------------------------------------- K3 risk table not starting at 0
g3 <- run(t_even[-1], nar(t_even)[-1]); s3 <- note("K3 even table without the time-0 row", g3)
row("K3", if (s3["n"] < N) "ran: reproduced" else "ran: differs from the register",
    sprintf("Dropping the time-0 row (table starts 6:%d) returned %d patients (%d events) instead of %d (%d events). No warning or error.", nar(6), s3["n"], s3["events"], N, true_events))

# ---------------------------------------------------------------- K4 character armID
prep <- quiet(preprocess(curve, trisk = t_even, nrisk = nar(t_even), maxy = 1))
m4 <- try_msg(quiet(getIPD(prep, armID = "A")))
row("K4", if (grepl("ERROR", m4)) "ran: reproduced" else "ran: differs from the register", sprintf('getIPD(prep, armID = "A"): %s', m4))

# ---------------------------------------------------------------- K5 max absolute error is the signed maximum
pts <- g_even$Points
mx_reported <- g_even$precision[["max_abserror"]]; mx_true <- max(abs(pts$diff))
# a reconstruction whose differences are all <= 0: curve that sits above what whole patients can give
cv5 <- data.frame(time = 0:10, surv = c(1, 0.957, 0.913, 0.871, 0.826, 0.783, 0.741, 0.697, 0.652, 0.611, 0.567))
g5 <- run(NULL, NULL, totalpts = 12, cv = cv5); d5 <- g5$Points$diff
row("K5", if (g5$precision[["max_abserror"]] < max(abs(d5)) || mx_reported < mx_true) "ran: reproduced" else "ran: differs from the register",
    sprintf("Small cohort (12 patients, 11 curve points): differences estimated - read-in range %.3f to %.3f; reported max_abserror %.3f, true largest absolute difference %.3f. Main fixture: reported %.3f, true %.3f. Source: max_ae <- round(max(dat$diff), 3).",
            min(d5), max(d5), g5$precision[["max_abserror"]], max(abs(d5)), mx_reported, mx_true))

# ---------------------------------------------------------------- K6, K7 plot legend and band (needs ggplot2)
if (native && requireNamespace("ggplot2", quietly = TRUE)) {
  suppressMessages(library(ggplot2))
  dat <- g_even$Points
  p1 <- ggplot(data = dat, aes(x = time)) + geom_line(aes(y = surv, color = "black")) + geom_point(aes(y = estsurv, color = "red")) +
    scale_color_manual(labels = c("Estimated", "Read-in"), values = c("black", "red"))   # the package's own layers and scale
  sc <- p1$scales$get_scales("colour"); b <- ggplot_build(p1)
  sc2 <- b$plot$scales$get_scales("colour"); br <- sc2$get_breaks(); lb <- sc2$get_labels()
  row("K6", if (identical(as.character(lb[br == "black"]), "Estimated")) "ran: reproduced" else "ran: differs from the register",
      sprintf("plot.getKM draws the read-in curve (y = surv) with the colour key \"black\" and the reconstructed points (y = estsurv) with \"red\"; the scale it builds maps %s. So the read-in line is labelled Estimated and the reconstructed points Read-in.",
              paste(br, "->", lb, collapse = "; ")))
} else row("K6", "by reading (not run here)", "scale_color_manual(labels = c('Estimated','Read-in')) with keys 'black' (read-in line) and 'red' (reconstructed points).")
rm5 <- sqrt(sum(pts$diff^2) / (nrow(pts) - 1))
row("K7", "by reading, numbers computed", sprintf("plot.getKM: lwr = surv - 5*rmse, upr = surv + 5*rmse, subtitle 'Shadow area covers 99%% CI of the estimation.' On the main fixture rmse = %.4f, so the band is +/- %.4f at every time, whatever the number at risk. It is not built from any standard error.", rm5, 5 * rm5))

# ---------------------------------------------------------------- K8 KS test ignores pairing
ks1 <- suppressWarnings(ks.test(pts$estsurv, pts$surv)); ks2 <- suppressWarnings(ks.test(rev(pts$estsurv), pts$surv))
bad <- pmin(1, pmax(0, rev(pts$surv))); ks3 <- suppressWarnings(ks.test(bad, pts$surv))
row("K8", if (isTRUE(all.equal(ks1$p.value, ks2$p.value)) && ks3$p.value > 0.99) "ran: reproduced" else "ran: differs from the register",
    sprintf("ks.test(estsurv, surv) on the main fixture: D %.4f, p %.4f; with estsurv in reverse time order: D %.4f, p %.4f (identical). A 'reconstruction' equal to the read-in curve reversed in time (survival rising from %.2f to 1) gives D %.4f, p %.4f, while its largest pointwise error is %.3f.",
            ks1$statistic, ks1$p.value, ks2$statistic, ks2$p.value, min(pts$surv), ks3$statistic, ks3$p.value, max(abs(bad - pts$surv))))

if (native) {
  # -------------------------------------------------------------- K9 logHR = NA with default arm labels
  data(Radiationdata)
  pr1 <- quiet(preprocess(dat = Radiationdata$radio, trisk = Radiationdata$trisk, nrisk = Radiationdata$nrisk.radio, maxy = 100))
  pr2 <- quiet(preprocess(dat = Radiationdata$radioplus, trisk = Radiationdata$trisk, nrisk = Radiationdata$nrisk.radioplus, maxy = 100))
  a1 <- quiet(getIPD(pr1))$IPD; a2 <- quiet(getIPD(pr2))$IPD                    # default armID = 1 for both
  fitm <- quiet(coxph(Surv(time, status) ~ treat, data = rbind(a1, a2)))
  lab <- paste("logHR = ", round(fitm$coefficients, 3), " (SE = ", round(fitm$var[[1]]^0.5, 3), ")", sep = "")
  pdf(NULL); m9 <- try_msg(quiet(survreport(a1, a2, arms = 2, interval = 6, showplots = TRUE))); dev.off()
  row("K9", if (grepl("NA", lab)) "ran: reproduced" else "ran: differs from the register",
      sprintf("Bundled Radiationdata, both arms from getIPD() with the default armID: the label survreport builds is '%s' (survreport itself: %s). With armID 0 and 1 the same data give logHR %.3f.",
              lab, m9, coef(quiet(coxph(Surv(time, status) ~ treat, data = rbind(quiet(getIPD(pr1, armID = 0))$IPD, quiet(getIPD(pr2, armID = 1))$IPD))))))
  # -------------------------------------------------------------- K10 last row assumed to be the longest time
  r_fwd <- quiet(survreport(a1, arms = 1, interval = 6, showplots = FALSE))$arm1$survprob
  r_rev <- tryCatch(quiet(survreport(a1[nrow(a1):1, ], arms = 1, interval = 6, showplots = FALSE))$arm1$survprob, error = function(e) conditionMessage(e))
  m10 <- try_msg(quiet(survreport(a1, arms = 1, interval = 10 * max(a1$time), showplots = FALSE)))
  row("K10", if (!identical(r_fwd, r_rev) && grepl("ERROR", m10)) "ran: reproduced" else "ran: differs from the register",
      sprintf("Landmark table rows, IPD as returned: %s. Same IPD with rows reversed: %s. interval longer than follow-up: %s",
              paste(rownames(r_fwd), collapse = ", "), if (is.character(r_rev)) paste("ERROR:", r_rev) else paste(rownames(r_rev), collapse = ", "), m10))
  # -------------------------------------------------------------- K11 ipd2 names never validated
  b2 <- a2; names(b2) <- c("t", "s", "g")
  m11 <- try_msg(quiet(survreport(a1, b2, arms = 2, showplots = FALSE)))
  b1 <- a1; names(b1) <- c("t", "s", "g"); m11b <- try_msg(quiet(survreport(b1, a2, arms = 2, showplots = FALSE)))
  row("K11", if (!grepl("exactly three columns", m11) && grepl("exactly three columns", m11b)) "ran: reproduced" else "ran: differs from the register",
      sprintf("Wrong column names in ipd1: %s. The same wrong names in ipd2: %s", m11b, m11))
  # -------------------------------------------------------------- K12 'Logrank' is the Cox score test
  i1 <- quiet(getIPD(pr1, armID = 0))$IPD; i2 <- quiet(getIPD(pr2, armID = 1))$IPD; both <- rbind(i1, i2)
  f12 <- quiet(coxph(Surv(time, status) ~ treat, data = both)); sd12 <- survdiff(Surv(time, status) ~ treat, data = both)
  p_sc <- summary(f12)$sctest[[3]]; p_lr <- 1 - pchisq(sd12$chisq, 1)
  row("K12", if (abs(p_sc - p_lr) > 1e-7) "ran: reproduced" else "ran: differs from the register",
      sprintf("Radiationdata, two arms: summary(coxph)$sctest p = %.5f (what survreport prints as 'Logrank test p-value'); survdiff log-rank p = %.5f. coxph with ties = 'breslow' score p = %.5f.",
              p_sc, p_lr, summary(quiet(coxph(Surv(time, status) ~ treat, data = both, ties = "breslow")))$sctest[[3]]))
} else for (k in c("K9", "K10", "K11", "K12")) row(k, "not run in development mode", "needs native survival")

# ---------------------------------------------------------------- K13 preprocess input checks
g13 <- tryCatch({ prep <- quiet(preprocess(curve, trisk = t_even, nrisk = nar(t_even))); quiet(getIPD(prep)) }, error = function(e) e)   # proportions, default maxy = 100
row("K13a", if (!inherits(g13, "error") && sum(g13$IPD$status) > 0.95 * N) "ran: reproduced" else "ran: differs from the register",
    if (inherits(g13, "error")) paste("ERROR:", conditionMessage(g13)) else
      sprintf("Curve in proportions with the default maxy = 100: no message; %d patients, %d events (truth %d), all events at time %s.", nrow(g13$IPD), sum(g13$IPD$status), true_events, paste(unique(g13$IPD$time[g13$IPD$status == 1]), collapse = ", ")))
m13b1 <- tryCatch({ g <- run(t_even, nar(t_even)[1:5]); sprintf("accepted: %d patients, %d events", sm(g)["n"], sm(g)["events"]) }, error = function(e) paste("ERROR:", conditionMessage(e)))
o <- c(1, 4, 2, 6, 3, 5, 7)
m13b2 <- tryCatch({ g <- run(t_even[o], nar(t_even)[o]); sprintf("accepted: %d patients, %d events", sm(g)["n"], sm(g)["events"]) }, error = function(e) paste("ERROR:", conditionMessage(e)))
row("K13b", if (grepl("accepted", m13b1) || grepl("accepted", m13b2)) "ran: reproduced" else "ran: differs from the register",
    sprintf("trisk of length 7 with nrisk of length 5: %s. trisk and nrisk shuffled together (times 0,18,6,30,12,24,36): %s. Truth: %d patients, %d events.", m13b1, m13b2, N, true_events))
m13c <- try_msg(quiet(preprocess(curve, trisk = t_even, nrisk = rep(0, 7), maxy = 1)))
row("K13c", if (grepl("TRUE/FALSE", m13c)) "ran: reproduced" else "ran: differs from the register", sprintf("nrisk all zero: %s", m13c))

# ================================================================ comparison with the original algorithm
# guyot2012(): the published algorithm of Guyot et al. (2012), transcribed from survHE 2.0.52 digitise() (which says
# "Adapted from Patricia Guyot (2012)"), with the file reading removed and tot.events exposed. Same inputs as getIPD:
# cleaned points and lower/upper indices from IPDfromKM::preprocess, so that only the algorithms differ.
guyot2012 <- function(prep, tot.events = "NA") {
  t.S <- prep[[1]]$time; S <- prep[[1]]$surv; rm <- prep[[2]]
  t.risk <- rm[, 4]; lower <- rm[, 2]; upper <- rm[, 3]; n.risk <- rm[, 5]
  n.int <- length(n.risk); n.t <- upper[n.int]
  n.censor <- rep(0, n.int); n.hat <- rep(n.risk[1] + 1, n.t + 1); cen <- d <- rep(0, n.t); KM.hat <- rep(1, n.t); last.i <- rep(1, n.int); sumdL <- 0
  spread <- function(nc, a, b, breaks) { cen.t <- a + (1:nc) * (b - a) / (nc + 1); hist(cen.t, breaks = breaks, plot = FALSE)$counts }
  if (n.int > 1) for (i in 1:(n.int - 1)) {
    n.censor[i] <- round(n.risk[i] * S[lower[i + 1]] / S[lower[i]] - n.risk[i + 1]); it <- 0
    while ((n.hat[lower[i + 1]] > n.risk[i + 1]) || ((n.hat[lower[i + 1]] < n.risk[i + 1]) && (n.censor[i] > 0))) {
      it <- it + 1; if (it > 1e5) stop("guyot2012: no convergence in interval ", i)
      if (n.censor[i] <= 0) { cen[lower[i]:upper[i]] <- 0; n.censor[i] <- 0 }
      if (n.censor[i] > 0) cen[lower[i]:upper[i]] <- spread(n.censor[i], t.S[lower[i]], t.S[lower[i + 1]], t.S[lower[i]:lower[i + 1]])
      n.hat[lower[i]] <- n.risk[i]; last <- last.i[i]
      for (k in lower[i]:upper[i]) {
        if (i == 1 & k == lower[i]) { d[k] <- 0; KM.hat[k] <- 1 } else { d[k] <- round(n.hat[k] * (1 - (S[k] / KM.hat[last]))); KM.hat[k] <- KM.hat[last] * (1 - (d[k] / n.hat[k])) }
        n.hat[k + 1] <- n.hat[k] - d[k] - cen[k]; if (d[k] != 0) last <- k
      }
      n.censor[i] <- n.censor[i] + (n.hat[lower[i + 1]] - n.risk[i + 1])
    }
    if (n.hat[lower[i + 1]] < n.risk[i + 1]) n.risk[i + 1] <- n.hat[lower[i + 1]]
    last.i[(i + 1)] <- last
  }
  lastint <- function() {
    if (n.censor[n.int] <= 0) { if (upper[n.int] > lower[n.int]) cen[lower[n.int]:(upper[n.int] - 1)] <<- 0; n.censor[n.int] <<- 0 }
    if (n.censor[n.int] > 0 && upper[n.int] > lower[n.int]) cen[lower[n.int]:(upper[n.int] - 1)] <<- spread(n.censor[n.int], t.S[lower[n.int]], t.S[upper[n.int]], t.S[lower[n.int]:upper[n.int]])
    n.hat[lower[n.int]] <<- n.risk[n.int]; last <- last.i[n.int]
    for (k in lower[n.int]:upper[n.int]) {
      if (k == 1) { d[k] <<- 0; KM.hat[k] <<- 1 } else {
        if (KM.hat[last] != 0) d[k] <<- round(n.hat[k] * (1 - (S[k] / KM.hat[last]))) else d[k] <<- 0
        KM.hat[k] <<- KM.hat[last] * (1 - (d[k] / n.hat[k])) }
      n.hat[k + 1] <<- n.hat[k] - d[k] - cen[k]
      if (n.hat[k + 1] < 0) { n.hat[k + 1] <<- 0; cen[k] <<- n.hat[k] - d[k] }
      if (d[k] != 0) last <- k
    }
  }
  # Guyot: "assume same censor rate as average over previous time intervals": all earlier censorings over all earlier time
  if (n.int > 1) n.censor[n.int] <- min(round(sum(n.censor[1:(n.int - 1)]) * (t.S[upper[n.int]] - t.S[lower[n.int]]) / (t.S[upper[(n.int - 1)]] - t.S[lower[1]])), n.risk[n.int])
  if (n.int == 1) n.censor[n.int] <- 0
  lastint()
  if (!identical(tot.events, "NA")) {
    if (n.int > 1) { sumdL <- sum(d[1:upper[(n.int - 1)]])
      if (sumdL >= tot.events) { d[lower[n.int]:upper[n.int]] <- 0; if (upper[n.int] > lower[n.int]) cen[lower[n.int]:(upper[n.int] - 1)] <- 0
        n.hat[(lower[n.int] + 1):(upper[n.int] + 1)] <- n.risk[n.int] } }
    if ((sumdL < tot.events) || (n.int == 1)) { sumd <- sum(d[1:upper[n.int]]); it <- 0
      while ((sumd > tot.events) || ((sumd < tot.events) && (n.censor[n.int] > 0))) {
        it <- it + 1; if (it > 1e4) break
        n.censor[n.int] <- n.censor[n.int] + (sumd - tot.events); lastint(); sumd <- sum(d[1:upper[n.int]]) } }
  }
  ev <- sum(d); ce <- sum(cen[seq_len(n.t - 1)]); n0 <- rm[1, 5]
  list(n = n0, events = ev, censored = n0 - ev, censored_before_end = ce, censored_at_end = n0 - ev - ce, last_interval_censor = n.censor[n.int], d = d, cen = cen)
}
cmp <- function(label, trisk, nrisk, tot = NULL) {
  prep <- quiet(preprocess(curve, trisk = trisk, nrisk = nrisk, maxy = 1))
  a <- sm(quiet(getIPD(prep, tot.events = tot)))
  g <- tryCatch(guyot2012(prep, if (is.null(tot)) "NA" else tot), error = function(e) list(events = NA, censored = NA))
  data.frame(case = label, tot.events = if (is.null(tot)) NA else tot, true_events = true_events, IPDfromKM_events = a["events"], Guyot2012_events = g$events, row.names = NULL)
}
G <- rbind(cmp("even table 0,6,..,36", t_even, nar(t_even)), cmp("even table", t_even, nar(t_even), 105), cmp("even table", t_even, nar(t_even), true_events), cmp("even table", t_even, nar(t_even), 135),
           cmp("uneven table 0,3,6,36", t_uneven, nar(t_uneven)), cmp("uneven table", t_uneven, nar(t_uneven), true_events),
           cmp("table 0,3,6 (curve to 36)", c(0, 3, 6), nar(c(0, 3, 6))), cmp("table 0,2,4,6 (curve to 36)", c(0, 2, 4, 6), nar(c(0, 2, 4, 6))), cmp("table 0,5,6 (curve to 36)", c(0, 5, 6), nar(c(0, 5, 6))),
           cmp("table 0,3,6 (curve to 36)", c(0, 3, 6), nar(c(0, 3, 6)), true_events), cmp("table 0,5,6 (curve to 36)", c(0, 5, 6), nar(c(0, 5, 6)), true_events))
cat("\n--- IPDfromKM 0.1.10 getIPD against the original Guyot (2012) algorithm, same cleaned points and intervals ---\n"); print(G, row.names = FALSE)
write.csv(G, file.path(outdir, "ipdfromkm_vs_guyot2012.csv"), row.names = FALSE)
row("G1", "ran", sprintf("Total events: the original algorithm adjusts last-interval censoring until the events equal tot.events; IPDfromKM dropped that loop. With tot.events = 105 / %d / 135 on the even table: Guyot %s, IPDfromKM %s.", true_events,
    paste(G$Guyot2012_events[2:4], collapse = " / "), paste(G$IPDfromKM_events[2:4], collapse = " / ")))
row("G2", "ran", sprintf("Last-interval censoring: the original uses all earlier censorings over all earlier time; IPDfromKM uses the mean count per interval over the width of the one preceding interval. Tables 0,3,6 / 0,2,4,6 / 0,5,6 (same last interval, true events %d): Guyot %s events, IPDfromKM %s.", true_events,
    paste(G$Guyot2012_events[7:9], collapse = " / "), paste(G$IPDfromKM_events[7:9], collapse = " / ")))

# ================================================================ faults the audit did not list
# M1 the clean-up of digitised points removes a real final drop (lead(is_outliers, default = TRUE))
cvm1 <- data.frame(time = 0:10 * 2, surv = c(1, .98, .95, .94, .91, .90, .87, .86, .83, .82, .40))
pm1 <- quiet(preprocess(cvm1, totalpts = 100, maxy = 1))$preprocessdat
gm1 <- quiet(getIPD(quiet(preprocess(cvm1, totalpts = 100, maxy = 1))))
row("M1", if (!any(pm1$time == 20)) "ran: found" else "ran: not found",
    sprintf("Curve of 11 points falling to 0.82 by month 18 and then to 0.40 at month 20 (its last point), cohort 100: after preprocess() the cleaned points end at time %s, survival %s; the last point is discarded without a message (lead(is_outliers, default = T) treats the last point as followed by an outlier). getIPD() then returns %d events where the curve implies 60, and follow-up ends at month %s.",
            max(pm1$time), min(pm1$surv), sum(gm1$IPD$status), max(gm1$IPD$time)))
# M2 two consecutive large real drops: the first is discarded and its events move to the next click
cvm2 <- data.frame(time = 0:12, surv = c(1, .99, .97, .96, .94, .93, .78, .63, .62, .60, .59, .57, .56))
pm2 <- quiet(preprocess(cvm2, totalpts = 100, maxy = 1))$preprocessdat
gm2 <- quiet(getIPD(quiet(preprocess(cvm2, totalpts = 100, maxy = 1))))
row("M2", if (nrow(pm2) < nrow(cvm2)) "ran: found" else "ran: not found",
    sprintf("13 points with two large drops in a row (0.93 to 0.78 at month 6, 0.78 to 0.63 at month 7), cohort 100: preprocess() keeps %d points and drops time(s) %s. Reconstructed events at month 6: %d, at month 7: %d (the curve says 15 and 15). The total is kept; the first drop's events are moved one click later.",
            nrow(pm2), paste(setdiff(cvm2$time, pm2$time), collapse = ", "), sum(gm2$IPD$time == 6 & gm2$IPD$status == 1), sum(gm2$IPD$time == 7 & gm2$IPD$status == 1)))
# M3 totalpts ignored when a risk table is given
gm3 <- quiet(getIPD(quiet(preprocess(curve, trisk = t_even, nrisk = nar(t_even), totalpts = 500, maxy = 1))))
row("M3", if (nrow(gm3$IPD) == N) "ran: found" else "ran: not found", sprintf("totalpts = 500 with a risk table starting at %d: %d patients returned, no message; totalpts is not used when nrisk is given.", N, nrow(gm3$IPD)))
# M4 impossible inputs accepted (found earlier by the allmeta port's tests, R 4.6.0): negative at-risk, impossible tot.events
cv10 <- data.frame(time = c(0, 3, 6, 9, 12, 15, 18, 21, 24, 30, 36), surv = c(1, .95, .88, .82, .75, .68, .62, .56, .50, .42, .35))
m4a <- tryCatch({ g <- quiet(getIPD(quiet(preprocess(cv10, trisk = c(0, 36), nrisk = c(100, -5), maxy = 1)))); sprintf("%d patients from a cohort of 100", nrow(g$IPD)) }, error = function(e) paste("ERROR:", conditionMessage(e)))
m4b <- sapply(c(-50, 500), function(te) tryCatch({ g <- quiet(getIPD(quiet(preprocess(cv10, totalpts = 200, maxy = 1)), tot.events = te)); sprintf("tot.events %d: %d events, %d patients", te, sum(g$IPD$status), nrow(g$IPD)) }, error = function(e) paste("ERROR:", conditionMessage(e))))
row("M4", "ran", sprintf("nrisk = c(100, -5): %s. Cohort 200, no table: %s.", m4a, paste(m4b, collapse = "; ")))
# M5 more patients than the cohort on steep curves
set.seed(7); worst <- NULL
for (i in 1:400) {
  n0 <- sample(15:60, 1); k <- sample(6:14, 1); tt <- sort(round(runif(k, 0.5, 30), 1)); tt <- unique(tt); ss <- sort(round(runif(length(tt), 0, 1), 2), decreasing = TRUE)
  cv <- data.frame(time = c(0, tt), surv = c(1, ss)); tr <- c(0, 10, 20); nr <- pmax(0, round(n0 * c(1, runif(1, .3, .8), runif(1, 0, .3))))
  g <- tryCatch(quiet(getIPD(quiet(preprocess(cv, trisk = tr, nrisk = nr, maxy = 1)))), error = function(e) NULL)
  if (!is.null(g) && nrow(g$IPD) > n0 && (is.null(worst) || nrow(g$IPD) - n0 > worst$extra)) worst <- list(extra = nrow(g$IPD) - n0, n0 = n0, n = nrow(g$IPD), cv = cv, tr = tr, nr = nr)
}
row("M5", if (!is.null(worst)) "ran: found" else "ran: not found in 400 random curves",
    if (is.null(worst)) "no case" else sprintf("Random steep curves (400 tried): getIPD returned %d patients from a cohort of %d. Curve times %s, survival %s; at risk %s at %s.", worst$n, worst$n0,
                                              paste(worst$cv$time, collapse = ","), paste(worst$cv$surv, collapse = ","), paste(worst$nr, collapse = ","), paste(worst$tr, collapse = ",")))
# M6 last-interval censoring count is not rounded (1:ncen with a fraction)
row("M6", "by reading, numbers computed", sprintf("ncensor for the last interval is min(mean(...) * ratio, ...) with no round(); est_cen() then runs 'for (j in 1:ncen)' with spacing 1/(ncen + 1). Uneven-table run: the unrounded value is %.4f, the censorings placed are %d.",
    { rm <- g_un$riskmat; ni <- nrow(rm); pp <- quiet(preprocess(curve, trisk = t_uneven, nrisk = nar(t_uneven), maxy = 1)); mean(rm$censor.hat[1:(ni - 1)]) * (max(pp$preprocessdat$time) - rm$trisk[ni]) / (rm$trisk[ni] - rm$trisk[ni - 1]) }, tail(g_un$riskmat$censor.hat, 1)))
# M7 censoring inside an interval is spread only up to the last curve point of the interval (Guyot: to the start of the next)
row("M7", "by reading", "est_cen(): cen.t[j] = TT[low[i]] + j*(TT[upp[i]] - TT[low[i]])/(ncen+1); Guyot (2012) spreads to t.S[lower[i+1]], the first point of the next interval. With a sparse curve the censoring times bunch before the last click of each interval.")

out <- do.call(rbind, res); write.csv(out, file.path(outdir, "repro_ipdfromkm_rows.csv"), row.names = FALSE)
ot <- do.call(rbind, out_table); write.csv(ot, file.path(outdir, "repro_ipdfromkm_counts.csv"), row.names = FALSE)
cat("\n--- reconstructed counts ---\n"); print(ot, row.names = FALSE)
cat("\nDONE rows:", nrow(out), "\n")
if (native) print(sessionInfo())
