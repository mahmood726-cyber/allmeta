# Run from the repository root: Rscript HTA/validation/pooled-evppi-tree-survival-packages.R
# Disclosure table:
# Component                Static design                  Dynamic computation
# Model checks             default df=5, blocks=50       supplied JSON draws only
# Equality / GAM bands     1e-10 rel or 1e-8 abs; 1%,50% computed comparisons
# Results                  no hardcoded estimates        reference and voi outputs
# No JavaScript or page-model implementation is loaded.

source("hub/shared/tests/unit/hta-pooled-evppi-r-validation.R")

run_package_validation <- function() {
  output <- "HTA/validation/pooled-evppi-tree-survival-output.txt"
  result_path <- "HTA/validation/pooled-evppi-tree-survival-result.json"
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
  # Either relative or absolute agreement is sufficient.
  close_value <- function(actual, expected) {
    length(actual) == 1L && length(expected) == 1L &&
      is.finite(actual) && is.finite(expected) && 
      (abs(actual - expected) <= 1e-8 ||
       abs(actual - expected) <= 1e-10 * abs(expected))
  }
  rows <- list()
  info_relative <- numeric()
  most_relative <- numeric()
  small_relative <- numeric()
  tryCatch({
    cat("INFO", R.version.string, "\n")
    for (p in c("jsonlite", "voi", "mgcv", "splines"))
      cat("INFO package", p, as.character(packageVersion(p)), "\n")
    input_path <- "HTA/validation/pooled-evppi-tree-survival-draws.json"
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
      df <- if (is.null(z$df)) 5L else z$df
      blocks <- if (is.null(z$blocks)) 50L else z$blocks
      if (!is.numeric(df) || length(df) != 1L || !is.finite(df) ||
          df < 2 || df != floor(df)) stop("Invalid df")
      if (!is.numeric(blocks) || length(blocks) != 1L || !is.finite(blocks) ||
          blocks < 1 || blocks != floor(blocks) || length(theta) %% blocks != 0)
        stop("Invalid blocks")
      case_rows <- list()
      for (w in wtp) {
        y <- w * dQ - dC
        nb <- cbind(do_not_treat = rep(0, length(y)), treat = y)
        ep <- evpi_reference(y)
        reg <- regression_reference(theta, y, df)
        so <- block_reference(theta, y, blocks)
        gam <- voi::evppi(outputs = nb, inputs = data.frame(theta = theta),
                          pars = "theta", method = "gam")$evppi
        package_so <- voi::evppi(outputs = nb, inputs = data.frame(theta = theta),
                                 pars = "theta", method = "so", n.blocks = blocks)$evppi
        package_ep <- voi::evpi(outputs = nb)
        label <- paste(z$name, "wtp", w)
        check(close_value(so, package_so), paste(label, "block vs voi SO"))
        check(close_value(ep, package_ep), paste(label, "EVPI vs voi"))
        check(relative_close(reg$fitted, regression_reference(theta, y, df, "rcs")$fitted),
              paste(label, "ns vs RCS fitted"))
        fitted_ns <- fitted(lm(y ~ splines::ns(theta, df = df)))
        check(relative_close(reg$fitted, fitted_ns, 1e-10),
              paste(label, "reference vs lm ns fitted"))
        check(close_value(reg$value,
                          mean(pmax(fitted_ns, 0)) - max(mean(fitted_ns), 0)),
              paste(label, "reference vs lm ns EVPPI"))
        if (length(gam) != 1L || !is.finite(gam)) stop("Invalid voi GAM result")
        # GAM is the denominator and determines >1% EVPI eligibility.
        eligible <- gam > 0.01 * ep
        rel <- if (eligible) abs(reg$value - gam) / abs(gam) else NA_real_
        if (eligible) {
          info_relative <- c(info_relative, rel)
          if (gam >= 0.5 * ep) most_relative <- c(most_relative, rel)
          else small_relative <- c(small_relative, rel)
        }
        cat(sprintf(paste0("INFO %s EVPI=%.15g reg=%.15g SO=%.15g voiGAM=%.15g ",
                           "voiSO=%.15g relativeDiff=%s eligible=%s within5pct=%s\n"),
                    label, ep, reg$value, so, gam, package_so,
                    format(rel, digits = 15), eligible,
                    if (eligible) rel <= 0.05 else "not-applicable"))
        case_rows[[length(case_rows) + 1L]] <- list(wtp = w, evpi = ep,
          evppiReg = reg$value, evppiSo = so, voiGam = gam, voiSo = package_so)
      }
      rows[[length(rows) + 1L]] <- list(name = z$name, df = df, blocks = blocks,
                                      results = case_rows)
    }
    max_relative <- if (length(info_relative)) max(info_relative) else NA_real_
    cat(sprintf("INFO GAM eligible=%d maxRelativeDifference=%s within5pct=%s\n",
                length(info_relative), format(max_relative, digits = 15),
                if (length(info_relative)) max_relative <= 0.05 else "not-applicable"))

    for (band in c("mostOfEvpi", "smallPart")) {
      values <- if (band == "mostOfEvpi") most_relative else small_relative
      cat(sprintf("INFO GAM %s eligible=%d maxRelativeDifference=%s\n",
                  band, length(values),
                  if (length(values)) format(max(values), digits = 15) else "NA"))
    }

    # Use the same predicate as the real equality checks. An expected failure
    # is a passing negative-control test, not an actual suite failure.
    original <- rows[[1L]]$results[[1L]]$evpi
    tampered_expected <- original + 1
    detected <- !close_value(original, tampered_expected)
    cat("INFO NEGATIVE CONTROL tampered expected EVPI by +1; comparator verdict",
        if (detected) "FAIL (expected)" else "PASS (unexpected)", "\n")
    check(detected, "negative control detects tampered expected value")
  }, error = function(e) check(FALSE, paste("fatal:", conditionMessage(e))))
  result <- list(R = R.version.string, voi = as.character(packageVersion("voi")),
                 cases = rows,
                 gamComparison = list(denominator = "voiGam", eligibility = "voiGam > 0.01 * evpi",
                   eligible = length(info_relative),
                   maxRelativeDifference = if (length(info_relative)) max(info_relative) else NULL,
                   within5Percent = if (length(info_relative)) max(info_relative) <= 0.05 else NULL,
                   mostOfEvpi = list(eligibility = "voiGam > 0.01 * evpi and voiGam >= 0.5 * evpi",
                     eligible = length(most_relative),
                     maxRelativeDifference = if (length(most_relative)) max(most_relative) else NULL),
                   smallPart = list(eligibility = "voiGam > 0.01 * evpi and voiGam < 0.5 * evpi",
                     eligible = length(small_relative),
                     maxRelativeDifference = if (length(small_relative)) max(small_relative) else NULL)),
                 counts = as.list(counts))
  jsonlite::write_json(result, result_path, auto_unbox = TRUE, digits = I(15), pretty = TRUE)
  cat(sprintf("PASS %d FAIL %d SKIP %d\n", counts["PASS"], counts["FAIL"], counts["SKIP"]))
  invisible(counts["FAIL"] == 0L)
}

if (sys.nframe() == 0L) {
  ok <- run_package_validation()
  if (!ok) quit(status = 1L)
}
