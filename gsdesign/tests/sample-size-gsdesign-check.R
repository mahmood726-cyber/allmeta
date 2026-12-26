## sample-size-gsdesign-check.R -- check the gsdesign sample-size fixture against gsDesign itself (desktop R / pc2).
##
## The cloud fixture (sample-size-fixture.json) was made by sample-size-reference.R in base R + mvtnorm because
## gsDesign is not installed in the cloud R. This script refits every fixture scenario with
## gsDesign::nNormal / nBinomial / nEvents and gsDesign::gsDesign(n.fix = ...) and prints each quantity next to the
## fixture value. The page (shared/gsd-sample-size.js) is tested against the same fixture by
## gsdesign/tests/sample-size.test.cjs, so a MATCH here also ties the page to gsDesign.
##
## Tolerances: n.fix 1e-9 relative (closed form); bounds 1e-6 absolute; n.I and expected N 1e-6 relative
## (gsDesign integrates on the r = 18 grid, the fixture exactly).
## Run from the repository root:  Rscript gsdesign/tests/sample-size-gsdesign-check.R
suppressPackageStartupMessages({ library(gsDesign); library(jsonlite) })
fx <- fromJSON("gsdesign/tests/sample-size-fixture.json", simplifyVector = TRUE)
SF <- list(obf = sfLDOF, pocock = sfLDPocock, landemets = sfPower, hsd = sfHSD)
cat("gsDesign", as.character(packageVersion("gsDesign")), "\n")
n_ok <- 0; n_all <- 0
chk <- function(what, got, exp, tol) {
  d <- max(abs(got - exp)); ok <- is.finite(d) && d <= tol
  n_all <<- n_all + 1; n_ok <<- n_ok + ok
  cat(sprintf("  %-22s max|diff| = %.3e  tol %.1e  %s\n", what, d, tol, if (ok) "MATCH" else "MISMATCH"))
}
for (i in seq_len(nrow(fx$scenarios))) {
  sc <- fx$scenarios[i, ]; inp <- sc$input
  alpha <- if (inp$sided == 2) inp$alpha / 2 else inp$alpha
  nfix <- switch(inp$endpoint,
    means = nNormal(delta1 = inp$delta1, sd = inp$sd, sd2 = inp$sd2, alpha = alpha, beta = inp$beta,
                    ratio = inp$ratio, sided = 1),
    binary = nBinomial(p1 = inp$p1, p2 = inp$p2, alpha = alpha, beta = inp$beta, ratio = inp$ratio, sided = 1,
                       outtype = 1, scale = "Difference", delta0 = 0),
    survival = nEvents(hr = inp$hr, alpha = alpha, beta = inp$beta, ratio = inp$ratio, sided = 1))
  timing <- unlist(inp$timing)
  fut <- if (is.na(inp$fut)) "obf" else inp$fut
  x <- gsDesign(k = length(timing), test.type = inp$testType, alpha = alpha, beta = inp$beta, timing = timing,
                n.fix = nfix, sfu = SF[[inp$spend]], sfupar = inp$param,
                sfl = SF[[fut]], sflpar = if (is.na(inp$fparam)) 1 else inp$fparam)
  en <- if (is.data.frame(x$en)) x$en$en else as.numeric(x$en)
  cat(sc$name, "\n")
  chk("n.fix", nfix, sc$nfix, 1e-9 * sc$nfix)
  chk("n.I", x$n.I, unlist(sc$nI), 1e-6 * max(unlist(sc$nI)))
  chk("expected N (H0, H1)", en, unlist(sc$en), 1e-6 * max(unlist(sc$nI)))
  chk("upper bound", x$upper$bound, unlist(sc$upper), 1e-6)
  if (inp$testType != 1) chk("lower bound", x$lower$bound, unlist(sc$lower), 1e-6)
}
cat(if (n_ok == n_all) "MATCH" else "MISMATCH", n_ok, "/", n_all, "\n")
