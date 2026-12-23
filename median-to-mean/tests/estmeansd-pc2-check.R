## pc2 check: the page's QE / BC / MLN fixture (tests/fixtures/estmeansd-ref.json, from the base-R port of estmeansd
## in estmeansd-ref.R, which the page matches) against the REAL estmeansd 1.0.1 and metafor::conv.fivenum.
## estmeansd is not available in the cloud (webR). Needs: estmeansd, metafor, jsonlite.
##   cd median-to-mean/tests && Rscript estmeansd-pc2-check.R
##
## Deterministic quantities are compared tightly:
##   qe   est.mean / est.sd (1e-6 relative), selected.dist (exact), each family's value (1e-5) and failures (exact)
##   bc   bc.mean.sd(avoid.mc = TRUE): est.mean, est.sd, location, scale, shape (1e-6; estmeansd integrates with
##        integrate()'s default tolerance, observed 1.4e-7)
##   mln  shape (lambda, 1e-6); location / scale (R's Nelder-Mead, which the page ports: 1e-6)
## mln est.mean / est.sd are a 10,000-draw Monte Carlo: compared through R's own integral of the same truncated normal
## at estmeansd's returned location / scale / shape (the expectation of that Monte Carlo), which must agree with the
## page's mean / SD to 1e-5; the draws are printed beside it for information only.
## bc's default (avoid.mc = FALSE; conv.fivenum uses it) is a DIFFERENT approximation from avoid.mc = TRUE (the
## sample mean / SD of n + 1000 simulated draws, not the exact moments; heavy-tailed back-transforms make it far off:
## crp SD ranged 90-324 over seeds): printed for information only.
## Round 4 (pc2, 10 Dec 2026) inputs are checked by name at the end: QE Weibull-start fallback, BC avoid.mc vs default,
## and the degenerate MLN fit.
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
       cm("location (page)", num(w$location), fld(g, "location"), 1e-6),
       cm("scale (page)", num(w$scale), fld(g, "scale"), 1e-6)))
run("mln mean/SD: E[MC] at R's parameters", "mln", estmeansd::mln.mean.sd, list(), function(w, g, s) {
  mi <- trunc.moments(fld(g, "location"), fld(g, "scale"), fld(g, "shape"))
  cat(sprintf("  [mln MC, information] %s: draws %.6g / %.6g, integral %.6g / %.6g, page %.6g / %.6g\n",
              s$id, fld(g, "est.mean"), fld(g, "est.sd"), mi[1], mi[2], num(w$mean), num(w$sd)))
  list(cm("mean", num(w$mean), mi[1], 1e-5), cm("sd", num(w$sd), mi[2], 1e-5))
})

## ---- Round 4 inputs (pc2 numbers in the comments; the fixture row ids are pc2-r4-*)
r4 <- function(id) { for (s in ref$studies) if (identical(s$id, id)) return(s); stop("fixture row missing: ", id) }
r4bad <- 0
r4cmp <- function(what, page, r, tol) { e <- reld(page, r); ok <- !is.na(e) && e <= tol
  cat(sprintf("  %s %-46s page %.10g estmeansd %.10g (rel %.2g, tol %g)\n", if (ok) "ok  " else "FAIL", what, page, r, e, tol))
  if (!ok) r4bad <<- r4bad + 1 }
## (a) QE min 0.0122 / median 1.22 / max 1190, n = 100: estmeansd's nlminb for the Weibull start warns, so it starts from
##     (mean.hat/sd.hat)^1.086 and selects Weibull 63.789533831068 / 485.760827645748 (three fits end with optim code 52).
s <- r4("pc2-r4-skew-S1"); g <- call1(estmeansd::qe.mean.sd, args.of(s))
cat(sprintf("round 4 (a) QE: estmeansd selects %s, page %s\n", g$selected.dist, s$qe$dist))
if (!identical(tolower(as.character(g$selected.dist)), s$qe$dist)) r4bad <- r4bad + 1
r4cmp("(a) qe mean", num(s$qe$mean), fld(g, "est.mean"), 1e-6); r4cmp("(a) qe sd", num(s$qe$sd), fld(g, "est.sd"), 1e-6)
## (b) BC, same input: avoid.mc = TRUE 19.4763987037058 / 272.908811283704; the default (MC) gives 16.629 / 95.895 at seed
##     1234 -- a different approximation, printed only.
g <- call1(estmeansd::bc.mean.sd, args.of(s), list(avoid.mc = TRUE))
r4cmp("(b) bc avoid.mc mean", num(s$bc$mean), fld(g, "est.mean"), 1e-6); r4cmp("(b) bc avoid.mc sd", num(s$bc$sd), fld(g, "est.sd"), 1e-6)
g <- call1(estmeansd::bc.mean.sd, args.of(s))
cat(sprintf("  info (b) bc default (Monte Carlo estimator) %.6g / %.6g vs page (avoid.mc) %.6g / %.6g\n", fld(g, "est.mean"), fld(g, "est.sd"), num(s$bc$mean), num(s$bc$sd)))
## (c) MLN q1 0.1 / median 0.2 / q3 0.4, n = 20: degenerate (lambda 9.99934 at the top of c(0, 10), scale 7.9e-6);
##     package mean 0.35415 (MC), exact integral at its fit 0.353994294588452. The page must match the integral and flag it.
s <- r4("pc2-r4-mln-degenerate"); g <- call1(estmeansd::mln.mean.sd, args.of(s))
mi <- trunc.moments(fld(g, "location"), fld(g, "scale"), fld(g, "shape"))
r4cmp("(c) mln lambda", num(s$mln$shape), fld(g, "shape"), 1e-9)
r4cmp("(c) mln location", num(s$mln$location), fld(g, "location"), 1e-9); r4cmp("(c) mln scale", num(s$mln$scale), fld(g, "scale"), 1e-6)
r4cmp("(c) mln mean vs integral at R's fit", num(s$mln$mean), mi[1], 1e-5); r4cmp("(c) mln sd vs integral at R's fit", num(s$mln$sd), mi[2], 1e-5)
cat(sprintf("  info (c) mln Monte Carlo %.6g / %.6g\n", fld(g, "est.mean"), fld(g, "est.sd")))
cat(sprintf("%s round 4 inputs: %d differences\n", if (r4bad == 0) "PASS" else "FAIL", r4bad))
if (r4bad > 0) fails <- fails + 1

## ---- QE on the 240 skewed rows of the fixture (weibullStart; the page's nlminb table is built in webR R 4.5): real
## estmeansd vs the port. Ill-conditioned L-BFGS-B fits can stop elsewhere on another platform's last bits, so up to
## 5% may differ (they are printed; the page flags such rows itself); more means the table or the port is wrong.
wbad <- 0
for (w in ref$weibullStart) {
  a <- list(min.val = num(w$min), q1.val = num(w$q1), med.val = num(w$median), q3.val = num(w$q3), max.val = num(w$max), n = num(w$n))
  g <- call1(estmeansd::qe.mean.sd, a[!sapply(a, is.na)])
  if (!is.null(w$qe$error) || !is.null(g$error)) { if (is.null(w$qe$error) != is.null(g$error)) wbad <- wbad + 1; next }
  e <- max(reld(num(w$qe$mean), fld(g, "est.mean")), reld(num(w$qe$sd), fld(g, "est.sd")))
  if (!identical(tolower(as.character(g$selected.dist)), w$qe$dist) || is.na(e) || e > 1e-3) { wbad <- wbad + 1
    cat(sprintf("  [weibullStart] n=%s %s: port %s %.6g / %.6g, estmeansd %s %.6g / %.6g\n", w$n, paste(unlist(a[1:5]), collapse = "/"),
                w$qe$dist, num(w$qe$mean), num(w$qe$sd), g$selected.dist, fld(g, "est.mean"), fld(g, "est.sd"))) }
}
cat(sprintf("%s QE on %d skewed rows (Weibull-start table): %d differ beyond 1e-3\n", if (wbad <= 12) "PASS" else "FAIL", length(ref$weibullStart), wbad))
if (wbad > 12) fails <- fails + 1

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
if (fails + (cbad > 0) == 0) cat("ALL PASS\n") else {
  cat("SOME CHECKS FAILED: see the lines above. Rows to look at first: any beta value (R's qbeta() warning rule is\n",
      "emulated in the page), Weibull values (the nlminb start table, fivenum-weibull-start.js) and tied-* rows.\n")
  quit(status = 1)   # non-zero exit status, so a script or CI run sees the failure
}
