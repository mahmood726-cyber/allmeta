# [B4] nma-inconsistency: reference values for the unit-free Paule-Mandel tau2 fix.
# tau2_PM() in nma-inconsistency/index.html bracketed the root of Q(tau2) = df from
# hi = max(0.001, Q/df) (Q/df is unitless, 0.001 is in effect units squared) and stopped bisecting at
# hi - lo < 1e-13 * max(1, mid) (absolute below 1). With effects and SEs multiplied by 1e-8 the true
# tau2 is ~1e-18, so the bisection stopped at a width of ~1e-13 and returned a number unrelated to
# the data (tau2 / s^2 = 271 instead of 0.0154 on the two-arm network).
# netmeta 3.6.1 has no method.tau = "PM" (only DL, ML, REML), so the reference is the root of
# netmeta's OWN random-effects quadratic form Q(tau2) = df, computed with its internal
# prepare()/nma_ruecker() (exactly as the page's exported R script does, nma-inconsistency/plus-core.js),
# solved at x1 to 1e-15 relative; node-splits (netsplit back-calculation) and the global test
# (decomp.design Q.inc.random.preset) are then netmeta's at tau.preset = sqrt(tau2).
# netmeta itself is not unit-free at extreme factors, so the page at every factor is compared with
# this x1 reference under the exact unit transformation (tau2 x s^2; estimates and SEs x s).
# Run from the repo root: Rscript tests/fixtures/b4-nma-inconsistency-pm-reference.R
suppressPackageStartupMessages({ library(netmeta); library(jsonlite) })
piv <- fromJSON("tests/fixtures/b4-nma-inconsistency-pivot-reference.json")
networks <- list(two = piv$networks$two, multi = piv$networks$multi)   # the two networks of PR #798

pm_tau2 <- function(d) {
  A <- d$A; B <- d$B; te <- d$te; se <- d$se; study <- d$study
  lv <- sort(unique(c(A, B))); sw <- match(A, lv) > match(B, lv)
  A2 <- ifelse(sw, B, A); B2 <- ifelse(sw, A, B); te2 <- ifelse(sw, -te, te)
  qre <- function(t2) {
    p1 <- netmeta:::prepare(te2, se, A2, B2, study, tau = sqrt(t2), func.inverse = netmeta:::invmat); x <- p1$data
    netmeta:::nma_ruecker(x$TE, as.matrix(p1$W), sqrt(1 / x$weights), x$treat1, x$treat2, x$treat1.pos, x$treat2.pos,
      x$narms, x$studlab, "MD", 0.95, 0.95, x$seTE, 0, ":", "DL", netmeta:::invmat, Cov0 = p1$Cov)$Q
  }
  ids <- unique(study); ntr <- sapply(ids, function(s) length(unique(c(A[study == s], B[study == s]))))
  dfq <- sum(ntr - 1) - (length(lv) - 1)
  if (dfq <= 0 || qre(0) <= dfq) return(list(tau2 = 0, Q0 = qre(0), df = dfq))
  upper <- 1; while (qre(upper) > dfq) upper <- upper * 2
  # Solve on the scale of the bracket, so the tolerance is relative (1e-15 of upper).
  u <- uniroot(function(x) qre(x * upper) - dfq, c(0, 1), tol = 1e-15, maxiter = 10000)$root
  list(tau2 = u * upper, Q0 = qre(0), df = dfq, Q_at_root = qre(u * upper))
}

fit <- function(d, tau2) {
  tr <- sort(unique(c(d$A, d$B)), method = "radix")
  m <- netmeta(TE = d$te, seTE = d$se, treat1 = d$A, treat2 = d$B, studlab = d$study, sm = "MD",
               reference.group = tr[1], common = TRUE, random = TRUE, method.tau = "DL", tau.preset = sqrt(tau2),
               sep.trts = " ~~ ", warn = FALSE)
  s <- netsplit(m, method = "Back-calculation", tol.direct = 0)
  direct <- s$direct.random; indirect <- s$indirect.random; cmp <- s$compare.random
  splits <- list()
  for (j in seq_len(nrow(cmp))) {
    pair <- strsplit(cmp$comparison[j], " ~~ ", fixed = TRUE)[[1]]
    ord <- sort(pair, method = "radix"); sgn <- if (pair[1] == ord[1]) 1 else -1
    if (!is.finite(direct$TE[j]) || !is.finite(indirect$TE[j])) next
    splits[[length(splits) + 1]] <- list(label = paste(ord[1], ord[2], sep = " vs "),
      direct = sgn * direct$TE[j], direct_se = direct$seTE[j],
      indirect = sgn * indirect$TE[j], indirect_se = indirect$seTE[j],
      diff = sgn * cmp$TE[j], diff_se = cmp$seTE[j], z = sgn * cmp$statistic[j], p = cmp$p[j])
  }
  dec <- decomp.design(m, tau.preset = sqrt(tau2), warn = FALSE)
  qq <- dec$Q.inc.random.preset; r <- match("Between designs", rownames(qq))
  list(splits = splits, global = list(Q = qq$Q[r], df = qq$df[r], p = qq$pval[r]),
       network = lapply(setNames(tr, tr), function(t) list(est = m$TE.random[t, tr[1]], se = m$seTE.random[t, tr[1]])),
       dl_tau2 = NA_real_)
}

cases <- list()
for (net in names(networks)) {
  d <- networks[[net]]
  pm <- pm_tau2(d)
  dl <- netmeta(TE = d$te, seTE = d$se, treat1 = d$A, treat2 = d$B, studlab = d$study, sm = "MD",
                common = TRUE, random = TRUE, method.tau = "DL", warn = FALSE)$tau2
  cases[[net]] <- c(list(network_name = net, scale = 1, model = "PM", tau2 = pm$tau2, Q_tau0 = pm$Q0, df = pm$df,
                         Q_at_root = pm$Q_at_root, dl_tau2 = dl), fit(d, pm$tau2)[c("splits", "global", "network")])
}
ref <- list(
  meta = list(R = R.version.string, netmeta = as.character(packageVersion("netmeta")),
              jsonlite = as.character(packageVersion("jsonlite")),
              note = paste("PM tau2 = root of netmeta's random-effects Q(tau2) = df (prepare()/nma_ruecker()), x1, 1e-15 relative;",
                           "splits = netsplit(Back-calculation) at tau.preset, oriented a minus b with a < b (radix);",
                           "global = decomp.design Between designs, Q.inc.random.preset at the PM tau.")),
  networks = networks, cases = unname(cases))
write_json(ref, "tests/fixtures/b4-nma-inconsistency-pm-reference.json", auto_unbox = TRUE, digits = NA, pretty = TRUE)
for (cs in cases) cat(sprintf("%-5s PM tau2 = %.15g (DL %.15g)  Q(0) = %.12g df = %d  Q(root) = %.15g  global Q = %.12g p = %.12g  split p = %s\n",
  cs$network_name, cs$tau2, cs$dl_tau2, cs$Q_tau0, cs$df, cs$Q_at_root, cs$global$Q, cs$global$p,
  paste(sapply(cs$splits, function(x) sprintf("%s:%.10g", x$label, x$p)), collapse = " ")))
