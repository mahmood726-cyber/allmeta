# Independent R implementation of the Riley, Thompson & Abrams (2008) overall-correlation model as the page fits it
# for p >= 2 outcomes (shared/multivariate-outcomes.js, fitRiley), REML:
#   Cov(y_ia, y_ic) = R_ac sqrt((s_ia^2 + psi_a^2)(s_ic^2 + psi_c^2)),  R a correlation matrix, within-study
#   correlations not used; studies may report a subset of the outcomes.
# No R package fits this model for p > 2 (metamisc::riley is bivariate only; the app's tests/oracle.R compares two
# bivariate datasets with it), so this is our own implementation from the published model, not a package: the
# restricted likelihood is written out below and maximised from 12 starts by BFGS with Richardson-extrapolated
# gradients (numDeriv), then by Newton steps on the numDeriv Hessian until the gradient is ~1e-9.
# A fit whose R has a smallest eigenvalue below 1e-6 is on the boundary (the page refuses those).
#
# Needs mvmeta and metadat (data only) and numDeriv. Prints JSON to stdout:
#   Rscript multivariate-outcomes-riley-r-validation.R > multivariate-outcomes-riley-r-validation.json
suppressMessages({ library(mvmeta); library(metadat); library(numDeriv) })

build <- function(th, p) {
  psi2 <- th[1:p]^2; K <- diag(p); if (p > 1) K[lower.tri(K)] <- th[-(1:p)]     # column-major below the diagonal
  K <- K / sqrt(rowSums(K^2)); list(psi2 = psi2, R = tcrossprod(K))
}
Fof <- function(th, D) {
  p <- length(D$outcomes); b <- build(th, p); M <- matrix(0, p, p); bv <- numeric(p); F <- 0; Ws <- list()
  for (i in seq_along(D$studies)) {
    s <- D$studies[[i]]; o <- s$o; sd <- sqrt(diag(s$S) + b$psi2[o]); V <- b$R[o, o, drop = FALSE] * (sd %o% sd)
    Rc <- tryCatch(chol(V), error = function(e) NULL); if (is.null(Rc)) return(list(f = 1e300))
    W <- chol2inv(Rc); F <- F + 2 * sum(log(diag(Rc))); M[o, o] <- M[o, o] + W; bv[o] <- bv[o] + W %*% s$y; Ws[[i]] <- W
  }
  RM <- tryCatch(chol(M), error = function(e) NULL); if (is.null(RM)) return(list(f = 1e300))
  C <- chol2inv(RM); mu <- drop(C %*% bv); F <- F + 2 * sum(log(diag(RM)))
  for (i in seq_along(D$studies)) { s <- D$studies[[i]]; r <- s$y - mu[s$o]; F <- F + sum(r * (Ws[[i]] %*% r)) }
  list(f = F, mu = mu, C = C, b = b)
}
kj_of <- function(D) sapply(seq_along(D$outcomes), function(j) sum(sapply(D$studies, function(s) j %in% s$o)))
riley <- function(D) {
  p <- length(D$outcomes); f <- function(th) Fof(th, D)$f; g <- function(th) grad(f, th)
  t2 <- sapply(seq_len(p), function(j) { ys <- unlist(lapply(D$studies, function(s) s$y[s$o == j])); vs <- unlist(lapply(D$studies, function(s) diag(s$S)[s$o == j])); max(var(ys) - mean(vs), 0.05 * mean(vs)) })
  nOff <- p * (p - 1) / 2; set.seed(3); best <- NULL; fs <- numeric(0)
  starts <- c(lapply(list(c(1, 0), c(1, 0.5), c(1, -0.5), c(0.1, 0), c(4, 0), c(0.01, 0.3)), function(a) c(sqrt(a[1] * t2), rep(a[2], nOff))),
              lapply(1:6, function(z) c(sqrt(t2 * runif(p, 0.1, 3)), rnorm(nOff, 0, 1))))
  for (s0 in starts) {
    o <- tryCatch(optim(s0, f, g, method = "BFGS", control = list(reltol = 1e-14, maxit = 2000)), error = function(e) NULL); if (is.null(o)) next
    fs <- c(fs, o$value); if (is.null(best) || o$value < best$value) best <- o
  }
  th <- best$par; fv <- best$value
  for (it in 1:12) {
    gg <- g(th); if (max(abs(gg)) < 1e-10) break
    H <- hessian(f, th); e <- eigen((H + t(H)) / 2, symmetric = TRUE); keep <- e$values > 1e-8 * max(abs(e$values))
    d <- -e$vectors[, keep, drop = FALSE] %*% ((t(e$vectors[, keep, drop = FALSE]) %*% gg) / e$values[keep]); st <- 1; ok <- FALSE
    for (bt in 1:25) { f2 <- f(th + st * drop(d)); if (f2 <= fv + 1e-13 * max(1, abs(fv))) { th <- th + st * drop(d); fv <- f2; ok <- TRUE; break }; st <- st / 2 }
    if (!ok) break
  }
  e <- Fof(th, D); N <- sum(sapply(D$studies, function(s) length(s$o))); se <- sqrt(diag(e$C))
  co <- Reduce(`+`, lapply(D$studies, function(s) { v <- numeric(p); v[s$o] <- 1; v %o% v }))
  list(mu = arr(e$mu), se = arr(se), psi = arr(sqrt(e$b$psi2)), R = e$b$R, coReported = co, logLik = -0.5 * ((N - p) * log(2 * pi) - sum(log(kj_of(D))) + e$f),
       minEigR = min(eigen(e$b$R, symmetric = TRUE, only.values = TRUE)$values), gradmax = max(abs(g(th))), n_starts = length(fs), n_starts_at_best = sum(fs <= fv + 1e-6))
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

C <- C[c("hsls", "berkey98", "hyp", "p53", head(grep("^sim", names(C), value = TRUE), 7))]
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
  p <- length(D$outcomes)
  studies <- lapply(D$studies, function(s) { y <- rep(NA_real_, p); y[s$o] <- s$y; list(label = s$label, y = arr(y), S = s$Sfull) })
  list(name = D$name, outcomes = arr(D$outcomes), studies = studies, riley = riley(D))
}
nmz <- names(C)
sel <- if (exists(".MVO_CHUNK")) seq(.MVO_CHUNK[1], length(C), by = .MVO_CHUNK[2]) else seq_along(C)
if (!exists(".MVO_CHUNK")) cat("{\"meta\":{\"R\":\"", R.version.string, "\",\"mvmeta\":\"", as.character(packageVersion("mvmeta")),
    "\",\"metadat\":\"", as.character(packageVersion("metadat")), "\",\"numDeriv\":\"", as.character(packageVersion("numDeriv")), "\",\"seed\":20261215},\n\"cases\":{\n", sep = "")
for (j in sel) {
  if (exists(".NP_OUT") && file.exists(sprintf("%s/%03d.json", .NP_OUT, j))) next
  line <- paste0("\"", nmz[j], "\":", js(one(C[[j]])))
  if (exists(".NP_OUT")) writeLines(line, sprintf("%s/%03d.json", .NP_OUT, j)) else cat(line, if (j != sel[length(sel)]) "," else "", "\n", sep = "")
}
if (!exists(".MVO_CHUNK")) cat("}}\n")
