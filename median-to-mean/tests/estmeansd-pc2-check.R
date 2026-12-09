## pc2 check: the page's QE / BC / MLN fixture (tests/fixtures/estmeansd-ref.json, from the base-R port of estmeansd
## in estmeansd-ref.R, which the page matches) against the REAL estmeansd 1.0.1 and metafor::conv.fivenum.
## estmeansd is not available in the cloud (webR). Needs: estmeansd, metafor, jsonlite.
##   cd median-to-mean/tests && Rscript estmeansd-pc2-check.R
##
## Deterministic quantities are compared tightly:
##   qe   est.mean / est.sd (1e-6 relative), selected.dist (exact), each family's value (1e-5) and failures (exact)
##   bc   bc.mean.sd(avoid.mc = TRUE): est.mean, est.sd, location, scale, shape (1e-6; estmeansd integrates with
##        integrate()'s default tolerance, observed 1.4e-7)
##   mln  shape (lambda, 1e-6); location / scale vs the fixture's nm.location / nm.scale (R's Nelder-Mead, 1e-6) and
##        vs the exact maximum the page uses (1e-3)
## Monte Carlo outputs (bc default, mln est.mean / est.sd; conv.fivenum uses them) are NOT compared to the page
## directly: each is compared with R's own integral of the same truncated normal at estmeansd's returned
## location / scale / shape (the expectation of that Monte Carlo), which must agree with the page's mean / SD to
## 5e-3; the Monte Carlo draws themselves are printed beside it for information only (bc's n + 1000 draws of a
## heavy-tailed back-transform can be far off: crp SD ranged 90-324 over seeds).
suppressPackageStartupMessages({ library(estmeansd); library(metafor); library(jsonlite) })
cat(sprintf("R %s, estmeansd %s, metafor %s\n", getRversion(), packageVersion("estmeansd"), packageVersion("metafor")))
ref <- fromJSON("fixtures/estmeansd-ref.json", simplifyVector = FALSE)
num <- function(x) if (is.null(x)) NA_real_ else as.numeric(x)
fld <- function(e, k) if (is.null(e[[k]])) NA_real_ else as.numeric(e[[k]])
args.of <- function(s) {
  a <- list(min.val = num(s$min), q1.val = num(s$q1), med.val = num(s$median), q3.val = num(s$q3), max.val = num(s$max), n = num(s$n))
  a[!sapply(a, is.na)]
}
call1 <- function(f, a, extra = list()) { set.seed(1234)
  tryCatch(suppressWarnings(do.call(f, c(a, extra))), error = function(e) list(error = conditionMessage(e))) }
reld <- function(a, b) if (is.na(a) && is.na(b)) 0 else if (is.na(a) || is.na(b)) NA_real_ else if (b == 0) abs(a) else abs(a - b) / abs(b)
trunc.moments <- function(mu, s, l) {
  if (l == 0) return(c(exp(mu + s^2 / 2), sqrt((exp(s^2) - 1) * exp(2 * mu + s^2))))
  b <- min(abs(mu + 1 / l) / s, 40); g <- function(z) pmax(l * (mu + s * z) + 1, 0)^(1 / l); w <- pnorm(b) - pnorm(-b)
  m <- integrate(function(z) g(z) * dnorm(z), -b, b, rel.tol = 1e-12)$value / w
  c(m, sqrt(integrate(function(z) (g(z) - m)^2 * dnorm(z), -b, b, rel.tol = 1e-12)$value / w))
}

fails <- 0
run <- function(name, key, f, extra, compare) {
  worst <- 0; bad <- 0; errbad <- 0
  for (s in ref$studies) {
    want <- s[[key]]; got <- call1(f, args.of(s), extra)
    if (!is.null(want$error) || !is.null(got$error)) {
      if (is.null(want$error) != is.null(got$error)) { errbad <- errbad + 1
        cat(sprintf("  [%s] %s: page %s, estmeansd %s\n", name, s$id, if (is.null(want$error)) "estimates" else paste("fails:", want$error),
                    if (is.null(got$error)) sprintf("estimates %.6g / %.6g", got$est.mean, got$est.sd) else paste("errors:", got$error))) }
      next
    }
    for (cm in compare(want, got, s)) {
      e <- reld(cm$page, cm$r); if (!is.na(e)) worst <- max(worst, e)
      if (is.na(e) || e > cm$tol) { bad <- bad + 1
        cat(sprintf("  [%s] %s %s: page %.10g estmeansd %.10g (rel %.2g, tol %g)\n", name, s$id, cm$what, cm$page, cm$r, e, cm$tol)) }
    }
  }
  ok <- bad == 0 && errbad == 0
  if (!ok) fails <<- fails + 1
  cat(sprintf("%s %-38s max relative difference %.3g; %d over tolerance, %d failure mismatches\n",
              if (ok) "PASS" else "FAIL", name, worst, bad, errbad))
}
cm <- function(what, page, r, tol) list(what = what, page = page, r = r, tol = tol)

run("qe (deterministic)", "qe", estmeansd::qe.mean.sd, list(), function(w, g, s) {
  out <- list(cm("mean", num(w$mean), fld(g, "est.mean"), 1e-6), cm("sd", num(w$sd), fld(g, "est.sd"), 1e-6))
  if (!identical(tolower(as.character(g$selected.dist)), w$dist)) {
    cat(sprintf("  [qe] %s: page selects %s, estmeansd selects %s\n", s$id, w$dist, g$selected.dist))
    if (!is.null(g$values)) { cat("    estmeansd fit values: "); print(unlist(g$values)) }
    cat("    page fit values:      "); print(unlist(w$S))
    out <- c(out, list(cm("selected.dist", 0, 1, 0)))
  }
  if (!is.null(g$values)) for (k in names(w$S)) {   # each family's objective value, and which families failed
    j <- match(tolower(k), tolower(names(g$values))); if (is.na(j)) next
    pv <- num(w$S[[k]]); rv <- suppressWarnings(as.numeric(g$values[[j]]))
    if (length(rv) == 1 && (is.na(pv) != is.na(rv) || (!is.na(pv) && reld(pv, rv) > 1e-5)))
      out <- c(out, list(cm(paste("value", k), pv, rv, 1e-5)))
  }
  out
})
run("bc avoid.mc = TRUE (deterministic)", "bc", estmeansd::bc.mean.sd, list(avoid.mc = TRUE), function(w, g, s)
  list(cm("mean", num(w$mean), fld(g, "est.mean"), 1e-6), cm("sd", num(w$sd), fld(g, "est.sd"), 1e-6),
       cm("location", num(w$location), fld(g, "location"), 1e-6), cm("scale", num(w$scale), fld(g, "scale"), 1e-6),
       cm("shape", num(w$shape), fld(g, "shape"), 1e-6)))
run("bc default: E[MC] at R's parameters", "bc", estmeansd::bc.mean.sd, list(), function(w, g, s) {
  l <- fld(g, "shape"); mi <- trunc.moments(fld(g, "location"), fld(g, "scale"), if (l >= 1e-8) l else 0)
  cat(sprintf("  [bc MC, information] %s: draws %.6g / %.6g, integral %.6g / %.6g, page (avoid.mc) %.6g / %.6g\n",
              s$id, fld(g, "est.mean"), fld(g, "est.sd"), mi[1], mi[2], num(w$mean), num(w$sd)))
  list(cm("E[MC] mean", num(w[["mc.mean"]]), mi[1], 1e-6), cm("E[MC] sd", num(w[["mc.sd"]]), mi[2], 1e-6))
})
run("mln lambda / location / scale", "mln", estmeansd::mln.mean.sd, list(), function(w, g, s)
  list(cm("lambda", num(w$shape), fld(g, "shape"), 1e-6),
       cm("location (Nelder-Mead)", num(w[["nm.location"]]), fld(g, "location"), 1e-6),
       cm("scale (Nelder-Mead)", num(w[["nm.scale"]]), fld(g, "scale"), 1e-6),
       cm("location (page, exact max)", num(w$location), fld(g, "location"), 1e-3),
       cm("scale (page, exact max)", num(w$scale), fld(g, "scale"), 1e-3)))
run("mln mean/SD: E[MC] at R's parameters", "mln", estmeansd::mln.mean.sd, list(), function(w, g, s) {
  mi <- trunc.moments(fld(g, "location"), fld(g, "scale"), fld(g, "shape"))
  cat(sprintf("  [mln MC, information] %s: draws %.6g / %.6g, integral %.6g / %.6g, page %.6g / %.6g\n",
              s$id, fld(g, "est.mean"), fld(g, "est.sd"), mi[1], mi[2], num(w$mean), num(w$sd)))
  list(cm("mean", num(w$mean), mi[1], 5e-3), cm("sd", num(w$sd), mi[2], 5e-3))
})

## metafor::conv.fivenum itself (seed = 1234), against the runs in the fixture: control flow (which rows are NA,
## errors) and the dist attribute exactly; qe values to 1e-6; bc / mln values are Monte Carlo, printed only.
D <- list(
  mixed = data.frame(n = c(84, 212, 57, 4, 50, 10, 40, 40), min = c(1, NA, 19, 1, NA, 0.4, 1, 0.02), q1 = c(3, 4.2, NA, 2, 2, NA, NA, NA),
    median = c(5, 11.5, 46, 3, 3, 2.2, NA, 0.21), q3 = c(9, 38, NA, 4, NA, NA, NA, NA), max = c(41, NA, 79, 5, 9, 19.5, 6, 0.64)),
  negative = data.frame(n = c(20, 10, 30, 10, 30), min = c(-10, 0.4, 1.2, 0.4, -9), q1 = NA, median = c(-8, 2.2, 5.1, 2.2, 0.1), q3 = NA,
    max = c(30, 19.5, 9.3, 19.5, 9.4)))
cbad <- 0
for (run1 in ref$conv) {
  d <- D[[run1$data]]
  r <- tryCatch(conv.fivenum(min = min, q1 = q1, median = median, q3 = q3, max = max, n = n, data = d, method = run1$method,
                             test = run1$test, append = FALSE, seed = 1234), error = function(e) conditionMessage(e))
  tag <- sprintf("conv.fivenum %s method=%s test=%s", run1$data, run1$method, run1$test)
  if (!is.null(run1$error)) { if (!identical(r, run1$error)) { cbad <- cbad + 1; cat("  ", tag, ": expected error", run1$error, "got", if (is.character(r)) r else "estimates", "\n") }; next }
  if (is.character(r)) { cbad <- cbad + 1; cat("  ", tag, ": R error", r, "\n"); next }
  for (i in seq_along(run1$rows)) {
    w <- run1$rows[[i]]
    for (k in c("mean", "sd")) {
      a <- r[[k]][i]; b <- num(w[[k]])
      if (is.na(a) != is.na(b)) { cbad <- cbad + 1; cat(sprintf("   %s row %s %s: R %s page %s\n", tag, w$id, k, a, b)); next }
      if (is.na(a)) next
      if (run1$method == "qe") { if (reld(b, a) > 1e-6) { cbad <- cbad + 1; cat(sprintf("   %s row %s %s: R %.10g page %.10g\n", tag, w$id, k, a, b)) } }
      else cat(sprintf("   [information, Monte Carlo] %s row %s %s: R %.6g page %.6g\n", tag, w$id, k, a, b))
    }
    rd <- attr(r$mean, "dist")[i]; pd <- if (is.null(w$dist)) NA else w$dist
    if (!identical(tolower(rd), tolower(pd)) && !(is.na(rd) && is.na(pd))) { cbad <- cbad + 1; cat(sprintf("   %s row %s dist: R %s page %s\n", tag, w$id, rd, pd)) }
  }
}
cat(sprintf("%s conv.fivenum qe/bc/mln runs (control flow, dist, qe values): %d differences\n", if (cbad == 0) "PASS" else "FAIL", cbad))
if (fails + (cbad > 0) == 0) cat("ALL PASS\n") else cat("SOME CHECKS FAILED: see the lines above. Rows to look at first: zero-min / zero-min-S3\n",
  "(the port's reading of estmeansd's log-normal bounds when a quantile is 0), any beta value (R's qbeta() warning rule is\n",
  "emulated in the page), and tied-* rows (estmeansd's handling of ties).\n")
