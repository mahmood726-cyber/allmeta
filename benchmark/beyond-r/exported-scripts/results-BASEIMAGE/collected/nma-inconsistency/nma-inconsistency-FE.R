# allmeta nma-inconsistency: self-verifying R reproduction script
# Generated 2026-12-23 from the browser analysis. Run with:  Rscript this-file.R
# It refits the analysis with netmeta / metafor, then compares every number the
# app reported (embedded below) with R and exits with status 1 on any mismatch.
# Model: fixed-effect (common τ² = 0). Data: 11 contrasts.
# Checked against R 4.6.0, netmeta 3.7-0, metafor 5.2-1. Tolerances: estimates,
# SEs, Q, z and tau2 1e-9 relative to |R|, floored in each quantity's own
# units so that the check does not depend on the measurement units: the root-
# mean-square SE (unit) for estimates and SEs, unit^2 for tau2, 1 for the unit-
# free Q and z, and never above 1, so the check is never looser than relative to
# max(1, |R|); p-values 1e-9 absolute; df, comparison sets and refusal reasons exact.
suppressPackageStartupMessages({ library(netmeta); library(metafor) })
for (p in c("netmeta", "metafor")) cat(p, as.character(packageVersion(p)), "\n")
if (packageVersion("netmeta") != "3.7.0" || packageVersion("metafor") != "5.2.1")
  warning("These checks were validated with netmeta 3.7-0 and metafor 5.2-1; other versions may differ slightly.")
d <- data.frame(
  A = c("A", "A", "A", "A", "A", "B", "B", "A", "B", "C", "A"),
  B = c("B", "B", "B", "C", "C", "C", "C", "D", "D", "D", "D"),
  te = c(-0.29999999999999999, -0.32000000000000001, -0.28000000000000003, -0.20000000000000001, -0.22000000000000000, 0.10000000000000001, 0.080000000000000002, -0.50000000000000000, -0.25000000000000000, -0.34999999999999998, -0.47999999999999998),
  se = c(0.10000000000000001, 0.080000000000000002, 0.089999999999999997, 0.12000000000000000, 0.10000000000000001, 0.11000000000000000, 0.13000000000000000, 0.14999999999999999, 0.17999999999999999, 0.14000000000000001, 0.14000000000000001),
  study = c("row_1", "row_2", "row_3", "row_4", "row_5", "row_6", "row_7", "row_8", "row_9", "row_10", "row_11"),
  stringsAsFactors = FALSE)
model <- "FE"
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
  if (anyDuplicated(study)) return(list(status = "refused", reason = "Repeated study IDs are unsupported: enter one independent contrast per study."))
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
    # Paule-Mandel tau2 for the network: root of the generalized Q(tau2) = df
    # equation using metafor's internal .QE.func (an unexported function).
    X <- sapply(tr[-1], function(t) as.numeric(A == t) - as.numeric(B == t))
    if (nrow(d) > ncol(as.matrix(X))) {
      qe <- get(".QE.func", asNamespace("metafor"))
      f <- function(t2, te, se) qe(t2, Y = as.matrix(te), vi = se^2, X = as.matrix(X), k = nrow(d), objective = nrow(d) - ncol(as.matrix(X)))
      tau <- sqrt(pm_tau2(f, te, se))
    }
  }
  # DL tau2 is netmeta's own estimate; FE/PM supply tau as a preset.
  m <- netmeta(TE = te, seTE = se, treat1 = A, treat2 = B, studlab = study, sm = "MD", reference.group = tr[1],
               common = TRUE, random = TRUE, method.tau = "DL", tau.preset = if (model == "DL") NULL else tau,
               sep.trts = " ~~ ", warn = FALSE)
  tau <- if (model == "FE") 0 else m$tau
  s <- netsplit(m, method = "Back-calculation", tol.direct = 0)
  suffix <- if (model == "FE") "common" else "random"
  direct <- s[[paste0("direct.", suffix)]]; indirect <- s[[paste0("indirect.", suffix)]]; cmp <- s[[paste0("compare.", suffix)]]
  path <- function(a, b) { keep <- !((A == a & B == b) | (A == b & B == a)); seen <- a
    repeat { nxt <- unique(c(seen, B[keep & A %in% seen], A[keep & B %in% seen])); if (length(nxt) == length(seen)) break; seen <- nxt }
    b %in% seen }
  splits <- list()
  for (j in seq_len(nrow(cmp))) {
    pair <- strsplit(cmp$comparison[j], " ~~ ", fixed = TRUE)[[1]]; ord <- sort(pair, method = "radix"); sgn <- if (pair[1] == ord[1]) 1 else -1
    if (!is.finite(direct$TE[j]) || !path(ord[1], ord[2])) next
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
full <- fit(d, model, 0.0000000000000000)
stopifnot(full$status == "ok")
print(full$netsplit)
print(full$decomp)
n_checks <- 0; n_ok <- 0; bad <- character()
check <- function(label, kind, app, r, scale = 1) {
  n_checks <<- n_checks + 1
  ok <- if (kind == "exact") identical(as.character(app), as.character(r))
    else if (is.na(app) || is.null(r) || is.na(r)) is.na(app) && !is.null(r) && is.na(r)
    else if (kind == "abs") abs(app - r) <= 1e-9
    else abs(app - r) <= 1e-9 * min(max(abs(r), scale), max(abs(r), 1))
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
check("tau2", "rel", 0.0000000000000000, full$tau2, unit^2)
check("global Q", "rel", 0.18873861747562792, full$global$Q)
check("global df", "exact", 3.0000000000000000, full$global$df)
check("global p", "abs", 0.97938646438215526, full$global$p)
check("node-split comparisons", "exact", "A vs B | A vs C | A vs D | B vs C | B vs D | C vs D", paste(sort(as.character(names(full$splits)), method = "radix"), collapse = " | "))
check("A vs B: direct", "rel", -0.30172729120097541, full$splits[["A vs B"]]$direct, unit)
check("A vs B: direct SE", "rel", 0.051318720313972034, full$splits[["A vs B"]]$direct.se, unit)
check("A vs B: indirect", "rel", -0.28495592828482003, full$splits[["A vs B"]]$indirect, unit)
check("A vs B: indirect SE", "rel", 0.099025106793723228, full$splits[["A vs B"]]$indirect.se, unit)
check("A vs B: difference", "rel", -0.016771362916155386, full$splits[["A vs B"]]$diff, unit)
check("A vs B: difference SE", "rel", 0.11153287779920312, full$splits[["A vs B"]]$diff.se, unit)
check("A vs B: z", "rel", -0.15037147114906788, full$splits[["A vs B"]]$z)
check("A vs B: p", "abs", 0.88047154805061012, full$splits[["A vs B"]]$p)
check("A vs C: direct", "rel", -0.21180327868852458, full$splits[["A vs C"]]$direct, unit)
check("A vs C: direct SE", "rel", 0.076822127959737585, full$splits[["A vs C"]]$direct.se, unit)
check("A vs C: indirect", "rel", -0.19336669129774214, full$splits[["A vs C"]]$indirect, unit)
check("A vs C: indirect SE", "rel", 0.085546845039445929, full$splits[["A vs C"]]$indirect.se, unit)
check("A vs C: difference", "rel", -0.018436587390782438, full$splits[["A vs C"]]$diff, unit)
check("A vs C: difference SE", "rel", 0.11497783282209345, full$splits[["A vs C"]]$diff.se, unit)
check("A vs C: z", "rel", -0.16034905979928832, full$splits[["A vs C"]]$z)
check("A vs C: p", "abs", 0.87260611467850480, full$splits[["A vs C"]]$p)
check("A vs D: direct", "rel", -0.48931116389548690, full$splits[["A vs D"]]$direct, unit)
check("A vs D: direct SE", "rel", 0.10234773755400167, full$splits[["A vs D"]]$direct.se, unit)
check("A vs D: indirect", "rel", -0.55750879661668029, full$splits[["A vs D"]]$indirect, unit)
check("A vs D: indirect SE", "rel", 0.11995361945786540, full$splits[["A vs D"]]$indirect.se, unit)
check("A vs D: difference", "rel", 0.068197632721193391, full$splits[["A vs D"]]$diff, unit)
check("A vs D: difference SE", "rel", 0.15768300543642993, full$splits[["A vs D"]]$diff.se, unit)
check("A vs D: z", "rel", 0.43249830590454680, full$splits[["A vs D"]]$z)
check("A vs D: p", "abs", 0.66537928321566442, full$splits[["A vs D"]]$p)
check("B vs C: direct", "rel", 0.091655172413793104, full$splits[["B vs C"]]$direct, unit)
check("B vs C: direct SE", "rel", 0.083972491390602602, full$splits[["B vs C"]]$direct.se, unit)
check("B vs C: indirect", "rel", 0.097581545893133559, full$splits[["B vs C"]]$indirect, unit)
check("B vs C: indirect SE", "rel", 0.084386462062960965, full$splits[["B vs C"]]$indirect.se, unit)
check("B vs C: difference", "rel", -0.0059263734793404549, full$splits[["B vs C"]]$diff, unit)
check("B vs C: difference SE", "rel", 0.11904811754012903, full$splits[["B vs C"]]$diff.se, unit)
check("B vs C: z", "rel", -0.049781328775255755, full$splits[["B vs C"]]$z)
check("B vs C: p", "abs", 0.96029664571186546, full$splits[["B vs C"]]$p)
check("B vs D: direct", "rel", -0.25000000000000000, full$splits[["B vs D"]]$direct, unit)
check("B vs D: direct SE", "rel", 0.17999999999999999, full$splits[["B vs D"]]$direct.se, unit)
check("B vs D: indirect", "rel", -0.21171563219374173, full$splits[["B vs D"]]$indirect, unit)
check("B vs D: indirect SE", "rel", 0.093611696509674824, full$splits[["B vs D"]]$indirect.se, unit)
check("B vs D: difference", "rel", -0.038284367806258268, full$splits[["B vs D"]]$diff, unit)
check("B vs D: difference SE", "rel", 0.20288703685405696, full$splits[["B vs D"]]$diff.se, unit)
check("B vs D: z", "rel", -0.18869794936084272, full$splits[["B vs D"]]$z)
check("B vs D: p", "abs", 0.85032955888899364, full$splits[["B vs D"]]$p)
check("C vs D: direct", "rel", -0.34999999999999998, full$splits[["C vs D"]]$direct, unit)
check("C vs D: direct SE", "rel", 0.14000000000000001, full$splits[["C vs D"]]$direct.se, unit)
check("C vs D: indirect", "rel", -0.29412762150257321, full$splits[["C vs D"]]$indirect, unit)
check("C vs D: indirect SE", "rel", 0.10593182004820922, full$splits[["C vs D"]]$indirect.se, unit)
check("C vs D: difference", "rel", -0.055872378497426767, full$splits[["C vs D"]]$diff, unit)
check("C vs D: difference SE", "rel", 0.17556067469318459, full$splits[["C vs D"]]$diff.se, unit)
check("C vs D: z", "rel", -0.31825110375698379, full$splits[["C vs D"]]$z)
check("C vs D: p", "abs", 0.75029447105430735, full$splits[["C vs D"]]$p)
cat(sprintf("allmeta check: %d/%d quantities match\n", n_ok, n_checks))
if (n_ok != n_checks) { cat("Mismatches:\n", paste(bad, collapse = "\n"), "\n"); quit(status = 1) }
