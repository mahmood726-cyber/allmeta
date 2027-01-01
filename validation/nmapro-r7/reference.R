# R side of the NMA Pro v8.0 comparison (panels: Bayesian NMA, ML-NMR, threshold/robustness, survival HR network).
# Usage: Rscript reference.R inputs.json r.json
suppressMessages({library(jsonlite); library(netmeta); library(metafor)})
args <- commandArgs(trailingOnly = TRUE)
inp <- fromJSON(args[1], simplifyVector = TRUE)
res <- list(versions = list(R = R.version.string, netmeta = as.character(packageVersion("netmeta")),
                            metafor = as.character(packageVersion("metafor"))))

# ------------------------------------------------------------------------------------------------
# 1. Bayesian NMA.  (a) exact posterior by one-dimensional quadrature (no Monte Carlo error);
#    (b) gemtc / JAGS with the same priors.
#    Model of the page: contrasts y ~ N(X d, V + tau2 R) with R = 1 on the diagonal and 1/2 within a multi-arm
#    study, flat prior on d, half-normal(0, 0.5^2) prior on tau.  Given tau, d | y is normal (flat prior), and
#    p(tau | y) ∝ p(tau) |S|^-1/2 |X'S^-1 X|^-1/2 exp(-RSS/2): integrate it on a fine grid.
# ------------------------------------------------------------------------------------------------
blocks_from_contrast <- function(d) lapply(seq_len(nrow(d)), function(i)
  list(arms = c(d$t2[i], d$t1[i]), y = d$yi[i], V = matrix(d$se[i]^2, 1, 1)))
blocks_from_binary <- function(d) {
  lapply(split(d, d$study), function(s) {
    arms <- unique(c(rbind(s$t1, s$t2)))   # order of appearance
    e <- n <- numeric(length(arms)); names(e) <- names(n) <- arms
    for (i in seq_len(nrow(s))) { e[s$t1[i]] <- s$e1[i]; n[s$t1[i]] <- s$n1[i]; e[s$t2[i]] <- s$e2[i]; n[s$t2[i]] <- s$n2[i] }
    lo <- log(e / (n - e)); v <- 1 / e + 1 / (n - e)
    k <- length(arms)
    list(arms = arms, y = lo[-1] - lo[1], V = v[1] + diag(v[-1], k - 1, k - 1))
  })
}
design <- function(blocks, trts, ref) {
  cols <- setdiff(trts, ref); rows <- list(); ys <- c(); sid <- c()
  for (b in seq_along(blocks)) for (j in seq_along(blocks[[b]]$y)) {
    x <- setNames(numeric(length(cols)), cols)
    if (blocks[[b]]$arms[j + 1] %in% cols) x[blocks[[b]]$arms[j + 1]] <- 1
    if (blocks[[b]]$arms[1] %in% cols) x[blocks[[b]]$arms[1]] <- x[blocks[[b]]$arms[1]] - 1
    rows[[length(rows) + 1]] <- x; ys <- c(ys, blocks[[b]]$y[j]); sid <- c(sid, b)
  }
  list(X = do.call(rbind, rows), y = ys, sid = sid)
}
exact_bayes <- function(blocks, trts, ref, tau_sd = 0.5, ngrid = 6001, tmax = 4) {
  D <- design(blocks, trts, ref); n <- length(D$y); p <- ncol(D$X)
  Vfull <- matrix(0, n, n); Rfull <- matrix(0, n, n); pos <- 0
  for (b in seq_along(blocks)) { m <- length(blocks[[b]]$y); ix <- pos + seq_len(m); pos <- pos + m
    Vfull[ix, ix] <- blocks[[b]]$V; Rfull[ix, ix] <- 0.5 * (diag(m) + matrix(1, m, m)) }
  tau <- seq(0, tmax, length.out = ngrid)
  lm <- numeric(ngrid); bh <- matrix(0, ngrid, p); cv <- array(0, c(ngrid, p, p))
  for (g in seq_len(ngrid)) {
    S <- Vfull + tau[g]^2 * Rfull; Si <- solve(S)
    A <- crossprod(D$X, Si %*% D$X); Ai <- solve(A); b <- Ai %*% crossprod(D$X, Si %*% D$y)
    r <- D$y - D$X %*% b
    lm[g] <- -tau[g]^2 / (2 * tau_sd^2) - 0.5 * as.numeric(determinant(S)$modulus) - 0.5 * as.numeric(determinant(A)$modulus) - 0.5 * sum(r * (Si %*% r))
    bh[g, ] <- b; cv[g, , ] <- Ai
  }
  w <- exp(lm - max(lm)); h <- tau[2] - tau[1]
  sw <- rep(c(4, 2), length.out = ngrid); sw[1] <- 1; sw[ngrid] <- 1; w <- w * sw; w <- w / sum(w)   # Simpson
  out <- list(effects = list())
  mu <- colSums(bh * w)
  for (j in seq_len(p)) {
    m2 <- sum(w * (cv[, j, j] + bh[, j]^2)); out$effects[[colnames(D$X)[j]]] <- list(mean = mu[j], sd = sqrt(m2 - mu[j]^2), mcse_mean = 0, mcse_sd = 0)
  }
  t2 <- tau^2
  out$tau2 <- list(mean = sum(w * t2), sd = sqrt(sum(w * t2^2) - sum(w * t2)^2), mcse_mean = 0, mcse_sd = 0)
  out$tau <- list(mean = sum(w * tau), sd = sqrt(sum(w * tau^2) - sum(w * tau)^2), mcse_mean = 0, mcse_sd = 0)
  out$tail_mass_at_tmax <- w[ngrid]
  out$grid <- list(n = ngrid, tmax = tmax)
  out
}
# gemtc / JAGS (contrast data, normal likelihood; the half-normal prior on the between-study SD and a flat-ish
# N(0, 1000^2) prior on d match the page's; the page's d prior is improper-flat)
spec_summary <- function(chains_list) {  # list of numeric vectors (one per chain)
  n <- length(chains_list[[1]]); C <- length(chains_list)
  m <- mean(unlist(chains_list)); sp <- function(x) coda::spectrum0.ar(x)$spec
  mc <- sqrt(mean(sapply(chains_list, sp)) / (n * C))
  z <- lapply(chains_list, function(x) (x - m)^2); N <- n * C
  sd <- sqrt(mean(unlist(z)) * N / (N - 1))
  mcz <- sqrt(mean(sapply(z, sp)) / N)
  list(mean = m, sd = sd, mcse_mean = mc, mcse_sd = mcz / (2 * sd))
}
run_gemtc <- function(d, ref, trts, n_iter = 100000, n_adapt = 5000, seed = 20270101) {
  library(gemtc); set.seed(seed)
  dat <- do.call(rbind, lapply(seq_len(nrow(d)), function(i) data.frame(study = d$study[i], treatment = c(d$t2[i], d$t1[i]),
                                    diff = c(NA, d$yi[i]), std.err = c(NA, d$se[i]), stringsAsFactors = FALSE)))
  net <- mtc.network(data.re = dat, treatments = data.frame(id = c(ref, setdiff(trts, ref)), description = c(ref, setdiff(trts, ref))))
  mod <- mtc.model(net, type = "consistency", linearModel = "random", likelihood = "normal", link = "identity", n.chain = 4,
                   hy.prior = mtc.hy.prior(type = "std.dev", distr = "dhnorm", 0, 1 / 0.25), re.prior.sd = 1000)
  r <- mtc.run(mod, sampler = "JAGS", n.adapt = n_adapt, n.iter = n_iter, thin = 1)
  rr <- relative.effect(r, ref, setdiff(trts, ref))
  smp <- rr$samples; cn <- colnames(smp[[1]])
  out <- list(effects = list(), settings = list(chains = 4, n_adapt = n_adapt, n_iter = n_iter, thin = 1, r_seed = seed,
              jags_seed_note = "set.seed(R) before mtc.run; gemtc draws the JAGS chain seeds from R's generator", gemtc = as.character(packageVersion("gemtc"))))
  for (t in setdiff(trts, ref)) {
    col <- cn[grepl(paste0("^d\\.", ref, "\\.", t, "$"), cn)]
    out$effects[[t]] <- spec_summary(lapply(smp, function(m) as.numeric(m[, col])))
  }
  sdcol <- cn[cn == "sd.d"]
  out$tau <- spec_summary(lapply(smp, function(m) as.numeric(m[, sdcol])))
  out$tau2 <- spec_summary(lapply(smp, function(m) as.numeric(m[, sdcol])^2))
  out
}
res$bayes <- list()
S2 <- inp$senn2; SM <- inp$smoking; SU <- inp$surv
SU$yi <- log(SU$hr); SU$se <- (log(SU$hi) - log(SU$lo)) / (2 * qnorm(0.975))
S2$yi <- as.numeric(S2$yi)
trts_of <- function(d) sort(unique(c(d$t1, d$t2)))
res$bayes$senn2 <- list(exact = exact_bayes(blocks_from_contrast(S2), trts_of(S2), "plac"))
res$bayes$surv  <- list(exact = exact_bayes(blocks_from_contrast(SU), trts_of(SU), "S"))
res$bayes$smoking <- list(exact = exact_bayes(unname(blocks_from_binary(SM)), trts_of(SM), "A"))
for (nm in c("senn2", "surv")) {
  d <- if (nm == "senn2") S2 else SU; ref <- if (nm == "senn2") "plac" else "S"
  res$bayes[[nm]]$gemtc <- tryCatch(run_gemtc(d, ref, trts_of(d)), error = function(e) list(error = conditionMessage(e)))
}
# smoking with gemtc's binomial-logit likelihood: a different likelihood from the page's normal approximation of the log odds
# ratios, so reported, not gated
res$bayes$smoking$gemtc_binomial <- tryCatch({
  library(gemtc); set.seed(20270101)
  arms <- do.call(rbind, lapply(split(SM, SM$study), function(s) { a <- unique(c(rbind(s$t1, s$t2))); e <- n <- numeric(length(a)); names(e) <- names(n) <- a
    for (i in seq_len(nrow(s))) { e[s$t1[i]] <- s$e1[i]; n[s$t1[i]] <- s$n1[i]; e[s$t2[i]] <- s$e2[i]; n[s$t2[i]] <- s$n2[i] }
    data.frame(study = s$study[1], treatment = a, responders = e, sampleSize = n, stringsAsFactors = FALSE) }))
  net <- mtc.network(data.ab = arms, treatments = data.frame(id = c("A", "B", "C", "D"), description = c("A", "B", "C", "D")))
  mod <- mtc.model(net, type = "consistency", linearModel = "random", n.chain = 4, hy.prior = mtc.hy.prior(type = "std.dev", distr = "dhnorm", 0, 1 / 0.25), re.prior.sd = 1000)
  r <- mtc.run(mod, sampler = "JAGS", n.adapt = 5000, n.iter = 100000, thin = 1)
  rr <- relative.effect(r, "A", c("B", "C", "D")); smp <- rr$samples; cn <- colnames(smp[[1]])
  o <- list(effects = list()); for (t in c("B", "C", "D")) o$effects[[t]] <- spec_summary(lapply(smp, function(m) as.numeric(m[, cn[grepl(paste0("^d\\.A\\.", t, "$"), cn)]])))
  o$tau <- spec_summary(lapply(smp, function(m) as.numeric(m[, "sd.d"]))); o
}, error = function(e) list(error = conditionMessage(e)))

# ------------------------------------------------------------------------------------------------
# 2. Frequentist network for the survival (log HR) panel and the threshold panel: netmeta
# ------------------------------------------------------------------------------------------------
vsref <- function(net, ref) { o <- list()
  for (t in setdiff(net$trts, ref)) o[[t]] <- list(TE = net$TE.random[t, ref], seTE = net$seTE.random[t, ref],
                                                  lo = net$lower.random[t, ref], hi = net$upper.random[t, ref]); o }
fit_net <- function(d, ref, est, ci = "classic") suppressWarnings(netmeta(TE = d$yi, seTE = d$se, treat1 = d$t1, treat2 = d$t2, studlab = d$study,
    reference.group = ref, common = FALSE, random = TRUE, method.tau = est, method.random.ci = ci))
res$surv <- list(hrToLog = list(logHR = log(SU$hr), se = SU$se), fits = list())
for (est in c("DL", "REML")) {
  n0 <- fit_net(SU, "S", est); res$surv$fits[[paste0(est, "_none")]] <- list(tau2 = n0$tau^2, Q = n0$Q, df = n0$df.Q, effects = vsref(n0, "S"))
  # HKSJ as the page applies it (variance x max(1, Q_RE / df), t quantile with df): netmeta 3.7 only offers method.random.ci =
  # "classic" or "t-dist" (no variance scaling), so this is a second implementation in R, not a netmeta run
  D <- design(blocks_from_contrast(SU), trts_of(SU), "S"); v <- SU$se^2; w <- 1 / (v + n0$tau^2); Wm <- diag(w)
  A <- solve(crossprod(D$X, Wm %*% D$X)); b <- A %*% crossprod(D$X, Wm %*% D$y); r <- D$y - D$X %*% b
  Qre <- sum(w * r^2); dfq <- nrow(D$X) - ncol(D$X); fac <- max(1, Qre / dfq); tq <- qt(0.975, dfq)
  eff <- list(); for (j in seq_along(b)) { sej <- sqrt(A[j, j] * fac); eff[[colnames(D$X)[j]]] <- list(TE = b[j], seTE = sej, lo = b[j] - tq * sej, hi = b[j] + tq * sej) }
  res$surv$fits[[paste0(est, "_hksj_page_default")]] <- list(tau2 = n0$tau^2, Q = n0$Q, df = n0$df.Q, effects = eff, factor = fac,
    note = "second implementation (netmeta 3.7 has no HKSJ variance scaling)")
}
ts <- c(0.5, 1, 2, 5, 10, 24, 60)
library(flexsurv)
haz_lnorm <- function(t, mu, s) dlnorm(t, mu, s) / plnorm(t, mu, s, lower.tail = FALSE)
res$surv$curves <- list(t = ts,
  weibull = list(S = pweibull(ts, 1.3, 20, lower.tail = FALSE), h = dweibull(ts, 1.3, 20) / pweibull(ts, 1.3, 20, lower.tail = FALSE)),
  gompertz = list(S = pgompertz(ts, 0.05, 0.02, lower.tail = FALSE), h = hgompertz(ts, 0.05, 0.02)),
  lognormal = list(S = plnorm(ts, 3, 0.8, lower.tail = FALSE), h = haz_lnorm(ts, 3, 0.8)),
  loglogistic = list(S = pllogis(ts, 2, 15, lower.tail = FALSE), h = hllogis(ts, 2, 15)))
trap <- function(S, tmax, np) { tt <- seq(0, tmax, length.out = np + 1); v <- S(tt); dt <- tmax / np; dt * (sum(v) - 0.5 * (v[1] + v[np + 1])) }
Sfun <- list(weibull = function(t) pweibull(t, 1.3, 20, lower.tail = FALSE), gompertz = function(t) pgompertz(t, 0.05, 0.02, lower.tail = FALSE),
             lognormal = function(t) plnorm(t, 3, 0.8, lower.tail = FALSE), loglogistic = function(t) pllogis(t, 2, 15, lower.tail = FALSE))
dfun <- list(weibull = function(t) dweibull(t, 1.3, 20), gompertz = function(t) dgompertz(t, 0.05, 0.02),
             lognormal = function(t) dlnorm(t, 3, 0.8), loglogistic = function(t) dllogis(t, 2, 15))
res$surv$rmst <- list(tMax = 60, nPoints = 200)
for (k in names(Sfun)) {
  ex <- integrate(Sfun[[k]], 0, 60, rel.tol = 1e-12, abs.tol = 0)$value
  res$surv$rmst[[k]] <- list(trapezoid200 = trap(Sfun[[k]], 60, 200), exact = ex)
}
res$surv$rmst$weibull_2000 <- list(trapezoid2000 = trap(Sfun$weibull, 60, 2000))

# threshold / robustness panel: netmeta DL effects, then the page's arithmetic computed independently
arms_long <- function(d) do.call(rbind, lapply(split(d, d$study), function(s) { a <- unique(c(rbind(s$t1, s$t2))); e <- n <- numeric(length(a)); names(e) <- names(n) <- a
  for (i in seq_len(nrow(s))) { e[s$t1[i]] <- s$e1[i]; n[s$t1[i]] <- s$n1[i]; e[s$t2[i]] <- s$e2[i]; n[s$t2[i]] <- s$n2[i] }
  data.frame(study = s$study[1], treat = a, event = e, n = n, stringsAsFactors = FALSE) }))
pw <- pairwise(treat = treat, event = event, n = n, studlab = study, data = arms_long(SM), sm = "OR")
nets <- list(senn2 = list(net = fit_net(S2, "plac", "DL"), ref = "plac", em = "MD"),
             smoking = list(net = suppressWarnings(netmeta(pw, reference.group = "A", common = FALSE, random = TRUE, method.tau = "DL")), ref = "A", em = "OR"),
             surv = list(net = fit_net(SU, "S", "DL"), ref = "S", em = "HR"))
res$threshold <- list(); res$netmeta_fits <- list()
for (nm in names(nets)) {
  z <- nets[[nm]]; v <- vsref(z$net, z$ref)
  res$netmeta_fits[[nm]] <- list(tau2 = z$net$tau^2, effects = v)
  for (thr in c(1.0, 1.25)) {
    lth <- if (z$em %in% c("OR", "RR", "HR")) log(thr) else thr - 1
    comps <- lapply(names(v), function(t) { e <- v[[t]]; bias <- abs(e$TE - lth) / e$seTE
      list(treatment = t, estimate = e$TE, se = e$seTE, bias = bias, crosses = (e$lo <= lth && e$hi >= lth),
           robustness = if (bias < 1) "Very Fragile" else if (bias < 2) "Fragile" else if (bias < 3) "Moderate" else "Robust",
           ci = c(e$lo, e$hi)) })
    res$threshold[[paste0(nm, "_", thr)]] <- comps
  }
}
# nmathresh (Phillippo et al. 2019) answers a different question (how far the data can move before the recommended
# treatment changes); run on the senn2 fit only to record that the two quantities are not the same estimand.
res$nmathresh_note <- "not run: nmathresh thresholds are changes in the data that alter the optimal treatment, not |estimate - threshold| / se"

# ------------------------------------------------------------------------------------------------
# 3. ML-NMR panel: aggregate-level treatment x covariate model, common-effect interaction per treatment, DL tau2
#    metafor::rma(method = "DL", mods = [treatment contrasts, treatment contrasts x (age - target)], intercept = FALSE)
# ------------------------------------------------------------------------------------------------
ml_fit <- function(d, target, ref = "A") {
  trts <- setdiff(sort(unique(c(d$t1, d$t2))), ref)
  X <- sapply(trts, function(t) (d$t1 == t) - (d$t2 == t)); colnames(X) <- trts
  cc <- d$age - target; Z <- cbind(X, X * cc); colnames(Z) <- c(paste0("d_", trts), paste0("x_", trts))
  f <- rma(yi = d$yi, vi = d$se^2, mods = Z, intercept = FALSE, method = "DL", test = "z")
  co <- coef(f); se <- f$se
  # hand calculation of the same model: weighted least squares with 1/vi, Q = weighted residual SS, DL tau2 = (Q - df) / tr(P)
  W <- diag(1 / d$se^2); A <- crossprod(Z, W %*% Z); Pm <- W - W %*% Z %*% solve(A) %*% t(Z) %*% W
  bfe <- solve(A, crossprod(Z, W %*% d$yi)); rr <- d$yi - Z %*% bfe; Qm <- sum(rr^2 / d$se^2); dfm <- nrow(Z) - ncol(Z)
  fe <- rma(yi = d$yi, vi = d$se^2, mods = Z, intercept = FALSE, method = "FE")
  lmf <- lm(d$yi ~ 0 + Z, weights = 1 / d$se^2); Qlm <- sum(weights(lmf) * residuals(lmf)^2)
  dgn <- list(max_abs_yi = max(abs(as.numeric(f$yi) - d$yi)), max_abs_vi = max(abs(as.numeric(f$vi) - d$se^2)), k = f$k, p = f$p,
              rankZ = qr(Z)$rank, metafor_FE_beta_max_abs_diff_from_lm = max(abs(coef(fe) - coef(lmf))),
              Q_from_metafor_residuals = sum((residuals(fe))^2 / d$se^2), metafor_version = as.character(packageVersion("metafor")))
  # the page's model: common-effect GLS (weights 1/vi) for the effects and their SEs; tau2 = the DL moment estimate of the residual heterogeneity
  t2h <- max(0, (Qm - dfm) / sum(diag(Pm))); Af <- solve(A); bf <- Af %*% crossprod(Z, W %*% d$yi); cf <- coef(fe); sf <- fe$se
  mk <- function(bv, sv) list(effects = setNames(lapply(seq_along(trts), function(j) list(est = unname(bv[j]), se = unname(sv[j]))), trts),
    interactions = lapply(seq_along(trts), function(j) list(treatment = trts[j], slope = unname(bv[length(trts) + j]), se = unname(sv[length(trts) + j]))))
  hand <- c(list(tau2 = t2h, Q = Qm, df = dfm), mk(bf, sqrt(diag(Af))))
  metafor_fe <- c(list(tau2 = t2h, Q = Qm, df = dfm), mk(cf, sf))
  list(tau2 = f$tau2, Q = f$QE, df = f$k - f$p, Q_metafor_FE = fe$QE, Q_lm = Qlm, Q_by_hand = Qm, tau2_by_hand = t2h, trP = sum(diag(Pm)), diagnostics = dgn, hand = hand, metafor_fe = metafor_fe,
       effects = setNames(lapply(seq_along(trts), function(j) list(est = unname(co[j]), se = unname(se[j]))), trts),
       interactions = lapply(seq_along(trts), function(j) list(treatment = trts[j], slope = unname(co[length(trts) + j]), se = unname(se[length(trts) + j]))))
}
res$mlnmr <- list()
for (tg in c(50, 40, 64)) res$mlnmr[[paste0("age", tg)]] <- ml_fit(inp$mlnmr, tg)
for (tg in c(50, 42)) res$mlnmr[[paste0("het_age", tg)]] <- ml_fit(inp$mlHet, tg)

writeLines(toJSON(res, auto_unbox = TRUE, digits = NA, na = "string", null = "null"), args[2])
cat("r.json written\n")
