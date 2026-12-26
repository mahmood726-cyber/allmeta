# Independent reference for rare-events-glmm/copas-heckman.js. Base R likelihood written from eqs (7), (9), (16)-(18) of Zhou et al.
# 2026; numDeriv for the paper's standard errors; metafor for the no-selection fits; metasens::copas as the nearest R comparator.
# Integration: 2001-point trapezoid over +-9 tau; table likelihood on a 0.004 grid of the log OR with natural cubic spline between.
# OUT is the output path; SETS the data sets to run (crbsi, magnesium, page). reference.json merges one run per set.
d <- list(
  crbsi = list(ai = c(0,1,2,0,5,1,1,1,1,1,0,0,3,6,0,0,1,4), n1 = c(116,44,208,130,151,98,174,74,97,113,66,70,188,187,118,252,345,64),
               ci = c(3,3,9,7,6,4,3,2,19,2,7,1,5,11,0,1,3,1), n2 = c(117,35,195,136,157,139,177,39,103,122,64,58,175,180,105,262,362,69)),
  magnesium = list(ai = c(1,9,2,1,10,1,1,0,6,1,2,5,4,90,4,2216), n1 = c(40,135,200,48,150,59,25,22,76,27,89,23,130,1159,107,29011),
               ci = c(2,23,7,1,8,9,3,1,11,7,12,13,8,118,17,2103), n2 = c(36,135,200,46,148,56,23,21,75,27,80,33,122,1157,108,29039)),
  page = list(ai = c(0,2,0,1,3,0,2,1), n1 = c(250,500,180,320,600,95,450,210), ci = c(1,5,3,4,7,2,6,3), n2 = c(248,510,182,325,605,98,445,215)))
xg <- seq(-24, 24, by = 0.004)
llfun <- function(a, n1, c, n2, model) {
  if (model == "CBN") return(function(x) dbinom(a, a + c, plogis(log(n1 / n2) + x), log = TRUE) - lchoose(a + c, a))
  y <- a + c; k <- max(0, y - n2):min(n1, y); lc <- lchoose(n1, k) + lchoose(n2, y - k); v <- numeric(length(xg))
  for (s in split(seq_along(xg), ceiling(seq_along(xg) / 500))) {
    mid <- xg[s[length(s) %/% 2 + 1]]; w <- lc + k * mid; keep <- if (length(k) > 400) { r <- lc + k * range(xg[s])[1]; r2 <- lc + k * range(xg[s])[2]; (r > max(r) - 60) | (r2 > max(r2) - 60) | (w > max(w) - 60) } else rep(TRUE, length(k))
    kk <- k[keep]; e <- outer(kk, xg[s]) + lc[keep]; m <- apply(e, 2, max); v[s] <- lc[k == a] + a * xg[s] - m - log(colSums(exp(sweep(e, 2, m))))
  }
  splinefun(xg, v, method = "natural")
}
z <- seq(-9, 9, length.out = 2001); lz <- dnorm(z, log = TRUE) + log(z[2] - z[1])
mk <- function(D, model) {
  L <- lapply(seq_along(D$ai), function(i) llfun(D$ai[i], D$n1[i], D$ci[i], D$n2[i], model)); rn <- sqrt(D$n1 + D$n2)
  function(pmin, pmax = 0.999) {
    a1 <- (qnorm(pmax) - qnorm(pmin)) / (max(rn) - min(rn)); a <- qnorm(pmax) - a1 * max(rn) + a1 * rn
    f <- function(p) { th <- p[1]; tau <- p[2]; r <- p[3]
      -sum(vapply(seq_along(L), function(i) { e <- L[[i]](th + tau * z) + pnorm((a[i] + r * z) / sqrt(1 - r^2), log.p = TRUE) + lz; m <- max(e); m + log(sum(exp(e - m))) - pnorm(a[i], log.p = TRUE) }, 0)) }
    list(f = f, M = sum(1 / pnorm(a) - 1))
  }
}
js <- function(x) if (is.list(x)) paste0("{", paste0('"', names(x), '":', vapply(x, js, ""), collapse = ","), "}") else if (is.character(x)) paste0('"', x, '"') else { s <- ifelse(is.finite(x), formatC(x, digits = 10, format = "g"), "null"); if (length(s) == 1) s else paste0("[", paste(s, collapse = ","), "]") }
out <- list()
for (nm in SETS) for (model in c("HN", "CBN")) {
  D <- d[[nm]]; rb <- if (model == "HN") 0.999 else 0.99; F <- mk(D, model); res <- list()
  g <- try(metafor::rma.glmm(measure = "OR", ai = D$ai, n1i = D$n1, ci = D$ci, n2i = D$n2, model = if (model == "HN") "CM.EL" else "CM.AL", control = if (model == "HN") list(dnchgcalc = "dnoncenhypergeom", dnchgprec = 1e-12) else list()), silent = TRUE)   # no convergence for page/CM.EL (tau2 = 0)
  res$metafor <- if (inherits(g, "try-error")) c(NA, NA, NA) else c(g$beta[1], g$se, g$tau2)
  for (pm in c(0.9, 0.5, 0.2)) {
    s <- F(pm); lo <- c(-6, 0.001, -rb); up <- c(4, 5, rb); best <- NULL
    for (r0 in c(-0.8, 0.1, 0.8)) { o <- nlminb(c(-1, 0.5, r0), s$f, lower = lo, upper = up, control = list(rel.tol = 1e-13, x.tol = 1e-9)); if (is.null(best) || o$objective < best$objective) best <- o }
    p <- best$par; onb <- abs(p[3]) > rb - 1e-6
    H <- if (onb) numDeriv::hessian(function(q) s$f(c(q, p[3])), p[1:2]) else numDeriv::hessian(s$f, p, method.args = list(d = 0.01))
    se <- tryCatch(sqrt(solve(H)[1, 1]), error = function(e) NA)
    con <- function(b) min(vapply(c(-0.8, 0.8), function(r0) nlminb(c(max(p[2], 0.3), max(-rb, min(rb, r0))), function(q) s$f(c(b, q)), lower = lo[-1], upper = up[-1])$objective, 0))
    lim <- function(dir) { h <- function(b) 2 * (con(b) - best$objective) - qchisq(0.95, 1); a <- p[1]; st <- 0.4; b <- a + dir * st; while (h(b) < 0) { a <- b; st <- st * 1.5; b <- b + dir * st }; uniroot(h, sort(c(a, b)), tol = 1e-5)$root }
    prof <- if (pm == 0.5 && nm != "magnesium" || pm == 0.5 && model == "HN") c(lim(-1), lim(1)) else c(NA, NA)
    res[[paste0("p", pm)]] <- list(M = s$M, theta = p[1], tau = p[2], rho = p[3], nll = best$objective, se = se, onBound = as.numeric(onb), profile = prof)
    cat(nm, model, pm, round(c(p, best$objective, se, prof), 5), "\n")
  }
  out[[paste0(nm, "_", model)]] <- res
}
sess <- c(paste("R", getRversion()), paste("metafor", packageVersion("metafor")), paste("numDeriv", packageVersion("numDeriv")))
for (nm in SETS) { D <- d[[nm]]
  m <- meta::metabin(D$ai, D$n1, D$ci, D$n2, sm = "OR", method = "Inverse", method.tau = "ML")
  cp <- try(metasens::copas(m), silent = TRUE)
  if (!inherits(cp, "try-error")) { s <- summary(cp); cat("copas", nm, "unadj", m$TE.random, "adj", s$adjust$TE, s$adjust$lower, s$adjust$upper, "publ.prob", s$publprob, "N.unpubl", s$N.unpubl, "\n")
    out[[paste0("metasens_", nm)]] <- list(unadjusted = c(m$TE.random, m$lower.random, m$upper.random), adjusted = c(s$adjust$TE, s$adjust$lower, s$adjust$upper), publprob = s$publprob, N_unpubl = s$N.unpubl) } else cat("copas failed", nm, cp) }
out$session <- paste(sess, collapse = "; ")
writeLines(js(out), OUT)
