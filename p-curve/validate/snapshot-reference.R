# Reference for the "Snapshot hybrid" panel of the p-curve page: one original study published because it was
# significant, and one replication (van Aert & van Assen 2017). puniform 0.2.8.
# 1. snapshot(), snapshot_naive() and escompute() as shipped, for correlations, two-group means and two-group t values;
# 2. req_ni_r() as shipped (required replication sample size, with and without the original study), including inputs
#    where its second column prints "> 100,000" although the target is reached at n = 4, and inputs where its
#    bisection never ends (run under a 15 second limit: the limit being hit is the recorded result);
# 3. an independent exact power: the replication effect y ~ N(true effect, variance under that hypothesis), all four
#    hypotheses evaluated at the same y; the set where the posterior exceeds the target is located on a grid of
#    200,001 points over +-12 standard deviations, each boundary refined by uniroot at 1e-15, and its normal
#    probability summed. From it the smallest sample size (even for two groups) whose exact power reaches the target.
# Prints one JSON object per line, tagged. Run: Rscript snapshot-reference.R > out.txt, then
# node snapshot-reference-build.mjs out.txt   (PUNIFORM_SRC = the package's R directory when it is not installed;
# ALMSN_ONLY = COR, MD or MDT to run one measure)
options(digits = 17, warn = 1)
src <- Sys.getenv("PUNIFORM_SRC")
if (nzchar(src)) {
  for (f in c("snapshot.R", "snapshot_naive.R", "req_ni_r.R", "optim_ni_r.R", "escompute.R", "bisect.R", "fis_trans.R")) source(file.path(src, f))
} else { suppressMessages(library(puniform)); escompute <- puniform:::escompute; fis_trans <- puniform:::fis_trans }
only <- Sys.getenv("ALMSN_ONLY")
J <- function(x) {
  f <- function(v) {
    if (is.null(v)) return("null")
    if (is.list(v)) return(paste0("{", paste0('"', names(v), '":', vapply(v, f, ""), collapse = ","), "}"))
    if (is.character(v)) { s <- ifelse(is.na(v), "null", paste0('"', gsub('"', "'", gsub("[\r\n]+", " ", v)), '"')); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    if (is.logical(v)) { s <- ifelse(is.na(v), "null", ifelse(v, "true", "false")); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    s <- ifelse(is.finite(v), formatC(v, digits = 17, format = "g"), ifelse(is.na(v), "null", ifelse(v > 0, '"Inf"', '"-Inf"')))
    if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")
  }
  f(x)
}
out <- function(tag, x) cat(paste0(tag, " ", J(x), "\n"))
if (!nzchar(only)) out("ALMSNINFO", list(R = R.version.string, puniform = if (nzchar(src)) "0.2.8 (CRAN source)" else as.character(packageVersion("puniform"))))

# ---- studies ----
COR.o <- list(c(0.243, 182), c(0.5, 20), c(0.3, 50), c(0.15, 400), c(-0.4, 40), c(0.1, 100), c(0.62, 12), c(0.05, 5000), c(0.9, 8),
              c(0.2, 97), c(0, 30), c(0.25, 200), c(0.68, 20))
COR.r <- list(c(0.275, 1200), c(0.02, 2000), c(0.1, 500), c(0.3, 80), c(-0.1, 200), c(0.5, 30), c(0.2, 4))
MD.o <- list(c(10.5, 8.2, 4.1, 3.9, 30, 30), c(0.92, 0.20, 1, 1.1, 20, 25), c(101, 100, 2, 2.2, 40, 38), c(4, 9, 5, 6, 15, 15),
             c(3.1, 3.0, 1, 1, 50, 50), c(290, 180, 90, 110, 12, 10), c(52, 50, 4, 4, 150, 160), c(1.9, 1.1, 1.2, 1.0, 9, 8), c(0.004, 0.001, 0.003, 0.004, 22, 30), c(7, 5, 2, 3, 3, 4))
MD.r <- list(c(10.1, 9.8, 4, 4, 200, 200), c(0.3, 0.2, 1, 1, 60, 70), c(12, 9, 4, 5, 25, 25), c(5, 6, 3, 3, 100, 90), c(2, 2, 1, 1.5, 4, 3))
MDT.o <- list(c(2.211, 30, 30), c(3.5, 12, 15), c(2.05, 100, 100), c(-2.6, 20, 22), c(1.5, 40, 40), c(6, 15, 15), c(2.3, 500, 480),
              c(4.4, 3, 3), c(2.75, 25, 25), c(2.85, 15, 15))
MDT.r <- list(c(0.5, 150, 150), c(2.4, 80, 85), c(-1.1, 60, 60), c(4.2, 40, 44), c(0.9, 2, 3))
alphas <- c(0.05, 0.01, 0.1)
# target posterior probability and power for req_ni_r (the second and later rows exercise R's edge cases)
targets <- list(c(0.75, 0.8), c(0.9, 0.9), c(0.25, 0.5), c(0.6, 0.5), c(0.5, 0.95))

args <- function(measure, o, r = NULL, suffix = "") {
  v <- function(k) if (is.null(r)) o[k] else c(o[k], r[k])
  a <- if (measure == "COR") list(ri = v(1), ni = v(2))
  else if (measure == "MD") list(m1i = v(1), m2i = v(2), sd1i = v(3), sd2i = v(4), n1i = v(5), n2i = v(6))
  else list(tobs = v(1), n1i = v(2), n2i = v(3))
  names(a) <- paste0(names(a), suffix); a
}
warn <- function(expr) { w <- character(0); v <- withCallingHandlers(tryCatch(expr, error = function(e) list(error = conditionMessage(e))),
  warning = function(c) { w <<- c(w, conditionMessage(c)); invokeRestart("muffleWarning") }); list(value = v, warnings = paste(unique(w), collapse = " | ")) }

# ---- independent exact power ----
fz <- function(r) 0.5 * log((1 + r) / (1 - r))       # written as fis_trans() writes it (atanh differs in the last bit)
true.es <- function(measure) if (measure == "COR") c(0, fz(0.1), fz(0.3), fz(0.5)) else c(0, 0.2, 0.5, 0.8)
rep.var <- function(measure, n, te) {
  if (measure == "COR") return(rep(1 / (n - 3), 4))
  df <- n - 2; Jc <- 1 - 3 / (4 * df - 1)
  4 / n + (1 - (df - 2) / (df * Jc^2)) * te^2
}
xpower <- function(n, measure, idx, orig, des, m = 200000) {
  te <- true.es(measure); v <- rep.var(measure, n, te)
  w <- if (is.null(orig)) rep(0, 4) else dnorm(orig$yi, te, sqrt(orig$vi), log = TRUE) - pnorm(orig$cv, te, sqrt(orig$vi), lower.tail = FALSE, log.p = TRUE)
  h <- function(z) {
    y <- te[idx] + sqrt(v[idx]) * z
    L <- vapply(1:4, function(j) w[j] + dnorm(y, te[j], sqrt(v[j]), log = TRUE), numeric(length(y)))
    L <- matrix(L, ncol = 4); mx <- do.call(pmax, as.data.frame(L))
    L[, idx] - (mx + log(rowSums(exp(L - mx)))) - log(des)
  }
  z <- seq(-12, 12, length.out = m + 1); s <- h(z) > 0
  k <- which(s[-1] != s[-length(s)])
  cuts <- vapply(k, function(i) uniroot(h, c(z[i], z[i + 1]), tol = 1e-15)$root, 0)
  piece <- function(a, b) if (a >= 0) pnorm(a, lower.tail = FALSE) - pnorm(b, lower.tail = FALSE) else pnorm(b) - pnorm(a)
  inside <- s[1]; left <- -Inf; p <- 0
  for (cc in cuts) { if (inside) p <- p + piece(left, cc); inside <- !inside; left <- cc }
  if (inside) p <- p + piece(left, Inf)
  list(power = p, cuts = te[idx] + sqrt(v[idx]) * cuts)
}
xn <- function(measure, idx, orig, des, pow) {
  step <- if (measure == "COR") 1 else 2
  pw <- function(n, m = 20000) xpower(n, measure, idx, orig, des, m)$power
  if (pw(4) >= pow) return(list(text = "4 or fewer", n = 4))
  if (pw(100000) < pow) return(list(text = "> 100,000", n = NA_real_))
  lo <- 4; hi <- 100000
  while (hi - lo > step) { mid <- floor((lo + hi) / 2); if (step == 2 && mid %% 2 == 1) mid <- mid - 1; if (mid <= lo) mid <- lo + step
    if (pw(mid) >= pow) hi <- mid else lo <- mid }
  list(text = as.character(hi), n = hi, power = pw(hi, 200000), powerBelow = pw(lo, 200000))
}
n.grid <- function(measure) if (measure == "COR") c(4, 5, 11, 40, 150, 601, 2500, 10000, 100000) else c(4, 6, 10, 40, 150, 600, 2500, 10000, 100000)

run <- function(measure, origs, reps) {
  if (nzchar(only) && only != measure) return(invisible())
  te <- true.es(measure)
  # snapshot and escompute
  for (io in seq_along(origs)) for (ir in seq_along(reps)) for (alpha in alphas) {
    o <- origs[[io]]; r <- reps[[ir]]
    if (alpha != 0.05 && (ir > 3)) next
    a <- args(measure, o, r)
    es <- do.call(escompute, c(a, list(alpha = alpha / 2, side = "right", measure = measure)))
    s <- warn(do.call(snapshot, c(a, list(alpha = alpha)))); nv <- warn(do.call(snapshot_naive, a))
    out("ALMSNSNAP", list(measure = measure, o = o, r = r, alpha = alpha, yi = es$yi, vi = es$vi, zval = es$zval, pval = es$pval, zcv = es$zcv,
      p = as.numeric(s$value[1, ]), naive = as.numeric(nv$value[1, ]), warnings = paste(s$warnings, nv$warnings)))
  }
  # required sample size
  done.without <- list()
  for (io in seq_along(origs)) for (it in seq_along(targets)) for (alpha in alphas) {
    if (alpha != 0.05 && it > 1) next
    o <- origs[[io]]; des <- targets[[it]][1]; pow <- targets[[it]][2]
    a <- args(measure, o, NULL, ".o")
    es <- do.call(escompute, c(args(measure, o), list(alpha = alpha / 2, side = "right", measure = measure)))
    yi <- abs(es$yi); zval <- if (es$yi < 0) -es$zval else es$zval
    orig <- list(yi = yi, vi = es$vi, cv = qnorm(1 - alpha / 2, 0, sqrt(es$vi)))
    sig <- !(zval < es$zcv)
    t0 <- proc.time()[[3]]
    msg <- character(0)
    res <- withCallingHandlers(tryCatch({ setTimeLimit(elapsed = 15, transient = TRUE); do.call(req_ni_r, c(a, list(alpha = alpha, des.pprob = des, des.pow = pow))) },
      error = function(e) list(error = conditionMessage(e))), message = function(m) { msg <<- c(msg, conditionMessage(m)); invokeRestart("muffleMessage") })
    setTimeLimit(elapsed = Inf)
    el <- proc.time()[[3]] - t0
    rec <- list(measure = measure, o = o, alpha = alpha, desPprob = des, desPow = pow, significant = sig, elapsed = el, timeLimitHit = el >= 14.5,
      message = paste(msg, collapse = " "))
    if (is.list(res)) rec$error <- res$error else { rec$withOriginal <- as.character(res[, 1]); rec$without <- as.character(res[, 2]) }
    # what optim_ni_r gives at n = 4 (the sign R's search starts from)
    perc <- 1:1000 / 1001
    rec$f4with <- if (sig) vapply(1:4, function(i) optim_ni_r(4, perc = perc, true.es = te[i], yi.o = orig$yi, vi.o = orig$vi, cv.o = orig$cv, measure = measure, des.pprob = des, des.pow = pow), 0) else rep(NA_real_, 4)
    rec$f4without <- vapply(1:4, function(i) optim_ni_r(4, perc = perc, true.es = te[i], measure = measure, des.pprob = des, des.pow = pow), 0)
    out("ALMSNREQ", rec)
    # exact, with the original study
    if (sig) for (i in 1:4) {
      ns <- n.grid(measure); rn <- suppressWarnings(as.numeric(rec$withOriginal[i])); if (!is.null(rec$withOriginal) && is.finite(rn) && !rec$timeLimitHit) ns <- c(ns, rn)
      e <- xn(measure, i, orig, des, pow)
      out("ALMSNX", list(measure = measure, o = o, alpha = alpha, desPprob = des, desPow = pow, column = "withOriginal", i = i - 1, ns = ns,
        power = vapply(ns, function(n) xpower(n, measure, i, orig, des)$power, 0), text = e$text, n = e$n, powerAtN = e$power, powerBelow = e$powerBelow))
    }
    key <- paste(des, pow)
    if (is.null(done.without[[key]])) {
      done.without[[key]] <- TRUE
      for (i in 1:4) {
        ns <- n.grid(measure); rn <- suppressWarnings(as.numeric(rec$without[i])); if (!is.null(rec$without) && is.finite(rn)) ns <- c(ns, rn)
        e <- xn(measure, i, NULL, des, pow)
        out("ALMSNX", list(measure = measure, o = o, alpha = alpha, desPprob = des, desPow = pow, column = "without", i = i - 1, ns = ns,
          power = vapply(ns, function(n) xpower(n, measure, i, NULL, des)$power, 0), text = e$text, n = e$n, powerAtN = e$power, powerBelow = e$powerBelow))
      }
    }
  }
  cat(paste0("ALMSNEND ", measure, "\n"))
}
run("COR", COR.o, COR.r)
run("MD", MD.o, MD.r)
run("MDT", MDT.o, MDT.r)
cat("ALMSNDONE\n")
