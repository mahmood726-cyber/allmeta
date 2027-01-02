# Run from the repository root: Rscript HTA/validation/pooled-evppi-real-packages.R
# Disclosure table:
# Component                Static design                  Dynamic computation
# Model checks             df=5, blocks=50, tolerances    supplied JSON draws only
# Synthetic gold standard  seed, a/b/s, n and inner size  independent normal draws
# Results                  no hardcoded estimates        reference and voi outputs
# No JavaScript or page-model implementation is loaded.

source("hub/shared/tests/unit/hta-pooled-evppi-r-validation.R")

run_package_validation <- function() {
  output <- "HTA/validation/pooled-evppi-real-packages-output.txt"
  result_path <- "HTA/validation/pooled-evppi-real-packages-result.json"
  log <- file(output, open = "wt", encoding = "UTF-8")
  sink(log, split = TRUE)
  on.exit({ sink(); close(log) }, add = TRUE)
  counts <- c(PASS = 0L, FAIL = 0L, SKIP = 0L)
  check <- function(ok, label) {
    status <- if (isTRUE(ok)) "PASS" else "FAIL"
    counts[status] <<- counts[status] + 1L
    cat(status, label, "\n")
    invisible(ok)
  }
  # Strict absolute tolerance: no multiplication by the monetary magnitude.
  close_absolute <- function(actual, expected) {
    length(actual) == 1L && length(expected) == 1L &&
      is.finite(actual) && is.finite(expected) && abs(actual - expected) <= 1e-10
  }
  rows <- list()
  info_relative <- numeric()
  gold <- NULL
  tryCatch({
    cat("INFO", R.version.string, "\n")
    for (p in c("jsonlite", "voi", "mgcv", "splines"))
      cat("INFO package", p, as.character(packageVersion(p)), "\n")
    input_path <- "HTA/validation/pooled-evppi-model-draws.json"
    input <- jsonlite::fromJSON(input_path, simplifyVector = FALSE)
    if (!is.list(input$cases) || !length(input$cases)) stop("Missing cases")
    cat("INFO input MD5", unname(tools::md5sum(input_path)), "\n")
    for (z in input$cases) {
      required <- c("name", "theta", "dC", "dQ", "wtp")
      if (!all(required %in% names(z))) stop("Missing case fields")
      theta <- unlist(z$theta, use.names = FALSE)
      dC <- unlist(z$dC, use.names = FALSE)
      dQ <- unlist(z$dQ, use.names = FALSE)
      wtp <- unlist(z$wtp, use.names = FALSE)
      valid <- all(lengths(list(theta, dC, dQ)) == 4000L) &&
        all(vapply(list(theta, dC, dQ, wtp), is.numeric, logical(1))) &&
        length(wtp) > 0 && all(is.finite(c(theta, dC, dQ, wtp)))
      if (!valid) stop(paste("Invalid model draws:", z$name))
      check(valid, paste(z$name, "schema and n=4000"))
      case_rows <- list()
      for (w in wtp) {
        y <- w * dQ - dC
        nb <- cbind(do_not_treat = rep(0, length(y)), treat = y)
        ep <- evpi_reference(y)
        reg <- regression_reference(theta, y, 5L)
        so <- block_reference(theta, y, 50L)
        gam <- voi::evppi(outputs = nb, inputs = data.frame(theta = theta),
                          pars = "theta", method = "gam")$evppi
        package_so <- voi::evppi(outputs = nb, inputs = data.frame(theta = theta),
                                 pars = "theta", method = "so", n.blocks = 50)$evppi
        package_ep <- voi::evpi(outputs = nb)
        label <- paste(z$name, "wtp", w)
        check(close_absolute(so, package_so), paste(label, "block vs voi SO"))
        check(close_absolute(ep, package_ep), paste(label, "EVPI vs voi"))
        check(relative_close(reg$fitted, regression_reference(theta, y, 5L, "rcs")$fitted),
              paste(label, "ns vs RCS fitted"))
        if (length(gam) != 1L || !is.finite(gam)) stop("Invalid voi GAM result")
        # GAM is the denominator and determines >1% EVPI eligibility.
        eligible <- gam > 0.01 * ep
        rel <- if (gam != 0) abs(reg$value - gam) / abs(gam) else NA_real_
        if (eligible) info_relative <- c(info_relative, rel)
        cat(sprintf(paste0("INFO %s EVPI=%.15g reg=%.15g SO=%.15g voiGAM=%.15g ",
                           "voiSO=%.15g relativeDiff=%s eligible=%s within5pct=%s\n"),
                    label, ep, reg$value, so, gam, package_so,
                    format(rel, digits = 15), eligible,
                    if (eligible) rel <= 0.05 else "not-applicable"))
        case_rows[[length(case_rows) + 1L]] <- list(wtp = w, evpi = ep,
          evppiReg = reg$value, evppiSo = so, voiGam = gam, voiSo = package_so)
      }
      rows[[length(rows) + 1L]] <- list(name = z$name, df = 5L, blocks = 50L,
                                      results = case_rows)
    }
    max_relative <- if (length(info_relative)) max(info_relative) else NA_real_
    cat(sprintf("INFO GAM eligible=%d maxRelativeDifference=%s within5pct=%s\n",
                length(info_relative), format(max_relative, digits = 15),
                if (length(info_relative)) max_relative <= 0.05 else "not-applicable"))

    # Closed form: write Z=theta and integrate (a+bZ) over Z > -a/b.
    # Integral z*phi(z) dz from c to infinity is phi(c); probability is
    # 1-Phi(c)=Phi(a/b). Thus E[(a+bZ)+]=b*phi(a/b)+a*Phi(a/b), b>0.
    # Independent e has mean zero, so the conditional expectation is a+bZ.
    set.seed(20270102)
    n <- 20000L
    a <- 0.2
    b <- 1.5
    s <- 0.8 # s is the residual standard deviation, not variance.
    inner <- 256L
    theta <- rnorm(n)
    y <- a + b * theta + rnorm(n, sd = s)
    exact <- b * dnorm(a / b) + a * pnorm(a / b) - max(a, 0)
    # Actual nested MC: independent inner residuals for each outer theta.
    # Chunking limits memory; these are not analytic conditional means.
    conditional <- numeric(n)
    for (start in seq.int(1L, n, by = 500L)) {
      ix <- start:min(start + 499L, n)
      conditional[ix] <- a + b * theta[ix] +
        rowMeans(matrix(rnorm(length(ix) * inner, sd = s), nrow = length(ix)))
    }
    nested <- mean(pmax(conditional, 0)) - max(mean(conditional), 0)
    reg <- regression_reference(theta, y, 5L)$value
    so <- block_reference(theta, y, 50L)
    estimates <- c(nested = nested, regression = reg, block = so)
    errors <- abs(estimates - exact) / exact
    for (method in names(estimates)) {
      cat(sprintf("INFO GOLD %s exact=%.15g estimate=%.15g relativeError=%.15g\n",
                  method, exact, estimates[method], errors[method]))
      check(errors[method] <= 0.03, paste("gold", method, "within 3 percent"))
    }
    gold <- list(n = n, inner = inner, a = a, b = b, residualSD = s,
                 exact = exact, estimates = as.list(estimates), relativeErrors = as.list(errors))
    # Use the same predicate as the real equality checks. An expected failure
    # is a passing negative-control test, not an actual suite failure.
    original <- rows[[1L]]$results[[1L]]$evpi
    tampered_expected <- original + 1
    detected <- !close_absolute(original, tampered_expected)
    cat("INFO NEGATIVE CONTROL tampered expected EVPI by +1; comparator verdict",
        if (detected) "FAIL (expected)" else "PASS (unexpected)", "\n")
    check(detected, "negative control detects tampered expected value")
  }, error = function(e) check(FALSE, paste("fatal:", conditionMessage(e))))
  result <- list(R = R.version.string, voi = as.character(packageVersion("voi")),
                 cases = rows, gold = gold,
                 gamComparison = list(denominator = "voiGam", eligibility = "voiGam > 0.01 * evpi",
                   eligible = length(info_relative),
                   maxRelativeDifference = if (length(info_relative)) max(info_relative) else NULL,
                   within5Percent = if (length(info_relative)) max(info_relative) <= 0.05 else NULL),
                 counts = as.list(counts))
  jsonlite::write_json(result, result_path, auto_unbox = TRUE, digits = I(15), pretty = TRUE)
  cat(sprintf("PASS %d FAIL %d SKIP %d\n", counts["PASS"], counts["FAIL"], counts["SKIP"]))
  invisible(counts["FAIL"] == 0L)
}

if (sys.nframe() == 0L) {
  ok <- run_package_validation()
  if (!ok) quit(status = 1L)
}
