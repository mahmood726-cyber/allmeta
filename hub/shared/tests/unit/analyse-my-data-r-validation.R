# R reference for the "Analyse my data" page (shared/analyse-my-data.js: toEffects + analyse).
# Package: metafor (rma, escalc, predict). Run: Rscript --vanilla analyse-my-data-r-validation.R <out.json>
# Data are the page's own five example inputs (analyse-my-data/examples.js) plus one zero-cell binary set
# used to exercise the continuity correction. Input CSV text is stored in the JSON so the node test can
# check it is identical to what the page was given.
suppressPackageStartupMessages({library(metafor); library(jsonlite)})
args <- commandArgs(trailingOnly = TRUE)
out <- if (length(args)) args[1] else "analyse-my-data-r-validation.json"

csv <- list(
 bcg = "study,events_treatment,n_treatment,events_control,n_control\nAronson 1948,4,123,11,139\nFerguson & Simes 1949,6,306,29,303\nRosenthal 1960,3,231,11,220\nHart & Sutherland 1977,62,13598,248,12867\nFrimodt-Moller 1973,33,5069,47,5808\nStein & Aronson 1953,180,1541,372,1451\nVandiviere 1973,8,2545,10,629\nMadras 1980,505,88391,499,88391\nCoetzee & Berjak 1968,29,7499,45,7277\nRosenthal 1961,17,1716,65,1665\nComstock 1974,186,50634,141,27338\nComstock & Webster 1969,5,2498,3,2341\nComstock 1976,27,16913,29,17854\n",
 zero = "study,e1,n1,e0,n0\nA,0,50,2,50\nB,0,40,1,45\nC,1,60,0,58\nD,0,30,3,30\nE,4,80,9,82\n",
 cont = "study,mean_treatment,sd_treatment,n_treatment,mean_control,sd_control,n_control\nTrial A,12.1,4.2,40,14.6,4.5,42\nTrial B,10.8,3.9,65,12.2,4.1,63\nTrial C,13.4,5.1,28,14.0,5.0,30\nTrial D,9.9,3.5,120,12.1,3.8,118\nTrial E,11.5,4.8,52,13.0,4.6,50\n",
 effse = "study,yi,sei\nS1,-0.42,0.20\nS2,-0.18,0.15\nS3,-0.65,0.31\nS4,-0.05,0.12\nS5,-0.30,0.22\nS6,-0.51,0.27\n",
 effci = "study,HR,lower,upper\nTrial 1,0.78,0.60,1.01\nTrial 2,0.85,0.70,1.03\nTrial 3,0.62,0.41,0.94\nTrial 4,0.91,0.74,1.12\nTrial 5,0.70,0.55,0.89\n",
 effci_lin = "study,effect,lower,upper\nA,0.5,0.1,0.9\nB,0.4,0.0,0.8\nC,0.3,-0.1,0.7\nD,0.6,0.2,1.0\n",
 corr = "study,r,n\nA,0.32,85\nB,0.41,120\nC,0.18,60\nD,0.27,210\nE,0.36,95\n")
rd <- function(k) read.csv(text = csv[[k]], stringsAsFactors = FALSE, check.names = FALSE)

summ <- function(yi, vi) {   # fit twice: Hartung-Knapp and Wald (z); REML, same convergence control as the page's R script
  ctl <- list(threshold = 1e-8, maxiter = 1000)
  k <- length(yi)
  fk <- rma(yi = yi, vi = vi, method = "REML", test = "knha", control = ctl)
  fz <- rma(yi = yi, vi = vi, method = "REML", test = "z",    control = ctl)
  pk <- predict(fk)                      # test = "knha" => t_{k-1} prediction interval
  # Wald fit: PI computed by hand with t_{k-1} (page uses t_{k-1} in both cases)
  tq <- qt(0.975, k - 1)
  list(k = k, yi = yi, vi = vi,
       knha = list(mu = as.numeric(fk$b), se = fk$se, lo = fk$ci.lb, hi = fk$ci.ub, tau2 = fk$tau2, I2 = fk$I2, QE = fk$QE,
                   pi_lo = pk$pi.lb, pi_hi = pk$pi.ub),
       wald = list(mu = as.numeric(fz$b), se = fz$se, lo = fz$ci.lb, hi = fz$ci.ub, tau2 = fz$tau2, I2 = fz$I2, QE = fz$QE,
                   pi_lo = as.numeric(fz$b) - tq * sqrt(fz$tau2 + fz$se^2), pi_hi = as.numeric(fz$b) + tq * sqrt(fz$tau2 + fz$se^2)))
}
res <- list()
# --- binary: OR / RR / RD, metafor defaults (add = 1/2, to = "only0", drop00 = FALSE) ---
for (ds in c("bcg", "zero")) {
  d <- rd(ds); names(d) <- c("study", "a", "n1", "c", "n0")
  for (m in c("OR", "RR", "RD")) {
    es <- escalc(measure = m, ai = a, n1i = n1, ci = c, n2i = n0, data = d, add = 1/2, to = "only0", drop00 = FALSE)
    res[[paste0("binary_", ds, "_", m)]] <- c(list(type = "binary", data = ds, measure = m), summ(as.numeric(es$yi), as.numeric(es$vi)))
  }
}
# --- continuous: SMD (Hedges g) and MD ---
d <- rd("cont"); names(d) <- c("study", "m1", "s1", "n1", "m0", "s0", "n0")
for (m in c("SMD", "MD")) {
  es <- escalc(measure = m, m1i = m1, sd1i = s1, n1i = n1, m2i = m0, sd2i = s0, n2i = n0, data = d)
  res[[paste0("continuous_", m)]] <- c(list(type = "continuous", data = "cont", measure = m), summ(as.numeric(es$yi), as.numeric(es$vi)))
}
# --- effect + SE (already on the analysis scale) ---
d <- rd("effse"); res[["effect_se"]] <- c(list(type = "effect-se", data = "effse", measure = "effect"), summ(d$yi, d$sei^2))
# --- effect + CI: ratio (HR, log scale; SE from CI width / (2*1.959964)) and linear ---
z <- qnorm(0.975)
d <- rd("effci"); res[["effect_ci_hr"]] <- c(list(type = "effect-ci", data = "effci", measure = "HR"),
   summ(log(d$HR), ((log(d$upper) - log(d$lower)) / (2 * z))^2))
d <- rd("effci_lin"); res[["effect_ci_linear"]] <- c(list(type = "effect-ci", data = "effci_lin", measure = "effect"),
   summ(d$effect, ((d$upper - d$lower) / (2 * z))^2))
# --- correlation: ZCOR (Fisher z, var 1/(n-3)) ---
d <- rd("corr"); es <- escalc(measure = "ZCOR", ri = r, ni = n, data = d)
res[["correlation_ZCOR"]] <- c(list(type = "correlation", data = "corr", measure = "ZCOR"), summ(as.numeric(es$yi), as.numeric(es$vi)))

meta <- list(R = R.version.string, metafor = as.character(packageVersion("metafor")), jsonlite = as.character(packageVersion("jsonlite")),
             settings = "rma(method='REML', control=list(threshold=1e-8,maxiter=1000)); test='knha' and test='z'; knha PI = predict() (t_{k-1}); wald PI by hand with qt(.975,k-1)")
write(toJSON(list(meta = meta, csv = csv, cases = res), auto_unbox = TRUE, digits = NA, pretty = TRUE), out)
cat("wrote", out, "with", length(res), "cases\n")
for (n in names(res)) with(res[[n]], cat(sprintf("%-22s k=%2d knha: mu=%.8f se=%.8f [%.6f, %.6f] tau2=%.8f I2=%.4f PI[%.5f, %.5f]\n", n, k, knha$mu, knha$se, knha$lo, knha$hi, knha$tau2, knha$I2, knha$pi_lo, knha$pi_hi)))
