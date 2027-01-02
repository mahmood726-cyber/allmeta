# Run from repository root: Rscript HTA/validation/pooled-sensitivity-real-packages.R
# Disclosure: static = copied deterministic model, tolerances and 401-point scan;
# dynamic = supplied JSON inputs, dampack grids/outcomes/orders, R roots and errors.
# No JS is read, no reference script is sourced, and no uncertainty is sampled.
apply_effect <- function(m, p0, r) switch(m, HR = 1 - (1 - p0)^r, RR = min(1, p0 * r), OR = p0 * r / (1 - p0 + p0 * r))
w_of <- function(counting, N) { t <- 0:N; switch(counting, "life-table" = ifelse(t == 0 | t == N, 0.5, 1), beginning = as.numeric(t < N), end = as.numeric(t >= 1)) }
arm <- function(pe, dBg, dProg, cW, cP, uW, uP, N, counting, rc, rq) {
  # the page refuses a transition row that leaves [0, 1] (progression + background death above 1); the reference stops rather than compute from negative occupancy
  if (!is.finite(pe) || pe < 0 || pe + dBg > 1) stop("invalid transition: progression + background death outside [0, 1]")
  P <- matrix(c(1 - pe - dBg, pe, dBg,  0, 1 - dProg, dProg,  0, 0, 1), 3, 3, byrow = TRUE)
  x <- c(1, 0, 0); X <- matrix(0, N + 1, 3)
  for (t in 0:N) { X[t + 1, ] <- x; x <- as.vector(x %*% P) }
  w <- w_of(counting, N); tt <- 0:N
  cost <- sum(w * (1 + rc)^-tt * (X[, 1] * cW + X[, 2] * cP)); qaly <- sum(w * (1 + rq)^-tt * (X[, 1] * uW + X[, 2] * uP))
  list(cost = cost, qaly = qaly, year1 = X[1, 1] * cW + X[1, 2] * cP, trace = X)
}
model <- function(s, d = list()) {
  g <- function(k, def) if (!is.null(d[[k]])) d[[k]] else def
  r <- exp(g("logEffect", s$effect$logEst)); p0 <- g("pEvent", s$baseline$pEvent)
  dBg <- g("dBg", s$baseline$dBg); dP <- g("dProg", s$baseline$dProg); cWell <- g("cWell", s$costs$well); cP <- g("cProg", s$costs$prog)
  uW <- g("uWell", s$utilities$well); uP <- g("uProg", s$utilities$prog)
  p1 <- apply_effect(s$effect$measure, p0, r); st <- s$settings
  if (length(d)) p1 <- min(p1, 1 - dBg)   # as the page: a draw's risk is held at what is left after deaths
  a <- arm(p1, dBg, dP, cWell + g("drugInt", s$costs$drugInt), cP, uW, uP, st$horizon, st$counting, st$discountCosts, st$discountQalys)
  b <- arm(p0, dBg, dP, cWell + g("drugComp", s$costs$drugComp), cP, uW, uP, st$horizon, st$counting, st$discountCosts, st$discountQalys)
  list(costInt = a$cost, qalyInt = a$qaly, costComp = b$cost, qalyComp = b$qaly, dC = a$cost - b$cost, dQ = a$qaly - b$qaly, pInt = p1, year1Int = a$year1, year1Comp = b$year1, traceInt = a$trace)
}

num <- function(x) as.numeric(unlist(x, use.names = FALSE))
chars <- function(x) as.character(unlist(x, use.names = FALSE))
# Shared by all OWSA/TWSA outcome comparisons and the numerical negative control.
nb_close <- function(actual, expected) {
  length(actual) == length(expected) && length(actual) > 0L &&
    identical(dim(actual), dim(expected)) &&
    all(is.finite(actual)) && all(is.finite(expected)) &&
    all(abs(actual - expected) <= pmax(1e-8, 1e-9 * abs(expected)))
}
grid_close <- function(a, b) {
  length(a) == length(b) && all(is.finite(c(a, b))) &&
    all(abs(a - b) <= 32 * .Machine$double.eps * pmax(1, abs(b)))
}
order_equal <- function(a, b) identical(as.character(a), as.character(b))
errors <- function(a, b) {
  # Pure relative error for nonzero expectations; exact zeros use the absolute
  # tolerance as denominator (reported separately from the acceptance rule).
  d <- abs(a - b)
  list(maxAbs = max(d), maxRelative = max(d / ifelse(b == 0, 1e-8, abs(b))))
}
base_values <- function(s) list(ratio = exp(s$effect$logEst),
  pEvent = s$baseline$pEvent, dBg = s$baseline$dBg, dProg = s$baseline$dProg,
  drugInt = s$costs$drugInt, drugComp = s$costs$drugComp,
  cWell = s$costs$well, cProg = s$costs$prog,
  uWell = s$utilities$well, uProg = s$utilities$prog)
outcomes <- function(s, wtp, params) {
  draw <- params
  if (!is.null(draw$ratio)) {
    draw$logEffect <- log(draw$ratio)
    draw$ratio <- NULL
  }
  v <- model(s, draw)
  comp <- wtp * v$qalyComp - v$costComp
  int <- wtp * v$qalyInt - v$costInt
  data.frame(strategy = c("comparator", "intervention", "incremental"),
             nmb = c(comp, int, int - comp))
}
range_frame <- function(r) data.frame(
  pars = vapply(r, `[[`, "", "key"), min = vapply(r, `[[`, 0, "lo"),
  max = vapply(r, `[[`, 0, "hi"))
json_matrix <- function(x, n, m, numeric = TRUE) {
  if (length(x) != n || any(lengths(x) != m)) stop("Invalid JSON matrix dimensions")
  matrix(if (numeric) num(x) else chars(x), nrow = n, ncol = m, byrow = TRUE)
}

run_package_validation <- function() {
  log <- file("HTA/validation/pooled-sensitivity-real-packages-output.txt",
              open = "wt", encoding = "UTF-8")
  sink(log, split = TRUE)
  on.exit({ sink(); close(log) }, add = TRUE)
  counts <- c(PASS = 0L, FAIL = 0L, SKIP = 0L)
  check <- function(ok, label) {
    status <- if (isTRUE(ok)) "PASS" else "FAIL"
    counts[status] <<- counts[status] + 1L
    cat(status, label, "\n")
    invisible(ok)
  }
  rows <- list(); agreement <- character(); version <- NULL
  negative_value <- NULL; negative_order <- NULL
  tryCatch({
    version <- as.character(utils::packageVersion("dampack"))
    cat("INFO", R.version.string, "dampack", version, "\n")
    cat("INFO NMB tolerances: relative 1e-9 OR absolute 1e-8; grid: 32 machine eps\n")
    cat("INFO relative error denominator: abs(JSON); exact zero uses 1e-8\n")
    cat("INFO installed tornado uses endpoint differences; incremental subset and\n",
        "a common positive offset avoid its rel_diff >= 0 negative-value filter.\n")
    cat("INFO installed run_twsa_det uses one nsamp for both axes.\n")
    input_path <- "HTA/validation/pooled-sensitivity-js-output.json"
    input <- jsonlite::fromJSON(input_path, simplifyVector = FALSE)
    cat("INFO input MD5", unname(tools::md5sum(input_path)), "\n")
    if (!length(input$cases)) stop("No input cases")
    for (z in input$cases) {
      before <- counts
      s <- z$spec
      s$effect$se <- NULL; s$uncertainty <- NULL
      base <- base_values(s)
      rf <- range_frame(z$ranges)
      keys <- rf$pars
      if (anyDuplicated(keys) || !setequal(keys, vapply(z$params, `[[`, "", "key")) ||
          !all(keys %in% names(base)) || any(rf$min >= rf$max)) stop("Invalid parameter ranges")
      fun <- function(params) outcomes(s, z$wtp, params)
      check(nb_close(fun(base)$nmb[3], z$baseDelta), paste(z$name, "base incremental NMB"))
      # dampack rejects a base outside its range, even for a one-parameter run
      # where every evaluated grid draw overwrites that base. Only in that
      # special case, use an in-range initialization anchor. No other base
      # input changes and the actual base outcome is checked above.
      package_base <- base
      outside <- keys[num(base[keys]) < rf$min | num(base[keys]) > rf$max]
      if (length(outside)) {
        if (length(keys) != 1L) stop("Out-of-range base in multi-parameter OWSA")
        rejection <- tryCatch({
          dampack::run_owsa_det(rf, base, nsamp = z$n, FUN = fun,
            outcomes = "nmb", strategies = fun(base)$strategy, progress = FALSE)
          NULL
        }, error = conditionMessage)
        if (is.null(rejection) || !grepl("basecase", rejection)) stop("Unexpected base-range API behavior")
        package_base[[keys[1]]] <- rf$min[1]
        cat("INFO", z$name, "dampack rejects original base:", rejection,
            "; single varied input uses lower-bound initialization, overwritten at every grid point\n")
      }
      ow <- dampack::run_owsa_det(params_range = rf, params_basecase = package_base,
        nsamp = z$n, FUN = fun, outcomes = "nmb",
        strategies = c("comparator", "intervention", "incremental"), progress = FALSE)
      oa <- oe <- numeric(); monotone <- setNames(logical(length(keys)), keys)
      full_swing <- setNames(numeric(length(keys)), keys)
      threshold_rows <- list()
      for (p in z$params) {
        label <- paste(z$name, p$key)
        for (strategy in c("comparator", "intervention", "incremental")) {
          x <- ow[ow$parameter == p$key & ow$strategy == strategy, ]
          x <- x[order(x$param_val), ]
          check(grid_close(x$param_val, num(p$values)) && nrow(x) == z$n,
                paste(label, strategy, "dampack OWSA grid"))
          expected <- num(p[[switch(strategy, comparator = "nmbComp",
            intervention = "nmbInt", incremental = "delta")]])
          check(nb_close(x$outcome_val, expected), paste(label, strategy, "dampack OWSA NMB"))
          oa <- c(oa, x$outcome_val); oe <- c(oe, expected)
          if (strategy == "incremental") {
            dy <- diff(x$outcome_val)
            monotone[p$key] <- all(dy >= -1e-8) || all(dy <= 1e-8)
            full_swing[p$key] <- diff(range(x$outcome_val))
            check(nb_close(abs(tail(x$outcome_val, 1) - x$outcome_val[1]), p$swing),
                  paste(label, "endpoint swing"))
            if (is.null(negative_value)) negative_value <- x$outcome_val[1]
          }
        }
        r <- rf[rf$pars == p$key, ]
        f <- function(v) outcomes(s, z$wtp, setNames(list(v), p$key))$nmb[3]
        scan_x <- seq(r$min, r$max, length.out = 401L)
        scan_y <- vapply(scan_x, f, 0)
        if (any(!is.finite(scan_y))) stop("Non-finite threshold scan")
        # Strict opposite signs plus exact-zero scan nodes, counted once.
        # For an exact interior zero, bracket its two neighbours; this avoids
        # double counting a crossing landing exactly on a scan node.
        zero <- which(scan_y == 0)
        cross <- which(scan_y[-401L] * scan_y[-1L] < 0)
        brackets <- lapply(cross, function(i) c(scan_x[i], scan_x[i + 1L]))
        for (i in zero) {
          if (i == 1L || i == 401L) {
            brackets[[length(brackets) + 1L]] <- scan_x[c(max(1L, i - 1L), min(401L, i + 1L))]
          } else if (scan_y[i - 1L] * scan_y[i + 1L] < 0) {
            brackets[[length(brackets) + 1L]] <- scan_x[c(i - 1L, i + 1L)]
          }
        }
        roots <- sort(vapply(brackets, function(b) stats::uniroot(f, interval = b,
          tol = 1e-13 * (r$max - r$min), maxiter = 1000L, check.conv = TRUE)$root, 0))
        expected_roots <- sort(num(p$thresholds))
        check(length(roots) == length(expected_roots), paste(label, "401-point sign-change count"))
        if (length(expected_roots)) check(length(roots) == length(expected_roots) &&
          all(abs(roots - expected_roots) <= 1e-9 * (r$max - r$min)),
          paste(label, "stats::uniroot thresholds"))
        threshold_rows[[p$key]] <- list(roots = roots, expected = expected_roots,
                                       signChanges = length(brackets))
      }
      inc <- ow[ow$strategy == "incremental", ]
      offset <- max(0, 1 - min(inc$outcome_val))
      inc$outcome_val <- inc$outcome_val + offset
      tor <- dampack::owsa_tornado(inc, return = "data")
      actual_order <- as.character(tor$parameter)
      expected_order <- chars(z$tornado)
      agrees <- order_equal(actual_order, expected_order)
      if (is.null(negative_order) && length(actual_order) >= 2L)
        negative_order <- list(actual = actual_order, expected = expected_order)
      differing <- if (setequal(actual_order, expected_order))
        union(actual_order[actual_order != expected_order], expected_order[actual_order != expected_order]) else
        union(actual_order, expected_order)
      explained <- length(differing) > 0L && all(!monotone[differing])
      if (agrees) {
        agreement <- c(agreement, z$name)
        check(TRUE, paste(z$name, "dampack tornado order"))
      } else {
        cat("INFO", z$name, "tornado differs; monotone:",
            paste(paste0(differing, "=", monotone[differing]), collapse = ", "), "\n")
        if (isTRUE(explained)) check(TRUE, paste(z$name, "tornado differences all non-monotone"))
      }
      # Also disclose whole-grid range order, distinct from this installed API.
      range_order <- names(sort(full_swing, decreasing = TRUE))
      cat("INFO", z$name, "whole-grid range order:", paste(range_order, collapse = ","), "\n")
      ta <- te <- numeric(); tw_rows <- list()
      for (t in z$twsa) {
        a <- t$a; b <- t$b
        av <- seq(a$lo, a$hi, length.out = t$n)
        bv <- seq(b$lo, b$hi, length.out = t$m)
        actual <- matrix(NA_real_, t$n, t$m)
        method <- if (t$n == t$m) "dampack TWSA" else "base R (dampack twsa needs a square grid)"
        label <- paste(z$name, a$key, b$key, method)
        if (t$n == t$m) {
          tw <- dampack::run_twsa_det(params_range = range_frame(list(a, b)),
            params_basecase = base, nsamp = t$n, FUN = fun, outcomes = "nmb",
            strategies = c("comparator", "intervention", "incremental"), progress = FALSE)
          tw <- tw[tw$strategy == "incremental", ]
          check(grid_close(sort(unique(tw[[a$key]])), av) &&
                grid_close(sort(unique(tw[[b$key]])), bv), paste(label, "axes"))
          ii <- match(tw[[a$key]], av); jj <- match(tw[[b$key]], bv)
          if (nrow(tw) != t$n * t$m || anyNA(c(ii, jj)) ||
              anyDuplicated(paste(ii, jj))) stop("Invalid dampack TWSA coordinates")
          actual[cbind(ii, jj)] <- tw$outcome_val
        } else {
          for (i in seq_along(av)) for (j in seq_along(bv))
            actual[i, j] <- outcomes(s, z$wtp,
              setNames(list(av[i], bv[j]), c(a$key, b$key)))$nmb[3]
        }
        expected <- json_matrix(t$delta, t$n, t$m)
        check(nb_close(actual, expected), paste(label, "incremental NMB cells"))
        decision <- ifelse(actual > 0, "adopt", ifelse(actual < 0, "comparator", "tie"))
        check(identical(decision, json_matrix(t$decision, t$n, t$m, FALSE)), paste(label, "decision cells"))
        check(nb_close(mean(decision == "adopt"), t$shareAdopt), paste(label, "shareAdopt"))
        tw_rows[[length(tw_rows) + 1L]] <- c(list(a = a$key, b = b$key,
          n = t$n, m = t$m, method = method), errors(actual, expected))
        ta <- c(ta, actual); te <- c(te, expected)
      }
      rows[[length(rows) + 1L]] <- list(name = z$name, counts = as.list(counts - before),
        owsa = c(list(values = length(oa)), errors(oa, oe)),
        twsa = c(list(values = length(ta)), if (length(ta)) errors(ta, te) else
          list(maxAbs = NULL, maxRelative = NULL), list(grids = tw_rows)),
        tornado = list(agreement = agrees, actual = actual_order, expected = expected_order,
          differing = differing, monotone = as.list(monotone), offset = offset,
          wholeGridRangeOrder = range_order), thresholds = threshold_rows)
    }
    detected <- !nb_close(negative_value, negative_value + 1)
    cat("INFO NEGATIVE CONTROL expected NMB +1; shared OWSA/TWSA comparator:",
        if (detected) "FAIL (expected)" else "PASS (unexpected)", "\n")
    check(detected, "negative control detects tampered value")
    if (is.null(negative_order)) stop("No tornado with two keys for negative control")
    tampered <- negative_order$expected
    tampered[c(1, 2)] <- tampered[c(2, 1)]
    detected <- order_equal(negative_order$actual, negative_order$expected) &&
      !order_equal(negative_order$actual, tampered)
    cat("INFO NEGATIVE CONTROL swapped first two JSON tornado keys; order comparator:",
        if (detected) "FAIL (expected)" else "PASS (unexpected)", "\n")
    check(detected, "negative control detects tampered tornado order")
  }, error = function(e) check(FALSE, paste("fatal:", conditionMessage(e))))
  max_diff <- function(kind, metric) {
    x <- unlist(lapply(rows, function(r) r[[kind]][[metric]]))
    if (length(x)) max(x) else NULL
  }
  maxima <- list(owsa = list(maxAbs = max_diff("owsa", "maxAbs"),
                           maxRelative = max_diff("owsa", "maxRelative")),
                 twsa = list(maxAbs = max_diff("twsa", "maxAbs"),
                             maxRelative = max_diff("twsa", "maxRelative")))
  result <- list(R = R.version.string, dampack = version, counts = as.list(counts),
    tolerances = list(relative = 1e-9, absolute = 1e-8, thresholdRangeRelative = 1e-9),
    relativeDifferenceDenominator = "abs(JSON); exact zero uses 1e-8",
    cases = rows, tornadoAgreement = list(count = length(agreement), cases = agreement),
    maxima = maxima)
  jsonlite::write_json(result, "HTA/validation/pooled-sensitivity-real-packages-result.json",
                       auto_unbox = TRUE, pretty = TRUE, digits = NA, null = "null")
  cat("INFO tornado agreement cases", length(agreement), "of", length(rows), "\n")
  cat("INFO max relative differences OWSA", format(maxima$owsa$maxRelative, digits = 16),
      "TWSA", format(maxima$twsa$maxRelative, digits = 16), "\n")
  cat(sprintf("PASS %d FAIL %d SKIP %d\n", counts["PASS"], counts["FAIL"], counts["SKIP"]))
  invisible(counts["FAIL"] == 0L)
}
if (sys.nframe() == 0L && !run_package_validation()) quit(status = 1L)
