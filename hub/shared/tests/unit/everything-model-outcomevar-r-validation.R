# everything-model with outcome-specific between-study variances: archived R reference (metafor).
# Model: y = mu_outcome + gamma_time + delta_{study,outcome} + e, delta ~ N(0, tau2_outcome) independent across outcomes,
# one effect per (study, outcome) shared by that study's time periods; ML.
#   rma.mv(yi, vi, mods = X, intercept = FALSE, random = ~ outcome | study, struct = "DIAG", method = "ML")
# X = one indicator per outcome, then one per time period after the first. 
# Cases: 70 generated datasets (2-3 outcomes with different true tau, 1-3 time periods, 4-20 studies, up to 70% missing
# cells, effect scales 1e-3 to 1e3) and 6 real data sets from metadat (berkey1998, kalaian1996, riley2003, cannon2006,
# dagostino1998, ishak2007; sampling covariances between outcomes are not used: vi is the diagonal, as on the page).
# For each case the reference is the best of rma.mv() and an independent optimiser (optim L-BFGS-B on the block likelihood
# from one start, with the rma.mv solution as a second candidate); "ll" is its log-likelihood, "beta", "tau2" its estimates.
# Run: Rscript everything-model-outcomevar-r-validation.R > everything-model-outcomevar-r-validation.json
suppressMessages({ library(metafor); library(metadat) })
set.seed(20261221)
num <- function(x) { if (is.null(x) || length(x) == 0 || is.na(x)) "null" else format(x, digits = 17) }
arr <- function(x) paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")
sarr <- function(x) paste0("[", paste0('"', x, '"', collapse = ","), "]")

blocks_ll <- function(d, X, t2o, ol) {          # exact ML log-likelihood at the GLS beta for variances t2o (named by outcome)
  key <- paste(d$study, d$outcome); idx <- split(seq_len(nrow(d)), factor(key, levels = unique(key)))
  p <- ncol(X); A <- matrix(0, p, p); B <- numeric(p)
  for (i in idx) { t2 <- t2o[[d$outcome[i[1]]]]; w <- 1 / d$v[i]; S <- sum(w); cc <- t2 / (1 + t2 * S)
    Xi <- X[i, , drop = FALSE]; u <- colSums(Xi * w)
    A <- A + crossprod(Xi * sqrt(w)) - cc * tcrossprod(u); B <- B + colSums(Xi * w * d$y[i]) - cc * u * sum(w * d$y[i]) }
  beta <- tryCatch(drop(solve(A, B)), error = function(e) NULL); if (is.null(beta)) return(list(ll = -Inf))
  ll <- 0
  for (i in idx) { t2 <- t2o[[d$outcome[i[1]]]]; w <- 1 / d$v[i]; S <- sum(w); e <- d$y[i] - drop(X[i, , drop = FALSE] %*% beta); r <- sum(w * e)
    ll <- ll - 0.5 * (length(i) * log(2 * pi) + sum(log(d$v[i])) + log1p(t2 * S) + sum(w * e^2) - t2 / (1 + t2 * S) * r^2) }
  list(ll = ll, beta = beta, cov = solve(A))
}
fitcase <- function(d) {
  ol <- unique(d$outcome); tl <- unique(d$time)
  X <- cbind(outer(d$outcome, ol, "==") * 1, outer(d$time, tl[-1], "==") * 1)
  if (qr(X)$rank < ncol(X) || nrow(d) <= ncol(X) + 1) return(NULL)
  f <- tryCatch(suppressWarnings(rma.mv(y, v, mods = X, intercept = FALSE, random = ~ outcome | study, struct = "DIAG", data = d, method = "ML",
                                        control = list(optimizer = "nlminb", rel.tol = 1e-10))), error = function(e) NULL)
  cand <- list()
  scl <- diff(range(d$y))^2 + max(d$v)
  starts <- list(rep(0.01 * scl, length(ol)))
  if (!is.null(f)) starts[[4]] <- pmax(as.numeric(f$tau2), 0)
  for (s0 in starts) {
    o <- tryCatch(optim(sqrt(s0), function(par) { t2 <- setNames(par^2, ol); -blocks_ll(d, X, t2, ol)$ll }, method = "L-BFGS-B", lower = rep(0, length(ol)),
                        control = list(factr = 1e3, pgtol = 0, maxit = 400, parscale = rep(sqrt(scl), length(ol)))), error = function(e) NULL)
    if (!is.null(o)) cand[[length(cand) + 1]] <- list(t2 = setNames(o$par^2, ol), ll = -o$value)
  }
  if (!is.null(f)) cand[[length(cand) + 1]] <- list(t2 = setNames(pmax(as.numeric(f$tau2), 0), ol), ll = as.numeric(logLik(f)))
  cand[[length(cand) + 1]] <- list(t2 = setNames(rep(0, length(ol)), ol), ll = blocks_ll(d, X, setNames(rep(0, length(ol)), ol), ol)$ll)
  # evaluate every candidate with the exact GLS likelihood, keep the best
  cand <- lapply(cand, function(cd) { z <- blocks_ll(d, X, cd$t2, ol); cd$ll <- z$ll; cd$beta <- z$beta; cd$cov <- z$cov; cd })
  best <- cand[[which.max(vapply(cand, function(z) z$ll, 0))]]
  list(ol = ol, tl = tl, best = best, rma = f)
}
emit <- function(id, name, d) {
  z <- fitcase(d); if (is.null(z)) return(NULL)
  ol <- z$ol; tl <- z$tl; b <- z$best; se <- sqrt(diag(b$cov))
  rm <- if (is.null(z$rma)) "null" else sprintf('{"ll":%s,"tau2":%s,"beta":%s,"se":%s}', num(logLik(z$rma)), arr(z$rma$tau2), arr(z$rma$beta), arr(z$rma$se))
  sprintf('{"id":%d,"name":"%s","study":%s,"time":%s,"outcome":%s,"y":%s,"v":%s,"ol":%s,"tl":%s,"best":{"ll":%s,"tau2":%s,"beta":%s,"se":%s},"rma":%s}',
          id, name, sarr(d$study), sarr(d$time), sarr(d$outcome), arr(d$y), arr(d$v), sarr(ol), sarr(tl), num(b$ll), arr(b$t2[ol]), arr(b$beta), arr(se), rm)
}
gen <- function() {
  repeat {
    nS <- sample(c(4, 6, 8, 12, 20), 1); nT <- sample(1:3, 1); nO <- sample(2:3, 1)
    scale <- 10^sample(c(-3, 0, 0, 0, 3), 1); tau <- sample(c(0, 0.05, 0.2, 0.5, 1), nO, replace = TRUE)
    full <- expand.grid(s = seq_len(nS), t = seq_len(nT), o = seq_len(nO))
    d <- full[runif(nrow(full)) < sample(c(1, 0.7, 0.4), 1), , drop = FALSE]; d <- d[order(d$s, d$t, d$o), ]
    if (nrow(d) < 8 || any(table(factor(d$o, 1:nO)) < 3)) next
    d$study <- paste0("S", d$s); d$time <- paste0("T", d$t); d$outcome <- paste0("O", d$o)
    d$v <- signif(runif(nrow(d), 0.004, 0.15) * scale^2, 12)
    dl <- matrix(rnorm(nS * nO), nS, nO) * rep(tau, each = nS)
    d$y <- signif((c(-0.3, -0.1, 0.2)[d$o] + c(0, -0.1, 0.15)[d$t] + dl[cbind(d$s, d$o)]) * scale + rnorm(nrow(d), 0, sqrt(d$v)), 12)
    return(d)
  }
}
out <- character(0); id <- 0
for (k in 1:70) { id <- id + 1; r <- emit(id, "seeded", gen()); if (!is.null(r)) out <- c(out, r) }
real <- list()
real$berkey1998 <- with(dat.berkey1998, data.frame(study = as.character(trial), time = "T1", outcome = outcome, y = yi, v = vi))
real$kalaian1996 <- with(dat.kalaian1996, data.frame(study = as.character(study), time = "T1", outcome = outcome, y = yi, v = vi))
real$riley2003 <- with(dat.riley2003, data.frame(study = as.character(study), time = "T1", outcome = as.character(outcome), y = yi, v = vi))
cn <- dat.cannon2006; rr <- list()
for (e in 1:6) { es <- escalc(measure = "OR", ai = cn[[paste0("ep", e, "t")]], n1i = cn$nt, ci = cn[[paste0("ep", e, "c")]], n2i = cn$nc, add = 1/2, to = "all")
  rr[[e]] <- data.frame(study = as.character(cn$trial), time = "T1", outcome = paste0("ep", e), y = as.numeric(es$yi), v = as.numeric(es$vi)) }
real$cannon2006 <- do.call(rbind, rr)
dg <- dat.dagostino1998; es <- escalc(measure = "SMD", m1i = dg$mt, sd1i = dg$sdt, n1i = dg$nt, m2i = dg$mc, sd2i = dg$sdc, n2i = dg$nc)
real$dagostino1998 <- data.frame(study = as.character(dg$study), time = "T1", outcome = as.character(dg$outcome), y = as.numeric(es$yi), v = as.numeric(es$vi))
ik <- dat.ishak2007; rr <- list()
for (tt in 1:4) rr[[tt]] <- data.frame(study = as.character(ik$study), time = paste0("T", tt), outcome = "SBP", y = ik[[paste0("y", tt, "i")]], v = ik[[paste0("v", tt, "i")]])
real$ishak2007 <- do.call(rbind, rr)
for (nm in names(real)) { d <- real[[nm]]; d <- d[is.finite(d$y) & is.finite(d$v) & d$v > 0, ]; d <- d[order(d$study, d$time, d$outcome), ]; id <- id + 1
  r <- emit(id, nm, d); if (!is.null(r)) out <- c(out, r) else cat("skipped", nm, "\n", file = stderr()) }
cat('{"R":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")), '","cases":[', paste(out, collapse = ","), ']}\n', sep = "")
