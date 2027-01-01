## R side of benchmark/beyond-r/glmm-plsbc. This file itself has not been run; r-interval-check.R, which solves the same limits, was (R 4.6.0).
## 2. PLSBC (Hanada and Sugimoto): the deviance profile for a fixed pooled logit b0, with lme4 as rma.glmm uses it.
library(lme4)
rows <- data.frame(x = c(1, 9, 3, 14, 2), n = c(30, 40, 25, 35, 22)); rows$id <- factor(seq_len(nrow(rows)))
dev_at <- function(b0) {                                    # tau profiled out; the pooled logit is fixed at b0 by an offset
  f <- glmer(cbind(x, n - x) ~ 0 + offset(rep(b0, nrow(rows))) + (1 | id), data = rows, family = binomial, nAGQ = 7)
  -2 * as.numeric(logLik(f))
}
full <- glmer(cbind(x, n - x) ~ 1 + (1 | id), data = rows, family = binomial, nAGQ = 7)
T_stat <- function(b0) dev_at(b0) + 2 * as.numeric(logLik(full))
s2 <- 1 / (rows$x + 0.5) + 1 / (rows$n - rows$x + 0.5)
C <- function(tau2) sum((s2 + tau2)^-3) / (sum((s2 + tau2)^-1) * sum((s2 + tau2)^-2))
## Interval = {b0 : T(b0) / (1 + 2 C(tau~(b0)^2)) <= qchisq(0.95, 1)}; tau~(b0) from VarCorr of the offset fit. Compare with
## node -e "console.log(require('./shared/glmm-plsbc.js').plsbc([{x:1,n:30},{x:9,n:40},{x:3,n:25},{x:14,n:35},{x:2,n:22}]))"
## Note lme4 reports its optimum to ~1e-4; the page's profile is minimised to 1e-7 in tau, so expect agreement of the limits to ~1e-3, not 1e-8.
