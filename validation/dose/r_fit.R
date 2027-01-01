# Independent R fits of the page's joint dose-response network model (no page code used).
# Model (as the page documents it): effect_ik = mu_i + f_t(dose_ik) [+ beta * covariate_ik] + error, weights 1/v
# (1/(v + tau2) for random effects), one curve f_t per treatment, one free intercept mu_i per study.
suppressPackageStartupMessages({ library(jsonlite); library(metafor); library(Hmisc) })

shift_of <- function(dose) { pos <- dose[dose > 0]; if (length(pos)) 0.5 * min(pos) else max(1, 0.1 * max(dose)) }
select_knots <- function(dose, count) {
  s <- sort(dose); u <- unique(s); if (length(u) < 3) return(numeric(0))
  k <- min(count, length(u)); probs <- if (k == 3) c(0.1, 0.5, 0.9) else c(0.05, 0.35, 0.65, 0.95)
  sort(unique(s[floor(probs * (length(s) - 1)) + 1]))
}
fp_terms <- function(dose, shift, ds, powers) {
  at <- function(d) { x <- (d + shift) / ds
    tt <- function(x, p) if (p == 0) log(x) else x^p
    t1 <- tt(x, powers[1]); if (length(powers) > 1) cbind(t1, if (powers[2] == powers[1]) t1 * log(x) else tt(x, powers[2])) else cbind(t1) }
  at(dose) - matrix(at(0), nrow = length(dose), ncol = length(powers), byrow = TRUE)
}

# one treatment's block of columns, given its type and nonlinear parameters
block <- function(tp, dose, par, fb, info) {
  if (tp %in% c("emax", "hill") && info$npos == 0) return(if (fb) cbind(rep(1, length(dose))) else matrix(0, length(dose), 0))
  b <- switch(tp,
    emax = cbind(dose / (par[1] + dose)),
    hill = cbind(ifelse(dose > 0, 1 / (1 + exp(par[2] * (log(par[1]) - log(pmax(dose, 1e-300))))), 0)),
    log_linear = cbind(log1p(dose / info$shift)),
    rcs = { if (length(info$knots) < 3) matrix(0, length(dose), 0) else rcspline.eval(dose, knots = info$knots, inclx = TRUE, norm = 0) },
    fp = fp_terms(dose, info$shift, info$doseScale, info$powers),
    stop("model ", tp))
  if (fb) cbind(1, b) else b
}

# prepare one case: data, per-treatment info, weights
prep_case <- function(cs) {
  d <- read.csv(text = cs$csv, stringsAsFactors = FALSE)
  trts <- names(cs$page$fits)
  d <- d[d$treatment %in% trts, ]
  narm <- ave(as.character(d$treatment), d$study, FUN = function(x) length(unique(x)))
  d$v <- d$se^2 * (if (isTRUE(cs$multiArm)) as.numeric(narm) else 1)
  info <- list()
  for (t in trts) {
    dt <- d$dose[d$treatment == t]; f <- cs$page$fits[[t]]
    pos <- dt[dt > 0]
    info[[t]] <- list(type = f$model, shift = shift_of(dt), doseScale = if (max(dt) > 0) max(dt) else 1,
      knots = if (f$model == "rcs") select_knots(dt, min(4, length(unique(dt)))) else NULL,
      powers = if (f$model == "fp") unlist(f$powers) else NULL,
      npos = length(pos), lo = if (length(pos)) 0.01 * min(pos) else NA, hi = if (length(pos)) 5 * max(pos) else NA)
  }
  list(d = d, trts = trts, info = info, fb = isTRUE(cs$freeBaseline), cov = isTRUE(cs$covariate))
}
nl_agents <- function(P) Filter(function(t) P$info[[t]]$type %in% c("emax", "hill") && P$info[[t]]$npos > 0, P$trts)

# full design at nonlinear parameters par (named list: treatment -> c(ed50[, hill]))
design <- function(P, par) {
  d <- P$d; S <- model.matrix(~ 0 + factor(study, levels = unique(study)), d); cols <- list(S); owner <- rep("study", ncol(S))
  for (t in P$trts) {
    idx <- d$treatment == t; i <- P$info[[t]]
    b <- block(i$type, d$dose[idx], par[[t]], P$fb, i)
    if (ncol(b)) { m <- matrix(0, nrow(d), ncol(b)); m[idx, ] <- b; cols[[length(cols) + 1]] <- m; owner <- c(owner, rep(t, ncol(b))) }
  }
  if (P$cov) { cols[[length(cols) + 1]] <- matrix(d$covariate - mean(d$covariate), ncol = 1); owner <- c(owner, "covariate") }
  list(X = do.call(cbind, cols), owner = owner)
}
wfit <- function(P, par, w) { D <- design(P, par); f <- lm.wfit(D$X, P$d$effect, w, tol = 1e-10); list(f = f, D = D, rss = sum(w * f$residuals^2)) }

# estimate the nonlinear parameters (ED50 [, Hill]) by minimising the weighted RSS with all linear parameters profiled out
fit_joint <- function(P, w, start = NULL, quick = FALSE) {
  ag <- nl_agents(P); n <- nrow(P$d)
  if (!length(ag)) { par <- setNames(rep(list(numeric(0)), length(P$trts)), P$trts); r <- wfit(P, par, w); r$par <- par; r$nfree <- 0; return(r) }
  sizes <- sapply(ag, function(t) if (P$info[[t]]$type == "hill") 2 else 1)
  lo <- unlist(lapply(ag, function(t) c(log(P$info[[t]]$lo), if (P$info[[t]]$type == "hill") log(0.1))))
  hi <- unlist(lapply(ag, function(t) c(log(P$info[[t]]$hi), if (P$info[[t]]$type == "hill") log(100))))
  mkpar <- function(x) { par <- setNames(rep(list(numeric(0)), length(P$trts)), P$trts); i <- 0
    for (k in seq_along(ag)) { par[[ag[k]]] <- exp(x[i + seq_len(sizes[k])]); i <- i + sizes[k] }; par }
  obj <- function(x) { v <- tryCatch(wfit(P, mkpar(x), w)$rss, error = function(e) Inf); if (is.finite(v)) v else 1e300 }
  starts <- list()
  if (!is.null(start)) starts[[1]] <- start
  for (fr in if (quick) 0.5 else c(0.05, 0.15, 0.5, 1.5)) starts[[length(starts) + 1]] <- unlist(lapply(ag, function(t) {
    pos <- P$d$dose[P$d$treatment == t & P$d$dose > 0]; c(log(pmin(pmax(fr * max(pos), P$info[[t]]$lo * 1.01), P$info[[t]]$hi * 0.99)), if (P$info[[t]]$type == "hill") log(1.5)) }))
  best <- NULL
  for (s in starts) {
    s <- pmin(pmax(s, lo + 1e-9), hi - 1e-9)
    r <- tryCatch(nlminb(s, obj, lower = lo, upper = hi, control = list(eval.max = 5000, iter.max = 2000, rel.tol = 1e-15, x.tol = 1e-13)), error = function(e) NULL)
    if (is.null(r)) next
    if (quick) { if (is.null(best) || r$objective < best$objective) best <- r; next }
    r2 <- tryCatch(nlminb(r$par, obj, lower = lo, upper = hi, control = list(eval.max = 5000, iter.max = 2000, rel.tol = 1e-15, x.tol = 1e-13)), error = function(e) r)
    if (r2$objective < r$objective) r <- r2
    if (is.null(best) || r$objective < best$objective) best <- r
  }
  par <- mkpar(best$par); r <- wfit(P, par, w); r$par <- par; r$x <- best$par
  atb <- abs(best$par - lo) < 1e-7 | abs(best$par - hi) < 1e-7
  r$nfree <- sum(!atb); r$atBound <- atb
  r
}
curve_fun <- function(P, r, t) {
  D <- r$D; k <- which(D$owner == t); cf <- r$f$coefficients[k]; cf[is.na(cf)] <- 0; i <- P$info[[t]]
  function(dose) { if (!length(k)) return(rep(0, length(dose))); as.vector(block(i$type, dose, r$par[[t]], P$fb, i) %*% cf) }
}
# tau2 of the linearised model: metafor (and, for Paule-Mandel, the textbook definition solved with base R uniroot)
linear_tau2 <- function(X, y, v, method, detail = FALSE) {
  q <- qr(X, tol = 1e-10); X <- X[, q$pivot[seq_len(q$rank)], drop = FALSE]
  fitm <- function(ctl) { m <- tryCatch(suppressWarnings(rma(yi = y, vi = v, mods = X, intercept = FALSE, method = method, control = ctl)), error = function(e) NULL); if (is.null(m)) NA_real_ else m$tau2 }
  dflt <- fitm(list(threshold = 1e-12, maxiter = 2000))
  tight <- fitm(list(threshold = 1e-12, maxiter = 2000, tol = 1e-13))
  textbook <- NA_real_
  if (method %in% c("PM", "EB")) {  # Paule-Mandel: tau2 with generalised Q(tau2) = k - p
    k <- length(y); p <- ncol(X)
    Q <- function(t2) { w <- 1 / (v + t2); b <- solve(crossprod(X, w * X), crossprod(X, w * y)); sum(w * (y - X %*% b)^2) }
    textbook <- if (Q(0) <= k - p) 0 else uniroot(function(t) Q(t) - (k - p), c(0, 1e6 * max(v, 1e-6)), tol = 1e-15, extendInt = "no")$root
  }
  main <- if (method == "PM") textbook else dflt
  if (detail) c(main = main, metafor_default = dflt, metafor_tight = tight, textbook_PM = textbook) else main
}
# Jacobian design of the fitted Emax / Hill curves (the page's heterogeneity design): study dummies + per-curve [1,] g, d/d log ED50 (Emax: [d/dEmax, d/dED50])
jac_design <- function(P, r) {
  d <- P$d; S <- model.matrix(~ 0 + factor(study, levels = unique(study)), d); cols <- list(S)
  for (t in P$trts) {
    idx <- d$treatment == t; i <- P$info[[t]]; D <- r$D; k <- which(D$owner == t); cf <- r$f$coefficients[k]
    if (!(i$type %in% c("emax", "hill")) || i$npos == 0) { b <- block(i$type, d$dose[idx], r$par[[t]], P$fb, i); if (ncol(b)) { m <- matrix(0, nrow(d), ncol(b)); m[idx, ] <- b; cols[[length(cols) + 1]] <- m }; next }
    dose <- d$dose[idx]; ed <- r$par[[t]][1]; h <- if (i$type == "hill") r$par[[t]][2] else 1
    e <- cf[length(cf)]; if (is.na(e)) e <- 0
    frac <- ifelse(dose > 0, 1 / (1 + exp(h * (log(ed) - log(pmax(dose, 1e-300))))), 0)
    dfrac <- ifelse(dose > 0, frac * (1 - frac) * h, 0)      # d frac / d log ED50 = -h frac (1 - frac)  (sign irrelevant for the column space)
    cc <- cbind(frac, e * dfrac)
    if (i$type == "hill") cc <- cbind(cc, e * ifelse(dose > 0, frac * (1 - frac) * (log(pmax(dose, 1e-300)) - log(ed)) * h, 0))
    if (r$atBound[1] && FALSE) cc <- cc[, 1, drop = FALSE]
    if (P$fb) cc <- cbind(1, cc)
    m <- matrix(0, nrow(d), ncol(cc)); m[idx, ] <- cc; cols[[length(cols) + 1]] <- m
  }
  if (P$cov) cols[[length(cols) + 1]] <- matrix(d$covariate - mean(d$covariate), ncol = 1)
  do.call(cbind, cols)
}

solve_case <- function(cs) {
  P <- prep_case(cs); d <- P$d; w0 <- 1 / d$v
  method <- switch(cs$tau2Method, reml = "REML", dl = "DL", pm = "PM", sj = "SJ", eb = "EB")
  pagepar <- NULL
  ag <- nl_agents(P)
  if (length(ag)) pagepar <- unlist(lapply(ag, function(t) { f <- cs$page$fits[[t]]; c(log(f$ed50), if (P$info[[t]]$type == "hill") log(f$hill)) }))
  fe <- fit_joint(P, w0, pagepar)
  out <- list(model = cs$model, n = nrow(d), treatments = P$trts)
  rank_fe <- fe$f$rank
  out$rss_fe <- fe$rss; out$df_fe <- nrow(d) - rank_fe - fe$nfree; out$rank <- rank_fe
  r <- fe; tau2 <- 0
  if (isTRUE(cs$randomEffects)) {
    if (length(ag) == 0 || all(P$info[[ag[1]]]$type %in% "none")) {}
    for (round in 1:100) {
      X <- if (length(ag)) jac_design(P, r) else design(P, r$par)$X
      nxt <- linear_tau2(X, d$effect, d$v, method)
      if (!is.finite(nxt)) { tau2 <- NA_real_; break }
      settled <- round > 1 && abs(nxt - tau2) <= 1e-10 * max(nxt, 1e-12)
      if (round == 1 || TRUE) { }
      if (settled) break
      tau2 <- nxt
      r <- fit_joint(P, 1 / (d$v + tau2), if (length(ag)) r$x else NULL)
    }
    out$tau2 <- tau2
  } else {
    X <- if (length(ag)) jac_design(P, fe) else design(P, fe$par)$X
    out$tau2 <- linear_tau2(X, d$effect, d$v, method)
  }
  if (!isTRUE(cs$randomEffects) || TRUE) { X <- if (length(ag)) jac_design(P, r) else design(P, r$par)$X; out$tau2_detail <- as.list(linear_tau2(X, d$effect, d$v, method, detail = TRUE)) }
  out$covariateBeta <- if (P$cov) { k <- which(r$D$owner == "covariate"); unname(r$f$coefficients[k]) } else NA
  out$par <- lapply(r$par, as.numeric)
  doses <- unlist(cs$page$doses)
  out$curves <- setNames(lapply(P$trts, function(t) { f <- curve_fun(P, r, t); f(doses) - f(0) }), P$trts)
  if (!P$fb) {
    ref <- cs$reference; tgt <- cs$page$targetUsed; rng <- unlist(cs$page$range)
    fr <- curve_fun(P, r, ref)
    out$target <- setNames(lapply(P$trts, function(t) curve_fun(P, r, t)(tgt) - fr(tgt)), P$trts)
    out$auc <- setNames(lapply(P$trts, function(t) { f <- curve_fun(P, r, t); integrate(function(x) f(x) - fr(x), rng[1], rng[2], rel.tol = 1e-12, subdivisions = 2000L)$value }), P$trts)
  }
  out$info <- lapply(P$info, function(i) list(shift = i$shift, knots = i$knots, npos = i$npos))
  out
}
