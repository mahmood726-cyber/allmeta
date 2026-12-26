# Fractional polynomial dose-response meta-analysis, as fitted on the allmeta dose-response-ma page
library(dosresmeta)
d <- data.frame(id = c("1", "1", "1", "1", "1", "2", "2", "2", "2", "3", "3", "3", "3", "4", "4", "4", "4", "5", "5", "5", "5", "6", "6", "6", "6"),
  type = c("cc", "cc", "cc", "cc", "cc", "cc", "cc", "cc", "cc", "cc", "cc", "cc", "cc", "cc", "cc", "cc", "cc", "ci", "ci", "ci", "ci", "ci", "ci", "ci", "ci"),
  dose = c(0, 9.06, 27, 45, 64.8, 0, 16.05, 46.425, 77.16, 0, 1.176, 8.916, 18.72, 0, 0.955, 7.43, 15.6, 0, 6, 18, 28.8, 0, 6.25, 18.75, 30),
  cases = c(126, 61, 69, 22, 19, 77, 88, 24, 13, 83, 46, 17, 4, 83, 29, 32, 18, 159, 229, 38, 39, 302, 129, 19, 15),
  n = c(414, 261, 228, 44, 34, 258, 413, 202, 64, 208, 175, 58, 11, 208, 117, 81, 39, 480, 975, 207, 133, 1269, 436, 49, 41),
  logrr = c(0, -0.223144, -0.0001, 0.530628, 0.875469, 0, -0.430783, -1.07881, -0.616186, 0, -0.579818, -0.562119, 0.615186, 0, -0.287682, 0.512824, -0.314711, 0, -0.415516, -0.634878, -0.083382, 0, -0.223144, -0.01005, -0.261365),
  se = c(NA, 0.223338, 0.233752, 0.376514, 0.444005, NA, 0.221305, 0.297565, 0.387079, NA, 0.317147, 0.418614, 0.909101, NA, 0.333234, 0.338373, 0.471345, NA, 0.144215, 0.238349, 0.273885, NA, 0.156587, 0.351089, 0.416511), stringsAsFactors = FALSE)
d$id <- factor(d$id, levels = unique(d$id))
shift <- 0.1; scale <- 10   # always pass both: predict() recomputes the defaults from newdata
fp1 <- function(x, p) { z <- (x + shift) / scale; if (p == 0) log(z) else z^p }
fitfp <- function(p, method) {
  f <- if (length(p) == 1) logrr ~ fp1(dose, p) else logrr ~ fracpol(dose, p = p, shift = shift, scale = scale)
  environment(f) <- environment()
  dosresmeta(f, id = id, type = type, se = se, cases = cases, n = n, data = d, covariance = "gl", proc = "1stage", method = method)
}
pw <- c(-2, -1, -0.5, 0, 0.5, 1, 2, 3)
sets <- c(as.list(pw), split(as.matrix(fpgrid(pw)), seq(nrow(fpgrid(pw)))))
# rank by the one-stage maximum likelihood deviance (not REML: restricted likelihoods of different dose terms are not comparable)
fits <- lapply(sets, fitfp, method = "ml")
tab <- data.frame(powers = sapply(sets, paste, collapse = ", "), deviance = -2 * sapply(fits, function(f) as.numeric(logLik(f))), AIC = sapply(fits, AIC))
tab[order(tab$AIC), ]   # dosresmeta stops its one-stage search after 100 evaluations, often before the maximum (e.g. milk_mort powers -0.5, 3, ML: logLik -27.01 against 21.85 at the maximum; its log-likelihood is lower by 48.863560 and its deviance is higher by 97.727120); the page continues to the maximum, so the deviances and the AIC ranking can differ from this table, and the page value is the better one
best <- fitfp(c(-2, 1), "reml")
summary(best)
predict(best, data.frame(dose = c(0, 5.04, 8.17, 18, 29.4, 50.1)), xref_pos = 1, expo = TRUE)   # first dose is the reference
