# Independent base-R check of the paper's selection function w_D (and of w_B, w_C at other beta/gamma), Saracini & Held,
# Stat Med 2025;44:e70238. Quadrature by integrate() on the y scale and nested optimize()/uniroot(): shares no code or
# algorithm with shared/orb-selection.js. Base R only. Writes sensitivity-reference.json.
# DIR <- "validation/b12-orb-missing"; source(file.path(DIR, "gen_sensitivity.R"))
if (!exists("DIR")) DIR <- "validation/b12-orb-missing"
al <- .05
wf <- function(type, beta, gamma, omega = .5) switch(type,
  B = function(p) ifelse(p <= al, 1, (p / al)^-beta),
  C = function(p) ifelse(p <= al, 1 - (p / al)^gamma, 0),
  D = function(p) ifelse(p <= al, 1 - (1 - omega) * (p / al)^gamma, omega * (p / al)^-beta))
logun <- function(mu, t2, s, f) sum(log(vapply(s, function(si) {
  sd <- sqrt(si^2 + t2); g <- function(y) dnorm(y, mu, sd) * (1 - f(pnorm(-y / si)))
  lo <- mu - 10 * sd; hi <- mu + 10 * sd; br <- sort(unique(c(lo, min(max(qnorm(1 - al) * si, lo), hi), mu, hi)))
  sum(mapply(function(a, b) integrate(g, a, b, rel.tol = 1e-9, subdivisions = 500, stop.on.error = FALSE)$value, br[-length(br)], br[-1]))
}, 0)))
fit <- function(y, s, su, f) {
  ll <- function(mu, t2) sum(dnorm(y, mu, sqrt(s^2 + t2), log = TRUE)) + if (length(su)) logun(mu, t2, su, f) else 0
  top <- 2 * (diff(range(y)) + max(s))
  prof <- function(mu) { o <- optimize(function(t) ll(mu, t^2), c(0, top), maximum = TRUE, tol = 1e-6)
    z <- ll(mu, 0); if (z >= o$objective) c(z, 0) else c(o$objective, o$maximum) }
  o <- optimize(function(m) prof(m)[1], c(min(y) - 3 * max(s), max(y) + max(s)), maximum = TRUE, tol = 1e-6)
  h <- function(m) prof(m)[1] - o$objective + qchisq(.95, 1) / 2
  st <- max(s); l <- o$maximum - st; while (h(l) > 0) l <- l - st; u <- o$maximum + st; while (h(u) > 0) u <- u + st
  list(mu = o$maximum, lo = uniroot(h, c(l, o$maximum), tol = 1e-6)$root, hi = uniroot(h, c(o$maximum, u), tol = 1e-6)$root, ll = o$objective)
}
set <- list(list("D", 1.5, 7), list("D", 7, 1.5), list("D", 1, .5), list("D", 0, 2), list("D", 3, 0), list("B", .5, 0), list("C", 0, .5))
# Copied from reference.json (topiramate seizure freedom and three of its simulated sets)
ref <- list(
  topiramate = list(y = c(0.78623760363, 0.98956293298, 1.8893979388, 1.6511106088),
    s = c(0.83868202191, 0.7637293248, 1.0584140139, 1.5220481208),
    n = c(86, 263, 177, 47), un = c(56, 181, 190, 209, 46, 103)),
  sim2 = list(y = c(0.584813, 0.384833, -0.063889, 0.155005, 0.113806, -0.016072),
    s = c(0.256074, 0.19803, 0.181071, 0.102869, 0.128831, 0.201008),
    n = c(61, 102, 122, 378, 241, 99), un = c(108, 43, 247, 346)),
  sim5 = list(y = c(-0.380854, -0.118788, -0.207358, 0.800902),
    s = c(0.260378, 0.214423, 0.120168, 0.203069),
    n = c(59, 87, 277, 97), un = c(379, 320, 42, 264)),
  sim8 = list(y = c(0.635847, 0.417499, -0.008974, -0.010154, 0.601493, 0.377489, 0.337665, 0.323766, -0.037357, 0.425464, 0.08876, 0.188681),
    s = c(0.108947, 0.1066, 0.170872, 0.203069, 0.19803, 0.25, 0.215666, 0.116642, 0.254, 0.118888, 0.132745, 0.234082),
    n = c(337, 352, 137, 97, 102, 64, 86, 294, 62, 283, 227, 73), un = c(290, 186, 189, 171)))
out <- unname(lapply(names(ref), function(nm) { d <- ref[[nm]]; su <- 1 / sqrt(sum(d$s^-2) / sum(d$n) * d$un)
  list(name = nm, fits = lapply(set, function(k) c(list(type = k[[1]], beta = k[[2]], gamma = k[[3]]),
    fit(d$y, d$s, su, wf(k[[1]], k[[2]], k[[3]]))))) }))
# Paper Table 1, 50% seizure reduction as printed (Zhang 2011: 22 events) and with 12 events, w_A to w_D
a <- c(12, 16, 54, 77, 45, 58, 86, 8, 14, 11, 22); n1 <- c(28, 41, 136, 171, 91, 143, 167, 23, 30, 23, 46)
cc <- c(0, 9, 8, 22, 11, 4, 8, 2, 3, 3, 3); n2 <- c(28, 45, 45, 92, 86, 47, 42, 24, 30, 23, 40)
js <- function(x) { nm <- names(x); q <- function(v) if (is.character(v)) paste0('"', v, '"') else sprintf("%.10g", v)
  if (is.list(x)) { b <- vapply(x, js, ""); if (is.null(nm)) paste0("[", paste(b, collapse = ",\n"), "]") else
    paste0("{", paste0('"', nm, '": ', b, collapse = ", "), "}") }
  else if (length(x) == 1) q(x) else paste0("[", paste(q(x), collapse = ", "), "]") }
half <- lapply(c(printed = 22, zhang12 = 12), function(v) {
  a[11] <- v; z <- .5 * (cc == 0); x <- a + z; r <- cc + z; m1 <- n1 + z; m2 <- n2 + z
  y <- log(x / m1 / (r / m2)); s <- sqrt(1 / x - 1 / m1 + 1 / r - 1 / m2); n <- n1 + n2
  su <- 1 / sqrt(sum(s^-2) / sum(n) * 103)
  list(y = y, s = s, n = n, un = 103, fits = list(naive = fit(y, s, numeric(), NULL),
    A = fit(y, s, su, function(p) as.numeric(p <= al)), B = fit(y, s, su, wf("B", 3, 0)), C = fit(y, s, su, wf("C", 0, 3)),
    D_beta1.5_gamma7 = fit(y, s, su, wf("D", 1.5, 7)), D_beta7_gamma1.5 = fit(y, s, su, wf("D", 7, 1.5))))
})
writeLines(js(list(R = R.version.string, data = out, half = half)),
  file.path(DIR, "sensitivity-reference.json"))
cat("done\n")
