# allmeta nma-inconsistency: self-verifying R reproduction script
# Generated 2026-12-22 from the browser analysis. Run with:  Rscript this-file.R
# It refits the analysis with netmeta / metafor, then compares every number the
# app reported (embedded below) with R and exits with status 1 on any mismatch.
# Model: random-effects, DerSimonian-Laird τ². Data: 28 contrasts.
# Multi-arm network (2 multi-arm studies, all pairwise contrasts
# supplied): netmeta derives the within-study covariance; PM tau2 is the root of
# netmeta's own random-effects Q(tau2) = df. Multi-arm tolerance: 1e-6 relative.
# Checked against R 4.6.0, netmeta 3.7-0, metafor 5.2-1. Tolerances: estimates,
# SEs, Q, z and tau2 1e-6 relative to |R|, floored in each quantity's own
# units so that the check does not depend on the measurement units: the root-
# mean-square SE (unit) for estimates and SEs, unit^2 for tau2, 1 for the unit-
# free Q and z, and never above 1, so the check is never looser than relative to
# max(1, |R|); p-values 1e-9 absolute; df, comparison sets and refusal reasons exact.
suppressPackageStartupMessages({ library(netmeta); library(metafor) })
for (p in c("netmeta", "metafor")) cat(p, as.character(packageVersion(p)), "\n")
if (packageVersion("netmeta") != "3.7.0" || packageVersion("metafor") != "5.2.1")
  warning("These checks were validated with netmeta 3.7-0 and metafor 5.2-1; other versions may differ slightly.")
d <- data.frame(
  A = c("A", "A", "C", "B", "B", "C", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "B", "B", "C", "C"),
  B = c("C", "D", "D", "C", "D", "D", "C", "C", "C", "C", "C", "C", "C", "B", "B", "C", "C", "C", "D", "B", "C", "C", "C", "C", "C", "D", "D", "D"),
  te = c(-1.0512930269963257, -0.12852757493936071, 0.92276545205696503, -0.0012445552322047188, -0.22533328620090132, -0.22408873096869653, -2.2022892862067636, -0.87035363668712951, -0.41564852188627899, -2.7796837460903849, -2.7053932749294534, -2.4251874150863779, -0.44361687407254063, 0.015964935731272351, -0.39350454364852422, -0.39041226831741310, -0.10633564981603257, -0.58339828704223440, -3.5225168299415985, -0.67959421415524190, -0.53967984551460724, 0.12550508175029376, 0.23997016156255613, -0.038956006915497311, 0.15168458733206475, -1.0434863060495920, -0.68072466056138825, 0.40546510810816438),
  se = c(0.41324323141939590, 0.47598025053290882, 0.39979716034080803, 0.45040695766577465, 0.38393934579002087, 0.37229950399183931, 0.14304386517036563, 0.79109325401170139, 0.15573289787295780, 1.4698402497753271, 0.62516081877730156, 1.0422512295114170, 0.52197690853918843, 0.16991504587487571, 0.32657544615996315, 0.16801770795520132, 0.59559968233734173, 0.29834672828192410, 1.4969970499098337, 0.44111579647404986, 0.14011991721770650, 0.31999242189397031, 0.17365643411801843, 0.18738420420330335, 0.42897528560247700, 0.44897952201519103, 0.40923935765252573, 0.71390604126088764),
  study = c("1", "1", "1", "2", "2", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20", "21", "22", "23", "24"),
  stringsAsFactors = FALSE)
model <- "DL"
unit <- sqrt(mean(d$se^2))
# Paule-Mandel tau2: the root of Q(tau2) = df, where q(t2, te, se) = Q(t2) - df
# decreases in t2. Q is unit-free (Q(te/u, se/u, t2/u^2) = Q(te, se, t2)), so the
# root is found on the data divided by u, the power of 2 nearest the root-mean-
# square SE (an exact rescaling, so metafor's and netmeta's internals work at
# ordinary magnitudes whatever the units), and returned in the data's units. The
# bracket starts at the mean within-study variance and doubles (or halves) to
# [upper/2, upper]; uniroot solves for tau2/upper, so its tolerance is relative.
# A root that cannot be bracketed stops with a named error instead of returning a bound.
pm_tau2 <- function(q, te, se) {
  u <- 2^round(log2(sqrt(mean(se^2))))
  f <- function(t2) q(t2, te / u, se / u)
  fail <- function(why) stop(paste0("Paule-Mandel tau2 could not be bracketed: ", why), call. = FALSE)
  f0 <- f(0)
  if (!is.finite(f0)) fail("Q(0) is not finite.")
  if (f0 <= 0) return(0)
  upper <- mean((se / u)^2); n <- 0
  repeat {
    fu <- f(upper)
    if (!is.finite(fu)) fail("Q(tau2) is not finite.")
    if (fu <= 0) break
    n <- n + 1; upper <- upper * 2
    if (n > 200 || !is.finite(upper)) fail("Q(tau2) stays above its degrees of freedom.")
  }
  n <- 0; while (n < 200 && isTRUE(f(upper / 2) <= 0)) { upper <- upper / 2; n <- n + 1 }
  u^2 * upper * uniroot(function(x) f(x * upper), c(0, 1), tol = 1e-15, maxiter = 1000)$root
}
# REML / ML tau2 of the consistency model, exact within-study covariance (metafor rma.mv).
# lik_fit() returns metafor's tau2 and (restricted) log-likelihood; with tau2 given, the log-likelihood
# at that fixed tau2 (rma.mv's tau2 argument; sigma2 is a different component and is not used here).
lik_fit <- function(d, method, tau2 = NA) {
  u <- 2^round(log2(sqrt(mean(d$se^2))))
  tr <- sort(unique(c(d$A, d$B)), method = "radix")
  y <- numeric(); X <- NULL; blocks <- list(); sid <- character(); cid <- character()
  for (s in unique(d$study)) {
    g <- d[d$study == s, , drop = FALSE]
    arms <- sort(unique(c(g$A, g$B)), method = "radix"); b <- arms[1]; k <- length(arms)
    v <- matrix(0, k, k, dimnames = list(arms, arms)); e <- setNames(numeric(k), arms)
    for (i in seq_len(nrow(g))) {
      v[g$A[i], g$B[i]] <- v[g$B[i], g$A[i]] <- (g$se[i] / u)^2
      if (g$B[i] == b) e[g$A[i]] <- g$te[i] / u else if (g$A[i] == b) e[g$B[i]] <- -g$te[i] / u
    }
    o <- arms[-1]
    blocks[[length(blocks) + 1]] <- outer(o, o, function(a, c) (v[cbind(b, a)] + v[cbind(b, c)] - v[cbind(a, c)]) / 2)
    for (a in o) {
      x <- as.numeric(tr[-1] == a) - as.numeric(tr[-1] == b)
      X <- rbind(X, x); y <- c(y, e[[a]]); sid <- c(sid, s); cid <- c(cid, a)
    }
  }
  if (length(y) - ncol(X) <= 0) return(list(tau2 = 0, ll = NA_real_))
  # Tight optimiser tolerance; when nlminb cannot meet it (a maximum on the tau2 = 0 boundary), refit
  # with metafor's default control.
  fitm <- function(control) rma.mv(y, bldiag(blocks), mods = X, intercept = FALSE, random = ~ factor(cid) | factor(sid),
              struct = "CS", rho = 0.5, tau2 = tau2 / u^2, method = method, control = control)
  m <- tryCatch(fitm(list(rel.tol = 1e-12, iter.max = 10000, eval.max = 10000)), error = function(e) fitm(list()))
  list(tau2 = u^2 * m$tau2, ll = as.numeric(logLik(m)))
}
lik_tau2 <- function(d, method) lik_fit(d, method)$tau2
fit <- function(d, model, app_tau2 = NULL) {
  A <- d$A; B <- d$B; te <- d$te; se <- d$se; study <- d$study
  # The app's pair label: a name containing " vs" or starting with a quote is quoted (backslash, quote escaped).
  dq <- '"'; bs <- intToUtf8(92L)
  lab1 <- function(x) if (grepl(" vs", x, fixed = TRUE) || startsWith(x, dq)) paste0(dq, gsub(dq, paste0(bs, dq), gsub(bs, paste0(bs, bs), x, fixed = TRUE), fixed = TRUE), dq) else x
  tr <- sort(unique(c(A, B)), method = "radix")
  reached <- tr[1]
  repeat { nxt <- unique(c(reached, B[A %in% reached], A[B %in% reached])); if (length(nxt) == length(reached)) break; reached <- nxt }
  if (nrow(d) < 3) return(list(status = "refused", reason = "At least 3 valid contrasts are required."))
  ids <- unique(study)
  ntr <- sapply(ids, function(s) length(unique(c(A[study == s], B[study == s]))))
  nrw <- sapply(ids, function(s) sum(study == s))
  bad <- which(ntr > 2 & nrw != ntr * (ntr - 1) / 2)
  if (length(bad)) return(list(status = "refused", reason = sprintf("Multi-arm study \u201c%s\u201d has %d treatments but %d contrasts: all %d pairwise contrasts (k(k\u22121)/2) are required.", ids[bad[1]], ntr[bad[1]], nrw[bad[1]], ntr[bad[1]] * (ntr[bad[1]] - 1) / 2)))
  if (any(ntr == 2 & nrw > 1)) return(list(status = "refused", reason = "Repeated study IDs are unsupported: enter one independent contrast per study."))
  if (length(reached) < length(tr)) return(list(status = "refused", reason = "The treatment network is disconnected."))
  tau <- 0
  # REML/ML: metafor's own tau2 and log-likelihoods are kept for the likelihood check; netsplit and
  # decomp.design then use the app's tau2 when given (metafor's optimiser stops ~1e-5 short of the
  # maximum on flat likelihoods, which would move p-values by more than the 1e-9 check allows).
  lik <- list(tau2_R = NA_real_, ll_R = NA_real_, ll_app = NA_real_)
  if (model %in% c("REML", "ML")) {
    lf <- lik_fit(d, model); lik$tau2_R <- lf$tau2; lik$ll_R <- lf$ll
    if (!is.null(app_tau2)) lik$ll_app <- lik_fit(d, model, app_tau2)$ll
    tau <- sqrt(if (is.null(app_tau2)) lf$tau2 else app_tau2)
  }
  if (model == "PM") {
    lv <- sort(unique(c(A, B))); sw <- match(A, lv) > match(B, lv)
    A2 <- ifelse(sw, B, A); B2 <- ifelse(sw, A, B); te2 <- ifelse(sw, -te, te)
    dfq <- sum(ntr - 1) - (length(tr) - 1)
    qre <- function(t2, te2, se) {
      p1 <- netmeta:::prepare(te2, se, A2, B2, study, tau = sqrt(t2), func.inverse = netmeta:::invmat); x <- p1$data
      netmeta:::nma_ruecker(x$TE, as.matrix(p1$W), sqrt(1 / x$weights), x$treat1, x$treat2, x$treat1.pos, x$treat2.pos,
        x$narms, x$studlab, "MD", 0.95, 0.95, x$seTE, 0, ":", "DL", netmeta:::invmat, Cov0 = p1$Cov)$Q - dfq
    }
    if (dfq > 0) tau <- sqrt(pm_tau2(qre, te2, se))
  }
  m <- netmeta(TE = te, seTE = se, treat1 = A, treat2 = B, studlab = study, sm = "MD", reference.group = tr[1],
               common = TRUE, random = TRUE, method.tau = "DL", tau.preset = if (model == "DL") NULL else tau,
               sep.trts = " ~~ ", warn = FALSE)
  tau <- if (model == "FE") 0 else if (is.na(m$tau)) 0 else m$tau
  s <- netsplit(m, method = "Back-calculation", tol.direct = 0)
  suffix <- if (model == "FE") "common" else "random"
  direct <- s[[paste0("direct.", suffix)]]; indirect <- s[[paste0("indirect.", suffix)]]; cmp <- s[[paste0("compare.", suffix)]]
  splits <- list()
  for (j in seq_len(nrow(cmp))) {
    pair <- strsplit(cmp$comparison[j], " ~~ ", fixed = TRUE)[[1]]; ord <- sort(pair, method = "radix"); sgn <- if (pair[1] == ord[1]) 1 else -1
    if (!is.finite(direct$TE[j]) || !is.finite(indirect$TE[j])) next
    name <- paste(lab1(ord[1]), lab1(ord[2]), sep = " vs ")
    splits[[name]] <- list(direct = sgn * direct$TE[j], direct.se = direct$seTE[j], indirect = sgn * indirect$TE[j], indirect.se = indirect$seTE[j],
                           diff = sgn * cmp$TE[j], diff.se = cmp$seTE[j], z = sgn * cmp$statistic[j], p = cmp$p[j])
  }
  dec <- decomp.design(m, tau.preset = tau, warn = FALSE)
  q <- if (model == "FE") dec$Q.decomp else dec$Q.inc.random.preset
  g <- list(Q = 0, df = 0, p = NA_real_)
  if (!is.null(q)) { r <- match("Between designs", rownames(q)); g <- list(Q = q$Q[r], df = q$df[r], p = q$pval[r]); if (g$df == 0) { g$Q <- 0; g$p <- NA_real_ } }
  c(list(status = "ok", tau2 = tau^2, splits = splits, global = g, netmeta = m, netsplit = s, decomp = dec), lik)
}
full <- fit(d, model, 0.59887525892470128)
stopifnot(full$status == "ok")
print(full$netsplit)
print(full$decomp)
n_checks <- 0; n_ok <- 0; bad <- character()
check <- function(label, kind, app, r, scale = 1) {
  n_checks <<- n_checks + 1
  ok <- if (kind == "exact") identical(as.character(app), as.character(r))
    else if (is.na(app) || is.null(r) || is.na(r)) is.na(app) && !is.null(r) && is.na(r)
    else if (kind == "abs") abs(app - r) <= 1e-9
    else abs(app - r) <= 1e-6 * min(max(abs(r), scale), max(abs(r), 1))
  if (isTRUE(ok)) n_ok <<- n_ok + 1 else bad <<- c(bad, sprintf("%s: app %s, R %s", label, format(app, digits = 17), format(r, digits = 17)))
}
# REML/ML tau2: within 1e-4 of metafor's (its optimiser stops short on flat likelihoods), or more likely
# than metafor's (a higher local maximum); never less likely (logLik at the app's tau2 >= metafor's).
check_lik <- function(label, app, f) {
  n_checks <<- n_checks + 1
  ok <- if (is.na(f$ll_R) || is.na(f$ll_app)) isTRUE(abs(app - f$tau2_R) <= 1e-4 * max(f$tau2_R, 1e-3 * unit^2))
    else f$ll_app >= f$ll_R - 1e-8 * max(1, abs(f$ll_R)) &&
      (abs(app - f$tau2_R) <= 1e-4 * max(f$tau2_R, 1e-3 * unit^2) || f$ll_app > f$ll_R + 1e-8 * max(1, abs(f$ll_R)))
  if (isTRUE(ok)) n_ok <<- n_ok + 1 else bad <<- c(bad, sprintf("%s: app %s, metafor %s (logLik app %s, metafor %s)", label,
    format(app, digits = 17), format(f$tau2_R, digits = 17), format(f$ll_app, digits = 17), format(f$ll_R, digits = 17)))
}
check("tau2", "rel", 0.59887525892470128, full$tau2, unit^2)
check("global Q", "rel", 4.9071331197924879, full$global$Q)
check("global df", "exact", 7.0000000000000000, full$global$df)
check("global p", "abs", 0.67129520088663797, full$global$p)
check("node-split comparisons", "exact", "A vs B | A vs C | A vs D | B vs C | B vs D | C vs D", paste(sort(as.character(names(full$splits)), method = "radix"), collapse = " | "))
check("A vs B: direct", "rel", -0.32519596519206567, full$splits[["A vs B"]]$direct, unit)
check("A vs B: direct SE", "rel", 0.48389504004233236, full$splits[["A vs B"]]$direct.se, unit)
check("A vs B: indirect", "rel", -0.54128014868055929, full$splits[["A vs B"]]$indirect, unit)
check("A vs B: indirect SE", "rel", 0.56709996850364519, full$splits[["A vs B"]]$indirect.se, unit)
check("A vs B: difference", "rel", 0.21608418348849362, full$splits[["A vs B"]]$diff, unit)
check("A vs B: difference SE", "rel", 0.74549096845931395, full$splits[["A vs B"]]$diff.se, unit)
check("A vs B: z", "rel", 0.28985486428503482, full$splits[["A vs B"]]$z)
check("A vs B: p", "abs", 0.77192727298993868, full$splits[["A vs B"]]$p)
check("A vs C: direct", "rel", -0.74346551836144248, full$splits[["A vs C"]]$direct, unit)
check("A vs C: direct SE", "rel", 0.23090321596154639, full$splits[["A vs C"]]$direct.se, unit)
check("A vs C: indirect", "rel", -0.64393656059642501, full$splits[["A vs C"]]$indirect, unit)
check("A vs C: indirect SE", "rel", 0.68861948434771392, full$splits[["A vs C"]]$indirect.se, unit)
check("A vs C: difference", "rel", -0.099528957765017467, full$splits[["A vs C"]]$diff, unit)
check("A vs C: difference SE", "rel", 0.72630096335107253, full$splits[["A vs C"]]$diff.se, unit)
check("A vs C: z", "rel", -0.13703542028335172, full$splits[["A vs C"]]$z)
check("A vs C: p", "abs", 0.89100279785976910, full$splits[["A vs C"]]$p)
check("A vs D: direct", "rel", -0.89285869829892905, full$splits[["A vs D"]]$direct, unit)
check("A vs D: direct SE", "rel", 0.79971489592894052, full$splits[["A vs D"]]$direct.se, unit)
check("A vs D: indirect", "rel", -0.90569950117141518, full$splits[["A vs D"]]$indirect, unit)
check("A vs D: indirect SE", "rel", 0.48004560700223536, full$splits[["A vs D"]]$indirect.se, unit)
check("A vs D: difference", "rel", 0.012840802872486123, full$splits[["A vs D"]]$diff, unit)
check("A vs D: difference SE", "rel", 0.93273131156447242, full$splits[["A vs D"]]$diff.se, unit)
check("A vs D: z", "rel", 0.013766883038319164, full$splits[["A vs D"]]$z)
check("A vs D: p", "abs", 0.98901596353648091, full$splits[["A vs D"]]$p)
check("B vs C: direct", "rel", 0.076129435595543846, full$splits[["B vs C"]]$direct, unit)
check("B vs C: direct SE", "rel", 0.62936725993679843, full$splits[["B vs C"]]$direct.se, unit)
check("B vs C: indirect", "rel", -0.54104492048806041, full$splits[["B vs C"]]$indirect, unit)
check("B vs C: indirect SE", "rel", 0.47484051458807858, full$splits[["B vs C"]]$indirect.se, unit)
check("B vs C: difference", "rel", 0.61717435608360427, full$splits[["B vs C"]]$diff, unit)
check("B vs C: difference SE", "rel", 0.78840133318927408, full$splits[["B vs C"]]$diff.se, unit)
check("B vs C: z", "rel", 0.78281749421577551, full$splits[["B vs C"]]$z)
check("B vs C: p", "abs", 0.43373429288322085, full$splits[["B vs C"]]$p)
check("B vs D: direct", "rel", -0.62008227958449336, full$splits[["B vs D"]]$direct, unit)
check("B vs D: direct SE", "rel", 0.62145900623400208, full$splits[["B vs D"]]$direct.se, unit)
check("B vs D: indirect", "rel", -0.33763503291528918, full$splits[["B vs D"]]$indirect, unit)
check("B vs D: indirect SE", "rel", 0.65400191191690815, full$splits[["B vs D"]]$indirect.se, unit)
check("B vs D: difference", "rel", -0.28244724666920418, full$splits[["B vs D"]]$diff, unit)
check("B vs D: difference SE", "rel", 0.90218057905295479, full$splits[["B vs D"]]$diff.se, unit)
check("B vs D: z", "rel", -0.31307174331517673, full$splits[["B vs D"]]$z)
check("B vs D: p", "abs", 0.75422615632353873, full$splits[["B vs D"]]$p)
check("C vs D: direct", "rel", 0.079875258903049626, full$splits[["C vs D"]]$direct, unit)
check("C vs D: direct SE", "rel", 0.45263424071700631, full$splits[["C vs D"]]$direct.se, unit)
check("C vs D: indirect", "rel", -0.89563629391070054, full$splits[["C vs D"]]$indirect, unit)
check("C vs D: indirect SE", "rel", 0.77364441153508889, full$splits[["C vs D"]]$indirect.se, unit)
check("C vs D: difference", "rel", 0.97551155281375013, full$splits[["C vs D"]]$diff, unit)
check("C vs D: difference SE", "rel", 0.89632774774015267, full$splits[["C vs D"]]$diff.se, unit)
check("C vs D: z", "rel", 1.0883424676668083, full$splits[["C vs D"]]$z)
check("C vs D: p", "abs", 0.27644394924176796, full$splits[["C vs D"]]$p)
cat(sprintf("allmeta check: %d/%d quantities match\n", n_ok, n_checks))
if (n_ok != n_checks) { cat("Mismatches:\n", paste(bad, collapse = "\n"), "\n"); quit(status = 1) }
