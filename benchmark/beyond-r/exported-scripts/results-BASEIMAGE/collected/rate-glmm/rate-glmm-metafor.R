# Poisson-normal mixed model for incidence rates, as run on the allmeta page 'Incidence rates' (rate-glmm).
# Needs R packages metafor and lme4 (and meta for the last lines).
library(metafor)

dat <- data.frame(
  study = c("AFASAK", "SPAF", "BAATAF", "CAFA", "SPINAF", "EAFT"),
  x1 = c(9, 8, 3, 6, 7, 20),
  t1 = c(413, 263, 487, 237, 489, 507),
  x2 = c(19, 19, 13, 9, 23, 50),
  t2 = c(398, 245, 435, 241, 483, 405),
  stringsAsFactors = FALSE)

res <- rma.glmm(measure = "IRR", x1i = x1, t1i = t1, x2i = x2, t2i = t2, data = dat, slab = study,
  model = "UM.FS", nAGQ = 7, level = 95, test = "z")
print(res)
predict(res, transf = exp)

# Page result (log scale): estimate -1.032695397488589, SE 0.1625866016753707, tau2 1.134640660609249e-25
# The page iterates to a gradient below 1e-9; lme4 stops earlier, so expect agreement to about
# 1e-5 with quadrature and 1e-3 with nAGQ = 1. The page's log-likelihood (-27.52091969316033) is the
# marginal one with constants; metafor's fit statistics use lme4's conditional deviance.

# The same model through meta:
library(meta)
m <- metainc(x1, t1, x2, t2, data = dat, studlab = study, method = "GLMM", model.glmm = "UM.FS", level.ma = 0.95)
print(m)
