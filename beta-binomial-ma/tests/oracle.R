# Oracle for beta-binomial-ma (see ../VALIDATION_PROTOCOL.md).
#   Rscript --vanilla oracle.R cases.json oracle.json
# Writes, for every corpus case: the independent reference (IND: the beta-binomial log-likelihood written with
# lbeta, maximised over (b0, b1) by optim/BFGS with an analytic gradient for each rho on a dense grid, refined
# with optimize; profile CI of b1 by uniroot), aod::betabin, glmmTMB(family = betabinomial) and, as a contrast,
# metafor::rma.glmm UM.FS / CM.EL. R and package versions are recorded in the JSON.
lib <- Sys.getenv("R_LIBS_USER"); if (nzchar(lib)) .libPaths(c(lib, .libPaths()))
suppressMessages({ library(jsonlite); library(metadat); library(aod); library(glmmTMB); library(metafor) })
args <- commandArgs(TRUE)
syn <- fromJSON(args[1], simplifyVector = FALSE)

as_rows <- function(yT, nT, yC, nC) lapply(seq_along(yT), function(i) c(yT[i], nT[i], yC[i], nC[i]))
real <- list()
d <- dat.nissen2007
real$nissen_mi    <- as_rows(d$treat.infarction, d$treat.total, d$cont.infarction, d$cont.total)
real$nissen_death <- as_rows(d$treat.death, d$treat.total, d$cont.death, d$cont.total)
d <- dat.axfors2021
real$axfors <- as_rows(d$hcq_arm_event, d$hcq_arm_total, d$control_arm_event, d$control_arm_total)
for (nm in c("li2007", "egger2001", "hine1989", "lee2004")) { d <- get(paste0("dat.", nm)); real[[nm]] <- as_rows(d$ai, d$n1i, d$ci, d$n2i) }
d <- dat.damico2009; real$damico2009 <- as_rows(d$xt, d$nt, d$xc, d$nc)
d <- dat.gurusamy2011
tr <- d[d$treatment == "Aprotonin", ]; co <- d[d$treatment == "Control/Placebo", ]
both <- intersect(tr$study, co$study)
gur_omitted <- setdiff(union(tr$study, co$study), both)
tr <- tr[match(both, tr$study), ]; co <- co[match(both, co$study), ]
real$gurusamy2011 <- as_rows(tr$death, tr$n, co$death, co$n)

cases <- c(real, syn[setdiff(names(syn), "_format")])
fit_names <- c(names(real), "syn_dz", "syn_k2", "syn_boundary", "syn_overdisp", "syn_one_informative", "syn_sparse_ci")
ref_names <- c("ref_no_events", "ref_sep_T", "ref_sep_all", "ref_nonint", "ref_events_gt_n", "ref_negative")

long <- function(rows) {
  m <- do.call(rbind, lapply(rows, unlist))
  data.frame(y = c(m[, 1], m[, 3]), n = c(m[, 2], m[, 4]), trt = rep(c(1, 0), each = nrow(m)))
}

# ---- IND: independent likelihood (lbeta form; rho = 0 is the binomial) ----
ll_ind <- function(D, b0, b1, rho) {
  mu <- plogis(b0 + b1 * D$trt)
  if (rho <= 0) return(sum(dbinom(D$y, D$n, mu, log = TRUE)))
  t <- (1 - rho) / rho; a <- mu * t; b <- (1 - mu) * t
  sum(lchoose(D$n, D$y) + lbeta(D$y + a, D$n - D$y + b) - lbeta(a, b))
}
gr_ind <- function(D, b0, b1, rho) {   # d ll / d(b0, b1)
  mu <- plogis(b0 + b1 * D$trt)
  if (rho <= 0) s <- D$y - D$n * mu else {
    t <- (1 - rho) / rho; a <- mu * t; b <- (1 - mu) * t
    da <- digamma(D$y + a) - digamma(D$n + t) - digamma(a) + digamma(t)
    db <- digamma(D$n - D$y + b) - digamma(D$n + t) - digamma(b) + digamma(t)
    s <- t * (da - db) * mu * (1 - mu)
  }
  c(sum(s), sum(s * D$trt))
}
inner <- function(D, rho, start, fix_b1 = NULL) {
  if (is.null(fix_b1)) {
    o <- optim(start, function(p) -ll_ind(D, p[1], p[2], rho), function(p) -gr_ind(D, p[1], p[2], rho),
               method = "BFGS", control = list(reltol = 1e-14, maxit = 5000))
    o <- optim(o$par, function(p) -ll_ind(D, p[1], p[2], rho), function(p) -gr_ind(D, p[1], p[2], rho),
               method = "BFGS", control = list(reltol = 1e-15, maxit = 5000))
    list(par = o$par, ll = -o$value)
  } else {
    o <- optimize(function(b0) -ll_ind(D, b0, fix_b1, rho), start[1] + c(-15, 15), tol = 1e-12)
    list(par = c(o$minimum, fix_b1), ll = -o$objective)
  }
}
rho_grid <- c(0, exp(seq(log(1e-6), log(0.95), length.out = 400)))
ind_max <- function(D, start, fix_b1 = NULL, grid = rho_grid) {
  vals <- numeric(length(grid)); par <- start
  for (i in seq_along(grid)) { r <- inner(D, grid[i], par, fix_b1); vals[i] <- r$ll; par <- r$par }
  j <- which.max(vals)
  lo <- max(grid[max(1, j - 1)], 1e-6); hi <- grid[min(length(grid), j + 1)]  # amendment A1: optimize never enters (0, 1e-6)
  st <- inner(D, grid[j], start, fix_b1)$par
  o <- optimize(function(r) -inner(D, r, st, fix_b1)$ll, c(lo, hi), tol = 1e-12)
  cand <- list(list(rho = grid[j], fit = inner(D, grid[j], st, fix_b1)), list(rho = o$minimum, fit = inner(D, o$minimum, st, fix_b1)))
  if (j <= 2) cand[[3]] <- list(rho = 0, fit = inner(D, 0, st, fix_b1))
  best <- cand[[which.max(sapply(cand, function(cc) cc$fit$ll))]]
  list(b0 = best$fit$par[1], b1 = best$fit$par[2], rho = best$rho, ll = best$fit$ll)
}
ind_case <- function(rows) {
  D <- long(rows)
  st <- c(qlogis((sum(D$y[D$trt == 0]) + 0.5) / (sum(D$n[D$trt == 0]) + 1)), 0)
  m <- ind_max(D, st)
  # SE: numerical Hessian (central differences of the analytic gradient in b; full 3-parameter when rho > 0)
  if (m$rho > 0) {
    f <- function(p) -ll_ind(D, p[1], p[2], p[3])
    H <- optimHess(c(m$b0, m$b1, m$rho), f, control = list(ndeps = c(1e-5, 1e-5, min(1e-5, m$rho / 10))))
  } else {
    mu <- plogis(m$b0 + m$b1 * D$trt); w <- D$n * mu * (1 - mu)
    H <- matrix(c(sum(w), sum(w * D$trt), sum(w * D$trt), sum(w * D$trt)), 2)
  }
  se_b1 <- sqrt(solve(H)[2, 2])
  # profile CI for b1 (b0 and rho re-maximised); coarse rho grid for the inner maximisation
  pg <- c(0, exp(seq(log(1e-6), log(0.95), length.out = 80)))
  target <- m$ll - qchisq(0.95, 1) / 2
  prof <- function(b1) ind_max(D, c(m$b0, b1), fix_b1 = b1, grid = pg)$ll - target
  bound <- function(dir) {
    far <- m$b1 + dir * 30
    if (prof(far) > 0) return(dir * Inf)
    uniroot(prof, sort(c(m$b1, far)), tol = 1e-10)$root
  }
  list(b0 = m$b0, b1 = m$b1, rho = m$rho, ll = m$ll, se_b1 = se_b1, prof_lo = bound(-1), prof_hi = bound(1),
       ll_at_zero = ind_max(D, c(m$b0, 0), fix_b1 = 0, grid = pg)$ll)
}

capture <- function(expr) {
  w <- character(0)
  v <- withCallingHandlers(tryCatch(expr, error = function(e) structure(list(msg = conditionMessage(e)), class = "oracle_err")),
                           warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") })
  list(value = v, warnings = w)
}
num <- function(x) if (is.null(x) || length(x) == 0 || !is.finite(x)) NA else unname(x)

run_aod <- function(rows) {
  D <- long(rows)
  r <- capture(betabin(cbind(y, n - y) ~ trt, ~ 1, data = D))
  if (inherits(r$value, "oracle_err")) return(list(error = r$value$msg, warnings = r$warnings))
  f <- r$value; p <- f@param; V <- f@varparam
  se <- if (!is.null(V) && all(dim(V) >= 2)) sqrt(V[2, 2]) else NA
  b0 <- num(p[1]); b1 <- num(p[2]); phi <- num(p[length(p)])
  list(b0 = b0, b1 = b1, rho = phi, se_b1 = num(se), logL = num(f@logL), code = num(f@code), warnings = r$warnings,
       ll_ind = if (all(is.finite(c(b0, b1, phi))) && phi >= 0 && phi < 1) ll_ind(D, b0, b1, phi) else NA)
}
run_tmb <- function(rows, profile = TRUE) {
  D <- long(rows)
  r <- capture(glmmTMB(cbind(y, n - y) ~ trt, family = betabinomial, data = D))
  if (inherits(r$value, "oracle_err")) return(list(error = r$value$msg, warnings = r$warnings))
  f <- r$value; b <- fixef(f)$cond
  se <- tryCatch(sqrt(vcov(f)$cond[2, 2]), error = function(e) NA)
  th <- tryCatch(sigma(f), error = function(e) NA); rho <- 1 / (1 + th)
  out <- list(b0 = num(b[1]), b1 = num(b[2]), theta = num(th), rho = num(rho), se_b1 = num(se),
              logLik = num(as.numeric(logLik(f))), convergence = num(f$fit$convergence),
              pdHess = isTRUE(f$sdr$pdHess), warnings = r$warnings)
  out$ll_ind <- if (all(is.finite(c(out$b0, out$b1, out$rho)))) ll_ind(D, out$b0, out$b1, out$rho) else NA
  if (profile) {
    p <- capture(confint(f, parm = "trt", method = "profile"))
    if (inherits(p$value, "oracle_err")) out$profile <- list(error = p$value$msg, warnings = p$warnings)
    else out$profile <- list(lo = num(p$value[1, 1]), hi = num(p$value[1, 2]), warnings = p$warnings)
  }
  out
}
run_rma <- function(rows) {
  m <- do.call(rbind, lapply(rows, unlist)); res <- list()
  for (mod in c("UM.FS", "CM.EL")) {
    r <- capture(rma.glmm(measure = "OR", ai = m[, 1], n1i = m[, 2], ci = m[, 3], n2i = m[, 4], model = mod))
    res[[mod]] <- if (inherits(r$value, "oracle_err")) list(error = r$value$msg, warnings = r$warnings) else
      list(b1 = num(r$value$beta[1]), se_b1 = num(r$value$se), tau2 = num(r$value$tau2), k = r$value$k, warnings = r$warnings)
  }
  res
}

out <- list(meta = list(R = R.version.string, aod = as.character(packageVersion("aod")),
                        glmmTMB = as.character(packageVersion("glmmTMB")), metafor = as.character(packageVersion("metafor")),
                        metadat = as.character(packageVersion("metadat")), date = format(Sys.time(), "%Y-%m-%d %H:%M"),
                        host = Sys.info()[["nodename"]], gurusamy_omitted = gur_omitted,
                        # does aod 1.3.3 offer a profile-likelihood CI for betabin fits (class glimML)?
                        aod_profile_method = existsMethod("profile", "glimML") || !is.null(getS3method("profile", "glimML", optional = TRUE)),
                        aod_confint_equals_wald = local({ D <- long(cases$syn_dz); f <- betabin(cbind(y, n - y) ~ trt, ~ 1, data = D)
                          ci <- suppressMessages(confint(f)); w <- coef(f)[2] + c(-1, 1) * qnorm(0.975) * sqrt(vcov(f)[2, 2])
                          isTRUE(all.equal(unname(ci[2, ]), unname(w), tolerance = 1e-8)) })),
            cases = cases[c(fit_names, ref_names)], fits = list(), refusals = list())
for (nm in fit_names) {
  t0 <- Sys.time()
  out$fits[[nm]] <- list(ind = ind_case(cases[[nm]]), aod = run_aod(cases[[nm]]), tmb = run_tmb(cases[[nm]]), rma = run_rma(cases[[nm]]))
  cat(sprintf("%-20s IND b1=%.7f rho=%.6f ll=%.6f | aod b1=%s | tmb b1=%s  (%.0fs)\n", nm, out$fits[[nm]]$ind$b1,
      out$fits[[nm]]$ind$rho, out$fits[[nm]]$ind$ll, format(out$fits[[nm]]$aod$b1), format(out$fits[[nm]]$tmb$b1),
      as.numeric(Sys.time() - t0, units = "secs")))
}
for (nm in ref_names) {
  out$refusals[[nm]] <- list(aod = run_aod(cases[[nm]]), tmb = run_tmb(cases[[nm]], profile = FALSE))
  cat(nm, "aod:", if (!is.null(out$refusals[[nm]]$aod$error)) "error" else format(out$refusals[[nm]]$aod$b1),
      "| tmb:", if (!is.null(out$refusals[[nm]]$tmb$error)) "error" else format(out$refusals[[nm]]$tmb$b1), "\n")
}
write_json(out, args[2], auto_unbox = TRUE, digits = NA, pretty = TRUE, na = "null")
