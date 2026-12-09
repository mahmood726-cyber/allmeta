## pc2 check: the page's QE / BC / MLN fixture (tests/fixtures/estmeansd-ref.json, from the base-R reference
## estmeansd-ref.R that the page matches) against the REAL estmeansd and metafor::conv.fivenum.
## estmeansd is not available in the cloud (webR), so this has not been run there. Needs: estmeansd, metafor, jsonlite.
##   cd median-to-mean/tests && Rscript estmeansd-pc2-check.R
##
## Stochastic parts: estmeansd's bc.mean.sd and mln.mean.sd back-transform by Monte Carlo unless avoid.mc = TRUE
## (conv.fivenum calls them with the defaults), so every call below is preceded by set.seed(1234) and conv.fivenum gets
## seed = 1234. The page computes the integral that this Monte Carlo estimates.
## Tolerances (relative): qe 1e-4 (both sides optimise; estmeansd uses one start per family) and the same selected
## distribution; bc with avoid.mc = TRUE 1e-6 (already met on main's boxcox-oracle.json: 1.4e-7); bc and mln with
## Monte Carlo 5e-2. A difference is printed with both values; the summary says which part of the definition to suspect.
suppressPackageStartupMessages({ library(estmeansd); library(metafor); library(jsonlite) })
cat(sprintf("R %s, estmeansd %s, metafor %s\n", getRversion(), packageVersion("estmeansd"), packageVersion("metafor")))
ref <- fromJSON("fixtures/estmeansd-ref.json", simplifyVector = FALSE)
num <- function(x) if (is.null(x)) NA_real_ else as.numeric(x)
args.of <- function(s) {
  a <- list(min.val = num(s$min), q1.val = num(s$q1), med.val = num(s$median), q3.val = num(s$q3), max.val = num(s$max), n = num(s$n))
  a[!sapply(a, is.na)]
}
has.avoid <- function(f) "avoid.mc" %in% names(formals(f))
call1 <- function(f, a, extra = list()) { set.seed(1234); tryCatch(do.call(f, c(a, extra)), error = function(e) list(error = conditionMessage(e))) }
reld <- function(a, b) abs(a - b) / max(abs(b), 1e-300)

checks <- list(
  list(name = "qe", f = estmeansd::qe.mean.sd, key = "qe", extra = list(), tol = 1e-4),
  list(name = "bc avoid.mc=TRUE", f = estmeansd::bc.mean.sd, key = "bc", extra = list(avoid.mc = TRUE), tol = 1e-6),
  list(name = "bc default (Monte Carlo)", f = estmeansd::bc.mean.sd, key = "bc", extra = list(), tol = 5e-2),
  list(name = "mln default", f = estmeansd::mln.mean.sd, key = "mln", extra = list(), tol = 5e-2))
if (has.avoid(estmeansd::mln.mean.sd))
  checks[[length(checks) + 1]] <- list(name = "mln avoid.mc=TRUE", f = estmeansd::mln.mean.sd, key = "mln", extra = list(avoid.mc = TRUE), tol = 1e-4)

fails <- 0
for (ck in checks) {
  worst <- 0; bad <- 0; distbad <- 0; errbad <- 0
  for (s in ref$studies) {
    want <- s[[ck$key]]; got <- call1(ck$f, args.of(s), ck$extra)
    if (!is.null(want$error) || !is.null(got$error)) {
      if (is.null(want$error) != is.null(got$error)) {
        errbad <- errbad + 1
        cat(sprintf("  [%s] %s: page %s, estmeansd %s\n", ck$name, s$id, if (is.null(want$error)) "estimates" else paste("refuses:", want$error),
                    if (is.null(got$error)) sprintf("estimates %.6g / %.6g", got$est.mean, got$est.sd) else paste("errors:", got$error)))
      }
      next
    }
    e <- max(reld(want$mean, got$est.mean), reld(want$sd, got$est.sd)); worst <- max(worst, e)
    if (e > ck$tol) { bad <- bad + 1
      cat(sprintf("  [%s] %s: mean page %.10g estmeansd %.10g; sd page %.10g estmeansd %.10g (rel %.2g)\n", ck$name, s$id,
                  want$mean, got$est.mean, want$sd, got$est.sd, e)) }
    if (ck$key == "qe") {
      gd <- tolower(as.character(got$selected.dist))
      if (!identical(gd, want$dist)) { distbad <- distbad + 1
        cat(sprintf("  [qe] %s: page selects %s, estmeansd selects %s\n", s$id, want$dist, gd))
        if (!is.null(got$values)) { cat("    estmeansd fit values: "); print(unlist(got$values)) }
        cat("    page fit values:      "); print(unlist(want$S)) }
    }
    if (ck$key != "qe" && !is.null(got$shape) && abs(got$shape - want$shape) > 1e-4)
      cat(sprintf("  [%s] %s: lambda page %.8g estmeansd %.8g\n", ck$name, s$id, want$shape, got$shape))
  }
  ok <- bad == 0 && distbad == 0 && errbad == 0
  if (!ok) fails <- fails + 1
  cat(sprintf("%s %-26s max relative difference %.3g (tolerance %g); %d over tolerance, %d distribution choices differ, %d refusal mismatches\n",
              if (ok) "PASS" else "FAIL", ck$name, worst, ck$tol, bad, distbad, errbad))
}

## metafor::conv.fivenum itself (seed = 1234), against the runs in the fixture (control flow + values)
D <- list(
  mixed = data.frame(n = c(84, 212, 57, 4, 50, 10, 40, 40), min = c(1, NA, 19, 1, NA, 0.4, 1, 0.02), q1 = c(3, 4.2, NA, 2, 2, NA, NA, NA),
    median = c(5, 11.5, 46, 3, 3, 2.2, NA, 0.21), q3 = c(9, 38, NA, 4, NA, NA, NA, NA), max = c(41, NA, 79, 5, 9, 19.5, 6, 0.64)),
  negative = data.frame(n = c(20, 10, 30, 10, 30), min = c(-10, 0.4, 1.2, 0.4, -9), q1 = NA, median = c(-8, 2.2, 5.1, 2.2, 0.1), q3 = NA,
    max = c(30, 19.5, 9.3, 19.5, 9.4)))
cbad <- 0
for (run in ref$conv) {
  d <- D[[run$data]]
  r <- tryCatch(conv.fivenum(min = min, q1 = q1, median = median, q3 = q3, max = max, n = n, data = d, method = run$method,
                             test = run$test, append = FALSE, seed = 1234), error = function(e) conditionMessage(e))
  tag <- sprintf("conv.fivenum %s method=%s test=%s", run$data, run$method, run$test)
  if (!is.null(run$error)) { if (!identical(r, run$error)) { cbad <- cbad + 1; cat("  ", tag, ": expected error", run$error, "got", if (is.character(r)) r else "estimates", "\n") }; next }
  if (is.character(r)) { cbad <- cbad + 1; cat("  ", tag, ": R error", r, "\n"); next }
  tol <- if (run$method == "qe") 1e-4 else 5e-2
  for (i in seq_along(run$rows)) {
    w <- run$rows[[i]]
    for (k in c("mean", "sd")) {
      a <- r[[k]][i]; b <- num(w[[k]])
      same <- (is.na(a) && is.na(b)) || (!is.na(a) && !is.na(b) && reld(b, a) <= tol)
      if (!same) { cbad <- cbad + 1; cat(sprintf("   %s row %s %s: R %.10g page %.10g\n", tag, w$id, k, a, b)) }
    }
    rd <- attr(r$mean, "dist")[i]; pd <- if (is.null(w$dist)) NA else w$dist
    if (!identical(tolower(rd), tolower(pd)) && !(is.na(rd) && is.na(pd))) { cbad <- cbad + 1; cat(sprintf("   %s row %s dist: R %s page %s\n", tag, w$id, rd, pd)) }
  }
}
cat(sprintf("%s conv.fivenum qe/bc/mln runs: %d differences\n", if (cbad == 0) "PASS" else "FAIL", cbad))
if (fails + (cbad > 0) == 0) cat("ALL PASS\n") else cat("SOME CHECKS FAILED: see the lines above. A qe distribution or lambda difference points at the\n",
  "optimiser start / probabilities; an MLN difference beyond Monte Carlo error points at the order-statistic ranks or\n",
  "lambda range used by the page (see the header of tests/fixtures/estmeansd-ref.R).\n")
