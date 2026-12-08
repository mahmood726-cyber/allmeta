# [B4] multiplicative-nma: netmeta reference values for the scale-relative pivot fix in
# shared/multiplicative-nma.js (hub/shared/tests/unit/b4-multiplicative-nma-pivot.test.mjs).
# inverse() refused any pivot below an ABSOLUTE 1e-14. X'WX is in weight units, 1 / (effect units)^2,
# so the same network with effects and SEs multiplied by 1e8 (pivots ~1e-16) was refused as a
# "singular network design" on the multiplicative-NMA page and the transported-NMA page.
# Run from the repo root: Rscript tests/fixtures/b4-multiplicative-nma-pivot-reference.R
# Writes tests/fixtures/b4-multiplicative-nma-pivot-reference.json (versions are written to the JSON).
#
# Per network and scale s (effects and SEs x s):
#  - netmeta common-effect TE / seTE of every treatment vs the reference, Q and df.Q
#    (two-arm contrasts: the page's fixed-effect fit is the same WLS);
#  - phi = Q / df.Q and the multiplicative SE = seTE.common * sqrt(phi) (the page's model);
#  - Paule-Mandel tau2 for the page's additive comparison: root of the generalised Q(tau2) = n - p
#    (uniroot with a tolerance relative to the bracket; netmeta has no PM estimator).
# netmeta at x1 is the reference. It is also run at x1e-8 and x1e8 and recorded, to show that its own output
# is not unit-free (it refuses x1e-8 as "computationally singular" and drifts ~1e-4 relative at x1e8); the
# unit test compares the page at every factor with netmeta at x1 under the exact unit transformation
# (estimates and SEs x s, tau2 x s^2; Q, df and phi unchanged).
# A disconnected network is recorded with netmeta's refusal at every scale.
suppressPackageStartupMessages({ library(netmeta); library(jsonlite) })

nets <- list(
  # four treatments, nine two-arm studies, two closed loops (as b4-nma-inconsistency-pivot-reference.R)
  four = data.frame(
    A  = c("A", "A", "A", "A", "A", "B", "B", "C", "C"),
    B  = c("B", "B", "C", "D", "D", "C", "D", "D", "D"),
    te = c(0.30, 0.25, 0.55, 0.90, 0.70, 0.20, 0.00, 0.35, 0.15),
    se = c(0.12, 0.15, 0.14, 0.13, 0.16, 0.15, 0.12, 0.18, 0.17), stringsAsFactors = FALSE),
  # three treatments, six heterogeneous studies (the transported-NMA reference network)
  three = data.frame(
    A  = c("A", "A", "B", "A", "B", "A"),
    B  = c("B", "C", "C", "C", "C", "B"),
    te = c(0.05, 0.95, 0.10, 0.30, 0.70, 0.60),
    se = c(0.10, 0.12, 0.11, 0.13, 0.12, 0.10), stringsAsFactors = FALSE),
  # disconnected: {A, B} and {C, D} share no study
  disconnected = data.frame(
    A  = c("A", "A", "C", "C"),
    B  = c("B", "B", "D", "D"),
    te = c(0.30, 0.20, 0.50, 0.40),
    se = c(0.12, 0.15, 0.14, 0.13), stringsAsFactors = FALSE))
scales <- c(1, 1e-8, 1e8)

pm_tau2 <- function(d, tr) {
  p <- length(tr) - 1
  X <- t(sapply(seq_len(nrow(d)), function(i) { r <- numeric(p)
    a <- match(d$A[i], tr); b <- match(d$B[i], tr)
    if (a > 1) r[a - 1] <- -1; if (b > 1) r[b - 1] <- 1; r }))
  Qgen <- function(t2) { w <- 1 / (d$se^2 + t2)
    b <- solve(crossprod(X * w, X), crossprod(X * w, d$te)); sum(w * (d$te - X %*% b)^2) }
  df <- nrow(d) - p
  if (Qgen(0) <= df) return(0)
  hi <- mean(d$se^2); while (Qgen(hi) > df) hi <- 2 * hi
  uniroot(function(t) Qgen(t) - df, c(0, hi), tol = 4 * .Machine$double.eps * hi, maxiter = 2000)$root
}

cases <- list()
for (net in names(nets)) for (s in scales) {
  d <- nets[[net]]; d$te <- d$te * s; d$se <- d$se * s
  tr <- sort(unique(c(d$A, d$B)), method = "radix")
  # netmeta's TE is treat1 vs treat2; the page's yi is trtB vs trtA, so treat1 = B, treat2 = A
  m <- tryCatch(netmeta(TE = d$te, seTE = d$se, treat1 = d$B, treat2 = d$A, studlab = paste0("s", seq_len(nrow(d))),
                        sm = "MD", reference.group = tr[1], common = TRUE, random = FALSE, warn = FALSE),
                error = function(e) e)
  if (inherits(m, "error")) {
    cases[[length(cases) + 1]] <- list(network_name = net, scale = s, status = "error", error = conditionMessage(m))
    next
  }
  phi <- m$Q / m$df.Q
  cases[[length(cases) + 1]] <- list(network_name = net, scale = s, status = "ok", treatments = tr,
    Q = m$Q, df = m$df.Q, phi = phi, tau2_pm = pm_tau2(d, tr),
    estimate = unname(m$TE.common[tr, tr[1]]), se_fe = unname(m$seTE.common[tr, tr[1]]),
    se_mult = unname(m$seTE.common[tr, tr[1]]) * sqrt(phi))
}
ref <- list(
  meta = list(R = R.version.string, netmeta = as.character(packageVersion("netmeta")),
              jsonlite = as.character(packageVersion("jsonlite")),
              note = paste("netmeta common effect vs the first (radix) treatment; se_mult = seTE.common * sqrt(Q / df.Q);",
                           "tau2_pm = Paule-Mandel root of the generalised Q(tau2) = n - p (base R uniroot).")),
  networks = nets, cases = cases)
write_json(ref, "tests/fixtures/b4-multiplicative-nma-pivot-reference.json", auto_unbox = TRUE, digits = NA, pretty = TRUE)
cat("wrote tests/fixtures/b4-multiplicative-nma-pivot-reference.json:", length(cases), "cases\n")
for (cs in cases) cat(sprintf("%-12s x%-6g %s\n", cs$network_name, cs$scale,
  if (cs$status != "ok") paste("refused:", cs$error) else
    sprintf("Q = %.12g  phi = %.12g  tau2/s^2 = %.12g  est/s = %s", cs$Q, cs$phi, cs$tau2_pm / cs$scale^2,
            paste(sprintf("%.10g", cs$estimate / cs$scale), collapse = " "))))
