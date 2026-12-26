# Reference values for correlation-ma's dependent-samples panel (correlation-ma/dep-core.js):
# three-level model rma.mv(yi, vi, random = ~ 1 | study/es, method = "REML") in metafor, Wald z and t tests,
# prediction interval, variance components, REML log-likelihood, QE, and the multilevel I² split (Cheung 2014, as on the metafor
# website). Rscript p17-dep-reference.R > p17-dep-reference.json  (committed JSON: metafor 4.8-0 in webR 0.5.5).
suppressPackageStartupMessages(library(metafor))
j <- function(x) if (length(x) == 1) sprintf("%.17g", x) else paste0("[", paste(sprintf("%.17g", x), collapse = ","), "]")
js <- function(x) paste0("[", paste0("\"", gsub("\"", "\\\\\"", x), "\"", collapse = ","), "]")
out <- character()
one <- function(name, yi, vi, study, r = NULL, n = NULL) {
  es <- seq_along(yi)
  f <- try(rma.mv(yi, vi, random = ~ 1 | study/es, method = "REML"), silent = TRUE)
  ft <- try(rma.mv(yi, vi, random = ~ 1 | study/es, method = "REML", test = "t"), silent = TRUE)
  if (inherits(f, "try-error") || inherits(ft, "try-error")) return(invisible())
  W <- diag(1 / vi); X <- matrix(1, length(yi)); P <- W - W %*% X %*% solve(t(X) %*% W %*% X) %*% t(X) %*% W
  pz <- predict(f); pt <- predict(ft)
  typ <- (f$k - f$p) / sum(diag(P)); I2 <- 100 * f$sigma2 / (sum(f$sigma2) + typ)
  out <<- c(out, paste0("{\"name\":\"", name, "\",\"yi\":", j(yi), ",\"vi\":", j(vi), ",\"study\":", js(as.character(study)),
    if (!is.null(r)) paste0(",\"r\":", j(r), ",\"n\":", j(n)) else "",
    ",\"k\":", f$k, ",\"clusters\":", f$s.nlevels[1], ",\"mu\":", j(f$b[1]), ",\"se\":", j(f$se), ",\"z\":", j(f$zval), ",\"pz\":", j(f$pval),
    ",\"ci_lb\":", j(f$ci.lb), ",\"ci_ub\":", j(f$ci.ub), ",\"se_t\":", j(ft$se), ",\"t\":", j(ft$zval), ",\"pt\":", j(ft$pval), ",\"df\":", ft$ddf,
    ",\"ci_lb_t\":", j(ft$ci.lb), ",\"ci_ub_t\":", j(ft$ci.ub), ",\"pi_lb\":", j(pz$pi.lb), ",\"pi_ub\":", j(pz$pi.ub), ",\"pi_lb_t\":", j(pt$pi.lb), ",\"pi_ub_t\":", j(pt$pi.ub), ",\"sigma2\":", j(f$sigma2), ",\"logLik\":", j(as.numeric(logLik(f))),
    ",\"QE\":", j(f$QE), ",\"QEp\":", j(f$QEp), ",\"I2\":", j(I2), ",\"typical_v\":", j(typ), "}"))
}
d <- dat.konstantopoulos2011; one("dat.konstantopoulos2011 (district/school)", d$yi, d$vi, d$district)
d <- dat.assink2016; one("dat.assink2016 (study/esid)", d$yi, d$vi, d$study)
for (s in unique(dat.konstantopoulos2011$district)[1:4]) { d <- dat.konstantopoulos2011[dat.konstantopoulos2011$district != s, ]; one(paste0("konstantopoulos without district ", s), d$yi, d$vi, d$district) }
set.seed(20261218)
for (i in 1:24) {
  m <- sample(3:12, 1); per <- sample(1:4, m, TRUE); st <- rep(paste0("S", seq_len(m)), per)
  s2b <- c(0, 0.002, 0.01, 0.04)[1 + (i %% 4)]; s2w <- c(0, 0.004, 0.02)[1 + (i %% 3)]
  u <- rnorm(m, 0, sqrt(s2b))[as.integer(factor(st, levels = paste0("S", seq_len(m))))]
  n <- sample(20:400, length(st), TRUE); z <- atanh(0.2) + u + rnorm(length(st), 0, sqrt(s2w)) + rnorm(length(st), 0, sqrt(1 / (n - 3)))
  r <- round(tanh(z), 3); n <- as.numeric(n)
  if (length(unique(st)) < 2 || length(unique(st)) == length(st)) next
  one(paste0("synthetic correlations ", i), atanh(r), 1 / (n - 3), st, r, n)
}
cat("{\"metafor\":\"", as.character(packageVersion("metafor")), "\",\"cases\":[\n", paste(out, collapse = ",\n"), "\n]}\n", sep = "")
