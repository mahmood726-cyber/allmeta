# Independent R fits for the seven-model ML/BIC comparison and the trial-sequential boundaries.
# usage: Rscript r_bic_tsa.R page.json cases.json out.json
suppressMessages({library(jsonlite); library(metafor); library(gsDesign); library(numDeriv)})
args <- commandArgs(TRUE)
page  <- fromJSON(args[1], simplifyVector = TRUE)
cases <- fromJSON(args[2], simplifyVector = TRUE)
out <- list(versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor")),
                            gsDesign = as.character(packageVersion("gsDesign")),
                            rpact = if (requireNamespace("rpact", quietly = TRUE)) as.character(packageVersion("rpact")) else NA),
            bic = list(), bic_metafor = list(), tsa = list())

lnorm <- function(y, m, v) -0.5 * (log(2 * pi * v) + (y - m)^2 / v)

# ---- own ML fits (no metafor) -------------------------------------------------------------------------------
fit_re <- function(y, v) {
  k <- length(y)
  prof <- function(t) { V <- v + t; w <- 1 / V; m <- sum(w * y) / sum(w); list(V = V, w = w, m = m) }
  score <- function(t) { p <- prof(t); 0.5 * sum((y - p$m)^2 / p$V^2 - 1 / p$V) }   # d profile logLik / d tau2
  t <- 0
  if (score(0) > 0) { hi <- 1; while (score(hi) > 0) hi <- hi * 2; t <- uniroot(score, c(0, hi), tol = 1e-15, maxiter = 1000)$root }
  p <- prof(t)
  ll <- sum(lnorm(y, p$m, p$V))
  list(theta = p$m, se = sqrt(1 / sum(p$w)), ll = ll, bic = -2 * ll + 2 * log(k), tau2 = t)
}
fit_fe <- function(y, v) {
  k <- length(y); w <- 1 / v; m <- sum(w * y) / sum(w); ll <- sum(lnorm(y, m, v))
  list(theta = m, se = sqrt(1 / sum(w)), ll = ll, bic = -2 * ll + log(k))
}
fit_wls <- function(y, v, x) {            # y ~ N(b0 + b1 x, v): ML = WLS with weights 1/v, covariance (X'WX)^-1
  k <- length(y); X <- cbind(1, x); W <- diag(1 / v, k)
  C <- solve(t(X) %*% W %*% X); b <- as.vector(C %*% t(X) %*% W %*% y)
  ll <- sum(lnorm(y, as.vector(X %*% b), v))
  list(theta = b[1], se = sqrt(C[1, 1]), ll = ll, bic = -2 * ll + 2 * log(k), slope = b[2])
}
fit_null <- function(y, v) { ll <- sum(lnorm(y, 0, v)); list(theta = 0, se = 0, ll = ll, bic = -2 * ll) }
fit_nullhet <- function(y, v) {
  k <- length(y); f <- function(lt) sum(lnorm(y, 0, v + exp(lt)))
  o <- optimize(f, c(log(min(v)) - 14, log(4 * max(c(y^2, v)))), maximum = TRUE, tol = 1e-13)
  t <- exp(o$maximum); if (f(-Inf) >= o$objective) t <- 0
  ll <- sum(lnorm(y, 0, v + t))
  list(theta = 0, se = 0, ll = ll, bic = -2 * ll + log(k), tau2 = t)
}
# Vevea-Hedges step selection model, two-sided p, cut points .05 and .10, weights 1 / .75 / .6 (fixed), ML in (mu, tau2)
fit_sel <- function(y, v, delta = c(1, 0.75, 0.6), steps = c(0.05, 0.10)) {
  k <- length(y); sd <- sqrt(v); c1 <- qnorm(1 - steps[1] / 2); c2 <- qnorm(1 - steps[2] / 2)
  p <- 2 * pnorm(-abs(y / sd)); w <- ifelse(p <= steps[1], delta[1], ifelse(p <= steps[2], delta[2], delta[3]))
  ll <- function(par) {
    mu <- par[1]; t <- par[2]; s <- sqrt(v + t)
    Pout <- function(c) pnorm((-c * sd - mu) / s) + pnorm((mu - c * sd) / s)          # P(|Y| >= c sd)
    P1 <- Pout(c1); P2 <- Pout(c2) - Pout(c1); P3 <- 1 - Pout(c2)
    A <- delta[1] * P1 + delta[2] * P2 + delta[3] * P3
    sum(log(w) + lnorm(y, mu, s^2) - log(A))
  }
  best <- NULL
  for (m0 in c(mean(y), 0, median(y))) for (t0 in c(0.01, 0.1, 0.5)) {
    o <- tryCatch(nlminb(c(m0, t0), function(par) -ll(par), lower = c(-Inf, 0), upper = c(Inf, Inf),
                         control = list(rel.tol = 1e-14, x.tol = 1e-12, eval.max = 2000, iter.max = 2000)), error = function(e) NULL)
    if (!is.null(o) && (is.null(best) || o$objective < best$objective)) best <- o
  }
  mu <- best$par[1]; t <- best$par[2]
  if (t < 1e-9) { t <- 0; f1 <- function(m) ll(c(m, 0)); o1 <- optimize(f1, c(mu - 1, mu + 1), maximum = TRUE, tol = 1e-13); mu <- o1$maximum
                  H <- hessian(function(m) ll(c(m, 0)), mu, method.args = list(r = 6)); se <- sqrt(-1 / H[1, 1]) }
  else { H <- hessian(ll, c(mu, t), method.args = list(r = 6)); se <- sqrt(-solve(H)[1, 1]) }
  l <- ll(c(mu, t))
  list(theta = mu, se = se, ll = l, bic = -2 * l + 2 * log(k), tau2 = t)
}

average <- function(models) {
  bic <- sapply(models, function(m) m$bic); d <- bic - min(bic); w <- exp(-0.5 * d); w <- w / sum(w)
  th <- sapply(models, function(m) m$theta); se <- sapply(models, function(m) m$se)
  tma <- sum(w * th); sema <- sqrt(sum(w * se^2) + sum(w * (th - tma)^2))
  eff <- names(models) != "Null (no effect)" & names(models) != "Null, heterogeneous (no effect)"
  bias <- names(models) %in% c("PET", "PEESE", "Selection")
  S <- sum(w[!eff]); pe <- sum(w[eff])
  for (i in seq_along(models)) models[[i]]$weight <- w[i]
  list(theta = tma, se = sema, pEffect = pe, pBias = sum(w[bias]),
       bf10 = (1 - S) / S / (sum(eff) / sum(!eff)), models = models)
}

for (nm in names(cases$bic)) {
  y <- cases$bic[[nm]]$yi; v <- cases$bic[[nm]]$vi; se <- sqrt(v)
  models <- list("RE (no bias)" = fit_re(y, v), "FE (no bias)" = fit_fe(y, v), "PET" = fit_wls(y, v, se),
                 "PEESE" = fit_wls(y, v, v), "Selection" = fit_sel(y, v), "Null (no effect)" = fit_null(y, v),
                 "Null, heterogeneous (no effect)" = fit_nullhet(y, v))
  out$bic[[nm]] <- average(models)
  # metafor cross-check of the same fits
  re <- rma(y, v, method = "ML", control = list(threshold = 1e-12, maxiter = 5000))
  fe <- rma(y, v, method = "FE")
  pet <- rma(y, v, mods = ~ se, method = "FE"); peese <- rma(y, v, mods = ~ v, method = "FE")
  mf <- list("RE (no bias)" = list(theta = unname(coef(re)), se = re$se, ll = as.numeric(logLik(re))),
             "FE (no bias)" = list(theta = unname(coef(fe)), se = fe$se, ll = as.numeric(logLik(fe))),
             "PET" = list(theta = unname(coef(pet)[1]), se = pet$se[1], ll = as.numeric(logLik(pet))),
             "PEESE" = list(theta = unname(coef(peese)[1]), se = peese$se[1], ll = as.numeric(logLik(peese))))
  sel <- tryCatch(selmodel(re, type = "stepfun", steps = c(0.05, 0.10, 1), delta = c(1, 0.75, 0.6), alternative = "two.sided", control = list(optimizer = "nlminb", rel.tol = 1e-12, x.tol = 1e-12, iter.max = 5000, eval.max = 5000)), error = function(e) e)
  if (!inherits(sel, "error")) mf[["Selection"]] <- list(theta = unname(coef(sel)[1]), se = sel$se[1], ll = as.numeric(logLik(sel)))
  else mf[["Selection"]] <- list(error = conditionMessage(sel))
  out$bic_metafor[[nm]] <- mf
}

# ---- trial sequential boundaries ----------------------------------------------------------------------------
for (nm in names(page$tsa)) {
  tm_all <- pmin(page$tsa[[nm]]$timing, 1); r <- page$tsa[[nm]]$r; if (is.null(r)) r <- 18
  grid <- unique(round(tm_all, 12)); grid[grid >= 1 - 1e-12] <- 1; grid <- unique(grid)
  K <- length(grid); ext <- if (grid[K] < 1) c(grid, 1) else grid
  # gsDesign() sizes the trial as well as the bounds; for very early first looks that sizing step stops with
  # "f() values at end points not of opposite sign" (nothing is spent there, so the design IS the fixed design). The bounds do not
  # depend on the sizing, so in that case the same package's own bound routine gsBound1() (what gsDesign() calls) is used.
  gs_source <- "gsDesign()"
  gs <- if (length(ext) > 1) tryCatch(gsDesign(k = length(ext), test.type = 2, alpha = 0.025, beta = 0.1, timing = ext, sfu = sfLDOF, r = r)$upper$bound,
    error = function(e) { gs_source <<- paste0("gsBound1() (gsDesign() stopped: ", conditionMessage(e), ")")
      gsBound1(theta = 0, I = ext, a = rep(-20, length(ext)), probhi = diff(c(0, sfLDOF(0.025, ext)$spend)), tol = 1e-6, r = r)$b }) else qnorm(0.975)
  idx <- match(round(tm_all, 12), round(grid, 12)); idx[tm_all >= 1 - 1e-12] <- K
  gsb <- gs[idx]
  # exact-tail Lan-DeMets spend: gsDesign's sfLDOF computes 2 * (1 - pnorm(x)), which is exactly 0 once x > 8.3 (spend < 1e-16)
  spend_exact <- function(t) ifelse(t >= 1, 0.025, 2 * pnorm(qnorm(1 - 0.025 / 2) / sqrt(pmin(t, 1)), lower.tail = FALSE))
  spend <- spend_exact(grid)                              # cumulative one-sided spend at the grid looks
  first_exact <- qnorm(spend[1], lower.tail = FALSE)      # first look: exact normal quantile of its spend
  # the same gsDesign bound routine on a fine Jennison-Turnbull grid (r = 72) and exact-tail spend
  gs_fine <- tryCatch(gsBound1(theta = 0, I = ext, a = rep(-20, length(ext)), probhi = diff(c(0, spend_exact(ext))), tol = 1e-9, r = 72)$b[idx],
                      error = function(e) rep(NA_real_, length(idx)))
  # exact calibration: crossing probability at each look under the page's own boundaries (fine integration grid)
  bpage <- page$tsa[[nm]]$upper[match(grid, round(tm_all, 12))]
  cross <- function(b) if (length(grid) > 1) cumsum(gsProbability(k = length(grid), theta = 0, n.I = grid, a = -b, b = b, r = max(r, 72))$upper$prob[, 1]) else pnorm(b, lower.tail = FALSE)
  cum <- cross(bpage)
  rp <- NULL; cum_rp <- NULL
  if (requireNamespace("rpact", quietly = TRUE) && length(ext) > 1) {
    rp <- tryCatch(rpact::getDesignGroupSequential(typeOfDesign = "asOF", informationRates = ext, sided = 1, alpha = 0.025, tolerance = 1e-10)$criticalValues[idx],
                   error = function(e) { message("rpact failed for ", nm, ": ", conditionMessage(e)); NULL })
    if (!is.null(rp)) { brp <- rp[match(grid, round(tm_all, 12))]; cum_rp <- if (all(is.finite(brp))) cross(brp) else NULL }
  }
  out$tsa[[nm]] <- list(gs_source = gs_source, gsDesign = gsb, gs_fine = gs_fine, rpact = rp, crossing_cum_rpact = cum_rp, first_exact = first_exact, grid = grid,
                        expected_cum_spend = spend, crossing_cum = cum, page_bound_on_grid = bpage)
}
write_json(out, args[3], digits = NA, auto_unbox = TRUE, null = "null")
cat("wrote", args[3], "\n")
