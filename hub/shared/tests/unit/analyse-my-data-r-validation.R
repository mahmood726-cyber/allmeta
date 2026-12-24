## analyse-my-data-r-validation.R - R reference for the pairwise analyses of the "Analyse my data" page.
## The page turns pasted study rows into effects (binary OR/RR/RD, continuous SMD/MD, correlation,
## proportion, effect + SE, effect + confidence limits) and pools them with REML + Hartung-Knapp
## (also Wald, DL, ML) and a t(k-1) prediction interval.
## Reference: metafor::escalc / rma / predict with the settings the page writes into its own R script
##   (control = list(threshold = 1e-8, maxiter = 1000), add = 1/2, to = "only0", drop00 = FALSE).
## effect + confidence limits has no metafor function: the standard error is
##   (log(hi) - log(lo)) / (2 * qnorm(0.975)) for ratio columns, (hi - lo) / (2 * qnorm(0.975)) otherwise (base R).
## predict() uses a t quantile with the Hartung-Knapp fits and a normal quantile with the Wald fit; the page
## always uses t(k-1) (Cochrane Handbook), so each fit also stores the t(k-1) interval from R's own tau2 and SE
## ("pitlo", "pithi", base R qt), which is what the Wald-fit prediction interval is compared with.
## Data sets are generated here with set.seed(20261224) and written into the JSON next to the results,
## so the page test reads the same rows. Base R + metafor only (no jsonlite).
##   Rscript analyse-my-data-r-validation.R > analyse-my-data-r-validation.json
suppressPackageStartupMessages(library(metafor))
set.seed(20261224)
g <- function(x) ifelse(is.na(x), "null", formatC(x, digits = 15, format = "g"))
arr <- function(x) paste0("[", paste(g(x), collapse = ","), "]")
js <- function(x) paste0('"', gsub('"', '\\\\"', x), '"')
ctl <- list(threshold = 1e-8, maxiter = 1000)
fit_out <- function(yi, vi, method, knha) {
  k <- length(yi)
  res <- tryCatch(rma(yi = yi, vi = vi, method = method, test = if (knha) "knha" else "z", control = ctl), error = function(e) NULL)
  if (is.null(res)) return(paste0('{"method":', js(method), ',"knha":', if (knha) "true" else "false", ',"failed":true}'))
  pr <- if (k >= 3) predict(res) else NULL
  paste0('{"method":', js(method), ',"knha":', if (knha) "true" else "false",
    ',"mu":', g(as.numeric(res$b)), ',"se":', g(res$se), ',"lo":', g(res$ci.lb), ',"hi":', g(res$ci.ub),
    ',"tau2":', g(res$tau2), ',"I2":', g(res$I2), ',"Q":', g(res$QE),
    ',"pilo":', if (is.null(pr)) "null" else g(pr$pi.lb), ',"pihi":', if (is.null(pr)) "null" else g(pr$pi.ub),
    ',"pitlo":', if (k < 3) "null" else g(as.numeric(res$b) - qt(0.975, k - 1) * sqrt(res$tau2 + res$se^2)),
    ',"pithi":', if (k < 3) "null" else g(as.numeric(res$b) + qt(0.975, k - 1) * sqrt(res$tau2 + res$se^2)), '}')
}
cases <- character(0)
add_case <- function(id, type, measure, header, rows, yi, vi) {
  fits <- c(fit_out(yi, vi, "REML", TRUE), fit_out(yi, vi, "REML", FALSE), fit_out(yi, vi, "DL", TRUE), fit_out(yi, vi, "ML", TRUE))
  cases <<- c(cases, paste0('{"id":', js(id), ',"type":', js(type), ',"measure":', js(measure), ',"header":', js(header),
    ',"k":', length(yi), ',"rows":', rows, ',"yi":', arr(yi), ',"vi":', arr(vi), ',"fits":[', paste(fits, collapse = ","), ']}'))
}
rowsjs <- function(m) paste0("[", paste(apply(m, 1, function(r) arr(r)), collapse = ","), "]")
# ---- binary: events/total per arm; one third of the sets have zero cells
for (s in 1:24) {
  k <- sample(3:14, 1); n1 <- sample(20:400, k, TRUE); n0 <- sample(20:400, k, TRUE)
  p0 <- runif(1, 0.03, 0.4); lor <- rnorm(1, -0.3, 0.4); tau <- runif(1, 0, 0.5)
  pc <- pmin(0.95, pmax(0.005, plogis(qlogis(p0) + rnorm(k, 0, 0.3))))
  pt <- plogis(qlogis(pc) + lor + rnorm(k, 0, tau))
  a <- rbinom(k, n1, pt); c <- rbinom(k, n0, pc)
  if (s %% 3 == 0) { a[1] <- 0; c[sample(2:k, 1)] <- 0; if (k > 3) a[3] <- n1[3] }
  for (m in c("OR", "RR", "RD")) {
    e <- escalc(measure = m, ai = a, n1i = n1, ci = c, n2i = n0, add = 1/2, to = "only0", drop00 = FALSE)
    add_case(paste0("bin", s, "-", m), "binary", m, "events_treatment,n_treatment,events_control,n_control", rowsjs(cbind(a, n1, c, n0)), as.numeric(e$yi), as.numeric(e$vi))
  }
}
# ---- continuous: SMD (Hedges g) and MD
for (s in 1:20) {
  k <- sample(2:12, 1); n1 <- sample(10:200, k, TRUE); n0 <- sample(10:200, k, TRUE)
  sd1 <- runif(k, 1, 8); sd0 <- sd1 * runif(k, 0.7, 1.4); d <- rnorm(1, 0.4, 0.4); tau <- runif(1, 0, 0.4)
  m0 <- rnorm(k, 10, 3); m1 <- m0 + (d + rnorm(k, 0, tau)) * (sd1 + sd0) / 2
  m1 <- round(m1, 2); m0 <- round(m0, 2); sd1 <- round(sd1, 2); sd0 <- round(sd0, 2)
  for (m in c("SMD", "MD")) {
    e <- escalc(measure = m, m1i = m1, sd1i = sd1, n1i = n1, m2i = m0, sd2i = sd0, n2i = n0)
    add_case(paste0("cont", s, "-", m), "continuous", m, "mean_treatment,sd_treatment,n_treatment,mean_control,sd_control,n_control", rowsjs(cbind(m1, sd1, n1, m0, sd0, n0)), as.numeric(e$yi), as.numeric(e$vi))
  }
}
# ---- correlation (Fisher z)
for (s in 1:20) {
  k <- sample(2:15, 1); n <- sample(15:300, k, TRUE); rho <- runif(1, -0.4, 0.7)
  r <- round(pmax(-0.95, pmin(0.95, tanh(atanh(rho) + rnorm(k, 0, 0.15 + 1 / sqrt(n - 3))))), 3)
  e <- escalc(measure = "ZCOR", ri = r, ni = n)
  add_case(paste0("cor", s), "correlation", "ZCOR", "r,n", rowsjs(cbind(r, n)), as.numeric(e$yi), as.numeric(e$vi))
}
# ---- single proportions (logit), some with 0 or all events
for (s in 1:20) {
  k <- sample(2:14, 1); n <- sample(10:500, k, TRUE); p <- runif(1, 0.02, 0.8)
  x <- rbinom(k, n, plogis(qlogis(p) + rnorm(k, 0, 0.5)))
  if (s %% 4 == 0) { x[1] <- 0; x[2] <- n[2] }
  e <- escalc(measure = "PLO", xi = x, ni = n, add = 1/2, to = "only0")
  add_case(paste0("prop", s), "proportion", "PLO", "events,total", rowsjs(cbind(x, n)), as.numeric(e$yi), as.numeric(e$vi))
}
# ---- effect + SE (identity scale, and ratio header: yi = log(est))
for (s in 1:15) {
  k <- sample(2:16, 1); se <- round(runif(k, 0.05, 0.5), 3); yi <- round(rnorm(1, 0.2, 0.3) + rnorm(k, 0, 0.1 + se), 3)
  add_case(paste0("eff", s), "effect-se", "effect", "yi,sei", rowsjs(cbind(yi, se)), yi, se^2)
  est <- round(exp(yi), 3); yl <- log(est)
  add_case(paste0("effOR", s), "effect-se", "OR", "OR,se", rowsjs(cbind(est, se)), yl, se^2)
}
# ---- effect + confidence limits
for (s in 1:15) {
  k <- sample(2:14, 1); se <- runif(k, 0.05, 0.4); est <- round(rnorm(k, 0.7, 0.3), 3)
  lo <- round(est - qnorm(0.975) * se, 3); hi <- round(est + qnorm(0.975) * se, 3)
  add_case(paste0("ci", s), "effect-ci", "effect", "effect,lower,upper", rowsjs(cbind(est, lo, hi)), est, ((hi - lo) / (2 * qnorm(0.975)))^2)
  hr <- round(exp(est), 3); lh <- round(exp(est - qnorm(0.975) * se), 3); uh <- round(exp(est + qnorm(0.975) * se), 3)
  sx <- (log(uh) - log(lh)) / (2 * qnorm(0.975))
  add_case(paste0("ciHR", s), "effect-ci", "HR", "HR,lower,upper", rowsjs(cbind(hr, lh, uh)), log(hr), sx^2)
}
cat("{\"_reference\":\"", R.version.string, ", metafor ", as.character(packageVersion("metafor")), "\",\n\"cases\":[\n", paste(cases, collapse = ",\n"), "\n]}\n", sep = "")
