# tsa-r-validation.R
#
# R reference for every number the tsa page shows (tsa/index.html):
#
#   * cumulative fixed-effect estimate, SE, Z and information after each trial
#       -> metafor::cumul(rma(yi, sei = sei, method = "FE"))
#   * required information size (z_{1-a/2} + z_{power})^2 / delta^2 x D
#       -> base R; and, for a mean difference with SD s in two equal arms, the same size in
#          participants, 4 s^2 x RIS, against RTSA 0.2.2 ris(outcome = "MD")$NF (optional, see below)
#   * Lan-DeMets O'Brien-Fleming monitoring boundary at the page's looks t_k = cumulative information / RIS
#       -> an INDEPENDENT R implementation: exact group-sequential crossing probabilities by the
#          Armitage-McPherson-Rowe recursion with composite Gauss-Legendre quadrature, boundary by
#          uniroot. Both spending conventions: "total" (the page: a(t) = 2 - 2 pnorm(z_{a/2} / sqrt(t)) over
#          both sides) and "per side" (RTSA, ldbounds, gsDesign: the function of a/2 on each side).
#          The recursion is cross-checked against mvtnorm::pmvnorm in gsdesign-r-validation.R; here the
#          per-side boundaries are compared with RTSA 0.2.2 boundaries() when its source is available.
#   * TSA-adjusted confidence interval: estimate -/+ boundary x SE (RTSA inference(), fixed-effect form)
#
# RTSA is not in the repository's WebR. To include the RTSA columns, point RTSA_SRC at a CRAN source
# checkout (git clone --depth 1 https://github.com/cran/RTSA) and source rtsa-0.2.2-cpp-shim.R (an R
# transcription of the package's 141-line C++ quadrature kernel) first. Without it those fields are null.
#
#   Rscript tsa-r-validation.R > tsa-r-validation.json
suppressWarnings(suppressMessages(library(metafor)))
rtsa_src <- if (exists("RTSA_SRC")) RTSA_SRC else Sys.getenv("RTSA_SRC")
have_rtsa <- nzchar(rtsa_src) && exists("recur_int")
if (!have_rtsa && Sys.getenv("ALLOW_PARTIAL_REFERENCE") != "1") stop("RTSA (RTSA_SRC plus rtsa-0.2.2-cpp-shim.R) not supplied: the reference section would be null and would silently replace the pinned JSON. Supply it, or set ALLOW_PARTIAL_REFERENCE=1 to emit the partial output on purpose.", call. = FALSE)
if (have_rtsa) for (f in c("RTSA_helperfunctions.R", "boundaries.R", "ris.R")) source(file.path(rtsa_src, "R", f))

# ---------- exact recursion ----------
gl_rule <- function(n) {
  i <- seq_len(n - 1); b <- i / sqrt(4 * i^2 - 1)
  J <- matrix(0, n, n); J[cbind(i, i + 1)] <- b; J[cbind(i + 1, i)] <- b
  e <- eigen(J, symmetric = TRUE); o <- order(e$values)
  list(x = e$values[o], w = 2 * e$vectors[1, o]^2)
}
GL <- gl_rule(16)
nodes <- function(lo, hi, s) {           # 16-point panels at most 2.5 SDs of the narrowest neighbouring transition kernel
  np <- max(40, ceiling((hi - lo) / (2.5 * s)))
  ed <- seq(lo, hi, length.out = np + 1); hw <- (ed[2] - ed[1]) / 2; mid <- (ed[-1] + ed[-(np + 1)]) / 2
  list(z = as.vector(outer(GL$x * hw, mid, "+")), w = rep(GL$w * hw, np))
}
# two-sided symmetric boundaries under H0 for information fractions t and per-side increments inc
ld_exact <- function(t, inc) {
  K <- length(t); b <- rep(Inf, K); st <- NULL
  ksd <- function(k) { g <- c(if (k > 1) (t[k] - t[k - 1]) / t[k], if (k < K) (t[k + 1] - t[k]) / t[k]); sqrt(min(g)) }
  for (k in seq_len(K)) {
    if (inc[k] > 0) {
      if (is.null(st)) b[k] <- qnorm(inc[k], lower.tail = FALSE)
      else {
        s <- sqrt((t[k] - st$t) / t[k]); m <- st$z * sqrt(st$t / t[k])
        b[k] <- uniroot(function(x) sum(st$h * pnorm((x - m) / s, lower.tail = FALSE)) - inc[k], c(0, 40), tol = 1e-13)$root
      }
    }
    if (k == K || !any(inc[(k + 1):K] > 0)) break
    lo <- max(-b[k], -39); hi <- min(b[k], 39); nd <- nodes(lo, hi, ksd(k))
    if (is.null(st)) h <- nd$w * dnorm(nd$z)
    else {
      s <- sqrt((t[k] - st$t) / t[k]); m <- st$z * sqrt(st$t / t[k])
      h <- nd$w * as.vector(dnorm(outer(nd$z, m, "-") / s) %*% st$h) / s
    }
    st <- list(t = t[k], z = nd$z, h = h)
  }
  b
}
obf_cum <- function(a, t) 2 * pnorm(qnorm(a / 2, lower.tail = FALSE) / sqrt(pmin(t, 1)), lower.tail = FALSE)
bound <- function(t, alpha, conv) {
  cum <- if (conv == "total") obf_cum(alpha, t) / 2 else obf_cum(alpha / 2, t)
  ld_exact(t, pmax(0, diff(c(0, cum))))
}

# ---------- data ----------
num <- function(x) paste0("[", paste(ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), ifelse(is.na(x), "null", "\"Inf\"")), collapse = ","), "]")
num1 <- function(x) if (is.null(x) || is.na(x)) "null" else formatC(x, digits = 17, format = "g")
esc <- function(d) { d <- d[is.finite(d$yi) & d$vi > 0, ]; list(yi = as.numeric(d$yi), sei = sqrt(as.numeric(d$vi))) }
sets <- list(
  page_example = list(yi = c(-0.18, -0.25, -0.28, -0.22, -0.19), sei = c(0.22, 0.18, 0.12, 0.08, 0.06)),
  oracle       = list(yi = c(-0.20, -0.35, -0.10, -0.28, -0.15), sei = c(0.18, 0.22, 0.15, 0.20, 0.12)),
  bcg          = esc(escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)),
  hackshaw1998 = list(yi = as.numeric(dat.hackshaw1998$yi)[1:20], sei = sqrt(dat.hackshaw1998$vi)[1:20]),
  normand1999  = esc(escalc(measure = "SMD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = dat.normand1999)),
  hart1999     = esc(escalc(measure = "IRR", x1i = x1i, x2i = x2i, t1i = t1i, t2i = t2i, data = dat.hart1999)),
  one_study    = list(yi = 0.4, sei = 0.2),
  two_equal    = list(yi = c(0.3, 0.3), sei = c(0.1, 0.1)),
  large_scale  = list(yi = c(1200, 800, 1500, 950), sei = c(400, 350, 500, 300)),
  tiny_scale   = list(yi = c(2e-4, 3.5e-4, 1e-4, 2.2e-4, 2.9e-4), sei = c(1.5e-4, 1.2e-4, 9e-5, 1.1e-4, 8e-5)),
  sign_change  = list(yi = c(0.5, -0.4, 0.2, -0.1, 0.05, 0.3), sei = c(0.3, 0.25, 0.2, 0.2, 0.15, 0.1)))
# for each data set: RIS settings chosen relative to its total information so that the final look sits at
# about 30%, 70%, 100% and 180% of the RIS (the last exercises looks after the information is complete)
out <- character(0)
for (nm in names(sets)) {
  d <- sets[[nm]]; k <- length(d$yi)
  cm <- cumul(rma(d$yi, sei = d$sei, method = "FE"))
  est <- as.numeric(cm$estimate); se <- as.numeric(cm$se); zv <- as.numeric(cm$zval); info <- 1 / se^2
  j <- 0
  for (frac in c(0.3, 0.7, 1, 1.8)) for (ap in list(c(0.05, 0.8, 1), c(0.01, 0.9, 1.5), c(0.05, 0.9, 2.5), c(0.1, 0.5, 1))) {
    j <- j + 1; if ((j + match(nm, names(sets))) %% 2 == 0 && frac != 1) next
    alpha <- ap[1]; power <- ap[2]; D <- ap[3]
    delta <- sqrt((qnorm(1 - alpha / 2) + qnorm(power))^2 * D / (info[k] / frac))     # so that info_k / RIS = frac
    delta <- signif(delta, 6)
    risv <- (qnorm(1 - alpha / 2) + qnorm(power))^2 / delta^2 * D
    t <- info / risv
    bt <- tryCatch(bound(t, alpha, "total"), error = function(e) rep(NA_real_, k))
    bp <- tryCatch(bound(t, alpha, "per-side"), error = function(e) rep(NA_real_, k))
    now <- function(b) { f <- b[is.finite(b)]; if (length(f)) f[length(f)] else NA }   # boundary in force at the last look
    bn <- now(bt)
    rb <- rep(NA_real_, k); nf <- NA
    if (have_rtsa) {
      tt <- t[t < 1]; if (length(tt) && all(diff(tt) > 0.01 * tt[-1]))
        rb[seq_along(tt)] <- tryCatch(boundaries(timing = tt, alpha = alpha, beta = 1 - power, side = 2, futility = "none", es_alpha = "esOF")$alpha_ubound[seq_along(tt)],
                                      error = function(e) rep(NA_real_, length(tt)))
      sdv <- 1.7   # mean difference, SD 1.7 per arm: participants = 4 sd^2 x information
      nf <- suppressWarnings(ris(outcome = "MD", mc = delta, sd_mc = sdv, alpha = alpha, beta = 1 - power, side = 2, fixed = TRUE))$NF
    }
    out <- c(out, sprintf(paste0("{\"set\":\"%s\",\"yi\":%s,\"sei\":%s,\"alpha\":%s,\"power\":%s,\"delta\":%s,\"D\":%s,",
      "\"ris\":%s,\"cumInfo\":%s,\"cumMu\":%s,\"cumSE\":%s,\"z\":%s,\"t\":%s,\"b_total\":%s,\"b_per_side\":%s,\"b_rtsa_per_side\":%s,",
      "\"bnd_now\":%s,\"adj_lo\":%s,\"adj_hi\":%s,\"naive_lo\":%s,\"naive_hi\":%s,\"rtsa_NF_md_sd1.7\":%s}"),
      nm, num(d$yi), num(d$sei), num1(alpha), num1(power), num1(delta), num1(D), num1(risv), num(info), num(est), num(se), num(zv), num(t),
      num(bt), num(bp), num(rb), num1(bn), num1(est[k] - bn * se[k]), num1(est[k] + bn * se[k]),
      num1(est[k] - qnorm(0.975) * se[k]), num1(est[k] + qnorm(0.975) * se[k]), num1(nf)))
    if (exists("TSA_OUT")) cat(out[length(out)], "\n", file = TSA_OUT, append = TRUE)   # progress file, optional
  }
}
cat(sprintf("{\n\"R\":\"%s\",\"metafor\":\"%s\",\"RTSA\":%s,\n\"cases\":[\n%s\n]\n}\n", R.version.string, as.character(packageVersion("metafor")),
  if (have_rtsa) "\"0.2.2\"" else "null", paste(out, collapse = ",\n")))
