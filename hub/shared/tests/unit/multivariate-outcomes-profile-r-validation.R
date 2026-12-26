# Exact R check of the profile-likelihood intervals of shared/multivariate-outcomes.js (profileCI): 95% profile CIs
# of every between-study SD tau_j and every identified between-study correlation rho_jl, REML and ML.
#
# Independent of the page and of the app's tests/oracle-profile.R (optim from two starts, scored at 1e-4 / 1e-3).
# The criterion F = -2 log-likelihood and its exact matrix gradient are written out here (same code as
# multivariate-outcomes-r-validation.R). For a fixed value x of the target, F is minimised over every positive
# semi-definite Sigma that has tau_j = x (or rho_jl = x) through a constrained Cholesky factor with the target
# outcome(s) first, by BFGS on the exact gradient from many starts (the estimate rescaled, a diagonal start, one-factor
# starts with the other correlations near +/-1, and random starts). The profile deviance is D(x) = F_x - F_hat; a
# bound is the exact root of D(x) = qchisq(0.95, 1) (uniroot, tolerance 1e-12 of the search range); a limit
# (tau = 0, rho = -1 or +1) whose deviance is below the cut-off is a boundary, not a root.
#
# Needs mvmeta and metadat (data only) and numDeriv. Prints JSON to stdout:
#   Rscript multivariate-outcomes-profile-r-validation.R > multivariate-outcomes-profile-r-validation.json
suppressMessages({ library(mvmeta); library(metadat); library(numDeriv) })

# ---------------- likelihood ----------------
crit <- function(Sig, D, reml, grad = FALSE) {
  p <- length(D$outcomes); M <- matrix(0, p, p); b <- numeric(p); F <- 0; Ws <- vector("list", length(D$studies))
  for (i in seq_along(D$studies)) {
    s <- D$studies[[i]]; o <- s$o
    V <- s$S + Sig[o, o, drop = FALSE]
    R <- tryCatch(chol(V), error = function(e) NULL); if (is.null(R)) return(NULL)
    W <- chol2inv(R); F <- F + 2 * sum(log(diag(R)))
    M[o, o] <- M[o, o] + W; b[o] <- b[o] + W %*% s$y; Ws[[i]] <- W
  }
  RM <- tryCatch(chol(M), error = function(e) NULL); if (is.null(RM)) return(NULL)
  C <- chol2inv(RM); mu <- drop(C %*% b)
  if (reml) F <- F + 2 * sum(log(diag(RM)))
  G <- if (grad) matrix(0, p, p) else NULL
  for (i in seq_along(D$studies)) {
    s <- D$studies[[i]]; o <- s$o; W <- Ws[[i]]; r <- s$y - mu[o]; u <- drop(W %*% r)
    F <- F + sum(r * u)
    if (grad) G[o, o] <- G[o, o] + W - tcrossprod(u) - (if (reml) W %*% C[o, o, drop = FALSE] %*% W else 0)
  }
  list(F = F, mu = mu, C = C, G = G)
}
th2L <- function(th, p) { L <- matrix(0, p, p); L[lower.tri(L, diag = TRUE)] <- th; L }
fn <- function(th, D, reml) { L <- th2L(th, length(D$outcomes)); e <- crit(tcrossprod(L), D, reml); if (is.null(e)) 1e300 else e$F }
gr <- function(th, D, reml) { p <- length(D$outcomes); L <- th2L(th, p); e <- crit(tcrossprod(L), D, reml, TRUE); (2 * e$G %*% L)[lower.tri(L, diag = TRUE)] }

exact_fit <- function(D, reml) {
  p <- length(D$outcomes)
  t2 <- sapply(seq_len(p), function(j) {
    ys <- unlist(lapply(D$studies, function(s) s$y[s$o == j])); vs <- unlist(lapply(D$studies, function(s) diag(s$S)[s$o == j]))
    max(var(ys) - mean(vs), 0.05 * mean(vs)) })
  starts <- list()
  for (f in c(1, 0.1, 4, 0.01)) starts[[length(starts) + 1]] <- diag(f * t2, p)
  set.seed(1)
  for (r in 1:(4 + 3 * p)) { A <- matrix(rnorm(p * p), p); Cc <- cov2cor(tcrossprod(A) + diag(runif(1, 0, 1), p)); starts[[length(starts) + 1]] <- Cc * sqrt(t2 %o% t2) * runif(1, 0.2, 3) }
  for (sg in list(rep(1, p), (-1)^(seq_len(p)))) starts[[length(starts) + 1]] <- (0.97 * (sg %o% sg) + diag(0.03, p)) * sqrt(t2 %o% t2)
  best <- NULL; n_at_best <- 0; fs <- numeric(0)
  for (S0 in starts) {
    th <- t(chol(S0))[lower.tri(S0, diag = TRUE)]
    o <- tryCatch(optim(th, fn, gr, D = D, reml = reml, method = "BFGS", control = list(reltol = 1e-15, maxit = 3000)), error = function(e) NULL)
    if (is.null(o)) next
    o <- optim(o$par, fn, gr, D = D, reml = reml, method = "BFGS", control = list(reltol = 1e-16, maxit = 3000))
    fs <- c(fs, o$value)
    if (is.null(best) || o$value < best$value) best <- o
  }
  th <- best$par; f <- best$value
  for (it in 1:25) {   # Newton on the exact gradient; pseudo-inverse so flat (boundary / rotation) directions are skipped
    g <- gr(th, D, reml); if (max(abs(g)) < 1e-12) break
    H <- jacobian(gr, th, D = D, reml = reml); H <- (H + t(H)) / 2
    e <- eigen(H, symmetric = TRUE); keep <- e$values > 1e-8 * max(abs(e$values))
    d <- -e$vectors[, keep, drop = FALSE] %*% ((t(e$vectors[, keep, drop = FALSE]) %*% g) / e$values[keep])
    st <- 1; ok <- FALSE
    for (bt in 1:30) { f2 <- fn(th + st * d, D, reml); if (f2 <= f + 1e-13 * max(1, abs(f))) { th <- th + st * drop(d); f <- f2; ok <- TRUE; break }; st <- st / 2 }
    if (!ok) break
  }
  L <- th2L(th, p); Sig <- tcrossprod(L); e <- crit(Sig, D, reml, TRUE)
  list(Sigma = Sig, F = e$F, mu = e$mu, C = e$C, G = e$G, grad_theta = max(abs(gr(th, D, reml))),
       n_starts = length(fs), n_starts_at_best = sum(fs <= f + 1e-7), worst_start_gap = max(fs) - f)
}
N_of <- function(D) sum(sapply(D$studies, function(s) length(s$o)))
kj_of <- function(D) sapply(seq_along(D$outcomes), function(j) sum(sapply(D$studies, function(s) j %in% s$o)))
loglik <- function(D, F, reml) { N <- N_of(D); p <- length(D$outcomes)
  if (!reml) -0.5 * (N * log(2 * pi) + F) else -0.5 * ((N - p) * log(2 * pi) - sum(log(kj_of(D))) + F) }

# ---------------- constrained (profile) fits ----------------
permD <- function(D, ord) { inv <- order(ord); list(outcomes = D$outcomes[ord], studies = lapply(D$studies, function(s) { o2 <- inv[s$o]; oo <- order(o2); list(o = o2[oo], y = s$y[oo], S = s$S[oo, oo, drop = FALSE]) })) }
buildL <- function(th, p, mode, x) {
  L <- matrix(0, p, p); c0 <- 0; from <- 2
  if (mode == "tau") L[1, 1] <- x else { L[1, 1] <- abs(th[1]); b <- abs(th[2]); L[2, 1] <- b * x; L[2, 2] <- b * sqrt(max(0, 1 - x^2)); c0 <- 2; from <- 3 }
  if (from <= p) for (i in from:p) { L[i, 1:i] <- th[c0 + seq_len(i)]; c0 <- c0 + i }
  L
}
pfn <- function(th, D, reml, mode, x) { L <- buildL(th, length(D$outcomes), mode, x); e <- crit(tcrossprod(L), D, reml); if (is.null(e)) 1e300 else e$F }
pgr <- function(th, D, reml, mode, x) {
  p <- length(D$outcomes); L <- buildL(th, p, mode, x); e <- crit(tcrossprod(L), D, reml, TRUE); GL <- 2 * e$G %*% L; g <- numeric(0); from <- 2
  if (mode == "rho") { g <- c(sign(th[1] + (th[1] == 0)) * GL[1, 1], sign(th[2] + (th[2] == 0)) * (GL[2, 1] * x + GL[2, 2] * sqrt(max(0, 1 - x^2)))); from <- 3 }
  if (from <= p) for (i in from:p) g <- c(g, GL[i, 1:i])
  g
}
psdChol <- function(S) { e <- eigen((S + t(S)) / 2, symmetric = TRUE); v <- pmax(e$values, 1e-10 * max(1, e$values[1])); t(chol(e$vectors %*% (v * t(e$vectors)))) }
thOf <- function(L, mode) { p <- nrow(L); th <- numeric(0); from <- 2
  if (mode == "rho") { th <- c(L[1, 1], sqrt(L[2, 1]^2 + L[2, 2]^2)); from <- 3 }
  if (from <= p) for (i in from:p) th <- c(th, L[i, 1:i]); th }
pstarts <- function(Sh, mode, x, nrand) {
  p <- nrow(Sh); sd <- sqrt(pmax(diag(Sh), 1e-12)); if (mode == "tau") sd[1] <- max(x, 1e-12)
  R0 <- Sh / (sqrt(pmax(diag(Sh), 1e-300)) %o% sqrt(pmax(diag(Sh), 1e-300))); R0[!is.finite(R0)] <- 0; diag(R0) <- 1
  if (mode == "rho") R0[1, 2] <- R0[2, 1] <- x
  out <- list(thOf(psdChol(R0 * (sd %o% sd)), mode), thOf(diag(sd, p), mode))
  if (p > 2) for (an in 1:min(p, 3)) for (r in c(0.95, -0.95)) { ld <- rep(r, p); ld[an] <- 1; if (mode == "rho") { ld[if (an == 1) 2 else 1] <- if (an <= 2) x else ld[1] }
    Cc <- ld %o% ld; diag(Cc) <- 1; if (mode == "rho") Cc[1, 2] <- Cc[2, 1] <- x; out[[length(out) + 1]] <- thOf(psdChol(Cc * (sd %o% sd)), mode) }
  for (z in seq_len(nrand)) { A <- matrix(rnorm(p * p), p); Cc <- cov2cor(tcrossprod(A) + diag(runif(1, 0, 1), p)); if (mode == "rho") Cc[1, 2] <- Cc[2, 1] <- x
    out[[length(out) + 1]] <- thOf(psdChol(Cc * ((sd * runif(p, 0.5, 2)) %o% (sd * runif(p, 0.5, 2)))), mode) }
  if (mode == "rho") out <- lapply(out, function(th) { th[1:2] <- pmax(abs(th[1:2]), 1e-8); th })
  out
}
pmin_ <- function(D, reml, mode, x, Sh, warm = NULL, full = TRUE) {
  p <- length(D$outcomes)
  if (mode == "tau" && p == 1) return(list(f = pfn(numeric(0), D, reml, mode, x), th = numeric(0)))
  st <- if (full) pstarts(Sh, mode, x, 4) else pstarts(Sh, mode, x, 0)[1:2]
  if (!is.null(warm)) st <- c(list(warm), st)
  best <- NULL
  for (s0 in st) {
    o <- tryCatch(optim(s0, pfn, pgr, D = D, reml = reml, mode = mode, x = x, method = "BFGS", control = list(reltol = 1e-15, maxit = 2000)), error = function(e) NULL)
    if (is.null(o)) next
    if (is.null(best) || o$value < best$value) best <- o
  }
  o <- optim(best$par, pfn, pgr, D = D, reml = reml, mode = mode, x = x, method = "BFGS", control = list(reltol = 1e-16, maxit = 2000))
  if (o$value < best$value) best <- o
  list(f = best$value, th = best$par)
}
CUT <- qchisq(0.95, 1)
side <- function(D, reml, mode, Sh, Fhat, lo, hi) {      # D(lo) - CUT and D(hi) - CUT have opposite signs
  set.seed(7); warm <- NULL
  g <- function(x) { z <- pmin_(D, reml, mode, x, Sh, warm, full = FALSE); warm <<- z$th; z$f - Fhat - CUT }
  r <- uniroot(g, c(lo, hi), tol = 1e-12 * abs(hi - lo), maxiter = 200)$root
  zf <- pmin_(D, reml, mode, r, Sh, warm, full = TRUE)
  if (zf$f - Fhat - CUT < -1e-7) {                        # a better constrained optimum exists: redo with every start
    gF <- function(x) pmin_(D, reml, mode, x, Sh, NULL, full = TRUE)$f - Fhat - CUT
    r <- uniroot(gF, c(lo, hi), tol = 1e-12 * abs(hi - lo), maxiter = 200)$root
    zf <- pmin_(D, reml, mode, r, Sh, NULL, full = TRUE)
  }
  list(value = r, boundary = FALSE, dev = zf$f - Fhat)
}
profile_all <- function(D, reml) {
  p <- length(D$outcomes); x <- exact_fit(D, reml); Sig <- x$Sigma; Fhat <- x$F; tau <- sqrt(pmax(diag(Sig), 0))
  msd <- sapply(seq_len(p), function(j) sqrt(median(unlist(lapply(D$studies, function(s) diag(s$S)[s$o == j])))))
  taus <- list(); rhos <- list()
  for (j in seq_len(p)) {
    ord <- c(j, setdiff(seq_len(p), j)); Dp <- permD(D, ord); Sh <- Sig[ord, ord]; set.seed(11)
    dAt <- function(v) pmin_(Dp, reml, "tau", v, Sh)$f - Fhat
    D0 <- dAt(0)
    lb <- if (D0 < CUT) list(value = 0, boundary = TRUE, dev = D0) else side(Dp, reml, "tau", Sh, Fhat, 0, tau[j])
    hi <- tau[j] + max(tau[j], msd[j]); Dh <- dAt(hi); while (Dh < CUT) { hi <- hi * 2; Dh <- dAt(hi) }
    ub <- side(Dp, reml, "tau", Sh, Fhat, tau[j], hi)
    taus[[j]] <- list(j = j - 1, est = tau[j], lb = lb, ub = ub)
  }
  co <- Reduce(`+`, lapply(D$studies, function(s) { v <- numeric(p); v[s$o] <- 1; v %o% v }))
  for (a in seq_len(p - 1)) for (b in (a + 1):p) {
    if (co[a, b] == 0) { rhos[[length(rhos) + 1]] <- list(a = a - 1, b = b - 1, status = "not identified: no study reports both outcomes"); next }
    if (tau[a] <= 1e-3 * msd[a] || tau[b] <= 1e-3 * msd[b]) { rhos[[length(rhos) + 1]] <- list(a = a - 1, b = b - 1, status = "not identified: a between-study SD is ~0"); next }
    ord <- c(a, b, setdiff(seq_len(p), c(a, b))); Dp <- permD(D, ord); Sh <- Sig[ord, ord]; est <- max(-1, min(1, Sig[a, b] / (tau[a] * tau[b]))); set.seed(13)
    dAt <- function(v) pmin_(Dp, reml, "rho", v, Sh)$f - Fhat
    Dm <- dAt(-1); Dpl <- dAt(1)
    lb <- if (Dm < CUT) list(value = -1, boundary = TRUE, dev = Dm) else side(Dp, reml, "rho", Sh, Fhat, -1, est)
    ub <- if (Dpl < CUT) list(value = 1, boundary = TRUE, dev = Dpl) else side(Dp, reml, "rho", Sh, Fhat, est, 1)
    rhos[[length(rhos) + 1]] <- list(a = a - 1, b = b - 1, status = "estimated", est = est, lb = lb, ub = ub)
  }
  list(logLik = loglik(D, Fhat, reml), tau = taus, rho = rhos)
}

# ---------------- corpus ----------------
mk <- function(name, outcomes, Y, Slist) {
  st <- list()
  for (i in seq_len(nrow(Y))) { o <- which(!is.na(Y[i, ])); if (!length(o)) next
    st[[length(st) + 1]] <- list(label = paste0("s", i), o = o, y = as.numeric(Y[i, o]), S = Slist[[i]][o, o, drop = FALSE], Sfull = Slist[[i]]) }
  list(name = name, outcomes = outcomes, studies = st)
}
vech2S <- function(v, p) { M <- matrix(0, p, p); M[lower.tri(M, diag = TRUE)] <- v; M + t(M) - diag(diag(M), p) }
C <- list()
e <- new.env(); data(list = c("hsls", "berkey98", "fibrinogen", "hyp", "p53"), package = "mvmeta", envir = e)
C$hsls <- mk("mvmeta hsls", c("b1", "b2", "b3"), as.matrix(e$hsls[, c("b1", "b2", "b3")]), lapply(1:nrow(e$hsls), function(i) vech2S(unlist(e$hsls[i, c("V11", "V12", "V13", "V22", "V23", "V33")]), 3)))
C$berkey98 <- mk("mvmeta berkey98", c("PD", "AL"), as.matrix(e$berkey98[, c("PD", "AL")]), lapply(1:nrow(e$berkey98), function(i) vech2S(unlist(e$berkey98[i, c("var_PD", "cov_PD_AL", "var_AL")]), 2)))
fb <- e$fibrinogen; C$fibrinogen <- mk("mvmeta fibrinogen", c("b2", "b3", "b4", "b5"), as.matrix(fb[, 2:5]), lapply(1:nrow(fb), function(i) vech2S(unlist(fb[i, 6:15]), 4)))
hy <- e$hyp; C$hyp <- mk("mvmeta hyp", c("sbp", "dbp"), as.matrix(hy[, c("sbp", "dbp")]), lapply(1:nrow(hy), function(i) { s <- c(hy$sbp_se[i], hy$dbp_se[i]); matrix(c(s[1]^2, hy$rho[i] * s[1] * s[2], hy$rho[i] * s[1] * s[2], s[2]^2), 2) }))
pp <- e$p53; C$p53 <- mk("mvmeta p53 (missing outcomes, no within-study covariance)", c("y1", "y2"), as.matrix(pp[, c("y1", "y2")]), lapply(1:nrow(pp), function(i) { v <- c(pp$V1[i], pp$V2[i]); v[is.na(v)] <- 1; diag(v) }))
d <- dat.ishak2007; Y <- as.matrix(d[, c("y1i", "y2i", "y3i", "y4i")]); Vv <- as.matrix(d[, c("v1i", "v2i", "v3i", "v4i")]); Vv[is.na(Vv)] <- 1
C$ishak2007 <- mk("metadat dat.ishak2007, AR(1) 0.97", c("3m", "6m", "12m", "12m+"), Y, lapply(1:nrow(d), function(i) 0.97^abs(outer(1:4, 1:4, "-")) * sqrt(Vv[i, ] %o% Vv[i, ])))
C$ishak2007_exch <- mk("metadat dat.ishak2007, exchangeable 0.5", c("3m", "6m", "12m", "12m+"), Y, lapply(1:nrow(d), function(i) (0.5 + 0.5 * diag(4)) * sqrt(Vv[i, ] %o% Vv[i, ])))
set.seed(20261215)
rS <- function(p, sc, rho) { A <- matrix(rnorm(p * p), p); Cc <- cov2cor(tcrossprod(A) + diag(p) * 3) * rho + diag(1 - rho, p) * 1; Cc <- cov2cor(Cc); s <- sc * runif(p, 0.6, 1.6); Cc * (s %o% s) }
for (i in 1:24) {
  p <- sample(2:5, 1, prob = c(.2, .4, .25, .15)); k <- sample(c(4, 6, 8, 12, 20, 35), 1); if (p >= 4) k <- max(k, 8)
  kind <- sample(c("full", "rank1", "zero1", "weak", "strong"), 1); units <- 10^sample(c(-3, 0, 0, 0, 2), p, replace = TRUE)
  tau <- runif(p, 0.1, 0.6); Rb <- cov2cor(tcrossprod(matrix(rnorm(p * p), p)) + diag(runif(1, 0, 2), p))
  if (kind == "rank1") Rb <- tcrossprod(sample(c(-1, 1), p, TRUE)); if (kind == "zero1") tau[sample(p, 1)] <- 0
  if (kind == "weak") tau <- tau * 0.1; if (kind == "strong") tau <- tau * 4
  Sb <- Rb * (tau %o% tau); mu <- rnorm(p, 0, 0.5)
  miss <- sample(c(0, 0, 0.15, 0.35), 1)
  repeat {
    Sl <- lapply(1:k, function(j) rS(p, runif(1, 0.1, 0.5), runif(1, 0, 0.9)))
    Y <- t(sapply(1:k, function(j) mu + drop(t(chol(Sb + diag(1e-12, p))) %*% rnorm(p)) + drop(t(chol(Sl[[j]])) %*% rnorm(p))))
    Y[matrix(runif(k * p) < miss, k, p)] <- NA
    if (all(colSums(!is.na(Y)) >= 3) && all(crossprod(!is.na(Y)) >= 2)) break
  }
  Y <- sweep(Y, 2, units, "*"); Sl <- lapply(Sl, function(S) S * (units %o% units))
  C[[sprintf("sim%02d_p%d_k%d_%s_miss%g", i, p, k, kind, miss)]] <- mk(sprintf("simulated %d (%s)", i, kind), paste0("o", 1:p), Y, Sl)
}

# ---------------- which datasets, which methods ----------------
PICK <- c("hsls", "berkey98", "hyp", "p53")
sims <- grep("^sim", names(C), value = TRUE); np <- as.integer(sub(".*_p([0-9]+)_.*", "\\1", sims)); nk <- as.integer(sub(".*_k([0-9]+)_.*", "\\1", sims))
PICK <- c(PICK, sims[np <= 3 & nk <= 20], head(sims[np == 4 & nk <= 12], 2))
C <- C[PICK]

# ---------------- JSON ----------------
js <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) { if (is.null(names(x))) return(paste0("[", paste(sapply(x, js), collapse = ","), "]"))
    return(paste0("{", paste(sprintf("\"%s\":%s", names(x), sapply(x, js)), collapse = ","), "}")) }
  if (is.matrix(x)) return(paste0("[", paste(apply(x, 1, function(r) js(as.numeric(r))), collapse = ","), "]"))
  f <- function(v) if (is.na(v)) "null" else if (is.character(v)) paste0("\"", gsub("\"", "'", v), "\"") else if (is.logical(v)) tolower(as.character(v)) else if (!is.finite(v)) "null" else sprintf("%.17g", v)
  if (length(x) == 1 && is.null(attr(x, "arr"))) f(x) else paste0("[", paste(sapply(x, f), collapse = ","), "]")
}
arr <- function(x) { attr(x, "arr") <- TRUE; x }
one <- function(D, nm) {
  p <- length(D$outcomes)
  studies <- lapply(D$studies, function(s) { y <- rep(NA_real_, p); y[s$o] <- s$y; list(label = s$label, y = arr(y), S = s$Sfull) })
  fits <- list(); for (m in c("REML", "ML")) fits[[m]] <- profile_all(D, m == "REML")
  list(name = D$name, outcomes = arr(D$outcomes), studies = studies, fits = fits)
}
nmz <- names(C)
sel <- if (exists(".MVO_CHUNK")) seq(.MVO_CHUNK[1], length(C), by = .MVO_CHUNK[2]) else seq_along(C)
if (!exists(".MVO_CHUNK")) cat("{\"meta\":{\"R\":\"", R.version.string, "\",\"mvmeta\":\"", as.character(packageVersion("mvmeta")),
    "\",\"metadat\":\"", as.character(packageVersion("metadat")), "\",\"seed\":20261215,\"cut\":", sprintf("%.17g", CUT), "},\n\"cases\":{\n", sep = "")
for (j in sel) {
  if (exists(".NP_OUT") && file.exists(sprintf("%s/%03d.json", .NP_OUT, j))) next
  line <- paste0("\"", nmz[j], "\":", js(one(C[[j]])))
  if (exists(".NP_OUT")) writeLines(line, sprintf("%s/%03d.json", .NP_OUT, j)) else cat(line, if (j != sel[length(sel)]) "," else "", "\n", sep = "")
}
if (!exists(".MVO_CHUNK")) cat("}}\n")
