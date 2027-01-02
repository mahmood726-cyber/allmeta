# dta-glmm: the same bivariate binomial GLMM as round2-reference.R (lme4::glmer, Laplace), but with the optimiser run to a much tighter
# stopping tolerance than lme4's default (xtol_rel 1e-7 / ftol_rel 1e-12 are lme4's, so the default stops 1e-6..1e-5 short of the optimum).
# Args: page json, case, out json.
suppressPackageStartupMessages({library(jsonlite); library(lme4)})
a <- commandArgs(TRUE)
r <- Filter(function(r) r$case == a[2], fromJSON(a[1], simplifyVector = FALSE)$results)[[1]]
b <- do.call(rbind, lapply(r$input$rows, as.numeric)); k <- nrow(b)
d <- data.frame(study = factor(rep(seq_len(k), each = 2)), sens = rep(c(1, 0), k), spec = rep(c(0, 1), k),
                yes = c(rbind(b[, 1], b[, 4])), n = c(rbind(b[, 1] + b[, 2], b[, 3] + b[, 4])))
ctl <- function(...) glmerControl(check.nobs.vs.nRE = "ignore", optimizer = "nloptwrap", optCtrl = list(...))
f0 <- glmer(cbind(yes, n - yes) ~ 0 + sens + spec + (0 + sens + spec | study), data = d, family = binomial(),
            control = ctl(algorithm = "NLOPT_LN_BOBYQA", xtol_rel = 1e-14, ftol_rel = 1e-15, xtol_abs = 1e-14, ftol_abs = 1e-15, maxeval = 200000))
f1 <- update(f0, start = list(theta = getME(f0, "theta"), fixef = fixef(f0)),
             control = ctl(algorithm = "NLOPT_LN_NELDERMEAD", xtol_rel = 1e-14, ftol_rel = 1e-15, xtol_abs = 1e-14, ftol_abs = 1e-15, maxeval = 200000))
best <- if (as.numeric(logLik(f1)) >= as.numeric(logLik(f0))) f1 else f0
write_json(list(mu = as.numeric(fixef(best))[1], mu2 = as.numeric(fixef(best))[2], logLik = as.numeric(logLik(best)),
                lme4 = as.character(packageVersion("lme4"))), a[3], auto_unbox = TRUE, digits = 17)
