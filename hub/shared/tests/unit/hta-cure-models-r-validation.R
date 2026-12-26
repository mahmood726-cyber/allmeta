# Independent R reference for HTA cureModels.js: maximum likelihood for mixture and non-mixture cure models
# (the models of flexsurvcure::flexsurvcure(mixture = TRUE / FALSE), which is not available in webR),
# by optim from several starts on an unconstrained scale, then Newton steps on numDeriv derivatives.
suppressWarnings(library(numDeriv))
num <- function(x) ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null")
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
dists <- list(
  weibull = list(S = function(t, p) pweibull(t, p[1], p[2], lower.tail = FALSE), f = function(t, p) dweibull(t, p[1], p[2]),
                 to = function(u) c(exp(u[1]), exp(u[2])), start = function(te) list(c(0, log(mean(te))), c(0.5, log(median(te))), c(-0.3, log(2 * mean(te))))),
  lognormal = list(S = function(t, p) plnorm(t, p[1], p[2], lower.tail = FALSE), f = function(t, p) dlnorm(t, p[1], p[2]),
                 to = function(u) c(u[1], exp(u[2])), start = function(te) list(c(mean(log(te)), log(sd(log(te)))), c(mean(log(te)) + 0.5, 0), c(mean(log(te)) - 0.3, -0.5))),
  loglogistic = list(S = function(t, p) 1 / (1 + (t / p[1])^p[2]), f = function(t, p) (p[2] / p[1]) * (t / p[1])^(p[2] - 1) / (1 + (t / p[1])^p[2])^2,
                 to = function(u) c(exp(u[1]), exp(u[2])), start = function(te) list(c(log(median(te)), log(2)), c(log(mean(te)), 0), c(log(2 * median(te)), log(3)))),
  gamma = list(S = function(t, p) pgamma(t, shape = p[1], scale = p[2], lower.tail = FALSE), f = function(t, p) dgamma(t, shape = p[1], scale = p[2]),
                 to = function(u) c(exp(u[1]), exp(u[2])), start = function(te) list(c(log((mean(te) / sd(te))^2), log(sd(te)^2 / mean(te))), c(0, log(mean(te))), c(log(2), log(mean(te) / 2))))
)
negll <- function(u, time, ev, d, mixture) {
  p <- d$to(u[2:3]); S <- d$S(time, p); f <- d$f(time, p)
  if (mixture) { pi <- plogis(u[1]); l <- ifelse(ev == 1, log(1 - pi) + log(f), log(pi + (1 - pi) * S)) }
  else { th <- exp(u[1]); l <- ifelse(ev == 1, log(th) + log(f) - th * (1 - S), -th * (1 - S)) }
  v <- -sum(l); if (!is.finite(v)) 1e15 else v
}
fit1 <- function(time, ev, d, mixture) {
  te <- time[ev == 1]; best <- NULL
  crude <- min(0.95, max(0.05, 1 - mean(ev)))
  for (s in d$start(te)) for (c0 in c(crude, crude / 3, 0.02)) {
    u0 <- c(if (mixture) qlogis(c0) else log(-log(c0)), s)
    o <- try(optim(u0, negll, time = time, ev = ev, d = d, mixture = mixture, method = "BFGS", control = list(reltol = 1e-15, maxit = 2000)), silent = TRUE)
    if (inherits(o, "try-error")) next
    o <- optim(o$par, negll, time = time, ev = ev, d = d, mixture = mixture, method = "Nelder-Mead", control = list(reltol = 1e-15, maxit = 4000))
    if (is.null(best) || o$value < best$value - 1e-10) best <- o
  }
  u <- best$par; gn <- NA
  for (k in 1:8) {
    g <- grad(negll, u, time = time, ev = ev, d = d, mixture = mixture); H <- hessian(negll, u, time = time, ev = ev, d = d, mixture = mixture)
    gn <- max(abs(g)); st <- try(solve(H, g), silent = TRUE)
    if (inherits(st, "try-error") || any(!is.finite(st)) || max(abs(st)) > 1) break
    un <- u - st; if (negll(un, time, ev, d, mixture) > negll(u, time, ev, d, mixture) + 1e-9) break
    u <- un; if (max(abs(st)) < 1e-10) break
  }
  p <- d$to(u[2:3]); cure <- if (mixture) plogis(u[1]) else exp(-exp(u[1]))
  list(cure = cure, theta = if (mixture) NA else exp(u[1]), p = p, ll = -negll(u, time, ev, d, mixture), gn = max(abs(grad(negll, u, time = time, ev = ev, d = d, mixture = mixture))),
       interior = cure > 1e-3 && cure < 0.998)
}
set.seed(20261215)
gen <- function(n, dist, cure, scale, cens) {
  cured <- runif(n) < cure
  t0 <- switch(dist, weibull = rweibull(n, 1.4, scale), lognormal = rlnorm(n, log(scale), 0.7), loglogistic = scale * (1 / runif(n) - 1)^(1 / 2.5), gamma = rgamma(n, 2, scale = scale / 2))
  t0[cured] <- Inf
  cc <- pmin(runif(n, cens[1], cens[2]) * scale, cens[2] * scale)
  time <- pmin(t0, cc); list(time = signif(time, 6), ev = as.integer(t0 <= cc))
}
specs <- list()
for (dn in names(dists)) for (cu in c(0.15, 0.35, 0.55)) for (n in c(80, 250)) specs[[length(specs) + 1]] <- list(n = n, dist = dn, cure = cu, scale = c(1, 12, 40)[1 + length(specs) %% 3], cens = c(4, 9))
specs[[length(specs) + 1]] <- list(n = 150, dist = "weibull", cure = 0, scale = 10, cens = c(0.5, 2))      # no plateau
specs[[length(specs) + 1]] <- list(n = 150, dist = "lognormal", cure = 0, scale = 10, cens = c(1, 3))     # no plateau
specs[[length(specs) + 1]] <- list(n = 40, dist = "weibull", cure = 0.4, scale = 5, cens = c(3, 6))        # small
specs[[length(specs) + 1]] <- list(n = 400, dist = "loglogistic", cure = 0.7, scale = 24, cens = c(5, 10)) # large cure
out <- character(0)
for (i in seq_along(specs)) {
  s <- specs[[i]]; dd <- gen(s$n, s$dist, s$cure, s$scale, s$cens)
  tg <- signif(quantile(dd$time, c(0.1, 0.3, 0.5, 0.7, 0.9, 1)) * c(1, 1, 1, 1, 1, 2), 5)
  fits <- character(0)
  for (dn in names(dists)) for (mx in c(TRUE, FALSE)) {
    f <- fit1(dd$time, dd$ev, dists[[dn]], mx); d <- dists[[dn]]
    Sg <- if (mx) f$cure + (1 - f$cure) * d$S(tg, f$p) else exp(-f$theta * (1 - d$S(tg, f$p)))
    fits <- c(fits, sprintf('{"dist":"%s","mixture":%s,"cure":%s,"theta":%s,"p":%s,"ll":%s,"grad":%s,"interior":%s,"S":%s}', dn, tolower(mx), num(f$cure), num(f$theta), arr(f$p), num(f$ll), num(f$gn), tolower(f$interior), arr(Sg)))
  }
  out <- c(out, sprintf('{"id":"C%d","n":%d,"truth":"%s","trueCure":%s,"time":%s,"event":%s,"tgrid":%s,"fits":[%s]}', i, s$n, s$dist, num(s$cure), arr(dd$time), arr(dd$ev), arr(tg), paste(fits, collapse = ",")))
}
writeLines(paste0('{"source":"base R 4.5.1 (webR): optim BFGS + Nelder-Mead from 9 starts, Newton on numDeriv derivatives","cases":[', paste(out, collapse = ",\n"), "]}"), "hta-cure-models-r-validation.json")
cat("done", length(out), "\n")
