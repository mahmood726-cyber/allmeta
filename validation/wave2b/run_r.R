# Live R side of the wave-2b comparison. Writes r.json: the inputs it generated (seeded, synthetic) and what R returns.
# Usage: Rscript run_r.R out/r.json
suppressMessages({ library(jsonlite); library(metafor) })
args <- commandArgs(trailingOnly = TRUE); out <- args[1]
SEED <- 20270101L; set.seed(SEED)
have <- function(p) requireNamespace(p, quietly = TRUE)
ver <- function(p) if (have(p)) as.character(packageVersion(p)) else NA_character_
R <- list(seed = SEED, versions = list(R = R.version.string, metafor = ver("metafor"), gsDesign = ver("gsDesign"),
          rpact = ver("rpact"), bayesmeta = ver("bayesmeta")))
nz <- function(x) if (is.null(x) || length(x) == 0 || (is.numeric(x) && is.na(x))) NULL else x

## ---- everything-model vs rma.mv (ML) ------------------------------------------------------------------------
gen_em <- function() {
  repeat {
    nS <- sample(c(3, 4, 6, 8, 12), 1); nT <- sample(1:3, 1); nO <- sample(1:3, 1)
    tau <- sample(c(0, 0.1, 0.3, 0.6), 1)
    full <- expand.grid(s = seq_len(nS), t = seq_len(nT), o = seq_len(nO))
    d <- full[runif(nrow(full)) < sample(c(1, 0.7, 0.5), 1), , drop = FALSE]
    d <- d[order(d$s, d$t, d$o), ]
    if (nrow(d) < 6) next
    d$study <- paste0("S", d$s); d$time <- paste0("T", d$t); d$outcome <- paste0("O", d$o)
    tl <- unique(d$time); ol <- unique(d$outcome)
    X <- cbind(outer(d$outcome, ol, "==") * 1, outer(d$time, tl[-1], "==") * 1)
    if (qr(X)$rank < ncol(X) || nrow(d) <= ncol(X) + 2) next
    d$v <- round(runif(nrow(d), 0.01, 0.15), 6)
    dl <- rnorm(nS, 0, tau)
    d$y <- round(c(-0.3, -0.1, 0.2)[d$o] + c(0, -0.1, 0.15)[d$t] + dl[d$s] + rnorm(nrow(d), 0, sqrt(d$v)), 6)
    return(list(d = d, X = X, tl = tl, ol = ol))
  }
}
em <- list()
for (i in 1:40) {
  g <- gen_em(); d <- g$d
  f <- NULL; used <- NA
  for (ctl in list(list(name = "nlminb rel.tol 1e-12", control = list(rel.tol = 1e-12, iter.max = 2000)),
                   list(name = "nlminb default", control = list()),
                   list(name = "optim BFGS", control = list(optimizer = "optim", optmethod = "BFGS", reltol = 1e-12)),
                   list(name = "optim Nelder-Mead", control = list(optimizer = "optim", optmethod = "Nelder-Mead", reltol = 1e-14, maxit = 5000)))) {
    f <- try(rma.mv(d$y, d$v, mods = g$X, intercept = FALSE, random = ~ 1 | study, data = d, method = "ML", control = ctl$control), silent = TRUE)
    if (!inherits(f, "try-error")) { used <- ctl$name; break }
  }
  if (inherits(f, "try-error")) { em[[length(em) + 1]] <- list(id = i, error = paste("rma.mv did not converge with any of four optimiser settings:", as.character(f))); next }
  nO <- length(g$ol)
  em[[length(em) + 1]] <- list(id = i, study = d$study, time = d$time, outcome = d$outcome, y = d$y, v = d$v,
    outcomes = g$ol, times = g$tl, beta = as.numeric(coef(f)), se = as.numeric(f$se), tau2 = f$sigma2,
    ll = as.numeric(logLik(f)), optimizer = used)
}
R$everything <- em

## ---- sequential-ma and gsdesign vs gsDesign / rpact ---------------------------------------------------------
timings <- list(c(.5, 1), c(1/3, 2/3, 1), c(.25, .5, .75, 1), c(.2, .4, .6, .8, 1), c(.1, .3, .6, 1), c(.15, .35, .5, .8, 1))
seq_out <- list()
# gsDesign's own convergence tolerance: the tightest of 1e-10 ... 1e-6 that it accepts is used and recorded
gs_try <- function(args) {
  for (tl in c(1e-10, 1e-9, 1e-8, 1e-7, 1e-6)) {
    x <- try(do.call(gsDesign, c(args, list(tol = tl))), silent = TRUE)
    if (!inherits(x, "try-error")) { x$tolUsed <- tl; return(x) }
  }
  NULL
}
if (have("gsDesign")) suppressMessages(library(gsDesign))
if (have("rpact")) suppressMessages(library(rpact))
sp_fun <- function(fam, a, t, par = NA) switch(fam,
  OBF = , LDOF = 2 * pnorm(qnorm(1 - a / 2) / sqrt(t), lower.tail = FALSE),
  POCOCK = , LDPocock = a * log(1 + (exp(1) - 1) * t),
  Power = a * t^par,
  HSD = if (abs(par) < 1e-12) a * t else a * (1 - exp(-par * t)) / (1 - exp(-par)))
tot_spend <- function(fam, a, t) if (fam == "OBF") 2 - 2 * pnorm(qnorm(1 - a / 2) / sqrt(t)) else a * log(1 + (exp(1) - 1) * t)
for (tm in timings) for (fam in c("OBF", "POCOCK")) for (a2 in c(0.05, 0.01)) {
  e <- list(timing = tm, family = fam, alpha = a2)
  if (have("gsDesign")) {
    x <- gs_try(list(k = length(tm), test.type = 2, alpha = a2 / 2, beta = 0.2, timing = tm,
                  sfu = if (fam == "OBF") sfLDOF else sfLDPocock))
    if (!is.null(x)) { e$gsDesign <- as.numeric(x$upper$bound); e$gsTol <- x$tolUsed }
  }
  if (have("rpact")) {
    x <- getDesignGroupSequential(sided = 2, alpha = a2, informationRates = tm,
                                  typeOfDesign = if (fam == "OBF") "asOF" else "asP")
    e$rpact <- as.numeric(x$criticalValues)
    # the page's default "total" convention spends tot_spend(t) in total over both sides (written here in base R)
    cum <- pmin(tot_spend(fam, a2, tm), a2); cum[length(cum)] <- a2
    x2 <- getDesignGroupSequential(sided = 2, alpha = a2, informationRates = tm, typeOfDesign = "asUser", userAlphaSpending = cum)
    e$rpact_total <- as.numeric(x2$criticalValues)
  }
  # exact first look: the first bound is the normal quantile of what is spent there (independent of every other look)
  e$first_per <- qnorm(sp_fun(fam, a2 / 2, tm[1]), lower.tail = FALSE)
  e$first_total <- qnorm(sp_fun(fam, a2, tm[1]) / 2, lower.tail = FALSE)
  if (have("gsDesign")) {
    cumf <- pmin(tot_spend(fam, a2, tm), a2) / a2; cumf[length(cumf)] <- 1
    xt <- gs_try(list(k = length(tm), test.type = 2, alpha = a2 / 2, beta = 0.2, timing = tm, sfu = sfPoints, sfupar = cumf))
    if (!is.null(xt)) { e$gsDesign_total <- as.numeric(xt$upper$bound); e$gsTol_total <- xt$tolUsed }
  }
  seq_out[[length(seq_out) + 1]] <- e
}
R$seq <- seq_out

gsd <- list()
sfs <- list(list("LDOF", NA), list("LDPocock", NA), list("Power", 1), list("Power", 2.5), list("HSD", -4), list("HSD", -2))
gsd_cases <- list()
for (tt in 1:4) for (sf in sfs[c(1, 2, 3, 5, 6)]) for (tm in timings[c(1, 3, 4, 5)]) for (beta in c(0.1, 0.2)) {
  gsd_cases[[length(gsd_cases) + 1]] <- list(testType = tt, sfu = sf[[1]], par = sf[[2]], timing = tm, beta = beta, alpha = 0.025)
}
# unequal spending families for upper and lower, and Power 2.5
for (tt in 3:4) gsd_cases[[length(gsd_cases) + 1]] <- list(testType = tt, sfu = "LDOF", par = NA, sfl = "HSD", parl = -2, timing = timings[[3]], beta = 0.1, alpha = 0.025)
gsd_cases[[length(gsd_cases) + 1]] <- list(testType = 1, sfu = "Power", par = 2.5, timing = timings[[4]], beta = 0.1, alpha = 0.025)
sfobj <- function(n) switch(n, LDOF = sfLDOF, LDPocock = sfLDPocock, Power = sfPower, HSD = sfHSD)
for (cs in gsd_cases) {
  if (!have("gsDesign")) break
  sfl <- if (is.null(cs$sfl)) cs$sfu else cs$sfl; parl <- if (is.null(cs$sfl)) cs$par else cs$parl
  args <- list(k = length(cs$timing), test.type = cs$testType, alpha = cs$alpha, beta = cs$beta, timing = cs$timing,
               sfu = sfobj(cs$sfu), sfl = sfobj(sfl))
  if (!is.na(cs$par)) args$sfupar <- cs$par
  if (!is.na(parl)) args$sflpar <- parl
  x <- gs_try(args)
  if (is.null(x)) { cs$error <- "gsDesign did not converge at tol 1e-6 to 1e-10"; gsd[[length(gsd) + 1]] <- cs; next }
  cs$gsTol <- x$tolUsed
  cs$sfl <- sfl; cs$parl <- parl
  cs$upper <- as.numeric(x$upper$bound); cs$upper_spend <- as.numeric(x$upper$spend)
  cs$upper_prob0 <- as.numeric(x$upper$prob[, 1]); cs$upper_prob1 <- as.numeric(x$upper$prob[, 2])
  if (cs$testType > 1) { cs$lower <- as.numeric(x$lower$bound); cs$lower_spend <- as.numeric(x$lower$spend)
    cs$lower_prob0 <- as.numeric(x$lower$prob[, 1]); cs$lower_prob1 <- as.numeric(x$lower$prob[, 2]) }
  cs$nI <- as.numeric(x$n.I)
  if (cs$testType <= 2) cs$first_upper <- qnorm(sp_fun(cs$sfu, cs$alpha, cs$timing[1], cs$par), lower.tail = FALSE)
  if (have("rpact")) {
    tod <- c(LDOF = "asOF", LDPocock = "asP", Power = "asKD", HSD = "asHSD")[[cs$sfu]]
    tob <- c(LDOF = "bsOF", LDPocock = "bsP", Power = "bsKD", HSD = "bsHSD")[[sfl]]
    ra <- list(kMax = length(cs$timing), informationRates = cs$timing, typeOfDesign = tod)
    if (!is.na(cs$par)) ra$gammaA <- cs$par
    if (cs$testType == 2) { ra$sided <- 2; ra$alpha <- 2 * cs$alpha } else { ra$sided <- 1; ra$alpha <- cs$alpha }
    if (cs$testType >= 3) { ra$typeBetaSpending <- tob; ra$beta <- cs$beta; ra$bindingFutility <- (cs$testType == 3); if (!is.na(parl)) ra$gammaB <- parl }
    rp <- try(do.call(getDesignGroupSequential, ra), silent = TRUE)
    if (!inherits(rp, "try-error")) { cs$rp_upper <- as.numeric(rp$criticalValues); if (cs$testType >= 3) cs$rp_lower <- as.numeric(rp$futilityBounds) }
  }
  gsd[[length(gsd) + 1]] <- cs
}
R$gsd <- gsd

## ---- cross-design vs metafor --------------------------------------------------------------------------------
xd <- list()
for (i in 1:40) {
  kr <- sample(2:8, 1); ko <- sample(c(0, 1, 2, 3, 5, 8), 1); tau <- sample(c(0, .1, .3), 1); bias <- sample(c(0, -.15, .2), 1)
  vr <- round(runif(kr, .01, .1), 5); vo <- round(runif(ko, .005, .06), 5)
  yr <- round(-.3 + rnorm(kr, 0, tau) + rnorm(kr, 0, sqrt(vr)), 5)
  yo <- round(-.3 + bias + rnorm(ko, 0, .1) + rnorm(ko, 0, sqrt(vo)), 5)
  y <- c(yr, yo); v <- c(vr, vo); obs <- c(rep(0, kr), rep(1, ko)); n <- length(y)
  e <- list(id = i, y = y, v = v, design = ifelse(obs == 1, "obs", "rct"))
  m <- rma(y, v, method = "DL"); e$naive <- list(mu = as.numeric(m$beta), se = m$se, tau2 = m$tau2, ci_lo = m$ci.lb, ci_hi = m$ci.ub)
  pp <- list()
  for (al in c(0, .25, .5, 1)) {
    keep <- if (al == 0) obs == 0 else rep(TRUE, n); ai <- ifelse(obs[keep] == 1, al, 1)
    t2 <- if (al %in% c(0, 1)) rma(y[keep], v[keep], method = "DL")$tau2 else rma(y[keep], v[keep], method = "GENQ", weights = ai / v[keep])$tau2
    w <- ai / (v[keep] + t2)
    pp[[length(pp) + 1]] <- list(alpha = al, tau2 = t2, mu = sum(w * y[keep]) / sum(w), se = sqrt(1 / sum(w)))
  }
  e$pp <- pp
  mR <- rma(yr, vr, method = "DL"); t2 <- mR$tau2
  db <- list(mu = as.numeric(mR$beta), se = mR$se, tau2 = t2)
  bv <- 0
  if (ko >= 1) {
    bv <- if (ko >= 2) rma(yo, vo + t2, method = "DL")$tau2 else 0
    ff <- rma(y, v + t2 + bv * obs, mods = ~ obs, method = "FE")
    db$deltaObs <- as.numeric(coef(ff)[2]); db$deltaSE <- ff$se[2]; db$biasVar <- bv
  }
  e$db <- db
  if (ko >= 1) {
    dbp <- list()
    for (pr in list(c(0, 0.1), c(-.1, .05), c(.2, 0), c(0, 1))) {
      V <- matrix(0, n, n); diag(V) <- v + t2 + bv * obs
      V[(kr + 1):n, (kr + 1):n] <- V[(kr + 1):n, (kr + 1):n] + pr[2]^2
      ys <- y - pr[1] * obs; Vi <- solve(V); one <- rep(1, n)
      dbp[[length(dbp) + 1]] <- list(mean = pr[1], sd = pr[2], mu = drop(t(one) %*% Vi %*% ys / (t(one) %*% Vi %*% one)), se = sqrt(1 / drop(t(one) %*% Vi %*% one)))
    }
    e$dbp <- dbp
  }
  xd[[length(xd) + 1]] <- e
}
R$crossDesign <- xd

## ---- cross-network: metafor anchor and stream offsets, unit-vector GLS for the synthesis -------------------
xn <- list()
for (i in 1:30) {
  kr <- sample(1:6, 1); ki <- sample(c(0, 1, 2, 4), 1); ko <- sample(c(0, 1, 2, 3, 5), 1); tau <- sample(c(0, .1, .3), 1)
  mk <- function(k, shift, sdb) { v <- round(runif(k, .01, .08), 5); list(v = v, y = round(-.4 + shift + rnorm(k, 0, sdb) + rnorm(k, 0, sqrt(v)), 5)) }
  R1 <- mk(kr, 0, tau); I1 <- mk(ki, .03, .05); O1 <- mk(ko, sample(c(0, -.2, .15), 1), .12)
  t2 <- if (kr >= 2) rma(R1$y, R1$v, method = "DL")$tau2 else 0
  anchor <- if (kr >= 2) rma(R1$y, R1$v, method = "DL") else NULL
  mu_a <- if (kr >= 2) as.numeric(anchor$beta) else R1$y; se_a <- if (kr >= 2) anchor$se else sqrt(R1$v)
  stream <- function(s) {
    k <- length(s$y); r <- list(k = k, delta = 0, s2 = 0)
    if (k >= 1) { res <- s$y - mu_a; d <- rma(res, s$v + t2, method = "FE"); r$delta <- as.numeric(d$beta)
      if (k >= 2) r$s2 <- rma(res, s$v + t2, method = "DL")$tau2 }
    r
  }
  si <- stream(I1); so <- stream(O1)
  # synthesis mean as a procedure on the whole y vector; linear in y, so its coefficients come from unit vectors
  nR <- kr; nI <- ki; nO <- ko; N <- nR + nI + nO
  Vy <- c(R1$v + t2, if (nI >= 2) I1$v + t2 + si$s2 else if (nI == 1) I1$v + t2 else NULL, if (nO >= 2) O1$v + t2 + so$s2 else if (nO == 1) O1$v + t2 else NULL)
  vall <- c(R1$v, I1$v, O1$v)
  muf <- function(y) {
    yR <- y[seq_len(nR)]; yI <- y[nR + seq_len(nI)]; yO <- y[nR + nI + seq_len(nO)]
    wR <- 1 / (R1$v + t2); mR <- sum(wR * yR) / sum(wR)
    ys <- yR; ws <- wR
    adj <- function(yy, vv, s2) { u <- 1 / (vv + t2); dl <- sum(u * (yy - mR)) / sum(u); list(y = yy - dl, w = 1 / (vv + t2 + s2)) }
    if (nI >= 2) { a <- adj(yI, I1$v, si$s2); ys <- c(ys, a$y); ws <- c(ws, a$w) }
    if (nO >= 2) { a <- adj(yO, O1$v, so$s2); ys <- c(ys, a$y); ws <- c(ws, a$w) }
    sum(ws * ys) / sum(ws)
  }
  yall <- c(R1$y, I1$y, O1$y)
  mu_s <- muf(yall); m0 <- muf(rep(0, N))
  coefs <- vapply(seq_len(N), function(j) { e1 <- rep(0, N); e1[j] <- 1; muf(e1) - m0 }, 0)
  var_y <- c(R1$v + t2, if (nI >= 2) I1$v + t2 + si$s2 else I1$v + t2, if (nO >= 2) O1$v + t2 + so$s2 else O1$v + t2)
  se_s <- sqrt(sum(coefs^2 * var_y))
  e <- list(id = i, rct = list(y = R1$y, v = R1$v), ipd = list(y = I1$y, v = I1$v), obs = list(y = O1$y, v = O1$v),
            tau2_rct = t2, mu_anchor = mu_a, se_anchor = se_a, delta_ipd = si$delta, sigma2_ipd = si$s2,
            delta_obs = so$delta, sigma2_obs = so$s2, mu_syn = mu_s, se_syn = se_s)
  if (ki >= 1 && ko >= 1) {   # external bias prior: GLS with a shared stream bias, built as a covariance matrix
    pri <- list(obs = c(-.1, .08), ipd = c(0, .03))
    Vm <- matrix(0, N, N); diag(Vm) <- c(R1$v + t2, I1$v + t2 + si$s2, O1$v + t2 + so$s2)
    iI <- nR + seq_len(nI); iO <- nR + nI + seq_len(nO)
    Vm[iI, iI] <- Vm[iI, iI] + pri$ipd[2]^2; Vm[iO, iO] <- Vm[iO, iO] + pri$obs[2]^2
    ys <- yall; ys[iI] <- ys[iI] - pri$ipd[1]; ys[iO] <- ys[iO] - pri$obs[1]
    Vi <- solve(Vm); one <- rep(1, N); den <- drop(t(one) %*% Vi %*% one)
    e$prior <- list(obs = pri$obs, ipd = pri$ipd, mu = drop(t(one) %*% Vi %*% ys) / den, se = sqrt(1 / den))
  }
  xn[[length(xn) + 1]] <- e
}
R$crossNetwork <- xn

## ---- bma-tau-priors: independent integration over tau, plus bayesmeta ------------------------------------------
dhn <- function(t, s) 2 * dnorm(t, 0, s)
dhc <- function(t, s) 2 * dcauchy(t, 0, s)
dig <- function(t, a, b) { x <- t^2; 2 * t * exp(a * log(b) - lgamma(a) - (a + 1) * log(x) - b / x) }
priors <- list(list(name = "halfNormal(0.5)", f = function(t) dhn(t, .5), up = Inf), list(name = "halfNormal(1.0)", f = function(t) dhn(t, 1), up = Inf),
  list(name = "halfCauchy(0.5)", f = function(t) dhc(t, .5), up = Inf), list(name = "halfCauchy(1.0)", f = function(t) dhc(t, 1), up = Inf),
  list(name = "invGamma(0.1, 0.1)", f = function(t) dig(t, .1, .1), up = Inf), list(name = "uniform(5)", f = function(t) dunif(t, 0, 5), up = 5))
bma <- list()
for (i in 1:12) {
  k <- sample(3:9, 1); tau <- sample(c(0, .1, .3, .6), 1); v <- round(runif(k, .02, .2), 4)
  y <- round(.3 + rnorm(k, 0, tau) + rnorm(k, 0, sqrt(v)), 4)
  loglik <- function(tau_) vapply(tau_, function(tt) { w <- 1 / (v + tt^2); mu <- sum(w * y) / sum(w)
    sum(dnorm(y, mu, sqrt(v + tt^2), log = TRUE)) + 0.5 * log(2 * pi / sum(w)) }, 0)
  per <- list()
  for (p in priors) {
    lo <- -30; hi <- if (is.finite(p$up)) log(p$up) else 300
    brk <- sort(unique(c(lo, pmin(hi, c(-10, -5, -2, 0, 1, 2, 4, 8, 15, 25, 50, 100, 200)), hi))); brk <- brk[brk >= lo & brk <= hi]
    lf <- function(u) { tt <- exp(u); log(pmax(p$f(tt), 1e-300)) + loglik(tt) + u }
    ref <- max(lf(seq(lo, hi, length.out = 4000)))
    integ <- function(g) sum(vapply(seq_len(length(brk) - 1), function(j) integrate(function(u) g(u) * exp(lf(u) - ref), brk[j], brk[j + 1], rel.tol = 1e-10, abs.tol = 1e-14, subdivisions = 2000L, stop.on.error = FALSE)$value, 0))
    Z <- integ(function(u) rep(1, length(u)))
    cond <- function(u) { tt <- exp(u); w <- 1 / (v + tt^2); list(mu = sum(w * y) / sum(w), s2 = 1 / sum(w)) }
    mu1 <- integ(function(u) vapply(u, function(x) cond(x)$mu, 0)) / Z
    m2 <- integ(function(u) vapply(u, function(x) { cc <- cond(x); cc$s2 + (cc$mu - mu1)^2 }, 0)) / Z
    e <- list(name = p$name, muHat = mu1, sePost = sqrt(m2), logMarginalLik = log(Z) + ref)
    if (have("bayesmeta")) {
      bm <- try(suppressWarnings(bayesmeta::bayesmeta(y = y, sigma = sqrt(v), tau.prior = function(t) p$f(t), delta = 1e-3, epsilon = 1e-6)), silent = TRUE)
      if (!inherits(bm, "try-error")) e$bayesmeta <- list(mean = bm$summary["mean", "mu"], sd = bm$summary["sd", "mu"])
    }
    per[[length(per) + 1]] <- e
  }
  lm <- vapply(per, function(q) q$logMarginalLik, 0); wts <- exp(lm - max(lm)); wts <- wts / sum(wts)
  mb <- sum(wts * vapply(per, function(q) q$muHat, 0))
  vb <- sum(wts * vapply(per, function(q) q$sePost^2 + (q$muHat - mb)^2, 0))
  bma[[length(bma) + 1]] <- list(id = i, y = y, v = v, per = per, weights = wts, muBMA = mb, seBMA = sqrt(vb))
}
R$bma <- bma


## ---- multiplicative-nma and poth vs netmeta / poth packages ------------------------------------------------------
R$mnma <- list(); R$poth <- list()
tryCatch({
  if (!have("netmeta")) stop("netmeta not installed")
  suppressMessages(library(netmeta))
  R$versions$netmeta <- ver("netmeta"); R$versions$poth <- ver("poth")
  for (i in 1:25) {
    nt <- sample(4:6, 1); trts <- LETTERS[seq_len(nt)]
    tree <- cbind(2:nt, vapply(2:nt, function(j) sample(seq_len(j - 1), 1), 0L))
    extra <- matrix(t(replicate(sample(2:7, 1), sample(nt, 2))), ncol = 2)
    ed <- rbind(tree, extra); ed <- ed[ed[, 1] != ed[, 2], , drop = FALSE]; ns <- nrow(ed)
    tau <- sample(c(0, .1, .3), 1); tru <- c(0, cumsum(rnorm(nt - 1, -.15, .2))); names(tru) <- trts
    se <- round(runif(ns, .08, .3), 4)
    te <- round(tru[ed[, 1]] - tru[ed[, 2]] + rnorm(ns, 0, tau) + rnorm(ns, 0, se), 4)
    d <- data.frame(studlab = paste0("s", seq_len(ns)), treat1 = trts[ed[, 1]], treat2 = trts[ed[, 2]], TE = as.numeric(te), seTE = se)
    nm <- try(suppressWarnings(suppressMessages(netmeta(TE = d$TE, seTE = d$seTE, treat1 = d$treat1, treat2 = d$treat2, studlab = d$studlab, reference.group = "A", sm = "MD", method.tau = "REML", common = TRUE, random = TRUE))), silent = TRUE)
    if (inherits(nm, "try-error")) { R$mnma_log <- c(R$mnma_log, as.character(nm)); next }
    if (nm$n != nt) { R$mnma_log <- c(R$mnma_log, paste("n treatments", nm$n, "expected", nt)); next }
    phi <- nm$Q / nm$df.Q
    e <- list(id = i, treatments = trts, rows = list(t1 = d$treat1, t2 = d$treat2, y = d$TE, se = d$seTE),
              Q = nm$Q, df = nm$df.Q, phi = phi,
              effect = as.numeric(nm$TE.common[trts, "A"]), se_fe = as.numeric(nm$seTE.common[trts, "A"]))
    R$mnma[[length(R$mnma) + 1]] <- e
    if (nm$df.Q > 0 || TRUE) {
      nr <- try(suppressWarnings(netrank(nm, small.values = "undesirable")), silent = TRUE)
      if (!inherits(nr, "try-error")) {
        ps <- as.numeric(nr$ranking.common); pv <- if (have("poth")) try(poth::poth(nr), silent = TRUE) else structure("no poth", class = "try-error")
        if (i == 1 && !inherits(pv, "try-error")) { cat("poth() returns:\n"); print(str(pv, max.level = 1)) }
        cand <- NA_real_
        if (!inherits(pv, "try-error")) cand <- if (is.numeric(pv) && length(pv) == 1) as.numeric(pv) else if (!is.null(pv$poth.random)) as.numeric(pv$poth.random) else if (!is.null(pv$random)) as.numeric(pv$random) else if (!is.null(pv$poth)) as.numeric(pv$poth) else NA_real_
        n <- length(ps)
        R$poth[[length(R$poth) + 1]] <- list(id = i, pscores = ps, poth_pkg = cand,
          poth_formula = 3 * ((1 - n) / (n + 1) + 4 * (n - 1) / (n * (n + 1)) * sum(ps^2)))
      }
    }
  }
}, error = function(e) R$mnma_error <<- conditionMessage(e))

## ---- rmst-ma: per-study RMST differences from survRM2::rmst2 on simulated data, pooled by metafor -----------------------
R$rmst <- list()
tryCatch({
  if (!have("survRM2")) stop("survRM2 not installed")
  R$versions$survRM2 <- ver("survRM2")
  for (i in 1:20) {
    k <- sample(3:9, 1); tau_tr <- 12; hr <- exp(rnorm(1, -0.3, 0.1)); het <- sample(c(0, .15, .3), 1)
    d <- numeric(k); se <- numeric(k)
    for (j in seq_len(k)) {
      n <- sample(80:250, 1); arm <- rep(0:1, each = n); lam0 <- 0.08
      tt <- rexp(2 * n, lam0 * ifelse(arm == 1, hr * exp(rnorm(1, 0, het)), 1)); cc <- runif(2 * n, 6, 40)
      tm <- pmin(tt, cc); ev <- as.numeric(tt <= cc)
      f <- survRM2::rmst2(tm, ev, arm, tau = tau_tr)
      r1 <- f$RMST.arm1$rmst; r0 <- f$RMST.arm0$rmst
      d[j] <- unname(r1["Est."] - r0["Est."]); se[j] <- unname(sqrt(r1["se"]^2 + r0["se"]^2))
    }
    e <- list(id = i, diff = d, se = se, pools = list())
    for (m in c("REML", "PM", "DL", "FE")) {
      fit <- try(rma(d, sei = se, method = m, control = list(threshold = 1e-12, maxiter = 10000)), silent = TRUE)
      if (inherits(fit, "try-error")) next
      e$pools[[length(e$pools) + 1]] <- list(method = m, mu = as.numeric(fit$beta), se = fit$se, tau2 = fit$tau2, ciLo = fit$ci.lb, ciHi = fit$ci.ub)
    }
    v <- se^2
    fpm <- function(t2) { w <- 1 / (v + t2); mu <- sum(w * d) / sum(w); sum(w * (d - mu)^2) - (k - 1) }
    t2 <- if (fpm(0) <= 0) 0 else uniroot(fpm, c(0, 1e4), tol = 1e-14)$root
    w <- 1 / (v + t2); mu <- sum(w * d) / sum(w); sem <- sqrt(1 / sum(w))
    e$pm_exact <- list(tau2 = t2, mu = mu, se = sem, ciLo = mu - qnorm(.975) * sem, ciHi = mu + qnorm(.975) * sem)
    R$rmst[[length(R$rmst) + 1]] <- e
  }
}, error = function(e) R$rmst_error <<- conditionMessage(e))

write(toJSON(R, digits = NA, auto_unbox = TRUE, na = "null", null = "null"), out)
cat("wrote", out, "\n")
