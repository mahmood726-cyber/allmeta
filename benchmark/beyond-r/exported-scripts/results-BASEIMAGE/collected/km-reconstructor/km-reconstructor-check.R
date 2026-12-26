# R check of the allmeta Kaplan-Meier IPD Reconstructor page (km-reconstructor).
# Generated 2026-12-23T21:31:59.228Z from http://localhost:61764/km-reconstructor/index.html.
# Inputs = what the page reconstructed from when this script was made (parsed: survival in 0..1).
# Method: Guyot (default). R reconstructs with IPDfromKM::preprocess + getIPD from the same points, scale and at-risk table.
# The page's N, total events, median and median 95% CI are then checked with survival::survfit() on R's IPD.
method <- "guyot"
source <- "digitized"
guyotPoints <- data.frame(t = c(0, 3, 6, 9, 12, 15, 18, 21, 24, 30, 36), s = c(1, 0.95, 0.88, 0.82, 0.75, 0.68, 0.62, 0.56, 0.5, 0.42, 0.35))
guyotMaxy <- 1
digitized <- data.frame(t = c(0, 3, 6, 9, 12, 15, 18, 21, 24, 30, 36), s = c(1, 0.95, 0.88, 0.82, 0.75, 0.68, 0.62, 0.56, 0.5, 0.42, 0.35))
anchors <- data.frame(t = c(0, 6, 12, 24, 36), s = c(1, 0.88, 0.75, 0.5, 0.35))
risk <- data.frame(t = c(0, 6, 12, 18, 24, 36), n = c(200, 165, 125, 92, 60, 28))
totEvents <- NA   # NA = not supplied
## ---- values the page displayed, and the page's IPD (Download IPD CSV), tabulated ----
pageIPD <- data.frame(time = rep(c(1.5, 3, 6, 7.5, 9, 12, 13.5, 15, 18, 19.5, 21, 24, 27, 30, 36, 36), c(26, 9, 12, 19, 9, 11, 13, 9, 8, 17, 7, 6, 20, 6, 4, 24)),
                      event = rep(c(0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0), c(26, 9, 12, 19, 9, 11, 13, 9, 8, 17, 7, 6, 20, 6, 4, 24)))
page <- list(n = 200, events = 81, median = 30, lcl = 21, ucl = 36)
notChecked <- NULL   # set when R cannot run the reference for this method
## ---- 2. the page's Guyot method, reconstructed with R IPDfromKM (the package the page is a port of) ----
if (!requireNamespace("IPDfromKM", quietly = TRUE)) {
  notChecked <- "NOT CHECKED: package IPDfromKM is not installed here (in R: install.packages('IPDfromKM')); the Guyot method is checked only against it"
  ipd <- data.frame(time = numeric(0), event = numeric(0))
} else {
  suppressPackageStartupMessages(library(IPDfromKM))   # 0.1.10 calls dplyr n() unqualified: it must be attached
  gp <- data.frame(t = guyotPoints$t, s = guyotPoints$s)
  prep <- if (nrow(risk) > 1) IPDfromKM::preprocess(gp, trisk = risk$t, nrisk = risk$n, maxy = guyotMaxy) else
    IPDfromKM::preprocess(gp, totalpts = risk$n[1], maxy = guyotMaxy)
  g <- suppressWarnings(IPDfromKM::getIPD(prep, armID = 1, tot.events = if (is.na(totEvents)) NULL else totEvents))$IPD
  ipd <- data.frame(time = g$time, event = g$status)
  cat("Reference: IPDfromKM", as.character(packageVersion("IPDfromKM")), "preprocess() + getIPD()\n")
}
## ---- 3. K-M summaries of R's IPD ----
if (nrow(ipd) == 0) {
  kmN <- 0; kmEv <- 0; kmMed <- NA_real_; kmLcl <- NA_real_; kmUcl <- NA_real_; kmWhat <- "no subjects reconstructed (survfit not called)"
} else if (requireNamespace("survival", quietly = TRUE)) {
  sf <- survival::survfit(survival::Surv(time, event) ~ 1, data = ipd)
  kmN <- sf$n; kmEv <- sum(sf$n.event); kmMed <- unname(summary(sf)$table["median"])
  kmLcl <- unname(summary(sf)$table["0.95LCL"]); kmUcl <- unname(summary(sf)$table["0.95UCL"])
  kmWhat <- paste("survival", as.character(packageVersion("survival")), "survfit()")
} else {
  cat("NOTE: package survival is not available here (it is not in the WebR bundle); N, events and median use a base-R\n")
  cat("NOTE: product-limit estimate with survival's median rule. The downloadable script run in R uses survival::survfit().\n")
  ut <- sort(unique(ipd$time)); S <- cumprod(vapply(ut, function(t) { n <- sum(ipd$time >= t); (n - sum(ipd$time == t & ipd$event == 1)) / n }, 0))
  i <- which(S <= 0.5 + sqrt(.Machine$double.eps))[1]
  kmMed <- if (is.na(i)) NA_real_ else if (abs(S[i] - 0.5) < sqrt(.Machine$double.eps) && any(S[-(1:i)] < S[i])) (ut[i] + ut[i + which(S[-(1:i)] < S[i])[1]]) / 2 else ut[i]
  # 95% CI of the median as survfit: log transform, Greenwood variance, the median's 0.5-crossing rule on each limit
  mm <- function(y, x) { tl <- sqrt(.Machine$double.eps); k <- !is.na(y) & y < 0.5 + tl; if (!any(k)) return(NA_real_); x <- x[k]; y <- y[k]
    if (abs(y[1] - 0.5) < tl && any(y < y[1])) (x[1] + x[min(which(y < y[1]))]) / 2 else x[1] }
  gw <- cumsum(vapply(ut, function(t) { n <- sum(ipd$time >= t); d <- sum(ipd$time == t & ipd$event == 1); if (n > d) d / (n * (n - d)) else NA_real_ }, 0))
  Sx <- ifelse(S == 0, NA, S); z <- qnorm(0.975)
  kmLcl <- mm(exp(log(Sx) - z * sqrt(gw)), ut); kmUcl <- mm(pmin(exp(log(Sx) + z * sqrt(gw)), 1), ut)
  kmN <- nrow(ipd); kmEv <- sum(ipd$event); kmWhat <- "base-R product-limit (survival unavailable)"
}
## ---- comparison (exact for counts; tolerance 1e-6 for the median: tighter than the page's 1-decimal display) ----
.q <- character(0); .p <- numeric(0); .r <- numeric(0); .e <- logical(0)
# est = FALSE marks a flag or count (fitted?, refused?, rows differing): agreement on it alone is not a check
.add <- function(q, page, r, est = TRUE) { .q <<- c(.q, q); .p <<- c(.p, page); .r <<- c(.r, if (length(r) == 1) r else NA_real_); .e <<- c(.e, est) }
key <- function(t, e) paste(format(t, digits = 15), e)
tabP <- table(key(pageIPD$time, pageIPD$event)); tabR <- table(key(ipd$time, ipd$event))
cells <- union(names(tabP), names(tabR))
cellDiff <- sum(vapply(cells, function(z) (if (z %in% names(tabP)) tabP[[z]] else 0) != (if (z %in% names(tabR)) tabR[[z]] else 0), logical(1)))
if (method == "guyot") {   # IPDfromKM times are computed values: compare sorted rows with a tolerance
  a <- pageIPD[order(pageIPD$time, pageIPD$event), ]; b <- ipd[order(ipd$time, ipd$event), ]
  cellDiff <- if (nrow(a) != nrow(b)) NA_real_ else sum(abs(a$time - b$time) > 1e-9 * pmax(1, abs(b$time)) | a$event != b$event)
}
.add(if (method == "guyot") "IPD rows differing (time 1e-9, status)" else "IPD (time,event) cells differing", 0, cellDiff, est = FALSE)
.add("IPD rows (page IPD vs R IPD)", nrow(pageIPD), nrow(ipd), est = FALSE)
anything <- page$n > 0 || kmN > 0   # N = 0 on both sides: nothing was reconstructed, so nothing is checked
.add("Reconstructed N", page$n, kmN, est = anything)
.add("Total events", page$events, kmEv, est = anything)
.add("Median survival", page$median, kmMed)
.add("Median 95% CI, lower", page$lcl, kmLcl)
.add("Median 95% CI, upper", page$ucl, kmUcl)
.d <- abs(.p - .r)
.ok <- (!is.na(.d) & .d <= 1e-6 * pmax(1, abs(.p))) | (is.na(.p) & is.na(.r))
for (i in seq_along(.q)) cat(sprintf("%-34s page=%12.6f  R=%12.6f  |diff|=%9.2e  %s\n", .q[i], .p[i], .r[i], .d[i], if (.ok[i]) "ok" else "DIFFERENT"))
cat(R.version.string, "|", kmWhat, "\n")
.nEst <- sum(.e & !is.na(.p) & !is.na(.r))   # estimates computed on BOTH sides and compared
if (!is.null(notChecked)) cat(notChecked, "\n") else
cat(if (length(.q) > 0 && !all(.ok)) sprintf("MISMATCH %d/%d\n", sum(.ok), length(.q)) else if (.nEst == 0) "NOT CHECKED: no estimate (nothing was reconstructed from these inputs)\n" else sprintf("MATCH %d/%d\n", sum(.ok), length(.q)))
