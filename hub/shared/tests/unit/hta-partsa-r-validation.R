# HTA Pro partitioned-survival engine (HTA/src/engine/partitioned_survival.js): independent R reference.
#
# Survival functions: base-R distribution functions in the flexsurv 2.3 parameterisations
#   weibull(shape, scale)  exponential(rate)  lnorm(meanlog, sdlog)  llogis(shape, scale)
#   gompertz(shape, rate): S = exp(-(rate/shape) (exp(shape t) - 1))
#   gengamma(mu, sigma, Q): Prentice (1974) form as flexsurv::pgengamma
# with a proportional-hazards effect S(t)^HR.  State membership: PFS = min(S_pfs, S_os),
# progressed = S_os - PFS, dead = 1 - S_os (hesim / heemod partitioned survival, NICE DSU TSD 19).
# Costs, QALYs and life-years: state membership at t = 0..N weighted by the same counting
# conventions as the Markov engine (heemod "life-table" / "beginning" / "end"), discounted by
# (1 + r)^-t; a one-off cost of death is charged on the deaths of each cycle at the cycle's end.
# flexsurv, hesim and heemod are not in the bundled webR, so this is base R written from those
# definitions, NOT the packages themselves.  RMST: stats::integrate of S(t) (exact area).
#
# Run:  Rscript hta-partsa-r-validation.R > hta-partsa-r-validation.json   (R >= 4.0, base only)
set.seed(20261216)
num <- function(x) { if (length(x) == 0) return(character(0)); x <- as.numeric(x); s <- formatC(x, digits = 17, format = "g"); s[!is.finite(x)] <- "null"; s }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")

pgg <- function(t, mu, sigma, Q) {      # P(T <= t), generalised gamma
  w <- (log(t) - mu) / sigma
  if (Q == 0) return(pnorm(w))
  u <- exp(Q * w) / Q^2
  if (Q > 0) pgamma(u, 1 / Q^2) else pgamma(u, 1 / Q^2, lower.tail = FALSE)
}
S0 <- function(d, p) switch(d,
  weibull = function(t) pweibull(t, shape = p[["shape"]], scale = p[["scale"]], lower.tail = FALSE),
  exponential = function(t) exp(-p[["rate"]] * t),
  lognormal = function(t) plnorm(t, p[["meanlog"]], p[["sdlog"]], lower.tail = FALSE),
  loglogistic = function(t) 1 / (1 + (t / p[["scale"]])^p[["shape"]]),
  gompertz = function(t) exp(-(p[["rate"]] / p[["shape"]]) * expm1(p[["shape"]] * t)),
  generalized_gamma = function(t) ifelse(t <= 0, 1, 1 - pgg(pmax(t, 1e-300), p[["mu"]], p[["sigma"]], p[["Q"]])))
rpar <- function(d) switch(d,
  weibull = c(scale = runif(1, 0.5, 30), shape = runif(1, 0.5, 2.5)),
  exponential = c(rate = runif(1, 0.01, 1.5)),
  lognormal = c(meanlog = runif(1, -0.5, 3), sdlog = runif(1, 0.3, 1.6)),
  loglogistic = c(scale = runif(1, 0.5, 20), shape = runif(1, 0.8, 4)),
  gompertz = c(shape = sample(c(runif(1, 0.01, 0.3), runif(1, -0.2, -0.01)), 1), rate = runif(1, 0.01, 0.5)),
  generalized_gamma = c(mu = runif(1, 0, 3), sigma = runif(1, 0.3, 1.5), Q = sample(c(runif(1, 0.2, 2), runif(1, -2, -0.2), 1, 0), 1)))
pjson <- function(p) paste0("{", paste0('"', names(p), '":', num(p), collapse = ","), "}")
weights <- function(method, N) { w <- rep(1, N + 1)
  if (method == "trapezoidal") { w[1] <- 0.5; w[N + 1] <- 0.5 }
  if (method == "end") w[1] <- 0
  if (method %in% c("start", "none")) w[N + 1] <- 0
  w }
dists <- c("weibull", "exponential", "lognormal", "loglogistic", "gompertz", "generalized_gamma")
out <- character(0)
for (i in 1:300) {
  d_os <- sample(dists, 1); d_pfs <- sample(dists, 1)
  p_os <- rpar(d_os); p_pfs <- rpar(d_pfs)
  hr_os <- sample(c(1, runif(1, 0.4, 1.6)), 1); hr_pfs <- sample(c(1, runif(1, 0.4, 1.6)), 1)
  cl <- sample(c(1 / 12, 1 / 52, 0.25, 1), 1); N <- sample(c(1, 12, 60, 240, 480), 1); H <- N * cl
  drc <- sample(c(0, 0.015, 0.035, 0.06), 1); drq <- sample(c(0, 0.015, 0.035), 1)
  m <- if (i <= 200) "trapezoidal" else sample(c("start", "end", "none"), 1)
  c_pfs <- round(runif(1, 0, 60000), 2); c_prog <- round(runif(1, 0, 30000), 2); c_death <- sample(c(0, round(runif(1, 0, 9000), 2)), 1)
  u_pfs <- round(runif(1, 0.5, 1), 3); u_prog <- sample(c(0, round(runif(1, 0.1, 0.8), 3)), 1, prob = c(0.1, 0.9))
  So <- S0(d_os, p_os); Sp <- S0(d_pfs, p_pfs)
  t <- (0:N) * cl
  os <- ifelse(t <= 0, 1, So(t)^hr_os); pf <- pmin(ifelse(t <= 0, 1, Sp(t)^hr_pfs), os)
  w <- weights(m, N); dc <- if (drc > 0) (1 + drc)^(-t) else rep(1, N + 1); dq <- if (drq > 0) (1 + drq)^(-t) else rep(1, N + 1)
  dead <- 1 - os; newd <- c(0, pmax(diff(dead), 0))
  tc <- sum((pf * c_pfs + (os - pf) * c_prog) * cl * w * dc) + sum(newd * c_death * dc)
  tq <- sum((pf * u_pfs + (os - pf) * u_prog) * cl * w * dq)
  tl <- sum(os * cl * w * dq)
  rmst <- tryCatch(integrate(function(x) ifelse(x <= 0, 1, So(x)^hr_os), 0, H, rel.tol = 1e-11, subdivisions = 2000L)$value, error = function(e) NA)
  med <- tryCatch(if (So(H)^hr_os > 0.5) NA else uniroot(function(x) So(x)^hr_os - 0.5, c(1e-9, H), tol = 1e-13)$root, error = function(e) NA)
  out <- c(out, sprintf('{"id":"P%d","os_distribution":"%s","os_params":%s,"os_hr":%s,"pfs_distribution":"%s","pfs_params":%s,"pfs_hr":%s,"cycle_length":%s,"cycles":%d,"drc":%s,"drq":%s,"hcc":"%s","c_pfs":%s,"c_progressed":%s,"c_death":%s,"u_pfs":%s,"u_progressed":%s,"total_costs":%s,"total_qalys":%s,"life_years":%s,"os":%s,"pfs":%s,"rmst_os_exact":%s,"median_os":%s}',
    i, d_os, pjson(p_os), num(hr_os), d_pfs, pjson(p_pfs), num(hr_pfs), num(cl), N, num(drc), num(drq), m, num(c_pfs), num(c_prog), num(c_death), num(u_pfs), num(u_prog),
    num(tc), num(tq), num(tl), arr(os[unique(c(1, 2, ceiling(N / 2) + 1, N + 1))]), arr(pf[unique(c(1, 2, ceiling(N / 2) + 1, N + 1))]), num(rmst), num(med)))
}
cat('{"generator":"hta-partsa-r-validation.R","r_version":"', R.version.string, '","cases":[\n', paste(out, collapse = ",\n"), "\n]}\n", sep = "")
