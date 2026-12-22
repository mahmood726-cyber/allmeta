# living-rob-pool: sensitivity to the size of the bias, archived R reference (metafor).
# For each case, at its LAST snapshot date: the whole RoB map is multiplied by each factor in SCALES, a bias that
# reaches 1 excludes the study, tau2 = Paule-Mandel on the studies kept, then metafor::rma with user weights
# (1 - bias) / (vi + tau2), tau2 fixed. TIPPING: the smallest factor above 1 at which the 95% CI (z) changes from
# including/excluding 0 (stepped by 0.01 from 1 to 4, then bisected to 1e-9, all with rma()).
# Rows are the 13 cases of living-rob-pool-r-validation.json (same data). Run:
#   Rscript living-rob-pool-sensitivity-r-validation.R > living-rob-pool-sensitivity-r-validation.json
suppressPackageStartupMessages(library(metafor))
bm <- c(low=0, some=.25, "some-concerns"=.25, moderate=.25, high=.5, critical=.5, "very-high"=.7, unclear=.25, "no-info"=.25)
num <- function(x) if (is.null(x) || is.na(x)) "null" else sprintf("%.17g", x)
str <- function(x) paste0("\"", x, "\"")
SCALES <- c(0, 0.25, 0.5, 1, 1.5, 2, 3)
pool <- function(yi, vi, b) {          # b = bias per study (already scaled)
  keep <- which(b < 1); if (length(keep) < 2) return(NULL)
  t2 <- rma(yi[keep], vi[keep], method = "PM", control = list(tol = 1e-14, maxiter = 10000))$tau2
  f <- rma(yi[keep], vi[keep], weights = (1 - b[keep]) / (vi[keep] + t2), tau2 = t2)
  list(k = length(keep), mu = f$b[1], se = f$se, lo = f$ci.lb, hi = f$ci.ub, tau2 = t2)
}
biasAt <- function(pub, hist, sd) {
  d <- as.Date(sd); el <- which(as.Date(pub) <= d)
  list(el = el, b = vapply(el, function(i) {
    h <- strsplit(hist[[i]], "[|]"); dd <- as.Date(vapply(h, "[", "", 1)); ok <- which(dd <= d)
    if (!length(ok)) return(0); v <- bm[tolower(h[[ok[which.max(dd[ok])]]][2])]; if (is.na(v)) 0 else unname(v) }, 0))
}
excl <- function(p) if (is.null(p)) NA else (p$lo > 0 || p$hi < 0)
one <- function(name, yi, vi, pub, hist, sd) {
  ba <- biasAt(pub, hist, sd); y <- yi[ba$el]; v <- vi[ba$el]
  rows <- vapply(SCALES, function(s) { p <- pool(y, v, ba$b * s)
    if (is.null(p)) sprintf("{\"scale\":%s,\"k\":null}", num(s)) else
    sprintf("{\"scale\":%s,\"k\":%d,\"mu\":%s,\"se\":%s,\"lo\":%s,\"hi\":%s,\"tau2\":%s}", num(s), p$k, num(p$mu), num(p$se), num(p$lo), num(p$hi), num(p$tau2)) }, "")
  base <- excl(pool(y, v, ba$b)); tip <- "null"; jump <- "null"
  if (!is.na(base)) {
    lo <- 1; hi <- NA
    for (sc in seq(1.01, 4, by = 0.01)) { if (!identical(excl(pool(y, v, ba$b * sc)), base)) { hi <- sc; break }; lo <- sc }
    if (!is.na(hi)) { kLo <- pool(y, v, ba$b * lo)$k
      for (i in 1:60) { if (hi - lo <= 1e-9) break; mid <- (lo + hi) / 2; if (identical(excl(pool(y, v, ba$b * mid)), base)) lo <- mid else hi <- mid }
      tip <- num(hi); ph <- pool(y, v, ba$b * hi); jump <- if (is.null(ph) || ph$k != kLo) "true" else "false" }
  }
  sprintf("{\"name\":%s,\"date\":%s,\"table\":[%s],\"tipping_from\":%s,\"tipping\":%s,\"jump\":%s}", str(name), str(sd), paste(rows, collapse = ","), if (is.na(base)) "null" else tolower(as.character(base)), tip, jump)
}
cases <- character(0)
cases <- c(cases, one("page-default",
  c(-0.3, -0.25, -0.4, -0.2, -0.5, -0.35, -0.6, -0.45),
  c(0.01, 0.014, 0.018, 0.012, 0.015, 0.012, 0.02, 0.011),
  c("2021-01-15", "2021-06-01", "2022-02-20", "2022-09-12", "2023-03-05", "2023-09-20", "2024-02-14", "2024-09-01"),
  list(c("2021-01-15|low"), c("2021-06-01|low", "2024-03-10|some"), c("2022-02-20|low"), c("2022-09-12|some"), c("2023-03-05|low"), c("2023-09-20|low", "2024-08-15|high"), c("2024-02-14|low"), c("2024-09-01|low")), "2024-09-01"))
cases <- c(cases, one("rand0",
  c(-0.401, -0.851, 0.347, -0.862, 0.635, -0.234, -0.17, -0.201, -0.841, 0.864),
  c(1.0896, 1.9997, 1.853, 1.6105, 1.6767, 0.6038, 0.6017, 1.1525, 1.5474, 0.5024),
  c("2022-07-14", "2016-02-18", "2021-07-10", "2016-01-16", "2020-01-13", "2021-03-17", "2021-06-13", "2016-01-15", "2016-02-17", "2018-04-15"),
  list(c("2022-07-14|very-high"), c("2016-02-18|low", "2017-06-15|low"), c("2021-07-10|critical", "2022-06-15|very-high"), c("2016-01-16|unclear"), c("2020-01-13|low"), c("2021-03-17|critical", "2023-06-15|critical"), c("2021-06-13|unclear"), c("2016-01-15|critical", "2017-06-15|high"), c("2016-02-17|critical"), c("2018-04-15|unclear", "2019-06-15|critical")), "2023-06-15"))
cases <- c(cases, one("rand1",
  c(-0.434, -0.435, -0.557),
  c(0.0827, 0.0645, 0.0505),
  c("2021-04-13", "2015-08-16", "2021-04-10"),
  list(c("2021-04-13|critical", "2022-06-15|very-high"), c("2015-08-16|high", "2018-06-15|some"), c("2021-04-10|high", "2024-06-15|some")), "2024-06-15"))
cases <- c(cases, one("rand2",
  c(0.186, 0.013, 0.777, -0.901, 0.286, -0.331, 0.112, -0.675, 0.512),
  c(0.0949, 0.0994, 0.0512, 0.0186, 0.0967, 0.0362, 0.0982, 0.0658, 0.0207),
  c("2020-09-12", "2021-05-18", "2017-07-18", "2020-08-12", "2022-03-16", "2020-01-17", "2018-09-10", "2021-06-10", "2022-03-10"),
  list(c("2020-09-12|some", "2022-06-15|unclear"), c("2021-05-18|high"), c("2017-07-18|very-high", "2018-06-15|high"), c("2020-08-12|critical", "2021-06-15|critical"), c("2022-03-16|low"), c("2020-01-17|high", "2022-06-15|high"), c("2018-09-10|critical"), c("2021-06-10|very-high", "2023-06-15|unclear"), c("2022-03-10|some", "2025-06-15|unclear")), "2025-06-15"))
cases <- c(cases, one("rand3",
  c(-0.975, -0.377, 0.381, 0.973, 0.961, -0.004, 0.275, 0.058, 0.754),
  c(0.8185, 1.3209, 0.8797, 0.6317, 1.425, 0.179, 1.1187, 1.5555, 1.9224),
  c("2021-04-11", "2015-08-10", "2020-01-10", "2016-02-12", "2019-02-12", "2020-07-10", "2021-05-17", "2022-06-16", "2022-08-14"),
  list(c("2021-04-11|some", "2023-06-15|critical"), c("2015-08-10|very-high", "2016-06-15|low"), c("2020-01-10|low", "2022-06-15|low"), c("2016-02-12|high"), c("2019-02-12|unclear"), c("2020-07-10|low", "2021-06-15|some"), c("2021-05-17|critical", "2023-06-15|critical"), c("2022-06-16|very-high", "2025-06-15|high"), c("2022-08-14|low")), "2025-06-15"))
cases <- c(cases, one("rand4",
  c(0.209, 0.033, 0.851),
  c(0.0085, 0.0101, 0.0413),
  c("2022-01-17", "2017-02-13", "2021-05-14"),
  list(c("2022-01-17|very-high", "2024-06-15|low"), c("2017-02-13|unclear"), c("2021-05-14|low")), "2024-06-15"))
cases <- c(cases, one("rand5",
  c(-0.81, 0.971, 0.484, 0.57, 0.38, 0.877, 0.354, 0.93, 0.586),
  c(0.032, 0.0581, 0.0138, 0.0775, 0.0497, 0.0149, 0.0367, 0.0698, 0.0563),
  c("2015-02-12", "2019-09-18", "2016-05-18", "2021-04-10", "2019-03-12", "2018-04-16", "2019-09-12", "2020-06-17", "2015-03-18"),
  list(c("2015-02-12|some"), c("2019-09-18|very-high"), c("2016-05-18|critical", "2017-06-15|unclear"), c("2021-04-10|some"), c("2019-03-12|low"), c("2018-04-16|very-high", "2019-06-15|low"), c("2019-09-12|unclear"), c("2020-06-17|critical"), c("2015-03-18|very-high")), "2021-04-10"))
cases <- c(cases, one("rand6",
  c(-0.703, 0.035, 0.62, 0.329, 0.751, -0.826, -0.617, 0.126, -0.088, 0.51),
  c(1.332, 0.355, 0.2569, 0.5982, 1.8913, 0.8916, 0.2661, 0.2656, 0.0785, 0.0243),
  c("2017-09-15", "2021-01-10", "2019-06-14", "2016-01-17", "2016-09-11", "2016-09-15", "2020-01-15", "2016-01-10", "2022-02-13", "2018-08-11"),
  list(c("2017-09-15|some"), c("2021-01-10|high"), c("2019-06-14|low", "2021-06-15|low"), c("2016-01-17|critical"), c("2016-09-11|high", "2018-06-15|low"), c("2016-09-15|unclear", "2018-06-15|high"), c("2020-01-15|very-high"), c("2016-01-10|low", "2018-06-15|low"), c("2022-02-13|low"), c("2018-08-11|some")), "2022-02-13"))
cases <- c(cases, one("rand7",
  c(-0.039, -0.269, 0.396, -0.057, 0.186, 0.017, -0.88, 0.834, 0.453, -0.426, 0.113, -0.917, -0.193, 0.846),
  c(0.0808, 0.1032, 0.0433, 0.0184, 0.0697, 0.0415, 0.0198, 0.0783, 0.0076, 0.0966, 0.0674, 0.0458, 0.0123, 0.0348),
  c("2019-08-16", "2022-03-11", "2020-09-15", "2022-04-12", "2021-03-17", "2020-09-12", "2020-02-11", "2017-06-16", "2015-01-13", "2022-04-15", "2019-04-12", "2021-01-18", "2019-05-11", "2016-02-10"),
  list(c("2019-08-16|unclear", "2022-06-15|low"), c("2022-03-11|some"), c("2020-09-15|very-high"), c("2022-04-12|low", "2025-06-15|very-high"), c("2021-03-17|critical", "2022-06-15|some"), c("2020-09-12|low", "2021-06-15|some"), c("2020-02-11|critical", "2022-06-15|very-high"), c("2017-06-16|critical"), c("2015-01-13|some"), c("2022-04-15|some", "2025-06-15|unclear"), c("2019-04-12|high"), c("2021-01-18|unclear"), c("2019-05-11|high", "2020-06-15|very-high"), c("2016-02-10|unclear")), "2025-06-15"))
cases <- c(cases, one("rand8",
  c(-0.33, -0.696, 0.333, 0.105, 0.224, 0.355, 0.476, 0.261, -0.361, -0.235, 0.541),
  c(0.0601, 0.0431, 0.0502, 0.0737, 0.0861, 0.0986, 0.0713, 0.0051, 0.0475, 0.0459, 0.0256),
  c("2015-05-15", "2018-03-11", "2017-09-11", "2015-03-16", "2016-05-13", "2017-06-13", "2017-09-17", "2021-04-12", "2018-02-10", "2020-04-12", "2019-04-17"),
  list(c("2015-05-15|high", "2018-06-15|high"), c("2018-03-11|high", "2021-06-15|very-high"), c("2017-09-11|low"), c("2015-03-16|some"), c("2016-05-13|very-high"), c("2017-06-13|low", "2018-06-15|high"), c("2017-09-17|unclear", "2019-06-15|critical"), c("2021-04-12|critical", "2022-06-15|low"), c("2018-02-10|high", "2019-06-15|high"), c("2020-04-12|unclear"), c("2019-04-17|critical")), "2022-06-15"))
cases <- c(cases, one("rand9",
  c(-0.62, -0.25, -0.039),
  c(0.1386, 1.0117, 1.6058),
  c("2015-05-15", "2018-06-10", "2020-05-12"),
  list(c("2015-05-15|unclear"), c("2018-06-10|some", "2019-06-15|unclear"), c("2020-05-12|low")), "2020-05-12"))
cases <- c(cases, one("rand10",
  c(-0.299, -0.091, -0.209, 0.824, 0.222, -0.038),
  c(0.0257, 0.024, 0.0869, 0.0583, 0.019, 0.0423),
  c("2018-04-15", "2019-05-13", "2019-02-15", "2017-06-15", "2021-01-17", "2015-01-13"),
  list(c("2018-04-15|high", "2019-06-15|low"), c("2019-05-13|unclear"), c("2019-02-15|some"), c("2017-06-15|high"), c("2021-01-17|very-high", "2024-06-15|very-high"), c("2015-01-13|very-high")), "2024-06-15"))
cases <- c(cases, one("rand11",
  c(0.849, 0.135, -0.225, -0.399, -0.388, -0.022, -0.59, 0.071, 0.815, 0.569, -0.509, -0.643, 0.554),
  c(0.097, 0.0902, 0.0992, 0.0159, 0.0142, 0.0848, 0.0303, 0.0255, 0.0209, 0.0661, 0.0129, 0.0655, 0.0747),
  c("2019-09-11", "2020-02-13", "2020-02-11", "2021-07-10", "2015-02-16", "2016-01-10", "2017-08-17", "2016-09-17", "2017-07-13", "2019-07-16", "2016-07-18", "2019-07-12", "2015-03-10"),
  list(c("2019-09-11|very-high", "2022-06-15|unclear"), c("2020-02-13|unclear"), c("2020-02-11|critical", "2021-06-15|unclear"), c("2021-07-10|high", "2024-06-15|some"), c("2015-02-16|unclear", "2017-06-15|very-high"), c("2016-01-10|some", "2019-06-15|very-high"), c("2017-08-17|critical", "2019-06-15|unclear"), c("2016-09-17|very-high"), c("2017-07-13|low"), c("2019-07-16|very-high"), c("2016-07-18|high", "2019-06-15|high"), c("2019-07-12|high", "2020-06-15|low"), c("2015-03-10|high", "2016-06-15|unclear")), "2024-06-15"))
cat("{\"R_version\":\"", R.version.string, "\",\"metafor_version\":\"", as.character(packageVersion("metafor")), "\",\"cases\":[", paste(cases, collapse = ","), "]}\n", sep = "")
