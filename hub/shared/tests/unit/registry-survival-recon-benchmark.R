## registry-survival-recon-benchmark.R - reference for the reconstruction part of
## hub/shared/tests/unit/registry-survival-r-validation.test.mjs
##
## The registry-survival page rebuilds pseudo-IPD from a coarse registry table (a few posted survival values, an
## at-risk table and the total number of events). The R package for the same job is IPDfromKM (Guyot's algorithm),
## which is written for densely digitised curves. This script simulates 50 trial arms with known patient data
## (Weibull event times, staggered and administrative censoring), posts their Kaplan-Meier values at 6-13 times
## ("coarse", how a registry posts) or 40-60 times ("dense", how a figure is digitised), reconstructs each arm with
## IPDfromKM 0.1.10 (its own preprocess() and getIPD() code from the CRAN source, IPDFROMKM_SRC) and records how far
## that reconstruction is from the truth: number of events, median, RMST to the last posted time, and the largest
## gap to the posted survival values. The test runs the page's engine on the same tables and compares the errors.
##
## survival::survfit is compiled code and is not in the bundled WebR; the Kaplan-Meier fit used here (and by the
## sourced IPDfromKM / survRM2 code) is an independent R product-limit implementation. dplyr is needed by IPDfromKM.
## Run: node <webR runner> registry-survival-recon-benchmark.R > registry-survival-recon-benchmark.json
suppressPackageStartupMessages(library(dplyr))
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", sprintf("%.15g", x))
J <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    if (is.null(names(x))) return(paste0("[", paste(vapply(x, J, ""), collapse = ","), "]"))
    return(paste0("{", paste(sprintf("\"%s\":%s", names(x), vapply(x, J, "")), collapse = ","), "}"))
  }
  if (is.character(x)) return(sprintf("\"%s\"", x))
  if (length(x) == 1) num(x) else paste0("[", paste(num(x), collapse = ","), "]")
}
V <- function(x) structure(as.list(x), names = NULL)
Surv <- function(time, status) list(time = time, status = status)
km_fit <- function(time, status) { ut <- sort(unique(time)); nr <- vapply(ut, function(t) sum(time >= t), 0); ne <- vapply(ut, function(t) sum(time == t & status == 1), 0)
  list(time = ut, surv = cumprod(1 - ne / nr), n.risk = nr, n.event = ne) }
survfit <- function(formula, ...) { s <- eval(formula[[2]], parent.frame()); km_fit(s$time, s$status) }
minmin <- function(y, x) { tolerance <- .Machine$double.eps^.5; keep <- (!is.na(y) & y < (.5 + tolerance)); if (!any(keep)) NA else { x <- x[keep]; y <- y[keep]
  if (abs(y[1] - .5) < tolerance && any(y < y[1])) (x[1] + x[min(which(y < y[1]))]) / 2 else x[1] } }
source(file.path(Sys.getenv("SURVRM2_SRC", "/host/cran/survrm2/R"), "rmst1.R"))
ipk <- Sys.getenv("IPDFROMKM_SRC", "/host/cran/ipdfromkm/R"); source(file.path(ipk, "preprocess.R")); source(file.path(ipk, "getIPD.R"))
evalkm <- function(f, t) vapply(t, function(u) { i <- which(f$time <= u); if (length(i)) f$surv[max(i)] else 1 }, 0)
set.seed(4501)
out <- list()
for (k in 1:50) {
  n <- sample(c(60, 120, 250, 400), 1); shape <- runif(1, .7, 1.8); sc <- runif(1, 8, 30); fu <- sample(c(18, 24, 36, 60), 1)
  t <- rweibull(n, shape, sc); cz <- pmin(runif(n, fu * .5, fu), rexp(n, runif(1, .001, .03)))
  time <- round(pmin(t, cz), 2); status <- as.integer(t <= cz); time[time <= 0] <- 0.01
  f <- km_fit(time, status)
  m <- if (k > 30) sample(c(40, 60), 1) else sample(6:13, 1); last <- max(time[vapply(time, function(u) sum(time >= u), 0) >= 0.1 * n]); at <- round(seq(0, last, length.out = m), 2); S <- round(evalkm(f, at), 3)
  nri <- unique(round(seq(1, m, length.out = sample(3:5, 1)))); trisk <- at[nri]; nrisk <- vapply(trisk, function(u) sum(time >= u), 0)
  keep <- nrisk > 0 | seq_along(nrisk) == 1; trisk <- trisk[keep]; nrisk <- nrisk[keep]
  tau <- at[m]
  truth <- list(median = minmin(f$surv, f$time), rmst = unname(rmst1(time, status, tau)$rmst[1]), events = sum(status))
  r <- tryCatch({ p <- preprocess(data.frame(at, S), trisk = trisk, nrisk = nrisk, maxy = 1)
    ipd <- suppressWarnings(getIPD(p, armID = 1, tot.events = sum(status)))$IPD
    g <- km_fit(ipd$time, ipd$status)
    list(ok = 1, n = nrow(ipd), events = sum(ipd$status), median = minmin(g$surv, g$time), rmst = unname(rmst1(ipd$time, ipd$status, tau)$rmst[1]),
         sup = max(abs(evalkm(g, at) - S))) }, error = function(e) list(ok = 0, error = conditionMessage(e)))
  out[[k]] <- list(id = k, regime = if (k > 30) "dense" else "coarse", N = n, total_events = sum(status), follow_up_max = max(time), tau = tau, t = V(at), S = V(S), trisk = V(trisk), nrisk = V(nrisk), truth = truth, ipdfromkm = r)
}
cat(J(list(meta = list(R = R.version.string, IPDfromKM = "0.1.10 (preprocess + getIPD from CRAN source)", survRM2 = "1.0-5 (rmst1 from CRAN source)", seed = 4501), cases = out)), "\n")
