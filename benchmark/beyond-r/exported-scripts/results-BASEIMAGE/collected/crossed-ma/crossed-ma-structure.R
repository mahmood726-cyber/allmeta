# Random effects with a covariance structure between levels, as run on the allmeta page
# 'Crossed and multilevel random effects' (crossed-ma), panel 'Covariance structure between levels'.
library(metafor)

dat <- data.frame(
  yi = c(0.47, -0.32, 0.2, -0.6, 0.4, -0.12, 0.26, -0.31, 0.56, -0.39),
  vi = c(0.0075, 0.0077, 0.0057, 0.0008, 0.0021, 0.0014, 0.0029, 0.0015, 0.0148, 0.0304),
  inner = c("PD", "AL", "PD", "AL", "PD", "AL", "PD", "AL", "PD", "AL"),
  outer = c("1", "1", "2", "2", "3", "3", "4", "4", "5", "5"),
  stringsAsFactors = FALSE)
dat$inner <- factor(dat$inner, levels = c("PD", "AL"))   # outcome
# outer is trial
V <- dat$vi
res <- rma.mv(yi, V, mods = ~ inner - 1, random = ~ inner | outer, struct = "UN",
  data = dat, method = "REML", test = "z", level = 95)
print(res)
anova(res, X = cbind(-1, diag(1)))   # are all means equal?
# confint(res)   # profile-likelihood intervals (slow for the larger structures)

# Page result: PD 0.3445555859331142 (SE 0.05460044640818713); AL -0.3253545737404314 (SE 0.08785491294496187)
# tau2: 0.009693120368046955, 0.03300233623032422; rho: 0.7752084331332355
# log-likelihood: 3.874119995574601
# The page iterates until the gradient of the log-likelihood vanishes; metafor's optimiser stops a little
# earlier, so expect agreement to about four to six digits, and a log-likelihood that is never above the page's.
# Where the page reports a correlation of exactly 1 or -1 (a boundary), metafor prints a value close to it.
