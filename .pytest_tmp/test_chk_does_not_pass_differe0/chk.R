## ---- comparison helpers -------------------------------------------------
## chk(): |R - page| <= min(tol * max(min(1, scale), |page|), 5e-4) with tol = 1e-6, so never looser than the
## page's displayed precision (3-4 decimals). scale is the size of the quantity's units in the data (default 1):
## with max(1, |page|) the tolerance was an ABSOLUTE 1e-6 below 1, so on data in tiny units (1e-8) a mean or
## CrI passed whatever the page showed; min(1, scale) only ever tightens it (review, lane minors).
## A quantity the page shows as undefined ("--") matches
## only an undefined R value of the same kind (NA/NaN with NA/NaN, Inf with the same signed Inf).
.res <- data.frame(quantity = character(0), ok = logical(0), stringsAsFactors = FALSE)
## half: half a unit of the digits the page shows for this quantity (default 5e-4 = 3 decimals); the cap
## is never looser than the display, also for values shown to 4 decimals or as exp(log value).
chk <- function(q, r, page, tol = 1e-6, half = 5e-4, scale = 1) {
  r <- as.numeric(r); page <- as.numeric(page)
  if (!is.finite(page) || !is.finite(r)) { ok <- (is.na(page) && is.na(r)) || identical(page, r); d <- NA_real_ }
  else { d <- abs(r - page); ok <- d <= min(tol * max(min(1, scale), abs(page)), half) }
  cat(sprintf("%-36s R = %-18.12g page = %-18.12g |diff| = %-9s %s\n", q, r, page,
              if (is.na(d)) "-" else sprintf("%.2e", d), if (ok) "ok" else "DIFFERS"))
  .res[nrow(.res) + 1, ] <<- list(q, ok); invisible(ok) }
finish <- function() { n <- nrow(.res); m <- sum(.res$ok)
  cat(if (n > 0 && m == n) sprintf("MATCH %d/%d\n", n, n) else sprintf("MISMATCH %d/%d agree\n", m, n)) }

chk('nan-vs-inf', NaN, Inf); chk('minf-vs-inf', -Inf, Inf); chk('big', 2000.0015, 2000);chk('na-vs-nan', NA, NaN); chk('inf-vs-inf', Inf, Inf); chk('close', 2000.0001, 2000); finish()
