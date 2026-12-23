# Independent base-R fixed-effect dose-response NMA fits (no package). Model, stated once:
#   y_ik = mu_i + f_a(k)(dose_ik) + e_ik,  e_ik ~ N(0, se_ik^2),  mu_i free per study, arms treated as independent,
#   f_Placebo(0) = 0. Weighted least squares / maximum likelihood.
# The dose shift (half the smallest positive dose of that agent) is the page's documented parameterisation of
# log and fractional-polynomial terms; it is a modelling choice, applied identically in R.
FP_POWERS <- c(-2, -1, -0.5, 0, 0.5, 1, 2, 3)
fp_term <- function(x, p) if (p == 0) log(x) else x^p
agent_shift <- function(d) {
  ag <- setdiff(unique(d$treatment), "Placebo")
  sapply(setNames(ag, ag), function(a) { x <- d$dose[d$treatment == a & d$dose > 0]; 0.5 * min(x) })
}
# spec: named list agent -> numeric powers (length 1 or 2). placebo_level = TRUE reproduces the page's treatment of
# 'Placebo' as an agent with its own constant (x = 0 + 1 -> x^p = 1) term.
fp_columns <- function(d, spec, shift, placebo_level) {
  cols <- list()
  for (a in names(spec)) {
    pw <- spec[[a]]; x <- d$dose + shift[[a]]; on <- d$treatment == a
    t1 <- ifelse(on, fp_term(x, pw[1]), 0); cols[[paste0(a, "_1")]] <- t1
    if (length(pw) > 1) cols[[paste0(a, "_2")]] <- ifelse(on, if (pw[2] == pw[1]) fp_term(x, pw[1]) * log(x) else fp_term(x, pw[2]), 0)
  }
  if (placebo_level) cols[["Placebo_level"]] <- as.numeric(d$treatment == "Placebo")
  as.data.frame(cols)
}
fe_fit <- function(d, spec, shift, placebo_level) {
  X <- fp_columns(d, spec, shift, placebo_level)
  df <- cbind(data.frame(y = d$effect, study = factor(d$study)), X)
  f <- lm(reformulate(c("0", "study", names(X)), "y"), data = df, weights = 1 / d$se^2)
  cf <- coef(f); cf[is.na(cf)] <- 0
  list(fit = f, coef = cf[names(X)], X = X, mu = cf[grep("^study", names(cf))],
       pred = as.numeric(as.matrix(X) %*% cf[names(X)]))
}
agent_aicc <- function(d, fitobj, a, kk) {
  on <- d$treatment == a; w <- 1 / d$se[on]^2
  res <- d$effect[on] - fitted(fitobj$fit)[on]
  sse <- sum(w * res^2); n <- sum(on)
  if (n <= kk + 1) return(NA_real_)
  aic <- n * log(sse / n) + 2 * kk
  aic + 2 * kk * (kk + 1) / (n - kk - 1)
}
fp_candidates <- function() {
  c(lapply(FP_POWERS, function(p) p),
    unlist(lapply(seq_along(FP_POWERS), function(i) lapply(FP_POWERS[i:length(FP_POWERS)], function(q) c(FP_POWERS[i], q))), recursive = FALSE))
}
# coordinate-descent joint selection by per-agent AICc (page criterion: sum w*resid^2 over the agent's arms, k = #coefficients)
fp_select <- function(d, shift, placebo_level, start = 0, maxsweep = 30) {
  ag <- names(shift); spec <- setNames(lapply(ag, function(a) start), ag); cand <- fp_candidates()
  for (sw in seq_len(maxsweep)) {
    changed <- FALSE
    for (a in ag) {
      best <- NULL; bestv <- Inf
      for (cd in cand) {
        s2 <- spec; s2[[a]] <- cd
        fo <- try(fe_fit(d, s2, shift, placebo_level), silent = TRUE); if (inherits(fo, "try-error")) next
        if (any(is.na(coef(fo$fit)[names(fo$X)]) & colSums(abs(fo$X)) > 0)) next    # rank-deficient candidate
        v <- agent_aicc(d, fo, a, length(cd)); if (is.na(v)) next
        if (v < bestv) { bestv <- v; best <- cd }
      }
      if (!is.null(best) && !identical(as.numeric(best), as.numeric(spec[[a]]))) { spec[[a]] <- best; changed <- TRUE }
    }
    if (!changed) break
  }
  spec
}
# contrast of agent a at dose x versus placebo, fixed-effect FP model
fp_contrast <- function(fo, spec, shift, a, x, placebo_level) {
  pw <- spec[[a]]; cf <- fo$coef; xx <- x + shift[[a]]
  v <- cf[[paste0(a, "_1")]] * fp_term(xx, pw[1])
  if (length(pw) > 1) v <- v + cf[[paste0(a, "_2")]] * (if (pw[2] == pw[1]) fp_term(xx, pw[1]) * log(xx) else fp_term(xx, pw[2]))
  if (placebo_level) v <- v - cf[["Placebo_level"]]
  unname(v)
}
# Emax: f_a(d) = emax_a * d / (ed50_a + d), study offsets profiled out. Multi-start Nelder-Mead on (emax, log ed50).
emax_fit <- function(d) {
  ag <- setdiff(unique(d$treatment), "Placebo"); w <- 1 / d$se^2
  unpack <- function(th) { m <- matrix(th, ncol = 2, byrow = TRUE); list(emax = setNames(m[, 1], ag), ed50 = setNames(exp(m[, 2]), ag)) }
  fval <- function(th, p) { pr <- unpack(th); f <- numeric(nrow(d)); for (a in ag) { on <- d$treatment == a; f[on] <- pr$emax[[a]] * d$dose[on] / (pr$ed50[[a]] + d$dose[on]) }; f }
  sse <- function(th) {
    if (any(abs(th[seq(2, length(th), 2)]) > 12)) return(1e12)
    r <- d$effect - fval(th); mu <- tapply(w * r, d$study, sum) / tapply(w, d$study, sum)
    sum(w * (r - mu[as.character(d$study)])^2) }
  maxd <- tapply(d$dose, d$treatment, max)[ag]; best <- NULL
  set.seed(1)
  for (s in 1:60) {
    th0 <- as.vector(t(cbind(rnorm(length(ag), 1, 0.7), log(maxd) + rnorm(length(ag), 0, 1.2))))
    o <- try(optim(th0, sse, method = "Nelder-Mead", control = list(maxit = 20000, reltol = 1e-14)), silent = TRUE)
    if (inherits(o, "try-error")) next
    o2 <- try(optim(o$par, sse, method = "BFGS", control = list(maxit = 2000, reltol = 1e-15)), silent = TRUE)
    if (!inherits(o2, "try-error") && o2$value < o$value) o <- o2
    if (is.null(best) || o$value < best$value) best <- o
  }
  pr <- unpack(best$par); list(sse = best$value, emax = pr$emax, ed50 = pr$ed50, agents = ag)
}
