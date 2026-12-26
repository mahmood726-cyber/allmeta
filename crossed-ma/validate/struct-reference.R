# Reference results for the "Covariance structure between levels" panel of the allmeta page
# crossed-ma (crossed-ma/struct.js): metafor::rma.mv(yi, V, random = ~ inner | outer, struct = ...)
# with struct = ID, CS, HCS, DIAG, UN, AR, HAR, CAR; REML and ML; an intercept or one mean per
# inner level; V diagonal or with a common correlation between sampling errors of one outer level.
#
# For every case this script saves
#   metafor   : the rma.mv fit as printed (coefficients, tests, tau2, rho, fit statistics),
#   ll_at_mf  : the log-likelihood of an independent implementation (below) at metafor's estimates
#               (so that both are known to maximise the same function),
#   exact     : the optimum of that log-likelihood, found with its exact matrix-form gradient
#               (nlminb from several starts, then Newton steps until the gradient vanishes;
#               unstructured G with three or more levels is parametrised by its Cholesky factor),
#   confint   : profile-likelihood intervals (some cases).
#
# Run: Rscript struct-reference.R            (all sets; writes struct-reference-raw-<part>.json)
#      STRUCT_SET=ishak2007 Rscript ...      (one data set)
# Then: node struct-reference-build.mjs      (merges the parts into struct-reference.json)
suppressPackageStartupMessages({ library(metafor); library(metadat); library(numDeriv) })

to_json <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', vapply(x, to_json, ""), collapse = ","), "}"))
    return(paste0("[", paste(vapply(x, to_json, ""), collapse = ","), "]"))
  }
  one <- function(v) {
    if (is.character(v)) return(paste0('"', gsub('"', '\\\\"', v), '"'))
    if (is.logical(v)) return(if (is.na(v)) '"NA"' else if (v) "true" else "false")
    if (is.na(v) && !is.nan(v)) return('"NA"')
    if (is.nan(v)) return('"NaN"')
    if (is.infinite(v)) return(if (v > 0) '"Inf"' else '"-Inf"')
    sprintf("%.17g", v)
  }
  if (length(x) == 1 && is.null(attr(x, "vec"))) return(one(x))
  paste0("[", paste(vapply(x, one, ""), collapse = ","), "]")
}
vec <- function(x) { x <- as.vector(x); attr(x, "vec") <- TRUE; x }

# ---- data sets: yi, vi, inner, outer (inner numeric where it is a time point) -----------------
sets <- list()
add <- function(name, yi, vi, inner, outer, time = FALSE, source = "") {
  ok <- is.finite(yi) & is.finite(vi) & vi > 0
  sets[[name]] <<- list(yi = vec(yi[ok]), vi = vec(vi[ok]), inner = vec(as.character(inner[ok])), outer = vec(as.character(outer[ok])), time = time, source = source)
}
d <- dat.berkey1998; add("berkey1998", d$yi, d$vi, d$outcome, d$trial, source = "metadat dat.berkey1998, outcome within trial")
d <- dat.ishak2007
add("ishak2007", c(d$y1i, d$y2i, d$y3i, d$y4i), c(d$v1i, d$v2i, d$v3i, d$v4i), rep(1:4, each = nrow(d)), rep(d$study, 4), time = TRUE, source = "metadat dat.ishak2007, time point within study")
d <- dat.kalaian1996; add("kalaian1996", d$yi, d$vi, d$outcome, d$study, source = "metadat dat.kalaian1996, outcome within study")
d <- dat.assink2016; add("assink2016", d$yi, d$vi, d$deltype, d$study, source = "metadat dat.assink2016, delinquency type within study (several rows per cell)")
d <- dat.hasselblad1998; add("hasselblad1998", log(d$xi / (d$ni - d$xi)), 1 / d$xi + 1 / (d$ni - d$xi), d$trt, d$study, source = "metadat dat.hasselblad1998, arm log odds, treatment within study")
d <- dat.pagliaro1992; add("pagliaro1992", log((d$xi + 0.5) / (d$ni - d$xi + 0.5)), 1 / (d$xi + 0.5) + 1 / (d$ni - d$xi + 0.5), d$trt, d$study, source = "metadat dat.pagliaro1992, arm log odds (+0.5), treatment within study")
d <- dat.senn2013; add("senn2013", d$mi, d$sdi^2 / d$ni, d$treatment, d$study, source = "metadat dat.senn2013, arm means, treatment within study")
d <- dat.dogliotti2014; add("dogliotti2014", log((d$stroke + 0.5) / (d$total - d$stroke + 0.5)), 1 / (d$stroke + 0.5) + 1 / (d$total - d$stroke + 0.5), d$treatment, d$study, source = "metadat dat.dogliotti2014, arm log odds (+0.5), treatment within study")
d <- dat.craft2003; d$ri <- as.numeric(d$ri); add("craft2003", atanh(d$ri), 1 / (d$ni - 3), paste(d$var1, d$var2, sep = "."), d$study, source = "metadat dat.craft2003, Fisher z, pair of variables within study")
d <- dat.obrien2003; add("obrien2003", log((d$cases + 0.5) / (d$total - d$cases + 0.5)), 1 / (d$cases + 0.5) + 1 / (d$total - d$cases + 0.5), d$grp, d$study, time = TRUE, source = "metadat dat.obrien2003, log odds by BMI group (ordered) within study")

sim <- function(name, seed, m, S, G, mu, vrange = c(0.02, 0.12), miss = 0.2, times = seq_len(m), dup = FALSE, mult = 1, time = FALSE) {
  set.seed(seed)
  L <- t(chol(G + diag(1e-12, m))); yi <- vi <- inner <- outer <- c()
  for (s in seq_len(S)) {
    u <- as.vector(L %*% rnorm(m)); keep <- runif(m) > miss; if (sum(keep) == 0) keep[sample(m, 1)] <- TRUE
    for (a in which(keep)) for (r in seq_len(if (dup) sample(1:3, 1) else 1)) {
      v <- runif(1, vrange[1], vrange[2]); yi <- c(yi, mu[a] + u[a] + rnorm(1, 0, sqrt(v))); vi <- c(vi, v); inner <- c(inner, times[a]); outer <- c(outer, paste0("s", s))
    }
  }
  add(name, signif(yi * mult, 6), signif(vi * mult^2, 6), inner, outer, time = time, source = sprintf("simulated, set.seed(%d)", seed))
}
cs <- function(m, t2, r) t2 * ((1 - r) * diag(m) + r)
ar <- function(tt, t2, r) t2 * r^abs(outer(tt, tt, "-"))
sim("sim_un2", 101, 2, 12, matrix(c(0.3, 0.12, 0.12, 0.2), 2), c(0.2, 0.5), miss = 0)
sim("sim_cs3", 102, 3, 20, cs(3, 0.25, 0.6), c(0, 0.3, 0.6))
sim("sim_ar4", 103, 4, 30, ar(1:4, 0.3, 0.7), c(1, 0.8, 0.6, 0.5), time = TRUE)
sim("sim_har5", 104, 5, 40, diag(sqrt(c(0.1, 0.2, 0.3, 0.4, 0.5))) %*% ar(1:5, 1, 0.8) %*% diag(sqrt(c(0.1, 0.2, 0.3, 0.4, 0.5))), rep(0.4, 5), miss = 0.3, time = TRUE)
sim("sim_zero3", 105, 3, 10, diag(0, 3), c(0.1, 0.2, 0.3), miss = 0.1)
sim("sim_neg3", 106, 3, 25, matrix(c(0.3, -0.15, 0.05, -0.15, 0.3, -0.1, 0.05, -0.1, 0.2), 3), c(0, 0, 0.5))
sim("sim_tiny3", 107, 3, 18, cs(3, 0.2, 0.5), c(0.1, 0.2, 0.3), mult = 1e-3)
sim("sim_huge3", 108, 3, 18, cs(3, 0.2, 0.5), c(0.1, 0.2, 0.3), mult = 1e3)
sim("sim_car4", 109, 4, 28, ar(c(0, 1, 3, 7), 0.3, 0.85), c(0.5, 0.5, 0.4, 0.2), times = c(0, 1, 3, 7), time = TRUE)
sim("sim_dup3", 110, 3, 15, cs(3, 0.2, 0.4), c(0.3, 0.1, 0.2), dup = TRUE)
sim("sim_small2", 111, 2, 6, matrix(c(0.2, 0.1, 0.1, 0.2), 2), c(0, 0.4), miss = 0)
sim("sim_diag4", 112, 4, 22, diag(c(0.3, 0, 0.15, 0.4)), c(0.2, 0.2, 0.4, 0.1))

# ---- independent likelihood with exact gradient -----------------------------------------------
HET <- c("HCS", "UN", "HAR")
safe_chol <- function(A) {                                   # lower factor of a positive semi-definite matrix (zero pivots allowed)
  n <- nrow(A); L <- matrix(0, n, n)
  for (j in seq_len(n)) {
    s <- A[j, j] - sum(L[j, seq_len(j - 1)]^2)
    if (s <= 1e-13 * max(A[j, j], 1e-300)) next
    L[j, j] <- sqrt(s)
    if (j < n) for (i in (j + 1):n) L[i, j] <- (A[i, j] - sum(L[i, seq_len(j - 1)] * L[j, seq_len(j - 1)])) / L[j, j]
  }
  L
}
# Unstructured G with three or more levels: G = L L' on the levels seen in at least two outer levels
# (metafor optimises over the Cholesky factor too, and fixes tau2 = 0 for a level seen once).
make_struct_chol <- function(m, active, pc) {
  act <- which(active); ma <- length(act); ij <- which(lower.tri(matrix(0, ma, ma), diag = TRUE), arr.ind = TRUE); q <- nrow(ij)
  pairs <- t(combn(m, 2))
  Lof <- function(th) { L <- matrix(0, ma, ma); L[ij] <- th; L }
  G <- function(th) { L <- Lof(th); Gm <- matrix(0, m, m); Gm[act, act] <- L %*% t(L); Gm }
  dG <- function(th) { L <- Lof(th); lapply(seq_len(q), function(k) { E <- matrix(0, ma, ma); E[ij[k, 1], ij[k, 2]] <- 1; D <- matrix(0, m, m); D[act, act] <- E %*% t(L) + L %*% t(E); D }) }
  rho <- function(th) { Gm <- G(th); vapply(seq_len(nrow(pairs)), function(k) { a <- pairs[k, 1]; b <- pairs[k, 2]; if (pc[a, b] == 0 || Gm[a, a] <= 0 || Gm[b, b] <= 0) 0 else Gm[a, b] / sqrt(Gm[a, a] * Gm[b, b]) }, 0) }
  list(nt = m, nr = nrow(pairs), q = q, G = G, dG = dG, pairs = pairs, lower = rep(-Inf, q), upper = rep(Inf, q), chol = TRUE,
       tau2 = function(th) diag(G(th)), rho = rho,
       theta = function(tau2, rho) { R <- diag(m); R[pairs] <- rho; R <- t(R); R[pairs] <- rho; Gm <- diag(sqrt(pmax(tau2, 0)), m) %*% R %*% diag(sqrt(pmax(tau2, 0)), m); safe_chol(Gm[act, act, drop = FALSE])[ij] })
}
make_struct <- function(struct, m, times) {
  nt <- if (struct %in% c("DIAG", HET)) m else 1
  nr <- if (struct %in% c("ID", "DIAG")) 0 else if (struct == "UN") m * (m - 1) / 2 else 1
  pairs <- if (m > 1) t(combn(m, 2)) else matrix(0, 0, 2)                      # (1,2),(1,3),...,(2,3),...: metafor's order
  lag <- if (struct == "CAR") abs(outer(times, times, "-")) else abs(outer(seq_len(m), seq_len(m), "-"))
  Rm <- function(th) {
    if (nr == 0) return(diag(m))
    r <- th[nt + seq_len(nr)]
    if (struct == "UN") { R <- diag(m); for (k in seq_len(nr)) R[pairs[k, 1], pairs[k, 2]] <- R[pairs[k, 2], pairs[k, 1]] <- r[k]; return(R) }
    if (struct %in% c("CS", "HCS")) return((1 - r) * diag(m) + r)
    R <- sign(r)^lag * abs(r)^lag; diag(R) <- 1; R
  }
  dRm <- function(th, k) {
    r <- th[nt + seq_len(nr)]
    if (struct == "UN") { E <- matrix(0, m, m); E[pairs[k, 1], pairs[k, 2]] <- E[pairs[k, 2], pairs[k, 1]] <- 1; return(E) }
    if (struct %in% c("CS", "HCS")) return(matrix(1, m, m) - diag(m))
    E <- lag * sign(r)^(lag - 1) * abs(r)^(lag - 1); E[lag == 0] <- 0; E[lag == 1] <- 1; E
  }
  G <- function(th) {
    if (struct == "DIAG") return(diag(th, m))
    if (struct %in% HET) { Tm <- diag(th[1:m], m); return(Tm %*% Rm(th) %*% Tm) }
    th[1] * Rm(th)
  }
  dG <- function(th) {
    out <- vector("list", nt + nr); R <- Rm(th)
    for (k in seq_len(nt)) {
      if (struct == "DIAG") { E <- matrix(0, m, m); E[k, k] <- 1; out[[k]] <- E }
      else if (struct %in% HET) { Tm <- diag(th[1:m], m); E <- matrix(0, m, m); E[k, k] <- 1; out[[k]] <- E %*% R %*% Tm + Tm %*% R %*% E }
      else out[[k]] <- R
    }
    for (k in seq_len(nr)) out[[nt + k]] <- if (struct %in% HET) { Tm <- diag(th[1:m], m); Tm %*% dRm(th, k) %*% Tm } else th[1] * dRm(th, k)
    out
  }
  list(nt = nt, nr = nr, q = nt + nr, G = G, dG = dG, pairs = pairs,
       lower = c(rep(0, nt), rep(if (struct == "CAR") 1e-12 else -1, nr)), upper = c(rep(Inf, nt), rep(1, nr)),
       tau2 = function(th) if (struct %in% HET) th[1:m]^2 else th[seq_len(nt)], rho = function(th) th[nt + seq_len(nr)],
       theta = function(tau2, rho) c(if (struct %in% HET) sqrt(pmax(tau2, 0)) else pmax(tau2, 0), rho))
}
make_ll <- function(y, V, X, Z, S, method) {
  n <- length(y); p <- ncol(X); const <- if (method == "REML") -0.5 * (n - p) * log(2 * pi) + 0.5 * as.numeric(determinant(crossprod(X))$modulus) else -0.5 * n * log(2 * pi)
  same <- Z$same                                              # n x n: TRUE where two rows share the outer level
  ii <- Z$inner
  function(th, grad = FALSE) {
    G <- S$G(th); M <- V + G[ii, ii] * same
    U <- tryCatch(chol(M), error = function(e) NULL); if (is.null(U)) return(list(ll = -Inf, g = rep(NA_real_, S$q)))
    Mi <- chol2inv(U); XtMiX <- crossprod(X, Mi %*% X); Vb <- solve(XtMiX); beta <- Vb %*% crossprod(X, Mi %*% y)
    r <- y - X %*% beta; Mir <- Mi %*% r
    ll <- const - sum(log(diag(U))) - 0.5 * sum(r * Mir) - (if (method == "REML") 0.5 * as.numeric(determinant(XtMiX)$modulus) else 0)
    out <- list(ll = ll, beta = as.vector(beta), se = sqrt(diag(Vb)), Vb = Vb)
    if (grad) {
      A <- if (method == "REML") Mi - Mi %*% X %*% Vb %*% t(X) %*% Mi else Mi
      out$g <- vapply(S$dG(th), function(D) { Dn <- D[ii, ii] * same; -0.5 * sum(A * Dn) + 0.5 * sum(Mir * (Dn %*% Mir)) }, 0)
    }
    out
  }
}
exact_fit <- function(f, S, starts, fixed, scale) {
  free0 <- setdiff(seq_len(S$q), fixed)
  proj <- function(th) { th <- pmin(pmax(th, S$lower), S$upper); th[fixed] <- 0; th }
  best <- NULL
  for (st in starts) {
    th <- proj(st)
    if (!is.finite(f(th)$ll)) next
    if (length(free0)) {
      o <- tryCatch(nlminb(th[free0], function(x) { t2 <- th; t2[free0] <- x; v <- -f(t2)$ll; if (is.finite(v)) v else 1e300 },
                           function(x) { t2 <- th; t2[free0] <- x; g <- -f(t2, TRUE)$g[free0]; if (all(is.finite(g))) g else rep(0, length(free0)) },
                           lower = S$lower[free0], upper = S$upper[free0], control = list(rel.tol = 1e-15, x.tol = 1e-15, abs.tol = 0, eval.max = 5000, iter.max = 2000)), error = function(e) NULL)
      if (!is.null(o)) th[free0] <- o$par
    }
    # Newton polish on the exact gradient
    for (it in 1:60) {
      cur <- f(th, TRUE); g <- cur$g
      free <- setdiff(seq_len(S$q)[!((th <= S$lower & g <= 0) | (th >= S$upper & g >= 0))], fixed)
      sc <- pmax(abs(th), scale)
      if (!length(free) || max(abs(g[free]) * sc[free]) < 1e-12) break
      H <- tryCatch(jacobian(function(x) { t2 <- th; t2[free] <- x; f(t2, TRUE)$g[free] }, th[free], method.args = list(eps = 1e-5, d = 1e-4, r = 4)), error = function(e) NULL)
      if (is.null(H) || any(!is.finite(H))) break
      step <- tryCatch(-solve((H + t(H)) / 2, g[free]), error = function(e) NULL); if (is.null(step)) break
      fct <- 1; ok <- FALSE
      for (h in 1:40) { t2 <- th; t2[free] <- th[free] + fct * step; t2 <- proj(t2); nw <- f(t2, TRUE); if (is.finite(nw$ll) && nw$ll >= cur$ll - 1e-13 * abs(cur$ll)) { ok <- TRUE; break }; fct <- fct / 2 }
      if (!ok || all(t2 == th)) break
      th <- t2
    }
    cur <- f(th, TRUE)
    if (is.null(best) || cur$ll > best$cur$ll + 1e-11 * abs(best$cur$ll)) best <- list(th = th, cur = cur)
  }
  th <- best$th; cur <- best$cur; g <- cur$g
  free <- setdiff(seq_len(S$q)[!((th <= S$lower & g <= 0) | (th >= S$upper & g >= 0))], fixed)
  sc <- pmax(abs(th), scale)
  list(theta = vec(th), tau2 = vec(S$tau2(th)), rho = vec(S$rho(th)), logLik = cur$ll, gradient = vec(g), grad_max_free = if (length(free)) max(abs(g[free]) * sc[free]) else 0,
       beta = vec(cur$beta), se = vec(cur$se), at_bound = vec(seq_len(S$q) %in% setdiff(seq_len(S$q), c(free, fixed))), held = vec(seq_len(S$q) %in% fixed))
}

# ---- cases --------------------------------------------------------------------------------------
only <- Sys.getenv("STRUCT_SET", "")
cases <- list()
run_case <- function(sn, struct, method, fixed, rhoW = 0, test = "z", ci = FALSE) {
  d <- sets[[sn]]; y <- as.vector(d$yi); v <- as.vector(d$vi); n <- length(y)
  innerc <- as.vector(d$inner); outerc <- as.vector(d$outer)
  num <- suppressWarnings(all(!is.na(as.numeric(innerc))))
  lv <- if (num) as.character(sort(unique(as.numeric(innerc)))) else unique(innerc)
  if (num) innerc <- as.character(as.numeric(innerc))
  m <- length(lv); ii <- match(innerc, lv); times <- if (num) as.numeric(lv) else seq_len(m)
  dat <- data.frame(yi = y, vi = v, inner = factor(innerc, levels = lv), time = if (num) as.numeric(innerc) else NA, outer = outerc, obs = seq_len(n))
  same <- outer(outerc, outerc, "==")
  V <- diag(v, n); if (rhoW != 0) { V <- rhoW * sqrt(outer(v, v)) * same; diag(V) <- v }
  X <- if (fixed == "levels") model.matrix(~ inner - 1, dat) else matrix(1, n, 1)
  pc <- matrix(0, m, m); for (o in unique(outerc)) { h <- seq_len(m) %in% ii[outerc == o]; pc <- pc + outer(h, h) }   # outer levels per pair of inner levels
  once <- diag(pc) == 1                                                 # levels seen in one outer level: metafor fixes their tau2 at 0
  S <- if (struct == "UN" && m >= 3) make_struct_chol(m, !once, pc) else make_struct(struct, m, times); p <- ncol(X)
  id <- paste(c(sn, struct, method, fixed, if (rhoW != 0) paste0("rw", rhoW), if (test != "z") test), collapse = "-")
  if (n - p < S$q) return(invisible())
  if (Sys.getenv("STRUCT_CASE", "") != "" && id != Sys.getenv("STRUCT_CASE")) return(invisible())
  cat(id, "... "); t0 <- Sys.time()
  out <- list(id = id, set = sn, struct = struct, method = method, fixed = fixed, rhoW = rhoW, test = test, levels = vec(lv), q = S$q, chol = isTRUE(S$chol),
              outer_per_level = vec(diag(pc)), outer_per_pair = vec(pc[if (m > 1) t(combn(m, 2)) else matrix(0, 0, 2)]))
  if (rhoW != 0) { Vc <- vcalc(vi, cluster = outer, obs = obs, rho = rhoW, data = dat); out$vcalc_maxdiff <- max(abs(as.matrix(Vc) - V)) }
  warn <- character(0)
  res <- withCallingHandlers(tryCatch(
    rma.mv(yi, V, mods = if (fixed == "levels") ~ inner - 1 else ~ 1, random = if (struct == "CAR") ~ time | outer else ~ inner | outer, struct = struct, data = dat, method = method, test = test),
    error = function(e) conditionMessage(e)), warning = function(w) { warn <<- c(warn, conditionMessage(w)); invokeRestart("muffleWarning") })
  out$warnings <- vec(warn)
  fixed_idx <- if (isTRUE(S$chol)) integer(0) else c(if (struct %in% c("DIAG", HET)) which(once), if (struct == "UN") S$nt + which(pc[S$pairs] == 0))
  f <- make_ll(y, V, X, list(same = same, inner = ii), S, method)
  typ <- median(v); scale <- c(rep(if (struct %in% HET) sqrt(typ) else typ, S$nt), rep(1, S$nr))
  t2s <- max(var(y) - mean(v), 0.1 * var(y))
  starts <- lapply(if (struct == "CAR") c(0.5, 0.9, 0.1) else if (isTRUE(S$chol)) c(0.5, 0, 0.9, if (m <= 4) -0.3) else if (S$nr) c(0.5, 0, -0.3, 0.9) else 0, function(r) S$theta(rep(t2s, S$nt), rep(r, S$nr)))
  if (is.character(res)) out$metafor_error <- res
  else {
    fs <- fitstats(res)
    mf <- list(beta = vec(coef(res)), se = vec(res$se), zval = vec(res$zval), pval = vec(res$pval), ci.lb = vec(res$ci.lb), ci.ub = vec(res$ci.ub),
               tau2 = vec(res$tau2), rho = vec(res$rho), logLik = as.numeric(logLik(res)), deviance = fs[2, 1], AIC = fs[3, 1], BIC = fs[4, 1], AICc = fs[5, 1],
               QE = res$QE, QEp = res$QEp, QM = if (is.null(res$QM)) NA else res$QM, QMp = if (is.null(res$QMp)) NA else res$QMp, QMdf = vec(res$QMdf),
               g.levels.k = vec(as.vector(res$g.levels.k)), g.levels.comb.k = vec(as.vector(res$g.levels.comb.k)), s.nlevels = res$g.nlevels[2])
    if (fixed == "levels" && p > 1) { an <- anova(res, X = cbind(-1, diag(p - 1))); mf$equal <- list(QM = an$QM, QMp = an$QMp, df = vec(an$QMdf)) }
    out$metafor <- mf
    thm <- S$theta(as.vector(res$tau2), if (S$nr) as.vector(res$rho) else numeric(0))
    at <- f(pmin(pmax(thm, S$lower), S$upper), TRUE)
    out$ll_at_mf <- at$ll; out$grad_at_mf <- vec(at$g)
    starts <- c(list(thm), starts)
    if (ci) {
      cc <- list()
      for (k in seq_len(S$nt)) { z <- tryCatch(confint(res, tau2 = k), error = function(e) NULL); if (!is.null(z)) cc[[length(cc) + 1]] <- list(index = k - 1, lower = z$random[1, 2], upper = z$random[1, 3]) }
      for (k in seq_len(S$nr)) { z <- tryCatch(confint(res, rho = k), error = function(e) NULL); if (!is.null(z)) cc[[length(cc) + 1]] <- list(index = S$nt + k - 1, lower = z$random[1, 2], upper = z$random[1, 3]) }
      out$confint <- cc
    }
  }
  out$exact <- exact_fit(f, S, starts, fixed_idx, scale)
  out$seconds <- round(as.numeric(difftime(Sys.time(), t0, units = "secs")), 1)
  cat(sprintf("%.1fs  ll exact %.10f%s\n", out$seconds, out$exact$logLik, if (is.null(out[["metafor"]])) paste("  metafor error:", out$metafor_error) else sprintf("  metafor %.10f", out[["metafor"]]$logLik)))
  cases[[length(cases) + 1]] <<- out
}

ci_cases <- c("sim_cs3-CS-REML-levels", "kalaian1996-UN-REML-levels", "sim_ar4-AR-REML-levels", "sim_un2-UN-ML-intercept", "berkey1998-HCS-REML-levels", "sim_car4-CAR-REML-levels", "sim_diag4-DIAG-REML-levels")
for (sn in names(sets)) {
  if (only != "" && sn != only) next
  d <- sets[[sn]]
  for (struct in c("ID", "CS", "HCS", "DIAG", "UN", if (d$time) c("AR", "HAR", "CAR")))
    for (method in c("REML", "ML")) for (fixed in c("levels", "intercept")) {
      m <- length(unique(as.vector(d$inner)))
      if (struct == "UN" && m > 5) next                       # more than 15 parameters: left out of the reference
      run_case(sn, struct, method, fixed, ci = paste(sn, struct, method, fixed, sep = "-") %in% ci_cases)
    }
  if (sn %in% c("berkey1998", "kalaian1996", "sim_un2", "sim_cs3", "sim_ar4")) for (struct in c("CS", "UN", if (d$time) "AR")) for (rw in c(0.5, -0.2)) run_case(sn, struct, "REML", "levels", rhoW = rw)
  if (sn %in% c("berkey1998", "sim_cs3", "sim_ar4", "assink2016")) for (struct in c("CS", "HCS")) run_case(sn, struct, "REML", "levels", test = "t")
}
part <- if (only == "") "all" else only
sets_out <- if (only == "") sets else sets[only]
writeLines(to_json(list(versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor")), metadat = as.character(packageVersion("metadat"))),
                        sets = sets_out, cases = cases)), file.path(Sys.getenv("STRUCT_OUT", "."), paste0("struct-reference-raw-", part, ".json")))
cat(length(cases), "cases written\n")
