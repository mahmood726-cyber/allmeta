# Added AFTER the comparison, to see which side is off where page and rma.glmm differ or rma.glmm has no fit.   Rscript diagnose.R
# 1. li2007 UM.FS without study 4, 21 (and with all): the same lme4 model with tight optimizer tolerances, and its deviance at both answers.
#    Then that likelihood written out in base R, at the rma.glmm answer and at its own maximum.
# 2. hine1989 CM.EL, all 7 fits: base R only, hypergeometric-normal likelihood by numerical integration, maximised over (theta, tau).
here <- dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)))
d <- read.csv(file.path(here, "results", "data.csv")); names(d) <- c("set", "i", "ai", "n1i", "ci", "n2i")
suppressPackageStartupMessages({ library(metafor); library(lme4) })

cat("li2007 UM.FS (default = rma.glmm as in r-fits.csv; tight = same call, bobyqa with rhoend 1e-10)\n")
L <- d[d$set == "li2007", ]
for (i in c(0, 4, 21)) {
  x <- if (i) L[-i, ] else L
  f <- function(...) suppressWarnings(rma.glmm(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = x, model = "UM.FS", ...))
  a <- f(); b <- f(control = list(glmerCtrl = list(optimizer = "bobyqa", optCtrl = list(rhobeg = 1e-2, rhoend = 1e-10, maxfun = 1e6))))
  cat(sprintf("without %2d  default %.6f (%.6f) tau2 %.6f logLik %.7f | tight %.6f (%.6f) tau2 %.6f logLik %.7f\n", i, a$beta, a$se, a$tau2, logLik(a), b$beta, b$se, b$tau2, logLik(b)))
}

cat("hine1989 CM.EL (base R integration)\n")
H <- d[d$set == "hine1989", ]
nll <- function(p, x) {                       # p = theta, tau
  -sum(vapply(seq_len(nrow(x)), function(j) {
    t <- x$ai[j] + x$ci[j]; v <- max(0, t - x$n2i[j]):min(t, x$n1i[j]); lb <- lchoose(x$n1i[j], v) + lchoose(x$n2i[j], t - v); at <- match(x$ai[j], v)
    pr <- function(th) vapply(th, function(u) { l <- lb + v * u; exp(l[at] - max(l)) / sum(exp(l - max(l))) }, 0)
    if (p[2] < 1e-6) return(log(pr(p[1])))
    log(integrate(function(z) dnorm(z) * pr(p[1] + p[2] * z), -9, 9, rel.tol = 1e-10, subdivisions = 500)$value)
  }, 0))
}
for (i in 0:6) {
  x <- if (i) H[-i, ] else H
  best <- NULL
  for (t0 in c(0, 0.2, 0.6)) { o <- optim(c(0.5, t0), nll, x = x, method = "L-BFGS-B", lower = c(-5, 0), upper = c(5, 5), control = list(factr = 10)); if (is.null(best) || o$value < best$value) best <- o }
  h <- 1e-3; g <- function(b) nll(c(b, best$par[2]), x); th <- best$par[1]
  se <- 1 / sqrt((g(th + h) - 2 * g(th) + g(th - h)) / h^2)
  cat(sprintf("without %d  theta %.6f se %.6f tau2 %.2e\n", i, th, se, best$par[2]^2))
}

cat("li2007 UM.FS, the same 7-point adaptive likelihood written out in base R (study effects maximised out), per answer\n")
gh <- lme4::GHrule(7); z <- gh[, "z"]; w <- gh[, "w"]
agq <- function(a, th, tau, s) {              # one study: log integral over u ~ N(0, 1)
  e1 <- function(u) a + th + tau * u / 2; e2 <- function(u) a - tau * u / 2
  l <- function(u) dbinom(s$ai, s$n1i, plogis(e1(u)), log = TRUE) + dbinom(s$ci, s$n2i, plogis(e2(u)), log = TRUE) - u^2 / 2
  u <- 0; for (it in 1:50) { p <- plogis(e1(u)); q <- plogis(e2(u))
    g <- tau / 2 * (s$ai - s$n1i * p) - tau / 2 * (s$ci - s$n2i * q) - u; h <- 1 + tau^2 / 4 * (s$n1i * p * (1 - p) + s$n2i * q * (1 - q)); u <- u + g / h; if (abs(g / h) < 1e-13) break }
  sd <- 1 / sqrt(h); m <- l(u); m + log(sd) + log(sum(w * exp(l(u + sd * z) - m + z^2 / 2)))
}
prof <- function(p, x) sum(vapply(seq_len(nrow(x)), function(j) { s <- x[j, ]; a0 <- qlogis((s$ci + s$ai + .5) / (s$n1i + s$n2i + 1))
  optimize(agq, a0 + c(-3, 3), th = p[1], tau = p[2], s = s, maximum = TRUE, tol = 1e-9)$objective }, 0))
R <- read.csv(file.path(here, "results", "r-fits.csv"), comment.char = "#")
for (i in c(0, 4, 21)) {
  x <- if (i) L[-i, ] else L; r <- R[R$set == "li2007" & R$model == "UM.FS" & R$without == i, ]
  o <- optim(c(-0.6, 0.45), function(p) -prof(p, x), method = "BFGS", control = list(reltol = 1e-15))
  cat(sprintf("without %2d  at the rma.glmm answer %.8f | own maximum %.8f at %.6f tau2 %.6f\n", i, prof(c(r$b, sqrt(r$tau2)), x), -o$value, o$par[1], o$par[2]^2))
}
