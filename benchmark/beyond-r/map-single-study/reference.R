# Independent base-R reference (integrate/uniroot, no shared code) for shared/map-single-study.js.
# f(theta) = int N(theta; y1, s1^2 + 2 tau^2) p(tau) dtau  (arXiv 2505.15502). Prints CASE name q025 q975 pbelow0 ess
cases <- list(
  alport = list(y1 = -0.635, s1 = 0.451, pr = "hn", sc = 0.5, sigma = 0.451 * sqrt(70)),
  topcat = list(y1 = -0.117, s1 = 0.077, pr = "hn", sc = 0.25, sigma = 4.5),
  exp04  = list(y1 = 0.2, s1 = 0.3, pr = "exp", sc = 0.4, sigma = 2),
  hc03   = list(y1 = 0, s1 = 0.5, pr = "hc", sc = 0.3, sigma = 2))
ptau <- function(pr, sc) switch(pr, hn = function(t) 2 * dnorm(t, 0, sc), exp = function(t) dexp(t, 1 / sc), hc = function(t) 2 * dcauchy(t, 0, sc))
for (nm in names(cases)) { cs <- cases[[nm]]; pt <- ptau(cs$pr, cs$sc)
  F <- function(x) integrate(function(t) pnorm((x - cs$y1) / sqrt(cs$s1^2 + 2 * t^2)) * pt(t), 0, Inf, rel.tol = 1e-9, subdivisions = 2000, stop.on.error = FALSE)$value
  q <- function(p) uniroot(function(x) F(x) - p, c(cs$y1 - 1e8, cs$y1 + 1e8), tol = 1e-12)$root
  f  <- function(x) integrate(function(t) dnorm(x, cs$y1, sqrt(cs$s1^2 + 2 * t^2)) * pt(t), 0, Inf, rel.tol = 1e-9, subdivisions = 2000, stop.on.error = FALSE)$value
  fp <- function(x) integrate(function(t) { v <- cs$s1^2 + 2 * t^2; -(x - cs$y1) / v * dnorm(x, cs$y1, sqrt(v)) * pt(t) }, 0, Inf, rel.tol = 1e-9, subdivisions = 2000, stop.on.error = FALSE)$value
  half <- q(0.9999) - cs$y1
  g <- function(x) sapply(x, function(z) { ff <- f(z); if (ff < 1e-300) 0 else fp(z)^2 / ff })
  ess <- cs$sigma^2 * 2 * integrate(g, cs$y1, cs$y1 + half, rel.tol = 1e-7, subdivisions = 500)$value
  cat(sprintf("CASE %s %.10g %.10g %.10g %.8g\n", nm, q(0.025), q(0.975), F(0), ess)) }
