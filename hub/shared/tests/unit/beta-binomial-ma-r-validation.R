# Exact-derivative R check of shared/beta-binomial-ma.js (common-rho beta-binomial meta-analysis).
#
# Independent of the page and of the app's own tests/oracle.R (which maximises on a rho grid with BFGS and takes the
# SE from a numerical Hessian, tolerance 1e-3). Here the log-likelihood, its gradient and its Hessian in
# (b0, b1, gamma = rho / (1 - rho)) are written out exactly, the maximum is refined by Newton until the gradient is
# ~1e-12, the rho = 0 boundary is decided by the exact Kuhn-Tucker condition (score in gamma at gamma = 0), the SE
# comes from the exact Hessian, and the profile-likelihood limits are exact roots (uniroot, tol 1e-13).
# Self-checks (printed in the JSON): the exact Hessian against numDeriv, the log-likelihood against the lbeta form,
# the binomial contrast against stats::glm.
#
# Corpus: 11 published sets of 2x2 tables, 8 constructed edge cases and 50 seeded simulations (69 datasets).
# Base R + numDeriv + metadat only. Prints JSON to stdout:
#   Rscript beta-binomial-ma-r-validation.R > beta-binomial-ma-r-validation.json
suppressMessages({ library(numDeriv); library(metadat) })

long <- function(m) data.frame(y = c(m[, 1], m[, 3]), n = c(m[, 2], m[, 4]), x = rep(c(1, 0), each = nrow(m)))

# sums over k < m of log(a + k g) and derivatives
# Direct sums, except for long sums that are far from the binomial limit (z = a / g <= 20 m), where the closed forms
# through lgamma / digamma / trigamma lose no digits to cancellation and cost the same whatever m is.
st <- function(a, g, m) {
  if (m <= 0) return(c(0, 0, 0, 0, 0, 0))
  if (m > 200 && g > 0 && a <= 20 * m * g) {
    z <- a / g; s1 <- (digamma(z + m) - digamma(z)) / g; s2 <- (trigamma(z) - trigamma(z + m)) / g^2
    return(c(m * log(g) + lgamma(z + m) - lgamma(z), s1, (m - a * s1) / g, -s2, -(s1 - a * s2) / g, -(m - 2 * a * s1 + a^2 * s2) / g^2))
  }
  k <- 0:(m - 1); u <- a + k * g
  c(sum(log(u)), sum(1 / u), sum(k / u), -sum(1 / u^2), -sum(k / u^2), -sum(k^2 / u^2))
}
ev <- function(D, b0, b1, g) {
  ll <- 0; G <- numeric(3); H <- matrix(0, 3, 3)
  for (i in seq_len(nrow(D))) {
    y <- D$y[i]; n <- D$n[i]; x <- D$x[i]; eta <- b0 + b1 * x
    mu <- plogis(eta); nu <- plogis(-eta)
    P <- st(mu, g, y); Q <- st(nu, g, n - y); R <- st(1, g, n)
    ll <- ll + lchoose(n, y) + P[1] + Q[1] - R[1]
    dmu <- P[2] - Q[2]; dg <- P[3] + Q[3] - R[3]
    dmm <- P[4] + Q[4]; dmg <- P[5] - Q[5]; dgg <- P[6] + Q[6] - R[6]
    m1 <- mu * nu; m2 <- m1 * (nu - mu)
    de <- dmu * m1; dee <- dmm * m1^2 + dmu * m2; deg <- dmg * m1
    v <- c(1, x)
    G <- G + c(de * v, dg)
    H[1:2, 1:2] <- H[1:2, 1:2] + dee * (v %o% v)
    H[1:2, 3] <- H[1:2, 3] + deg * v; H[3, 3] <- H[3, 3] + dgg
  }
  H[3, 1:2] <- H[1:2, 3]
  list(ll = ll, G = G, H = H)
}
ll_lbeta <- function(D, b0, b1, rho) {
  mu <- plogis(b0 + b1 * D$x)
  if (rho <= 0) return(sum(dbinom(D$y, D$n, mu, log = TRUE)))
  t <- (1 - rho) / rho
  sum(lchoose(D$n, D$y) + lbeta(D$y + mu * t, D$n - D$y + (1 - mu) * t) - lbeta(mu * t, (1 - mu) * t))
}

# damped Newton over the free coordinates, gamma >= 0 (active set)
newton <- function(D, p, free = c(TRUE, TRUE, TRUE)) {
  e <- ev(D, p[1], p[2], p[3])
  for (it in 1:400) {
    F <- which(free)
    if (free[3] && p[3] == 0 && e$G[3] <= 0) F <- setdiff(F, 3)
    if (!length(F)) break
    g <- e$G[F]
    if (max(abs(g) * ifelse(F == 3, max(1e-3, p[3]), 1)) < 1e-12) break
    M <- -e$H[F, F, drop = FALSE]; lam <- 0; d <- NULL
    repeat {
      R <- tryCatch(chol(M + lam * diag(1 + abs(diag(M)), length(F))), error = function(z) NULL)
      if (!is.null(R)) { d <- backsolve(R, forwardsolve(t(R), g)); break }
      lam <- if (lam == 0) 1e-8 else lam * 10
      if (lam > 1e12) return(NULL)
    }
    t <- 1; ok <- FALSE
    for (bt in 1:60) {
      q <- p; q[F] <- q[F] + t * d; if (q[3] < 0) q[3] <- 0
      e2 <- ev(D, q[1], q[2], q[3])
      if (is.finite(e2$ll) && e2$ll >= e$ll - 1e-13 * max(1, abs(e$ll))) { ok <- TRUE; break }
      t <- t / 2
    }
    if (!ok) break
    step <- max(abs(q - p)); p <- q; e <- e2
    if (step < 1e-14) break
  }
  # Polish: near the maximum the log-likelihood changes by less than its own rounding error, so the line search above
  # can stop early. Plain Newton steps on the exact gradient, each kept only if it lowers the gradient.
  for (it in 1:10) {
    F <- which(free); if (free[3] && p[3] == 0 && e$G[3] <= 0) F <- setdiff(F, 3)
    if (!length(F)) break
    g <- e$G[F]; if (max(abs(g)) < 1e-13) break
    d <- tryCatch(solve(-e$H[F, F, drop = FALSE], g), error = function(z) NULL); if (is.null(d)) break
    q <- p; q[F] <- q[F] + d; if (q[3] < 0) break
    e2 <- ev(D, q[1], q[2], q[3]); if (!is.finite(e2$ll) || max(abs(e2$G[F])) >= max(abs(g))) break
    p <- q; e <- e2
  }
  list(p = p, e = e)
}
START <- c(0, 1e-4, 1e-3, 0.01, 0.03, 0.1, 0.25, 0.5, 0.8)
gfit <- function(D, fixb1 = NULL, warm = NULL, quick = FALSE) {
  tT <- sum(D$y[D$x == 1]); nT <- sum(D$n[D$x == 1]); tC <- sum(D$y[D$x == 0]); nC <- sum(D$n[D$x == 0])
  b0s <- qlogis((tC + 0.5) / (nC + 1)); b1s <- if (is.null(fixb1)) qlogis((tT + 0.5) / (nT + 1)) - b0s else fixb1
  free <- c(TRUE, is.null(fixb1), TRUE); best <- NULL
  starts <- lapply(START, function(r) c(b0s, b1s, r / (1 - r)))
  # inside a profile root search (quick): warm start from the estimate and the binomial start only; the root is then
  # verified with every start (see bound())
  if (!is.null(warm)) starts <- if (quick) list(c(warm[1], b1s, warm[3]), c(warm[1], b1s, 0)) else c(list(c(warm[1], b1s, warm[3]), c(warm[1], b1s, 0)), starts)
  for (s in starts) {
    r <- newton(D, s, free)
    if (!is.null(r) && is.finite(r$e$ll) && (is.null(best) || r$e$ll > best$e$ll + 1e-13)) best <- r
  }
  best
}

one <- function(m) {
  D <- long(m)
  f <- gfit(D); p <- f$p; e <- f$e
  boundary <- p[3] == 0
  V <- if (boundary) solve(-e$H[1:2, 1:2]) else solve(-e$H)
  # exact Kuhn-Tucker score in gamma at the binomial fit (gamma = 0): > 0 means rho > 0 at the maximum
  bin <- newton(D, c(p[1], p[2], 0), c(TRUE, TRUE, FALSE))
  kkt <- bin$e$G[3]
  gl <- suppressWarnings(glm(cbind(y, n - y) ~ x, family = binomial, data = D, control = glm.control(epsilon = 1e-14, maxit = 100)))
  target <- e$ll - qchisq(0.95, 1) / 2
  prof <- function(b1, quick = TRUE) gfit(D, fixb1 = b1, warm = p, quick = quick)$e$ll - target
  bound <- function(dir) {
    far <- p[2] + dir * 30
    if (prof(far, FALSE) > 0) return(dir * Inf)
    # bracket by doubling from the estimate, then the exact root
    h <- max(0.05, sqrt(V[2, 2])); lo <- p[2]
    repeat { hi <- p[2] + dir * min(h, 30); if (prof(hi, FALSE) < 0) break; lo <- hi; h <- h * 2 }
    r <- uniroot(prof, sort(c(lo, hi)), tol = 1e-13, maxiter = 200)$root
    # verify the root with every start; if a higher constrained maximum exists there, search again with every start
    if (abs(prof(r, FALSE)) > 1e-9) r <- uniroot(function(b) prof(b, FALSE), sort(c(lo, hi)), tol = 1e-13, maxiter = 200)$root
    r
  }
  l0 <- gfit(D, fixb1 = 0, warm = p)$e$ll; lr <- max(0, 2 * (e$ll - l0))
  # self-checks
  nd_g <- if (!boundary) max(abs(grad(function(q) ev(D, q[1], q[2], q[3])$ll, p + c(0.01, 0.01, 0.01 * p[3])) - ev(D, p[1] + 0.01, p[2] + 0.01, p[3] * 1.01)$G)) else NA
  nd_h <- if (!boundary) max(abs(hessian(function(q) ev(D, q[1], q[2], q[3])$ll, p) - e$H) / (1 + abs(e$H))) else NA
  rho <- p[3] / (1 + p[3])
  list(b0 = p[1], b1 = p[2], rho = rho, gamma = p[3], boundary = boundary, ll = e$ll, gradmax = max(abs(e$G[if (boundary) 1:2 else 1:3])),
       kkt_gamma0 = kkt, se_b0 = sqrt(V[1, 1]), se_b1 = sqrt(V[2, 2]),
       se_rho = if (boundary) NA else sqrt(V[3, 3]) / (1 + p[3])^2,
       prof_lo = bound(-1), prof_hi = bound(1), lr0 = lr, p_lr = pchisq(lr, 1, lower.tail = FALSE),
       z = p[2] / sqrt(V[2, 2]), p_wald = 2 * pnorm(-abs(p[2] / sqrt(V[2, 2]))),
       bin_b1 = bin$p[2], bin_se = sqrt(solve(-bin$e$H[1:2, 1:2])[2, 2]), bin_ll = bin$e$ll,
       glm_b1 = unname(coef(gl)[2]), glm_se = unname(sqrt(vcov(gl)[2, 2])), glm_ll = as.numeric(logLik(gl)),
       ll_lbeta = ll_lbeta(D, p[1], p[2], rho), nd_grad = nd_g, nd_hess = nd_h)
}

# ---- corpus -------------------------------------------------------------------------------------------------
rows <- function(a, b, c, d) cbind(a, b, c, d)
C <- list()
# dat.nissen2007 (metadat >= 1.6; typed in here so the script also runs with older metadat): MI and death
C$nissen_mi <- matrix(c(2,357,0,176, 2,391,1,207, 1,774,1,185, 0,213,1,109, 1,232,0,116, 0,43,1,47, 1,121,0,124, 5,110,2,114, 1,382,0,384, 1,284,0,135, 0,294,1,302, 2,563,0,142, 2,278,1,279, 2,418,0,212, 2,395,1,198, 1,203,1,106, 1,104,2,99, 2,212,0,107, 3,138,1,139, 0,196,0,96, 0,122,1,120, 0,175,1,173, 1,56,0,58, 1,39,0,38, 0,561,2,276, 2,116,3,111, 1,148,0,143, 1,231,0,242, 1,89,0,88, 1,168,0,172, 0,116,0,61, 1,1172,0,377, 0,706,0,325, 1,204,2,185, 1,288,0,280, 1,254,0,272, 1,314,0,154, 0,162,0,160, 1,442,0,112, 1,394,0,124, 15,2635,9,2634, 27,1456,41,2895), ncol = 4, byrow = TRUE)
C$nissen_death <- matrix(c(1,357,0,176, 0,391,0,207, 0,774,0,185, 0,213,0,109, 1,232,0,116, 0,43,0,47, 0,121,0,124, 3,110,2,114, 0,382,0,384, 0,284,0,135, 2,294,1,302, 0,563,0,142, 0,278,1,279, 0,418,0,212, 2,395,0,198, 1,203,1,106, 0,104,0,99, 1,212,0,107, 1,138,0,139, 1,196,0,96, 0,122,0,120, 0,175,0,173, 0,56,0,58, 0,39,0,38, 1,561,0,276, 2,116,1,111, 2,148,0,143, 1,231,0,242, 0,89,0,88, 1,168,0,172, 0,116,0,61, 1,1172,0,377, 1,706,0,325, 0,204,1,185, 1,288,0,280, 0,254,0,272, 0,314,0,154, 0,162,0,160, 1,442,0,112, 1,394,0,124, 12,2635,10,2634, 2,1456,5,2895), ncol = 4, byrow = TRUE)
d <- dat.axfors2021; C$axfors <- rows(d$hcq_arm_event, d$hcq_arm_total, d$control_arm_event, d$control_arm_total)
for (nm in c("li2007", "egger2001", "hine1989", "lee2004")) { d <- get(paste0("dat.", nm)); C[[nm]] <- rows(d$ai, d$n1i, d$ci, d$n2i) }
d <- dat.damico2009; C$damico2009 <- rows(d$xt, d$nt, d$xc, d$nc)
d <- dat.bcg; C$bcg <- rows(d$tpos, d$tpos + d$tneg, d$cpos, d$cpos + d$cneg)
d <- dat.yusuf1985; d <- d[d$table == "6" & complete.cases(d[, c("ai", "n1i", "ci", "n2i")]), ]; C$yusuf_t6 <- rows(d$ai, d$n1i, d$ci, d$n2i)
d <- dat.collins1985b; C$collins1985b <- rows(d$pre.xti, d$pre.nti, d$pre.xci, d$pre.nci)
C$syn_dz <- rbind(c(2, 50, 4, 50), c(1, 40, 3, 42), c(0, 30, 0, 30), c(0, 25, 0, 26), c(0, 60, 0, 58), c(3, 80, 5, 78))
C$syn_k2 <- rbind(c(3, 100, 7, 100), c(1, 60, 4, 58))
C$syn_boundary <- rbind(c(5, 100, 10, 100), c(5, 100, 10, 100), c(5, 100, 10, 100), c(5, 100, 10, 100))
C$syn_overdisp <- rbind(c(1, 100, 2, 100), c(10, 100, 25, 100), c(0, 100, 1, 100), c(15, 100, 30, 100), c(3, 100, 8, 100), c(20, 100, 35, 100))
C$syn_one_informative <- rbind(c(1, 50, 4, 50), c(0, 40, 0, 40), c(0, 45, 0, 44), c(0, 30, 0, 31))
C$syn_sparse_ci <- rbind(c(0, 20, 2, 20), c(0, 25, 1, 24), c(1, 30, 3, 30))
C$syn_allnone <- rbind(c(0, 10, 10, 10), c(10, 10, 0, 10), c(0, 12, 12, 12), c(11, 11, 1, 11), c(3, 9, 5, 9))
C$syn_n1 <- rbind(c(0, 1, 1, 1), c(1, 1, 0, 1), c(1, 2, 0, 3), c(0, 1, 0, 1), c(1, 1, 1, 2), c(0, 2, 1, 1))
set.seed(20261215)
rbb <- function(n, mu, rho) if (rho <= 0) rbinom(length(n), n, mu) else { t <- (1 - rho) / rho; rbinom(length(n), n, rbeta(length(n), mu * t, (1 - mu) * t)) }
for (i in 1:50) {
  k <- sample(c(2, 3, 4, 5, 6, 8, 10, 15, 25, 40), 1)
  base <- sample(c(0.002, 0.01, 0.03, 0.1, 0.3, 0.6), 1); lor <- sample(c(-1.2, -0.5, 0, 0.4, 1), 1)
  rho <- sample(c(0, 0, 1e-4, 0.002, 0.01, 0.05, 0.2, 0.5), 1)
  nmax <- sample(c(30, 60, 150, 500), 1)
  for (tries in 1:200) {
    nT <- pmax(1, round(runif(k, 5, nmax))); nC <- pmax(1, round(nT * sample(c(1, 1, 0.5, 2), k, replace = TRUE)))
    yT <- rbb(nT, plogis(qlogis(base) + lor), rho); yC <- rbb(nC, base, rho)
    if (sum(yT) > 0 && sum(yC) > 0 && sum(yT) < sum(nT) && sum(yC) < sum(nC)) break
  }
  C[[sprintf("sim%03d_k%d_rho%g", i, k, rho)]] <- rows(yT, nT, yC, nC)
}

num <- function(v) if (length(v) == 0 || is.na(v)) "null" else if (is.infinite(v)) (if (v > 0) "\"Inf\"" else "\"-Inf\"") else sprintf("%.17g", v)
nmz <- names(C)
# Optional (used to run the cases in parallel sessions): .BB_CHUNK <- c(i, n) keeps cases i, i + n, i + 2n, ...;
# .NP_OUT <- "dir" writes one file per case there instead of printing, and skips cases already written.
sel <- if (exists(".BB_CHUNK")) seq(.BB_CHUNK[1], length(C), by = .BB_CHUNK[2]) else seq_along(C)
if (!exists(".BB_CHUNK")) cat("{\n \"meta\": {\"R\": \"", R.version.string, "\", \"numDeriv\": \"", as.character(packageVersion("numDeriv")), "\", \"metadat\": \"",
    as.character(packageVersion("metadat")), "\", \"seed\": 20261215, \"n_cases\": ", length(C), "},\n \"cases\": [\n", sep = "")
for (j in sel) {
  if (exists(".NP_OUT") && file.exists(sprintf("%s/%03d.json", .NP_OUT, j))) next
  m <- C[[j]]; r <- one(m)
  line <- paste0("  {\"name\": \"", nmz[j], "\", \"idx\": ", j, ", \"rows\": [", paste(apply(m, 1, function(v) paste0("[", paste(v, collapse = ","), "]")), collapse = ","), "], ",
      "\"ref\": {", paste(sprintf("\"%s\": %s", names(r), sapply(r, function(v) if (is.logical(v) && !is.na(v)) tolower(as.character(v)) else num(v))), collapse = ", "), "}}")
  if (exists(".NP_OUT")) writeLines(line, sprintf("%s/%03d.json", .NP_OUT, j)) else cat(line, if (j != sel[length(sel)]) "," else "", "\n", sep = "")
}
if (!exists(".BB_CHUNK")) cat(" ]\n}\n")
