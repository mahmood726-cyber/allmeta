# Pooling medians: R reference for quantile-ma/pool-medians.js.
#
#   METAMEDIAN_SRC=/path/to/metamedian HMISC_SRC=/path/to/Hmisc Rscript pool-medians-reference.R > out.txt
#   node pool-medians-reference-build.mjs out.txt
#   (without METAMEDIAN_SRC the installed packages metamedian and Hmisc are used)
#
# Runs metamedian 1.2.2:
#   pool.med()               median of the study medians (or of their differences), unweighted and weighted by sample
#                            size, with the normal-approximation and the "exact" interval
#   cd()                     confidence-distribution approach of Ozturk and Balakrishnan (2020), FE and RE
#   metamedian()             the wrapper, for the data sets shipped with the package
#   metamedian_survival()    medians of survival time with Wald standard errors from their confidence intervals,
#                            pooled by metafor::rma.uni
# Next to pool.med's exact interval, "own" holds the sign-test interval written out here: with T the largest count
# for which 1 - 2 P(Bin(k, 1/2) <= T) is at least the wanted coverage, the interval from the (T+1)-th smallest to the
# (T+1)-th largest study value, its coverage, and the coverage of the interval R returns (from the binomial
# distribution; both hold for a continuous distribution of study medians).
src <- Sys.getenv("METAMEDIAN_SRC"); hsrc <- Sys.getenv("HMISC_SRC")
suppressMessages(library(metafor))
if (nzchar(src)) {
  for (hf in list.files(file.path(hsrc, "R"), full.names = TRUE)) { ex <- tryCatch(parse(hf), error = function(e) NULL)     # helpers wtd.table() calls
    for (e in ex) if (is.call(e) && identical(e[[1]], as.name("<-")) && as.character(e[[2]])[1] %in% c("testDateTime", "all.is.numeric", "%nin%")) eval(e) }
  source(file.path(hsrc, "R", "wtd.stats.s"))
  for (f in c("pool.med.R", "cd.R", "metamean.R", "metamedian.R", "metamedian_survival.R")) eval(parse(text = gsub("Hmisc::", "", readLines(file.path(src, "R", f)), fixed = TRUE)))
  for (f in list.files(file.path(src, "data"), full.names = TRUE)) load(f)
  ver <- paste(read.dcf(file.path(src, "DESCRIPTION"))[1, "Version"], "(CRAN source)"); hver <- paste(read.dcf(file.path(hsrc, "DESCRIPTION"))[1, "Version"], "(CRAN source, wtd.quantile)")
} else { suppressMessages({ library(metamedian); library(Hmisc) }); ver <- as.character(packageVersion("metamedian")); hver <- as.character(packageVersion("Hmisc")) }
num <- function(x) if (is.null(x) || length(x) == 0 || is.na(x)) "null" else if (!is.finite(x)) (if (x > 0) '"Inf"' else '"-Inf"') else sprintf("%.17g", x)
J <- function(x) { if (is.null(x)) return("null")
  if (is.list(x)) return(paste0("{", paste(vapply(names(x), function(n) paste0('"', n, '":', J(x[[n]])), ""), collapse = ","), "}"))
  if (is.character(x)) { s <- paste0('"', gsub('"', '\\\\"', gsub("[\r\n]+", " ", x)), '"'); return(paste0("[", paste(s, collapse = ","), "]")) }
  if (is.logical(x)) return(if (length(x) == 1) (if (is.na(x)) "null" else if (x) "true" else "false") else paste0("[", paste(ifelse(x, "true", "false"), collapse = ","), "]"))
  paste0("[", paste(vapply(x, num, ""), collapse = ","), "]") }           # numbers always as arrays
out <- function(tag, x) cat(tag, " ", J(x), "\n", sep = "")
out("ALMPMINFO", list(R = R.version.string, metamedian = ver, Hmisc = hver, metafor = as.character(packageVersion("metafor"))))
catchR <- function(expr) { w <- character(0); v <- tryCatch(withCallingHandlers(expr, warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") }), error = function(e) e)
  list(v = if (inherits(v, "error")) NULL else v, err = if (inherits(v, "error")) conditionMessage(v) else "", w = paste(w, collapse = " | ")) }

# ---- 1. pool.med ----
own.exact <- function(y, cov) { k <- length(y); Tv <- 0:floor(k / 2); cv <- 1 - 2 * pbinom(Tv, k, 0.5); ok <- which(cv >= cov)
  if (!length(ok)) return(list(possible = FALSE, max.coverage = cv[1]))
  Tn <- Tv[max(ok)]; s <- sort(y); a <- Tn + 1; b <- k - Tn                       # order statistics of the sign-test interval
  rb <- k - (Tn + 1)                                                               # the upper order statistic pool.med() takes
  list(possible = TRUE, T = Tn, lb = s[a], ub = s[b], coverage = cv[Tn + 1], r.upper.index = rb, r.coverage = if (rb > a) sum(dbinom(a:(rb - 1), k, 0.5)) else 0) }
sets <- list()
addset <- function(id, yi, wi = NULL) sets[[length(sets) + 1]] <<- list(id = id, yi = yi, wi = wi)
for (nm in c("dat.age", "dat.asat", "dat.ck", "dat.phq9")) { d <- get(nm); y <- metamedian(d, median_method = "mm", pool_studies = FALSE)$yi
  w <- if (all(is.na(d$n.g2)) || is.null(d$n.g2)) d$n.g1 else d$n.g1 + d$n.g2; addset(paste0(nm, " (metamedian)"), y, w) }
set.seed(20261216)
for (k in c(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 20, 30, 57)) addset(paste0("simulated, k = ", k), signif(rnorm(k, 10, 3), 6), sample(10:500, k, replace = TRUE))
addset("ties: values rounded to whole numbers, k = 12", round(rnorm(12, 5, 2)), sample(20:80, 12))
addset("ties: all values equal, k = 6", rep(3.5, 6), c(10, 20, 30, 40, 50, 60))
addset("one dominant weight, k = 8", signif(rnorm(8), 5), c(5000, 12, 15, 9, 20, 11, 14, 10))
addset("weights not whole numbers, k = 9", signif(rexp(9), 5), signif(runif(9, 0.3, 4), 4))
addset("small weights (sum below 2), k = 5", c(1.2, 3.4, 2.2, 5.1, 4.0), c(0.2, 0.3, 0.25, 0.4, 0.35))
addset("tiny unit, k = 10", signif(rnorm(10, 2e-7, 5e-8), 6), sample(10:99, 10))
addset("huge unit, k = 13", signif(rnorm(13, 4e8, 9e7), 6), sample(10:99, 13))
addset("negative differences, k = 14", signif(rnorm(14, -2, 1.5), 5), sample(30:300, 14))
for (s in sets) { out("ALMPMSET", list(id = s$id, yi = s$yi, wi = s$wi))
  for (weighted in c(FALSE, TRUE)) for (na in c(TRUE, FALSE)) for (cv in c(0.9, 0.95, 0.99)) {
    r <- if (weighted) catchR(pool.med(s$yi, s$wi, norm.approx = na, coverage.prob = cv)) else catchR(pool.med(s$yi, norm.approx = na, coverage.prob = cv))
    rec <- list(id = s$id, weighted = weighted, norm.approx = na, coverage.prob = cv, error = r$err, warning = r$w)
    if (!is.null(r$v)) { rec$est <- r$v$pooled.est; rec$lb <- r$v$ci.lb; rec$ub <- r$v$ci.ub; rec$cov.level <- r$v$cov.level }
    if (!na) rec$own <- own.exact(s$yi, cv)
    out("ALMPMPOOL", rec) } }
# the wrapper gives the same as pool.med on the package data
for (nm in c("dat.age", "dat.asat", "dat.ck", "dat.phq9")) for (m in c("mm", "wm")) { r <- catchR(metamedian(get(nm), median_method = m))
  out("ALMPMWRAP", list(id = paste0(nm, " (metamedian)"), method = m, est = r$v$pooled.est, lb = r$v$ci.lb, ub = r$v$ci.ub, cov.level = r$v$cov.level, error = r$err)) }

# ---- 2. cd ----
cdsets <- list()
addcd <- function(id, df) cdsets[[length(cdsets) + 1]] <<- list(id = id, df = df)
cols <- c("q1.g1", "med.g1", "q3.g1", "n.g1", "mean.g1", "sd.g1", "med.var.g1", "med.ci.lb.g1", "med.ci.ub.g1", "alpha.1.g1", "alpha.2.g1")
full <- function(df) { for (cc in cols) if (is.null(df[[cc]])) df[[cc]] <- NA_real_; df[, cols] }
for (nm in c("dat.phq9", "dat.age", "dat.asat", "dat.ck")) addcd(paste0(nm, ", group 1"), full(get(nm)[, intersect(cols, names(get(nm)))]))
phq.ok <- dat.phq9[(!is.na(dat.phq9$med.g1) & !is.na(dat.phq9$q1.g1) & !is.na(dat.phq9$q3.g1)) | (!is.na(dat.phq9$mean.g1) & !is.na(dat.phq9$sd.g1)), ]
addcd("dat.phq9, group 1, studies with quartiles or a mean and SD", full(phq.ok[, intersect(cols, names(phq.ok))]))
k <- 9; n <- sample(8:400, k); med <- signif(rnorm(k, 20, 4), 5); iq <- signif(runif(k, 3, 9), 4)
addcd("quartiles (C5), k = 9", full(data.frame(q1.g1 = med - iq / 2, med.g1 = med, q3.g1 = med + iq * 0.7, n.g1 = n)))
addcd("quartiles (C5), small studies n = 1 to 14", full(data.frame(q1.g1 = c(1, 2, 1.5, 2.2, 1.1, 1.9, 2.5, 1.4, 2, 1.7, 2.1, 1.3, 1.8, 2.4), med.g1 = c(3, 3.5, 2.9, 3.8, 3.1, 3.3, 4, 2.7, 3.6, 3.2, 3.9, 2.8, 3.4, 4.1), q3.g1 = c(5, 6, 4.4, 5.9, 5.2, 4.8, 6.3, 4.1, 5.5, 5, 6.1, 4.6, 5.3, 6.6), n.g1 = 1:14)))
se <- signif(runif(8, 0.4, 2), 4); m8 <- signif(rnorm(8, 12, 2), 5)
addcd("confidence intervals, equal tails (C1), k = 8", full(data.frame(med.g1 = m8, med.ci.lb.g1 = m8 - 1.96 * se, med.ci.ub.g1 = m8 + 1.96 * se, alpha.1.g1 = 0.025, alpha.2.g1 = 0.025)))
addcd("confidence intervals, unequal tails (C1), k = 8", full(data.frame(med.ci.lb.g1 = m8 - 1.5 * se, med.ci.ub.g1 = m8 + 2.4 * se, alpha.1.g1 = c(0.05, 0.02, 0.04, 0.03, 0.05, 0.01, 0.03, 0.045), alpha.2.g1 = c(0.01, 0.03, 0.01, 0.02, 0.025, 0.04, 0.02, 0.005))))
addcd("median and its variance (C3), k = 6", full(data.frame(med.g1 = c(4.1, 5.3, 3.8, 6.2, 4.9, 5.5), med.var.g1 = c(0.2, 0.5, 0.1, 0.9, 0.3, 0.25))))
addcd("mean and SD (C4), k = 7", full(data.frame(mean.g1 = c(10.2, 11.5, 9.8, 12.1, 10.9, 11.1, 9.5), sd.g1 = c(2, 3.1, 1.8, 4, 2.5, 2.2, 3), n.g1 = c(40, 55, 23, 80, 61, 34, 120))))
addcd("mixed C1, C3, C4, C5, k = 8", full(data.frame(q1.g1 = c(8, NA, NA, NA, 7.5, NA, NA, 9), med.g1 = c(10, NA, 11, NA, 9.6, 10.4, NA, 11.2), q3.g1 = c(13, NA, NA, NA, 12, NA, NA, 14),
  n.g1 = c(50, 44, NA, 70, 31, NA, 90, 65), mean.g1 = c(NA, 10.8, NA, 9.9, NA, NA, 11.4, NA), sd.g1 = c(NA, 3, NA, 2.6, NA, NA, 3.3, NA), med.var.g1 = c(NA, NA, 0.4, NA, NA, 0.6, NA, NA),
  med.ci.lb.g1 = NA_real_, med.ci.ub.g1 = NA_real_, alpha.1.g1 = NA_real_, alpha.2.g1 = NA_real_)))
addcd("homogeneous (tau2 = 0), k = 5", full(data.frame(med.g1 = c(5, 5.1, 4.9, 5.05, 4.95), med.var.g1 = c(1, 1.2, 0.8, 1.1, 0.9))))
addcd("two studies", full(data.frame(med.g1 = c(5, 7), med.var.g1 = c(0.5, 0.8))))
addcd("one study", full(data.frame(med.g1 = 5, med.var.g1 = 0.5)))
addcd("a study that fits no scenario", full(data.frame(med.g1 = c(5, 6, 7), med.var.g1 = c(0.5, NA, 0.4))))
addcd("tiny unit (C3), k = 6", full(data.frame(med.g1 = c(4.1, 5.3, 3.8, 6.2, 4.9, 5.5) * 1e-6, med.var.g1 = c(0.2, 0.5, 0.1, 0.9, 0.3, 0.25) * 1e-12)))
for (s in cdsets) { out("ALMPMCDSET", c(list(id = s$id), lapply(as.list(s$df), as.numeric)))
  for (m in c("RE", "FE")) for (lv in c(0.95, 0.9, 0.99)) {
    r <- catchR(metamedian(s$df, median_method = "cd", cd_method = m, coverage.prob = lv)); rec <- list(id = s$id, method = m, level = lv, error = r$err, warning = r$w)
    if (!is.null(r$v)) { rec$est <- r$v$pooled.est; rec$var <- r$v$pooled.est.var; rec$lb <- r$v$ci.lb; rec$ub <- r$v$ci.ub; rec$tausq <- if (is.null(r$v$tausq.est)) NA_real_ else r$v$tausq.est; rec$yi <- r$v$yi; rec$vi <- r$v$vi }
    out("ALMPMCD", rec) } }

# ---- 3. survival medians ----
svsets <- list(list(id = "dat.lung", df = dat.lung[, setdiff(names(dat.lung), "study")]))
d2 <- svsets[[1]]$df[1:9, ]; d2$med.ci.ub.g1[c(2, 5)] <- NA; d2$med.ci.ub.g2[c(3)] <- NA; d2$med.ci.level.g1[4] <- 0.9; d2$med.ci.level.g2[6] <- 0.99
svsets[[2]] <- list(id = "dat.lung rows 1 to 9, some upper limits not reached, mixed levels", df = d2)
for (s in svsets) { out("ALMPMSVSET", c(list(id = s$id), lapply(as.list(s$df), as.numeric)))
  for (es in c("median_g1", "median_g2", "difference_median", "ratio_median")) { ys <- catchR(metamedian_survival(s$df, estimand = es, pool_studies = FALSE))
    for (m in c("REML", "DL", "EE")) { r <- catchR(metamedian_survival(s$df, estimand = es, method = m, control = if (m == "REML") list(threshold = 1e-12, maxiter = 10000) else list()))
      rec <- list(id = s$id, estimand = es, method = m, error = paste(ys$err, r$err), yi = ys$v$yi, sei = ys$v$sei)
      if (!is.null(r$v)) { rec$est <- as.numeric(r$v$beta); rec$se <- r$v$se; rec$lb <- r$v$ci.lb; rec$ub <- r$v$ci.ub; rec$tau2 <- r$v$tau2; rec$k <- r$v$k; rec$QE <- r$v$QE; rec$I2 <- r$v$I2 }
      out("ALMPMSV", rec) } } }
# ---- 4. example data for the panel (rows of the package data, as text) ----
csvtext <- function(d, label) { d <- d[, vapply(d, function(x) !all(is.na(x)), TRUE), drop = FALSE]; names(d)[names(d) == label] <- "study"; d$study <- gsub("[,;]", "", d$study)
  d <- d[, c("study", setdiff(names(d), "study"))]; c(paste(names(d), collapse = ", "), apply(d, 1, function(r) paste(trimws(ifelse(is.na(r), "NA", r)), collapse = ", "))) }
out("ALMPMEX", list(name = "twoGroups", source = "dat.ck (creatine kinase, COVID-19 non-survivors and survivors)", lines = csvtext(dat.ck[, intersect(names(dat.ck), c("author", "n.g1", "q1.g1", "med.g1", "q3.g1", "mean.g1", "sd.g1", "n.g2", "q1.g2", "med.g2", "q3.g2", "mean.g2", "sd.g2"))], "author")))
out("ALMPMEX", list(name = "quartiles", source = "dat.phq9, first 15 studies with quartiles or a mean and SD (PHQ-9 scores)", lines = csvtext(phq.ok[1:15, c("author", "n.g1", "q1.g1", "med.g1", "q3.g1", "mean.g1", "sd.g1")], "author")))
out("ALMPMEX", list(name = "survival", source = "dat.lung, first 12 trials (overall survival in months)", lines = csvtext(dat.lung[1:12, ], "study")))
cat("ALMPMDONE\n")
