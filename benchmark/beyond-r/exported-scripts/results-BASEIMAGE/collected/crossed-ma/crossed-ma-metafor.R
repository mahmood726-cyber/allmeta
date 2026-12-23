# Meta-analysis with several random-intercept terms, as run on the allmeta page
# 'Crossed and multilevel random effects' (crossed-ma). Needs the R package metafor.
library(metafor)

dat <- data.frame(
  yi = c(-0.18, -0.22, 0.23, -0.3, 0.13, -0.26, 0.19, 0.32, 0.45, 0.38, 0.29, 0.16, 0.65, 0.36, 0.6, 0.08, 0.04, 0.19, -0.06, -0.18, 0, 0, -0.28, -0.04, -0.3, 0.07, 0, 0.05, -0.08, -0.09, 0.3, 0.98, 1.19, -0.07, -0.05, -0.01, 0.02, -0.03, 0, 0.01, -0.1, 0.5, 0.66, 0.2, 0, 0.05, 0.07, -0.52, 0.7, -0.03, 0.27, -0.34, 0.12, 0.61, 0.04, -0.05),
  vi = c(0.118, 0.118, 0.144, 0.144, 0.014, 0.014, 0.015, 0.024, 0.023, 0.043, 0.012, 0.02, 0.004, 0.004, 0.007, 0.019, 0.007, 0.005, 0.004, 0.02, 0.018, 0.019, 0.022, 0.02, 0.021, 0.006, 0.007, 0.007, 0.007, 0.007, 0.015, 0.011, 0.01, 0.001, 0.001, 0.001, 0.001, 0.001, 0.001, 0.001, 0.001, 0.01, 0.011, 0.01, 0.009, 0.013, 0.013, 0.031, 0.031, 0.03, 0.03, 0.03, 0.087, 0.082, 0.067, 0.067),
  district = c("11", "11", "11", "11", "12", "12", "12", "12", "18", "18", "18", "27", "27", "27", "27", "56", "56", "56", "56", "58", "58", "58", "58", "58", "58", "58", "58", "58", "58", "58", "71", "71", "71", "86", "86", "86", "86", "86", "86", "86", "86", "91", "91", "91", "91", "91", "91", "108", "108", "108", "108", "108", "644", "644", "644", "644"),
  school = c("1", "2", "3", "4", "1", "2", "3", "4", "1", "2", "3", "1", "2", "3", "4", "1", "2", "3", "4", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "1", "2", "3", "1", "2", "3", "4", "5", "6", "7", "8", "1", "2", "3", "4", "5", "6", "1", "2", "3", "4", "5", "1", "2", "3", "4"),
  stringsAsFactors = FALSE, check.names = FALSE)

res <- rma.mv(yi, vi,
  random = list(~ 1 | district/school),
  data = dat, method = "REML", test = "z", level = 95)
print(res)
predict(res)
confint(res)   # profile-likelihood intervals of the variance components

# Page result: intercept 0.18471316349663913 (SE 0.0845559178237622)
# Variance components: district 0.06506194246151836; district/school 0.03273651760467023
# The page iterates until the gradient vanishes; metafor's optimiser stops a little earlier, so expect
# agreement to about 1e-6, and to about 1e-4 for the profile intervals (uniroot tolerance).

# Share of variance by grouping (multilevel I2):
W <- diag(1 / dat$vi); X <- model.matrix(res)
P <- W - W %*% X %*% solve(t(X) %*% W %*% X) %*% t(X) %*% W
100 * res$sigma2 / (sum(res$sigma2) + (res$k - res$p) / sum(diag(P)))
