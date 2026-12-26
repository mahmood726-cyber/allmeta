# Exact-gradient R check of shared/multivariate-outcomes.js (random-effects multivariate meta-analysis, p >= 2
# outcomes, studies may report a subset; REML and ML).
#
# Independent of the page and of the app's tests/oracle.R (which scores against metafor / mvmeta at 1e-3 x SE and
# 1e-4 on the log-likelihood). Here the criterion F = -2 log-likelihood (without constants), the GLS quantities and
# the exact matrix gradient G = dF/dSigma are written out in R; F is minimised over Sigma = L L' (so every candidate
# is positive semi-definite) from many starts by BFGS on the exact gradient and then by Newton steps (Jacobian of the
# exact gradient) until the gradient is ~1e-11. Optimality is then certified in Sigma-space by the Kuhn-Tucker
# conditions of the positive-semi-definite cone: G Sigma = 0 and G positive semi-definite (kkt_GS, kkt_minEigG).
# metafor::rma.mv(struct = "UN") and mvmeta::mvmeta are run on the same data and their log-likelihoods are recorded
# beside the exact optimum, so "who is right" is decided by the likelihood, not by assuming R is right.
#
# Needs metafor, mvmeta, metadat, numDeriv. Prints JSON to stdout:
#   Rscript multivariate-outcomes-r-validation.R > multivariate-outcomes-r-validation.json
suppressMessages({ library(metafor); library(mvmeta); library(metadat); library(numDeriv) })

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

exact_fit0 <- function(D, reml) {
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
# Optimise in standardised units (each outcome divided by its median within-study SD) so that outcomes on very
# different scales do not make the problem ill-conditioned, then map back; the optimality certificate (gradient,
# G Sigma, eigenvalues of G) is reported in the standardised units, where it is dimensionless.
exact_fit <- function(D, reml) {
  p <- length(D$outcomes)
  cs <- sapply(seq_len(p), function(j) sqrt(median(unlist(lapply(D$studies, function(s) diag(s$S)[s$o == j])))))
  Ds <- D; Ds$studies <- lapply(D$studies, function(s) { s$y <- s$y / cs[s$o]; s$S <- s$S / (cs[s$o] %o% cs[s$o]); s })
  x <- exact_fit0(Ds, reml); Sig <- x$Sigma * (cs %o% cs); e <- crit(Sig, D, reml)
  x$SigmaStd <- x$Sigma; x$Sigma <- Sig; x$F <- e$F; x$mu <- e$mu; x$C <- e$C
  x
}
N_of <- function(D) sum(sapply(D$studies, function(s) length(s$o)))
kj_of <- function(D) sapply(seq_along(D$outcomes), function(j) sum(sapply(D$studies, function(s) j %in% s$o)))
loglik <- function(D, F, reml) { N <- N_of(D); p <- length(D$outcomes)
  if (!reml) -0.5 * (N * log(2 * pi) + F) else -0.5 * ((N - p) * log(2 * pi) - sum(log(kj_of(D))) + F) }

# ---------------- R packages on the same data ----------------
run_metafor <- function(D, method) {
  yi <- unlist(lapply(D$studies, function(s) s$y)); out <- factor(unlist(lapply(D$studies, function(s) D$outcomes[s$o])), levels = D$outcomes)
  st <- rep(seq_along(D$studies), sapply(D$studies, function(s) length(s$o)))
  V <- as.matrix(Matrix::bdiag(lapply(D$studies, function(s) s$S)))
  w <- character(0)
  r <- tryCatch(withCallingHandlers(rma.mv(yi, V, mods = ~ 0 + out, random = ~ out | st, struct = "UN", method = method,
                  control = list(optimizer = "optim", optmethod = "BFGS", reltol = 1e-14, maxit = 5000)),
                warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") }), error = function(e) e)
  if (inherits(r, "error")) return(list(ok = FALSE, error = conditionMessage(r)))
  G <- r$G; list(ok = TRUE, mu = as.numeric(r$beta), se = as.numeric(r$se), tau = sqrt(as.numeric(r$tau2)), logLik = as.numeric(logLik(r)),
                 minEigSigma = min(eigen(G, symmetric = TRUE, only.values = TRUE)$values), warnings = if (length(w)) paste(w, collapse = " | ") else NA)
}
run_mvmeta <- function(D, method) {
  p <- length(D$outcomes); k <- length(D$studies)
  Y <- matrix(NA, k, p); S <- matrix(NA, k, p * (p + 1) / 2)
  for (i in seq_len(k)) { s <- D$studies[[i]]; Y[i, s$o] <- s$y; M <- matrix(NA, p, p); M[s$o, s$o] <- s$S; S[i, ] <- M[lower.tri(M, diag = TRUE)] }
  r <- tryCatch(suppressWarnings(mvmeta(Y, S, method = tolower(method), control = list(reltol = 1e-14, maxiter = 2000))), error = function(e) e)
  if (inherits(r, "error")) return(list(ok = FALSE, error = conditionMessage(r)))
  # log-likelihood of mvmeta's estimate under the exact criterion (its own REML constant differs)
  e <- crit(r$Psi, D, method == "REML")
  list(ok = TRUE, mu = as.numeric(coef(r)), se = sqrt(diag(vcov(r))), tau = sqrt(diag(r$Psi)), logLik_exactform = if (is.null(e)) NA else loglik(D, e$F, method == "REML"))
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
one <- function(D) {
  p <- length(D$outcomes); kj <- kj_of(D)
  studies <- lapply(D$studies, function(s) { y <- rep(NA_real_, p); y[s$o] <- s$y; list(label = s$label, y = arr(y), S = s$Sfull) })
  fits <- list()
  for (m in c("REML", "ML")) {
    reml <- m == "REML"; x <- exact_fit(D, reml); se <- sqrt(diag(x$C)); tau2 <- pmax(diag(x$Sigma), 0); q <- qt(0.975, kj - 1)
    vuv <- sapply(seq_len(p), function(j) 1 / sum(sapply(D$studies, function(s) if (j %in% s$o) 1 / (diag(s$S)[s$o == j] + tau2[j]) else 0)))
    eg <- eigen(x$G, symmetric = TRUE, only.values = TRUE)$values
    mf <- run_metafor(D, m); mv <- run_mvmeta(D, m)
    fits[[m]] <- list(exact = list(mu = arr(x$mu), se = arr(se), tau = arr(sqrt(tau2)), Sigma = x$Sigma, vcov = x$C, logLik = loglik(D, x$F, reml),
        ci_lb = arr(x$mu - qnorm(0.975) * se), ci_ub = arr(x$mu + qnorm(0.975) * se),
        pi_lb = arr(x$mu - q * sqrt(tau2 + se^2)), pi_ub = arr(x$mu + q * sqrt(tau2 + se^2)), bos = arr(100 * (1 - se^2 / vuv)),
        eigSigma = arr(eigen(x$Sigma, symmetric = TRUE, only.values = TRUE)$values),
        grad_theta = x$grad_theta, kkt_GS = max(abs(x$G %*% x$SigmaStd)), kkt_minEigG = min(eg), kkt_maxEigG = max(eg),
        n_starts = x$n_starts, n_starts_at_best = x$n_starts_at_best, worst_start_gap = x$worst_start_gap),
      metafor = mf, mvmeta = mv)
  }
  list(name = D$name, outcomes = arr(D$outcomes), kj = arr(kj), studies = studies, fits = fits)
}
nmz <- names(C)
sel <- if (exists(".MVO_CHUNK")) seq(.MVO_CHUNK[1], length(C), by = .MVO_CHUNK[2]) else seq_along(C)
if (!exists(".MVO_CHUNK")) cat("{\"meta\":{\"R\":\"", R.version.string, "\",\"metafor\":\"", as.character(packageVersion("metafor")), "\",\"mvmeta\":\"", as.character(packageVersion("mvmeta")),
    "\",\"metadat\":\"", as.character(packageVersion("metadat")), "\",\"numDeriv\":\"", as.character(packageVersion("numDeriv")), "\",\"seed\":20261215},\n\"cases\":{\n", sep = "")
for (j in sel) {
  if (exists(".NP_OUT") && file.exists(sprintf("%s/%03d.json", .NP_OUT, j))) next
  line <- paste0("\"", nmz[j], "\":", js(one(C[[j]])))
  if (exists(".NP_OUT")) writeLines(line, sprintf("%s/%03d.json", .NP_OUT, j)) else cat(line, if (j != sel[length(sel)]) "," else "", "\n", sep = "")
}
if (!exists(".MVO_CHUNK")) cat("}}\n")
