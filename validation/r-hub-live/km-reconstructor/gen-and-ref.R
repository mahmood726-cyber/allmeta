# Live R reference for the KM reconstructor (Guyot et al. 2012). Writes $FRESH/cases.json (seeded random "digitised" curves with click noise,
# 0-1 or percent scale, at-risk table or total only, with/without a reported total of events) and prints, on stdout, what the real
# IPDfromKM package (preprocess + getIPD) reconstructs from each: number of patients, events, and order-sensitive sums of the IPD.
suppressPackageStartupMessages({library(IPDfromKM); library(survival); library(jsonlite)})
cat(sprintf("R %s IPDfromKM %s survival %s\n", getRversion(), packageVersion("IPDfromKM"), packageVersion("survival")), file = stderr())
set.seed(4545)
cases <- list(); out <- list()
for (i in 1:40) {
  n <- sample(c(25, 60, 150, 400), 1); fu <- sample(c(12, 36, 60), 1)
  t <- rweibull(n, runif(1, .6, 2), runif(1, .3, 1.5) * fu); cz <- pmin(runif(n, fu * runif(1, .2, .9), fu), rexp(n, runif(1, .001, .05) * 12 / fu))
  time <- pmin(t, cz); status <- as.integer(t <= cz)
  ut <- sort(unique(time)); surv <- cumprod(1 - vapply(ut, function(u) sum(time == u & status == 1), 0) / vapply(ut, function(u) sum(time >= u), 0))
  S <- function(u) vapply(u, function(x) { j <- which(ut <= x); if (length(j)) surv[max(j)] else 1 }, 0)
  m <- sample(c(15, 30, 60), 1)
  ct <- sort(c(0, runif(m - 1, 0, max(time)))); ct <- round(ct, 3)
  cs <- S(ct) + rnorm(m, 0, sample(c(0, 0.002, 0.01), 1)); cs[1] <- 1
  maxy <- sample(c(1, 100), 1); cs <- round(cs * maxy, if (maxy == 100) 1 else 3)
  use_tot <- i %% 3 == 0
  if (use_tot) { trisk <- 0; nrisk <- n }
  else { trisk <- round(seq(0, max(ct), length.out = sample(3:6, 1)), 2); nrisk <- vapply(trisk, function(u) sum(time >= u), 0) }
  te <- if (i %% 2 == 0) sum(status) else NULL
  id <- sprintf("r%02d", i)
  cases[[i]] <- list(id = id, t = ct, s = cs, trisk = trisk, nrisk = nrisk, maxy = maxy, tot_events = if (is.null(te)) NA else te, totalpts_only = use_tot)
  r <- tryCatch({
    p <- if (use_tot) preprocess(data.frame(ct, cs), totalpts = n, maxy = maxy) else preprocess(data.frame(ct, cs), trisk = trisk, nrisk = nrisk, maxy = maxy)
    ipd <- suppressWarnings(getIPD(p, armID = 1, tot.events = te))$IPD
    ipd <- ipd[order(seq_len(nrow(ipd))), ]
    k <- seq_len(nrow(ipd))
    list(refused = FALSE, n = nrow(ipd), events = sum(ipd$status), sum_time = sum(ipd$time), sum_k_time = sum(k * ipd$time), sum_k_status = sum(k * ipd$status))
  }, error = function(e) list(refused = TRUE))
  out[[id]] <- r
}
write_json(cases, file.path(Sys.getenv("FRESH"), "cases.json"), auto_unbox = TRUE, digits = NA, na = "null")
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
