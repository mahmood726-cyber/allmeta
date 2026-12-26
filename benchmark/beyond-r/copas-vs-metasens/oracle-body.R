suppressMessages({library(metasens);library(meta)})
cases <- list(
@@CASES@@
)
only <- @@ONLY@@   # indices of cases to run (NULL = all)
nll3 <- metasens:::copas.loglik.without.beta
nll4 <- metasens:::copas.loglik.with.beta
RB <- 0.9999
best_fit <- function(fn, starts, lower, upper, extra) {
  best <- list(value = Inf, par = NULL)
  for (s in extra) starts[[length(starts) + 1]] <- s
  for (s in starts) {
    f <- tryCatch(suppressWarnings(optim(s, fn, method = "L-BFGS-B", lower = lower, upper = upper)), error = function(e) NULL)
    if (!is.null(f) && is.finite(f$value) && f$value < best$value) best <- f
    g <- tryCatch(suppressWarnings(optim(if (!is.null(f)) f$par else s,
           function(p) if (any(p < lower | p > upper)) 1e10 else fn(p), method = "Nelder-Mead",
           control = list(maxit = 2000, reltol = 1e-14))), error = function(e) NULL)
    if (!is.null(g) && is.finite(g$value) && g$value < best$value && !any(g$par < lower | g$par > upper)) best <- g
  }
  best
}
res <- list()
idx <- if (is.null(only)) seq_along(cases) else only
for (ci in idx) {
  cs <- cases[[ci]]; y <- cs$y; se <- cs$se; k <- length(y)
  # --- metasens, as a user would call it ---
  warns <- character(); err <- NA_character_
  m <- metagen(TE = y, seTE = se, sm = "MD")
  fit <- tryCatch(withCallingHandlers(copas(m), warning = function(w) { warns <<- c(warns, conditionMessage(w)); invokeRestart("muffleWarning") }),
                  error = function(e) { err <<- conditionMessage(e); NULL })
  mr <- if (!is.null(fit)) list(TE = fit$TE.adjust, p = fit$pval.rsb.adj, ll1 = fit$loglik1, ll2 = fit$loglik2,
                                c1 = fit$conv1, c2 = fit$conv2) else NULL
  pts <- list()
  tau0 <- m$tau; mu0 <- m$TE.random
  for (i in seq_along(cs$g0)) {
    g <- c(cs$g0[i], cs$g1[i])
    f3 <- function(p) nll3(p, g, y, se); f4 <- function(p) nll4(p, g, y, se)
    rl <- if (cs$left) c(0, RB) else c(-RB, 0)
    st3 <- list(); for (r in c(-0.9, -0.5, 0, 0.5, 0.9)) for (t in c(0.01, tau0 + 0.01, 2 * tau0 + 0.1)) st3[[length(st3) + 1]] <- c(mu0, r, t)
    o3 <- best_fit(f3, st3, c(-Inf, -RB, 0), c(Inf, RB, Inf), list())
    st4 <- list(); for (r in seq(rl[1], rl[2], length.out = 4)) for (t in c(0.01, tau0 + 0.01, 2 * tau0 + 0.1)) for (b in c(-1, 0, 1)) st4[[length(st4) + 1]] <- c(mu0, r, t, b)
    o4 <- best_fit(f4, st4, c(-Inf, rl[1], 0, -Inf), c(Inf, rl[2], Inf, Inf), list(c(o3$par, 0)))
    pts[[i]] <- c(i = i, orc1 = o3$value, orc2 = o4$value,
                  ms1 = if (!is.null(mr)) mr$ll1[i] else NA, ms2 = if (!is.null(mr)) mr$ll2[i] else NA,
                  pg1 = cs$pl1[i], pg2 = cs$pl2[i],
                  c1 = if (!is.null(mr)) mr$c1[i] else NA, c2 = if (!is.null(mr)) mr$c2[i] else NA)
  }
  res[[length(res) + 1]] <- list(case = ci, name = cs$name, k = k, err = err, nwarn = length(warns), warns = unique(warns),
        ms_TE = if (!is.null(mr)) mr$TE else NA, ms_p = if (!is.null(mr)) mr$p else NA, pg_TE = cs$pTE, pg_p = cs$pp, pts = pts)
}
# emit as tab-separated lines (no json lib)
for (r in res) {
  cat(sprintf("CASE\t%d\t%s\t%d\t%s\t%d\t%.10g\t%.10g\t%.10g\t%.10g\t%s\n", r$case, r$name, r$k, ifelse(is.na(r$err), "", gsub("[\t\n]", " ", r$err)), r$nwarn,
      r$ms_TE, r$ms_p, r$pg_TE, r$pg_p, paste(gsub("[\t\n]", " ", substr(r$warns, 1, 100)), collapse = " | ")))
  for (p in r$pts) cat(sprintf("PT\t%d\t%s\n", r$case, paste(sprintf("%.12g", p), collapse = "\t")))
}
