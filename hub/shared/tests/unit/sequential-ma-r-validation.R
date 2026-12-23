# sequential-ma-r-validation.R
#
# R reference for shared/sequential-ma.js (the sequential-ma page; also the boundary engine of the tsa page).
#
#  (A) Efficacy boundaries, every family / sidedness / spending convention the engine offers:
#      an INDEPENDENT R implementation - exact group-sequential crossing probabilities by the
#      Armitage-McPherson-Rowe recursion with composite Gauss-Legendre quadrature (the engine uses the
#      Jennison-Turnbull Simpson grid), boundary by stats::uniroot. Cross-checked against
#      mvtnorm::pmvnorm (Miwa) in part (0).
#  (B) RTSA 0.2.2 boundaries(): efficacy and non-binding futility boundaries and the information
#      inflation root, one- and two-sided, O'Brien-Fleming and Pocock spending ("per-side" convention).
#  (C) The page's default design (two-sided, "total" convention, beta 0.20, non-binding futility):
#      RTSA 0.2.2's own beta_boundary() / inf_warp() applied to the total-convention efficacy
#      boundaries of part (A), with the root search of boundaries().
#
# RTSA is not in the repository's WebR. Parts (B) and (C) need its R source and the R transcription of
# its C++ kernel:   git clone --depth 1 https://github.com/cran/RTSA <dir>
#                   source("rtsa-0.2.2-cpp-shim.R"); RTSA_SRC <- "<dir>"   (or the RTSA_SRC environment variable)
# Without them (B) and (C) are written as empty lists.
#
#   Rscript sequential-ma-r-validation.R > sequential-ma-r-validation.json
suppressWarnings(suppressMessages(library(mvtnorm)))
rtsa_src <- if (exists("RTSA_SRC")) RTSA_SRC else Sys.getenv("RTSA_SRC")
have_rtsa <- nzchar(rtsa_src) && exists("recur_int")
if (!have_rtsa && Sys.getenv("ALLOW_PARTIAL_REFERENCE") != "1") stop("RTSA (RTSA_SRC plus rtsa-0.2.2-cpp-shim.R) not supplied: the reference section would be null and would silently replace the pinned JSON. Supply it, or set ALLOW_PARTIAL_REFERENCE=1 to emit the partial output on purpose.", call. = FALSE)
if (have_rtsa) for (f in c("RTSA_helperfunctions.R", "boundaries.R")) source(file.path(rtsa_src, "R", f))

gl_rule <- function(n) {
  i <- seq_len(n - 1); b <- i / sqrt(4 * i^2 - 1)
  J <- matrix(0, n, n); J[cbind(i, i + 1)] <- b; J[cbind(i + 1, i)] <- b
  e <- eigen(J, symmetric = TRUE); o <- order(e$values)
  list(x = e$values[o], w = 2 * e$vectors[1, o]^2)
}
GL <- gl_rule(16)
nodes <- function(lo, hi, s) {           # panels no wider than the narrowest neighbouring transition kernel
  np <- max(40, ceiling((hi - lo) / s))
  ed <- seq(lo, hi, length.out = np + 1); hw <- (ed[2] - ed[1]) / 2; mid <- (ed[-1] + ed[-(np + 1)]) / 2
  list(z = as.vector(outer(GL$x * hw, mid, "+")), w = rep(GL$w * hw, np))
}
# boundaries under H0 for information t (any scale) and per-side increments inc; sided 2 = symmetric
ld_exact <- function(t, inc, sided) {
  K <- length(t); b <- rep(Inf, K); st <- NULL
  ksd <- function(k) { g <- c(if (k > 1) (t[k] - t[k - 1]) / t[k], if (k < K) (t[k + 1] - t[k]) / t[k]); sqrt(min(g)) }
  for (k in seq_len(K)) {
    if (inc[k] > 0) {
      if (is.null(st)) b[k] <- qnorm(inc[k], lower.tail = FALSE)
      else {
        s <- sqrt((t[k] - st$t) / t[k]); m <- st$z * sqrt(st$t / t[k])
        b[k] <- uniroot(function(x) sum(st$h * pnorm((x - m) / s, lower.tail = FALSE)) - inc[k], c(-10, 40), tol = 1e-13)$root
      }
    }
    if (k == K || !any(inc[(k + 1):K] > 0)) break
    lo <- if (sided == 2) max(-b[k], -39) else -10; hi <- min(b[k], 39); nd <- nodes(lo, hi, ksd(k))
    if (is.null(st)) h <- nd$w * dnorm(nd$z)
    else {
      s <- sqrt((t[k] - st$t) / t[k]); m <- st$z * sqrt(st$t / t[k])
      h <- nd$w * as.vector(dnorm(outer(nd$z, m, "-") / s) %*% st$h) / s
    }
    st <- list(t = t[k], z = nd$z, h = h)
  }
  b
}
fam <- function(family, a, t) { t <- pmin(t, 1); switch(family,
  OBF = 2 * pnorm(qnorm(a / 2, lower.tail = FALSE) / sqrt(t), lower.tail = FALSE),
  POCOCK = a * log(1 + (exp(1) - 1) * t), LINEAR = a * t) }
per_side <- function(family, alpha, t, sided, conv)
  if (sided == 1) fam(family, alpha, t) else if (conv == "per-side") fam(family, alpha / 2, t) else fam(family, alpha, t) / 2
efficacy <- function(t, alpha, family, sided, conv) ld_exact(t, pmax(0, diff(c(0, per_side(family, alpha, t, sided, conv)))), sided)

num <- function(x) paste0("[", paste(ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), ifelse(is.na(x), "null", ifelse(x > 0, "\"Inf\"", "\"-Inf\""))), collapse = ","), "]")
num1 <- function(x) if (is.null(x) || length(x) == 0 || is.na(x)) "null" else formatC(x, digits = 17, format = "g")

# ---------- (0) recursion vs mvtnorm ----------
mvmax <- 0
for (cf in list(list(t = c(.2, .5, 1), a = .05, f = "OBF", s = 2), list(t = c(.3, .6, 1), a = .025, f = "POCOCK", s = 1),
                list(t = c(.25, .5, .75, 1), a = .05, f = "LINEAR", s = 2), list(t = c(.4, .8, 1.25), a = .05, f = "OBF", s = 2))) {
  inc <- pmax(0, diff(c(0, per_side(cf$f, cf$a, cf$t, cf$s, "total")))); b <- ld_exact(cf$t, inc, cf$s)
  S <- outer(cf$t, cf$t, function(x, y) sqrt(pmin(x, y) / pmax(x, y)))
  for (k in 2:length(cf$t)) if (is.finite(b[k])) {
    lo <- if (cf$s == 2) c(-b[1:(k - 1)], b[k]) else c(rep(-Inf, k - 1), b[k])
    p <- suppressWarnings(pmvnorm(lower = lo, upper = c(b[1:(k - 1)], Inf), sigma = S[1:k, 1:k], algorithm = Miwa(steps = 4097))[1])
    mvmax <- max(mvmax, abs(p - inc[k]))
  }
}

# ---------- (A) exact efficacy ----------
grids <- list(c(1), c(.5, 1), c(.2, .4, .6, .8, 1), c(.25, .5, .75, 1), c(.3, .6, 1), c(.1, .15, .6, .95, 1), c(.4, .8, 1.25),
              (1:10) / 10, c(.05, .5, 1), c(.6, .9), c(.5, .52, 1), c(.3, .7, 1, 1.4, 2), c(.02, .04, .3, 1), c(.7, 1.1), (1:15) / 15)
prog <- function(tag, x) if (exists("SEQ_OUT")) cat(tag, x, "\n", file = SEQ_OUT, append = TRUE)   # optional progress file
A <- character(0); i <- 0
for (t in grids) for (family in c("OBF", "POCOCK", "LINEAR")) for (sided in 1:2) for (conv in c("total", "per-side")) {
  if (sided == 1 && conv == "per-side") next
  i <- i + 1; alpha <- c(0.05, 0.01, 0.025, 0.1, 0.001)[1 + i %% 5]
  b <- efficacy(t, alpha, family, sided, conv)
  spent <- sided * pmax(0, diff(c(0, per_side(family, alpha, t, sided, conv))))    # alpha spent at each look, both sides together
  A <- c(A, sprintf("{\"t\":%s,\"alpha\":%s,\"family\":\"%s\",\"sided\":%d,\"convention\":\"%s\",\"b\":%s,\"spend\":%s}", num(t), num1(alpha), family, sided, conv, num(b), num(spent)))
  prog("A", A[length(A)])
}

# ---------- (B) RTSA boundaries() ----------
B <- character(0); C <- character(0)
if (have_rtsa) {
  tims <- list(c(.5, 1), c(.25, .5, .75, 1), c(.2, .4, .6, .8, 1), c(.3, .6, 1), c(.33, .66, 1), c(.5, .75, 1), (1:8) / 8, c(.4, .7), c(.1, .5, 1))
  es <- c(OBF = "esOF", POCOCK = "esPoc"); j <- 0
  for (tm in tims) for (side in 1:2) for (fa in c("OBF", "POCOCK")) for (fut in c("none", "non-binding")) for (fb in c("OBF", "POCOCK")) {
    if (fut == "none" && fb == "POCOCK") next
    j <- j + 1; ab <- list(c(.05, .1), c(.05, .2), c(.01, .1), c(.1, .3))[[1 + j %% 4]]
    b <- tryCatch(suppressWarnings(boundaries(timing = tm, alpha = ab[1], beta = ab[2], side = side, futility = fut, es_alpha = es[[fa]],
                             es_beta = if (fut == "none") NULL else es[[fb]])), error = function(e) NULL)
    if (is.null(b)) next
    fbd <- if (fut == "none") NA else if (side == 1) b$beta_lbound else b$beta_ubound
    B <- c(B, sprintf("{\"t\":%s,\"alpha\":%s,\"beta\":%s,\"sided\":%d,\"family\":\"%s\",\"futility\":%s,\"futilityFamily\":\"%s\",\"efficacy\":%s,\"root\":%s,\"fut\":%s}",
      num(tm), num1(ab[1]), num1(ab[2]), side, fa, if (fut == "none") "false" else "true", fb, num(b$alpha_ubound), num1(b$root), num(fbd)))
    prog("B", B[length(B)])
  }
  # ---------- (C) page default: total-convention efficacy + RTSA's non-binding futility rule ----------
  for (tm in list(c(.25, .5, .75, 1), c(.2, .4, .6, .8, 1), c(.5, 1), c(.3, .6, 1), c(.4, .7), (1:6) / 6, c(.1, .5, .9, 1))) for (fa in c("OBF", "POCOCK", "LINEAR")) for (alpha in c(.05, .01)) {
    beta <- 0.20; timing <- if (max(tm) < 1) c(tm, 1) else tm
    eff <- efficacy(timing, alpha, fa, 2, "total")
    bo <- list(alpha = alpha, alpha_ubound = eff, alpha_lbound = -eff)
    delta <- abs(qnorm(alpha / 2) + qnorm(beta)); eb <- if (fa == "POCOCK") "esPoc" else "esOF"
    if (fa == "LINEAR") next   # RTSA has no linear beta-spending through this interface
    sol <- function(rm) { up <- 0.95; r <- NULL
      for (it in 1:60) { r <- try(uniroot(inf_warp, lower = up - 0.05, upper = up, alpha_boundaries = bo, tol = 1e-09, side = 1, rm_bs = rm,
                                            delta = delta, timing = timing, es_beta = eb, beta = beta)$root, TRUE)
        if (inherits(r, "try-error")) up <- up + 0.05 else break }
      if (inherits(r, "try-error")) NULL else r }
    r0 <- sol(0); if (is.null(r0)) next
    lb <- beta_boundary(inf_frac = timing, beta = beta, side = 1, alpha_boundaries = bo, delta = delta, warp_root = r0, es_beta = eb)
    rm <- sum(lb$za < 0); r1 <- if (rm > 0) sol(rm) else r0; if (is.null(r1)) next
    lb <- beta_boundary(inf_frac = timing, beta = beta, side = 1, alpha_boundaries = bo, delta = delta, rm_bs = rm, warp_root = r1, es_beta = eb)
    za <- ifelse(abs(lb$za) == 20, NA, lb$za)
    C <- c(C, sprintf("{\"t\":%s,\"alpha\":%s,\"beta\":0.2,\"family\":\"%s\",\"efficacy\":%s,\"root\":%s,\"fut\":%s}", num(tm), num1(alpha), fa, num(eff[seq_along(tm)]), num1(r1), num(za[seq_along(tm)])))
    prog("C", C[length(C)])
  }
}
cat(sprintf("{\n\"R\":\"%s\",\"mvtnorm\":\"%s\",\"RTSA\":%s,\n\"pmvnorm_max_abs_diff\":%s,\n\"exact\":[\n%s\n],\n\"rtsa\":[\n%s\n],\n\"page_default\":[\n%s\n]\n}\n",
  R.version.string, as.character(packageVersion("mvtnorm")), if (have_rtsa) "\"0.2.2\"" else "null", num1(mvmax),
  paste(A, collapse = ",\n"), paste(B, collapse = ",\n"), paste(C, collapse = ",\n")))
