# Run from the repository root with Rscript proportion-ma/validate/glmm-plsbc-reference.R.
# Synthetic inputs only. Independently profile lme4's offset model and solve the
# draft's T/(1+2C) = qchisq(.95, 1) equation with R's uniroot.
suppressPackageStartupMessages(library(lme4))
inputs <- list(
  draft = list(x = c(1,9,3,14,2), n = c(30,40,25,35,22)),
  zero = list(x = c(0,3,10,25), n = c(20,40,50,60)),
  default = list(x = c(12,8,20,5,15,3,25), n = c(150,90,220,60,180,40,300)),
  large = list(x = c(72893,72893), n = c(118417,118417))
)
ctrl <- glmerControl(optimizer = 'bobyqa', tolPwrss = 1e-8,
  optCtrl = list(maxfun = 100000, rhoend = 1e-10),
  check.response.not.const = 'ignore',
  check.conv.singular = .makeCC('ignore', tol = 1e-4))
results <- list()
for (name in names(inputs)) for (q in c(7L, 1L)) {
  d <- as.data.frame(inputs[[name]])
  d$id <- factor(seq_len(nrow(d)))
  if (name == 'large') {
    # Identical studies have the exact MLE tau=0 and mu=logit(x/n).
    # glmer's joint PIRLS fit fails for this boundary case, so use that MLE;
    # use independent R integration (AGQ check) / Laplace profiles below.
    mu <- qlogis(d$x[1]/d$n[1])
    dhat <- -2*sum(dbinom(d$x, d$n, plogis(mu), log=TRUE))
  } else {
    full <- glmer(cbind(x, n-x) ~ 1 + (1|id), d, binomial, nAGQ = q, control = ctrl)
    mu <- unname(fixef(full)[1])
    dhat <- -2 * as.numeric(logLik(full))
  }
  s2 <- 1/(d$x+.5) + 1/(d$n-d$x+.5)
  statistic <- function(b0, bartlett) {
    if (name == 'large') {
      objective <- function(tau) {
        one <- function(x, n) {
          dev <- function(u) -2*dbinom(x, n, plogis(b0+tau*u), log=TRUE) + u^2
          if (tau == 0) return(dev(0))
          mode <- uniroot(function(u) u-tau*(x-n*plogis(b0+tau*u)),
            c(tau*(x-n), tau*x), tol=1e-12)$root
          p <- plogis(b0+tau*mode)
          curvature <- 1+tau^2*n*p*(1-p)
          base <- dev(mode)
          if (q == 1) return(base+log(curvature))
          integral <- integrate(function(z) exp(-.5*(dev(mode+z/sqrt(curvature))-base))/sqrt(2*pi),
            -12, 12, rel.tol=1e-9)$value
          base+log(curvature)-2*log(integral)
        }
        sum(mapply(one, d$x, d$n))
      }
      profile <- optimize(objective, c(0,1), tol=1e-10)
      tau2 <- profile$minimum^2
      profdev <- profile$objective
      if (objective(0) < profdev) { tau2 <- 0; profdev <- objective(0) }
    } else {
      d$fixed <- rep(b0, nrow(d))
      f <- glmer(cbind(x, n-x) ~ 0 + offset(fixed) + (1|id), d,
        binomial, nAGQ = q, control = ctrl)
      tau2 <- as.numeric(VarCorr(f)$id)
      profdev <- -2*as.numeric(logLik(f))
    }
    w <- 1/(s2 + tau2)
    C <- if (bartlett) sum(w^3)/(sum(w)*sum(w^2)) else 0
    (profdev - dhat)/(1+2*C)
  }
  limits <- function(bartlett) {
    eq <- function(b) statistic(b, bartlett) - qchisq(.95, 1)
    side <- function(dir) {
      step <- .1
      while (eq(mu+dir*step) < 0) step <- step*1.6
      uniroot(eq, sort(c(mu, mu+dir*step)), tol = 1e-9)$root
    }
    c(side(-1), side(1))
  }
  bc <- limits(TRUE)
  pl <- limits(FALSE)
  key <- paste(name, q, sep = '-')
  results[[key]] <- list(name = name, nAGQ = q, rows = d[c('x','n')],
    mu = mu, ciLo = bc[1], ciHi = bc[2], estimate = plogis(mu),
    estimateLo = plogis(bc[1]), estimateHi = plogis(bc[2]), plLo = pl[1], plHi = pl[2])
  cat(key, sprintf('logit %.8f [%.8f; %.8f]; proportion %.8f [%.8f; %.8f]\n',
    mu, bc[1], bc[2], plogis(mu), plogis(bc[1]), plogis(bc[2])))
}
jsonlite::write_json(list(provenance = list(R = R.version.string,
  lme4 = as.character(packageVersion('lme4')), data = 'Synthetic examples only'),
  cases = unname(results)), 'proportion-ma/validate/glmm-plsbc-reference.json',
  auto_unbox = TRUE, dataframe = 'rows', digits = 16, pretty = TRUE)
