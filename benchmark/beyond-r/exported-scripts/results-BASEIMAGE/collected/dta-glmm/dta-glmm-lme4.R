# Bivariate binomial model for diagnostic test accuracy (Chu and Cole 2006), as run on the
# allmeta page 'Diagnostic accuracy: bivariate binomial model' (dta-glmm). Needs the R package lme4.
library(lme4)

dat <- data.frame(
  study = c("Study 1", "Study 2", "Study 3", "Study 4", "Study 5", "Study 6", "Study 7", "Study 8", "Study 9", "Study 10", "Study 11", "Study 12", "Study 13", "Study 14"),
  TP = c(47, 126, 19, 36, 130, 84, 68, 752, 59, 142, 137, 57, 34, 152),
  FN = c(9, 51, 10, 3, 19, 2, 0, 0, 5, 50, 24, 3, 1, 51),
  FP = c(101, 272, 12, 78, 211, 68, 112, 3226, 55, 571, 107, 103, 21, 88),
  TN = c(738, 1543, 192, 276, 959, 89, 423, 2977, 136, 2788, 358, 437, 56, 264),
  stringsAsFactors = FALSE)

# two rows per study: diseased (sensitivity) and non-diseased (specificity)
long <- data.frame(study = rep(dat$study, each = 2), sens = rep(c(1, 0), nrow(dat)), spec = rep(c(0, 1), nrow(dat)),
  true = c(rbind(dat$TP, dat$TN)), n = c(rbind(dat$TP + dat$FN, dat$FP + dat$TN)))
long <- long[long$n > 0, ]
fit <- glmer(cbind(true, n - true) ~ 0 + sens + spec + (0 + sens + spec | study), data = long, family = binomial)
summary(fit)
plogis(fixef(fit))                       # summary sensitivity and specificity
plogis(confint(fit, parm = "beta_", method = "Wald", level = 0.95))
VarCorr(fit)

# Page result (logit scale): sensitivity 2.511161222875289 (SE 0.46178178887414895), specificity 1.2761975816172653 (SE 0.16886745075955886)
# Between-study variances 2.6011473954030344 and 0.3811932231432704, correlation -0.8178518555453578; log-likelihood -122.79198218181541
# glmer stops a little before the optimum that the page reaches; expect agreement to about 1e-4 on the
# logit estimates and 1e-3 on the variances (more when the covariance matrix is on its boundary).
