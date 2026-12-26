# metamisc analysis of the validation studies entered on the allmeta page
# 'Prediction model performance' (prediction-model-ma). Needs R packages metamisc and metafor.
library(metamisc)

dat <- data.frame(
  study = c("Nashef", "Biancari", "Di Dedda", "Chalmers", "Grant", "Carneo", "Kunt", "Kirmani", "Howell", "Wang", "Borde", "Qadir", "Spiliopoulos", "Wendt", "Laurent", "Wang.1", "Nishida", "Barilli", "Barilli.1", "Paparella", "Carosella", "Borracci", "Osnabrugge"),
  cstat = c(0.8095, 0.867, 0.81, 0.79, 0.808, 0.85, 0.72, 0.818, 0.67, 0.72, 0.72, 0.84, 0.77, 0.72, 0.77, 0.642, 0.7697, 0.8, 0.82, 0.83, 0.76, 0.856, 0.77),
  cstat_se = c(NA, NA, NA, 0.01, 0.008, 0.01, 0.051, 0.007, NA, 0.015, NA, NA, 0.067, 0.034, 0.061, 0.071, NA, 0.015, 0.02, 0.012, 0.056, 0.033, 0.01),
  cstat_lower = c(0.782, 0.798, 0.74, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA),
  cstat_upper = c(0.836, 0.936, 0.88, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA, NA),
  n = c(5553, 1027, 1090, 5576, 23740, 3798, 428, 15497, 933, 11170, 498, 2004, 216, 1066, 314, 818, 461, 12201, 1670, 6191, 250, 503, 50588),
  events = c(232, 28, 41, 191, 746, 215, 34, 547, 90, 226, 8, 76, 14, 45, 18, 13, 33, 210, 125, 300, 9, 21, 1071),
  stringsAsFactors = FALSE)

fit <- valmeta(measure = "cstat", cstat = cstat, cstat.se = cstat_se, cstat.cilb = cstat_lower, cstat.ciub = cstat_upper, N = n, O = events,
  data = dat, slab = study, method = "REML", test = "knha",
  pars = list(model.cstat = "normal/logit", level = 0.95, method.restore.c.se = 4),
  control = list(threshold = 1e-12, tol = 1e-13, maxiter = 10000))   # tight stopping rule for metafor
print(fit)
print(fit$data)   # study values and where they come from
plot(fit)

# Page result: summary 0.788860273537254, 95% CI 0.7648783832497318 to 0.811000488699302, prediction interval 0.6792565349940966 to 0.8682737264913678
#   on the analysis scale: estimate 1.318069087019151, SE 0.0667616270646879, tau2 0.07006591686482097, k 23
