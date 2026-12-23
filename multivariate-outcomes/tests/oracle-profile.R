# multivariate-outcomes/tests/oracle-profile.R
# R oracle for the profile-likelihood CIs of between-study SDs and correlations (VALIDATION_PROTOCOL.md, A7).
# Usage: Rscript --vanilla oracle-profile.R <oracle.json> <out.json>
# Reads the datasets of the existing oracle fixture (so the data are identical) and writes, per dataset and method:
#   (a) metafor confint(rma.mv(struct = "UN"), tau2 = j / rho = m) with control = list(tol = 1e-10);
#   (b) an independent profile written here: own (restricted) likelihood, target fixed by a constrained Cholesky
#       parameterisation (G stays positive semi-definite), the rest re-optimised by optim, bounds by uniroot.
suppressMessages({ library(metafor); library(jsonlite); library(Matrix) })
args <- commandArgs(trailingOnly = TRUE)
in_path <- if (length(args) >= 1) args[1] else "oracle.json"
out_path <- if (length(args) >= 2) args[2] else "oracle-profile.json"
CUT <- qchisq(0.95, 1)
num <- function(x) { x <- as.numeric(x); x[!is.finite(x)] <- NA; x }

O <- fromJSON(in_path, simplifyVector = FALSE)
toNum <- function(v) vapply(v, function(z) if (is.null(z)) NA_real_ else as.numeric(z), 0)
as_ds <- function(d) {
  p <- length(d$outcomes)
  list(outcomes = unlist(d$outcomes), studies = lapply(d$studies, function(s) {
    y <- toNum(s$y); S <- matrix(NA_real_, p, p)
    for (a in 1:p) S[a, ] <- toNum(s$S[[a]])
    list(label = s$label, y = y, S = S) }))
}

long_of <- function(d) {
  rows <- list(); Vb <- list()
  for (i in seq_along(d$studies)) {
    s <- d$studies[[i]]; o <- which(!is.na(s$y)); if (!length(o)) next
    rows[[length(rows) + 1]] <- data.frame(study = i, outcome = factor(d$outcomes[o], levels = d$outcomes), yi = s$y[o])
    Vb[[length(Vb) + 1]] <- s$S[o, o, drop = FALSE]
  }
  list(dat = do.call(rbind, rows), V = as.matrix(bdiag(Vb)))
}

# ---------------- (a) metafor ----------------
mf_confint <- function(res, comp, m) {
  warn <- character(0)
  ci <- withCallingHandlers(tryCatch(
    if (comp == "tau2") confint(res, tau2 = m, control = list(tol = 1e-10)) else confint(res, rho = m, control = list(tol = 1e-10)),
    error = function(e) e), warning = function(w) { warn <<- c(warn, conditionMessage(w)); invokeRestart("muffleWarning") })
  if (inherits(ci, "error")) return(list(ok = FALSE, error = conditionMessage(ci), warnings = warn))
  rr <- ci$random
  list(ok = TRUE, est = num(rr[1, 1]), lb = num(rr[1, 2]), ub = num(rr[1, 3]),
       lb_sign = if (is.null(ci$lb.sign)) "" else ci$lb.sign, ub_sign = if (is.null(ci$ub.sign)) "" else ci$ub.sign,
       warnings = warn)
}
metafor_profile <- function(d, method) {
  L <- long_of(d); p <- length(d$outcomes)
  res <- tryCatch(rma.mv(yi, L$V, mods = ~ 0 + outcome, random = ~ outcome | study, struct = "UN", method = method, data = L$dat),
                  error = function(e) e)
  if (inherits(res, "error")) return(list(ok = FALSE, error = conditionMessage(res)))
  G <- res$G; Rm <- suppressWarnings(cov2cor(G))
  pairs <- which(lower.tri(G), arr.ind = TRUE)            # metafor's rho order: lower triangle, column-major
  pairs <- pairs[order(pairs[, 2], pairs[, 1]), , drop = FALSE]
  rho_map_ok <- isTRUE(all.equal(as.numeric(res$rho), as.numeric(Rm[pairs]), tolerance = 1e-6))
  tau <- lapply(1:p, function(j) { z <- mf_confint(res, "tau2", j); if (z$ok) { z$est <- sqrt(z$est); z$lb <- sqrt(z$lb); z$ub <- sqrt(z$ub) }; z })
  rho <- lapply(seq_len(nrow(pairs)), function(m) c(list(a = pairs[m, 2] - 1, b = pairs[m, 1] - 1), mf_confint(res, "rho", m)))
  list(ok = TRUE, logLik = as.numeric(logLik(res)), tau = tau, rho = rho, rho_order_checked = rho_map_ok,
       note = "tau bounds are sqrt of metafor's tau2 bounds; rho a,b are 0-based outcome indices")
}

# ---------------- (b) independent profile ----------------
mkP <- function(d) {
  st <- list()
  for (s in d$studies) { o <- which(!is.na(s$y)); if (length(o)) st[[length(st) + 1]] <- list(o = o, y = s$y[o], S = s$S[o, o, drop = FALSE]) }
  list(p = length(d$outcomes), st = st)
}
devF <- function(P, Sig, reml) {        # -2 l up to constants
  p <- P$p; M <- matrix(0, p, p); bv <- numeric(p); Fv <- 0; Ws <- vector("list", length(P$st))
  for (i in seq_along(P$st)) {
    s <- P$st[[i]]; V <- s$S + Sig[s$o, s$o, drop = FALSE]
    R <- tryCatch(chol(V), error = function(e) NULL); if (is.null(R)) return(Inf)
    W <- chol2inv(R); Ws[[i]] <- W; Fv <- Fv + 2 * sum(log(diag(R)))
    M[s$o, s$o] <- M[s$o, s$o] + W; bv[s$o] <- bv[s$o] + W %*% s$y
  }
  RM <- tryCatch(chol(M), error = function(e) NULL); if (is.null(RM)) return(Inf)
  mu <- chol2inv(RM) %*% bv
  if (reml) Fv <- Fv + 2 * sum(log(diag(RM)))
  for (i in seq_along(P$st)) { s <- P$st[[i]]; r <- s$y - mu[s$o]; Fv <- Fv + sum(r * (Ws[[i]] %*% r)) }
  Fv
}
cholpsd <- function(S) {                 # lower factor of a PSD matrix, zero pivots allowed
  n <- nrow(S); L <- matrix(0, n, n)
  for (j in 1:n) {
    v <- S[j, j] - sum(L[j, seq_len(j - 1)]^2)
    L[j, j] <- if (v > 1e-14 * max(1, abs(S[j, j]))) sqrt(v) else 0
    if (j < n) for (i in (j + 1):n) L[i, j] <- if (L[j, j] > 0) (S[i, j] - sum(L[i, seq_len(j - 1)] * L[j, seq_len(j - 1)])) / L[j, j] else 0
  }
  L
}
psdproj <- function(S) { e <- eigen((S + t(S)) / 2, symmetric = TRUE); e$vectors %*% diag(pmax(e$values, 1e-10 * max(1, max(e$values))), nrow(S)) %*% t(e$vectors) }
# free-parameter <-> L maps. ord: permutation putting the target outcome(s) first.
# mode "full": all entries of L; "tau": row 1 fixed at (t, 0, ...); "rho": rows 1, 2 = (|a|), (|b| r, |b| sqrt(1-r^2)).
nfree_rows <- function(p, from) if (from > p) 0 else sum(from:p)
buildL <- function(th, p, mode, x) {
  L <- matrix(0, p, p); c0 <- 0
  if (mode == "full") from <- 1
  if (mode == "tau") { L[1, 1] <- x; from <- 2 }
  if (mode == "rho") { a <- abs(th[1]); b <- abs(th[2]); L[1, 1] <- a; L[2, 1] <- b * x; L[2, 2] <- b * sqrt(max(0, 1 - x^2)); c0 <- 2; from <- 3 }
  if (from <= p) for (i in from:p) for (j in 1:i) { c0 <- c0 + 1; L[i, j] <- th[c0] }
  L
}
thetaOf <- function(L, mode) {
  p <- nrow(L); th <- numeric(0)
  if (mode == "rho") th <- c(L[1, 1], sqrt(L[2, 1]^2 + L[2, 2]^2))
  from <- switch(mode, full = 1, tau = 2, rho = 3)
  if (from <= p) for (i in from:p) for (j in 1:i) th <- c(th, L[i, j])
  th
}
optim_best <- function(fn, starts) {
  best <- NULL
  for (s0 in starts) {
    if (!is.finite(fn(s0))) next
    r <- tryCatch(optim(s0, fn, method = "BFGS", control = list(maxit = 2000, reltol = 1e-14)), error = function(e) NULL)
    if (is.null(r)) next
    # Nelder-Mead polish only for small parameter vectors (it is slow and adds little beyond ~10 parameters)
    r2 <- if (length(s0) <= 9) tryCatch(optim(r$par, fn, method = "Nelder-Mead", control = list(maxit = 4000, reltol = 1e-14)), error = function(e) NULL) else NULL
    if (!is.null(r2) && r2$value < r$value) r <- r2
    r3 <- tryCatch(optim(r$par, fn, method = "BFGS", control = list(maxit = 2000, reltol = 1e-15)), error = function(e) NULL)
    if (!is.null(r3) && r3$value < r$value) r <- r3
    if (is.null(best) || r$value < best$value) best <- r
  }
  best
}
indep_profile <- function(d, method, Ghat, at = NULL) {
  reml <- method == "REML"; P0 <- mkP(d); p <- P0$p
  perm <- function(ord) { P <- P0; P$st <- lapply(P0$st, function(s) { o2 <- match(s$o, ord); list(o = o2, y = s$y, S = s$S) }); P }
  # global minimum (own optimiser; starts from metafor's G projected to PSD and from a diagonal)
  ff <- function(th) devF(P0, tcrossprod(buildL(th, p, "full", 0)), reml)
  G0 <- psdproj(Ghat)
  gl <- optim_best(ff, list(thetaOf(cholpsd(G0), "full"), thetaOf(cholpsd(diag(diag(G0) + 1e-6, p)), "full")))
  Fhat <- gl$value; Shat <- tcrossprod(buildL(gl$par, p, "full", 0))
  prof <- function(ord, mode, x, extra_starts) {
    P <- perm(ord); Sp <- Shat[ord, ord]
    fn <- function(th) devF(P, tcrossprod(buildL(th, p, mode, x)), reml)
    if (mode == "tau") {
      s1 <- Sp; sc <- if (Sp[1, 1] > 0) x / sqrt(Sp[1, 1]) else 0
      s1[1, ] <- s1[1, ] * sc; s1[, 1] <- s1[, 1] * sc; if (x > 0 && Sp[1, 1] <= 0) s1[1, 1] <- x^2
      s2 <- diag(pmax(diag(Sp), 1e-6), p); s2[1, 1] <- x^2
      starts <- list(thetaOf(cholpsd(psdproj(s1)), "tau"), thetaOf(cholpsd(s2), "tau"))
    } else {
      t1 <- sqrt(max(Sp[1, 1], 1e-8)); t2 <- sqrt(max(Sp[2, 2], 1e-8))
      s1 <- Sp; s1[1, 2] <- s1[2, 1] <- x * t1 * t2
      s1 <- psdproj(s1); L1 <- cholpsd(s1)
      th1 <- thetaOf(L1, "rho"); th1[1] <- t1; th1[2] <- t2
      s2 <- diag(pmax(diag(Sp), 1e-6), p); L2 <- cholpsd(s2); th2 <- thetaOf(L2, "rho")
      starts <- list(th1, th2)
    }
    starts <- c(starts, extra_starts)
    r <- optim_best(fn, starts)
    list(D = r$value - Fhat, par = r$par)
  }
  if (!is.null(at)) {                                       # A7 arbiter: profile deviance at given values
    return(lapply(at, function(it) {
      if (it$kind == "tau") { j <- it$j + 1; ord <- c(j, setdiff(1:p, j)); mode <- "tau" }
      else { a <- it$a + 1; b <- it$b + 1; ord <- c(a, b, setdiff(1:p, c(a, b))); mode <- "rho" }
      c(it, list(D = prof(ord, mode, it$x, list())$D))
    }))
  }
  solve_bound <- function(ord, mode, lo, hi) {            # D(x) - CUT changes sign on [lo, hi]
    warm <- list()
    g <- function(x) { z <- prof(ord, mode, x, warm); warm <<- list(z$par); z$D - CUT }
    r <- tryCatch(uniroot(g, c(lo, hi), tol = 1e-10, maxiter = 200)$root, error = function(e) NA_real_)
    r
  }
  out_tau <- lapply(1:p, function(j) {
    ord <- c(j, setdiff(1:p, j)); th <- sqrt(max(Shat[j, j], 0))
    d0 <- prof(ord, "tau", 0, list())$D
    lb <- if (d0 < CUT) list(value = 0, boundary = TRUE, D_at_limit = d0) else list(value = solve_bound(ord, "tau", 0, th), boundary = FALSE, D_at_limit = d0)
    sc <- max(th, sqrt(median(sapply(Filter(function(s) !is.na(s$y[j]), d$studies), function(s) s$S[j, j]))))
    hi <- th + sc; dh <- prof(ord, "tau", hi, list())$D; it <- 0
    while (dh < CUT && it < 30) { hi <- hi * 2; dh <- prof(ord, "tau", hi, list())$D; it <- it + 1 }
    ub <- if (dh < CUT) list(value = NA_real_, boundary = FALSE, note = "upper search range exhausted") else list(value = solve_bound(ord, "tau", th, hi), boundary = FALSE)
    list(j = j - 1, est = th, lb = lb, ub = ub)
  })
  out_rho <- list()
  for (a in 1:(p - 1)) for (b in (a + 1):p) {
    ord <- c(a, b, setdiff(1:p, c(a, b)))
    ta <- sqrt(max(Shat[a, a], 0)); tb <- sqrt(max(Shat[b, b], 0))
    rh <- if (ta > 0 && tb > 0) max(-1, min(1, Shat[a, b] / (ta * tb))) else NA_real_
    if (!is.finite(rh)) { out_rho[[length(out_rho) + 1]] <- list(a = a - 1, b = b - 1, est = NA, note = "a between-study SD is 0 at the optimum"); next }
    dl <- prof(ord, "rho", -1, list())$D; du <- prof(ord, "rho", 1, list())$D
    lb <- if (dl < CUT) list(value = -1, boundary = TRUE, D_at_limit = dl) else list(value = solve_bound(ord, "rho", -1, rh), boundary = FALSE, D_at_limit = dl)
    ub <- if (du < CUT) list(value = 1, boundary = TRUE, D_at_limit = du) else list(value = solve_bound(ord, "rho", rh, 1), boundary = FALSE, D_at_limit = du)
    out_rho[[length(out_rho) + 1]] <- list(a = a - 1, b = b - 1, est = rh, lb = lb, ub = ub)
  }
  list(ok = TRUE, Fhat = Fhat, Sigma_hat = unname(Shat), tau = out_tau, rho = out_rho)
}

out <- list(meta = list(R = R.version.string, metafor = as.character(packageVersion("metafor")),
                        jsonlite = as.character(packageVersion("jsonlite")), cut = CUT,
                        generated = format(Sys.time(), "%Y-%m-%d %H:%M:%S %Z"), source_fixture = basename(in_path)),
            datasets = list(), edges = list())
arb <- Sys.getenv("MVO_ARBITER", "")                         # JSON file: [{grp, id, method, kind, j | a, b, x, label}]
if (nzchar(arb)) {
  items <- fromJSON(arb, simplifyVector = FALSE); res <- list()
  for (it in items) {
    d <- as_ds(O[[it$grp]][[it$id]]); L <- long_of(d)
    G <- rma.mv(yi, L$V, mods = ~ 0 + outcome, random = ~ outcome | study, struct = "UN", method = it$method, data = L$dat)$G
    res[[length(res) + 1]] <- indep_profile(d, it$method, G, at = list(it))[[1]]
  }
  writeLines(toJSON(list(meta = out$meta, arbiter = res), auto_unbox = TRUE, digits = NA, na = "null", null = "null"), out_path)
  quit(save = "no")
}
only <- Sys.getenv("MVO_ONLY", "")
for (grp in c("datasets", "edges")) {
  for (nm in names(O[[grp]])) {
    if (grp == "edges" && nm == "E3") next
    if (nzchar(only) && !(nm %in% strsplit(only, ",")[[1]])) next
    d <- as_ds(O[[grp]][[nm]])
    meths <- if (grp == "edges") "REML" else c("REML", "ML")
    for (m in meths) {
      cat(format(Sys.time(), "%H:%M:%S"), grp, nm, m, "\n")
      mf <- metafor_profile(d, m)
      Ghat <- if (mf$ok) { L <- long_of(d); rma.mv(yi, L$V, mods = ~ 0 + outcome, random = ~ outcome | study, struct = "UN", method = m, data = L$dat)$G } else diag(0.01, length(d$outcomes))
      ip <- tryCatch(indep_profile(d, m, Ghat), error = function(e) list(ok = FALSE, error = conditionMessage(e)))
      out[[grp]][[nm]][[m]] <- list(metafor = mf, independent = ip)
      # write after every fit so a long run leaves usable partial output
      writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, na = "null", null = "null", pretty = FALSE), out_path)
    }
  }
}
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, na = "null", null = "null", pretty = FALSE), out_path)
cat("wrote", out_path, "\n")
