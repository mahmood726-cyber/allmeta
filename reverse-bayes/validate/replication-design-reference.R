# Design of a replication study: R reference for reverse-bayes/replication-design.js.
#
#   REPLICATIONSUCCESS_SRC=/path/to/ReplicationSuccess/R Rscript replication-design-reference.R > out.txt
#   node replication-design-reference-build.mjs out.txt
#   (ALM_PART = "sig", "rs", "ctl", "pow", "lev" or "lim" runs one part; no ALM_PART runs all. The parts can run side by side.)
#
# Runs ReplicationSuccess (1.3.3, CRAN source; or the installed package when REPLICATIONSUCCESS_SRC is not set):
#   sampleSizeSignificance(), sampleSizeReplicationSuccess()   relative sample size c = n_replication / n_original
#   powerSignificance(), powerReplicationSuccess()             power at a given c
#   levelSceptical(), T1EpSceptical()                          threshold for the sceptical p-value
#   effectSizeSignificance(), effectSizeReplicationSuccess()   smallest relative effect estimate that succeeds
# and, next to each sample size R returns, (a) the power R's own power function gives at that c, and (b) "own":
# the smallest c at which the power reaches the target, found here by a scan over c from 1e-6 to 1e6 and uniroot
# at tolerance 1e-15, with the power written out from the model (not taken from the package):
#   z_r | original  ~  Normal( m sqrt(c), 1 + c H )
#   conditional: m = (1 - s)|z_o|, H = 0;  predictive: m = (1 - s)|z_o|, H = 1 + 2h;
#   EB: s = min((1 + h)/z_o^2, 1), m = (1 - s)|z_o|, H = (1 - s)(1 + h) + h
#   significance:        z_r >= z_level
#   replication success: z_r >= z_S sqrt(1 + c/(K - 1)),  K = z_o^2/z_S^2  (sceptical p-value <= threshold),
#   threshold: nominal = level; golden = level of z_level sqrt((sqrt(5) - 1)/2); controlled = the threshold at which
#   the type I error rate is level^2 at this c (own: integrate at rel.tol 1e-13 and uniroot at 1e-15).
src <- Sys.getenv("REPLICATIONSUCCESS_SRC"); part <- Sys.getenv("ALM_PART")
if (nzchar(src)) { for (f in c("conversionHelpers.R", "pIntrinsic.R", "levelSceptical.R", "T1EpSceptical.R", "effectSizeSignificance.R", "effectSizeReplicationSuccess.R",
  "powerSignificance.R", "sampleSizeSignificance.R", "powerReplicationSuccess.R", "sampleSizeReplicationSuccess.R")) source(file.path(src, f)); ver <- "1.3.3 (CRAN source)"
} else { suppressMessages(library(ReplicationSuccess)); ver <- as.character(packageVersion("ReplicationSuccess")) }
num <- function(x) if (is.null(x) || length(x) == 0 || is.na(x)) "null" else if (!is.finite(x)) (if (x > 0) '"Inf"' else '"-Inf"') else sprintf("%.17g", x)
J <- function(x) { if (is.null(x)) return("null")
  if (is.list(x) && is.null(names(x))) return(paste0("[", paste(vapply(x, J, ""), collapse = ","), "]"))
  if (is.list(x)) return(paste0("{", paste(vapply(names(x), function(n) paste0('"', n, '":', J(x[[n]])), ""), collapse = ","), "}"))
  if (is.character(x)) { s <- paste0('"', gsub('"', '\\\\"', gsub("[\r\n]+", " ", x)), '"'); return(if (length(x) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
  if (is.logical(x)) return(if (length(x) == 1) (if (is.na(x)) "null" else if (x) "true" else "false") else paste0("[", paste(ifelse(x, "true", "false"), collapse = ","), "]"))
  if (length(x) == 1) num(x) else paste0("[", paste(vapply(x, num, ""), collapse = ","), "]") }
out <- function(tag, x) cat(tag, " ", J(x), "\n", sep = "")
if (part %in% c("", "sig")) out("ALMRDINFO", list(R = R.version.string, ReplicationSuccess = ver))

# ---- own ----
zlev <- function(level, alt) qnorm(if (alt == "two.sided") level / 2 else level, lower.tail = FALSE)
plev <- function(z, alt) pnorm(z, lower.tail = FALSE) * (if (alt == "two.sided") 2 else 1)
prior <- function(zo, pr, s, h) { zo <- abs(zo)
  if (pr == "conditional") list(m = (1 - s) * zo, H = 0) else if (pr == "predictive") list(m = (1 - s) * zo, H = 1 + 2 * h)
  else { sh <- min((1 + h) / zo^2, 1); list(m = (1 - sh) * zo, H = (1 - sh) * (1 + h) + h) } }
t1e <- function(za, c, alt) { if (za <= 0) return(if (alt == "two.sided") 1 else 0.25)
  f <- function(zo) pnorm(za * sqrt(1 + c / (zo^2 / za^2 - 1)), lower.tail = FALSE) * dnorm(zo)
  (if (alt == "two.sided") 4 else 1) * integrate(f, za, Inf, rel.tol = 1e-13, abs.tol = 0, subdivisions = 2000L)$value }
zS.controlled <- function(level, alt, c) { hi <- zlev(level, alt); g <- function(za) t1e(za, c, alt) - level^2
  if (g(hi) >= 0) return(hi); uniroot(g, c(0, hi), tol = 1e-15, maxiter = 10000)$root }
zS <- function(level, alt, type, c) if (type == "nominal") zlev(level, alt) else if (type == "golden") zlev(level, alt) * sqrt((sqrt(5) - 1) / 2) else zS.controlled(level, alt, c)
pow.sig <- function(c, zo, level, alt, pr, s, h) { q <- prior(zo, pr, s, h); pnorm((q$m * sqrt(c) - zlev(level, alt)) / sqrt(1 + c * q$H)) }
pow.rs <- function(c, zo, level, alt, pr, s, h, type, z = zS(level, alt, type, c)) { q <- prior(zo, pr, s, h); zo <- abs(zo); if (zo <= z) return(0)
  pnorm((q$m * sqrt(c) - z * sqrt(1 + c / (zo^2 / z^2 - 1))) / sqrt(1 + c * q$H)) }
smallest <- function(f, target, grid, pre = NULL) {        # smallest c on [1e-6, 1e6] with f(c) >= target
  v <- if (is.null(pre)) vapply(grid, f, 0) else pre; d <- v - target; i <- which(d >= 0)[1]
  if (is.na(i)) return(list(c = NA_real_, max = max(v), at = grid[which.max(v)]))
  if (i == 1) return(list(c = grid[1], max = NA_real_, at = NA_real_))
  list(c = uniroot(function(x) f(x) - target, c(grid[i - 1], grid[i]), tol = 1e-15 * grid[i - 1], maxiter = 10000)$root, max = NA_real_, at = NA_real_) }
catchR <- function(expr) { w <- character(0); v <- tryCatch(withCallingHandlers(expr, warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") }), error = function(e) e)
  if (inherits(v, "error")) list(v = NA_real_, err = conditionMessage(v), w = paste(w, collapse = " | ")) else list(v = v, err = "", w = paste(w, collapse = " | ")) }

levels <- list(c(0.025, 1), c(0.05, 1), c(0.005, 1), c(0.05, 2), c(0.01, 2))     # level, sides
altname <- function(k) if (k == 2) "two.sided" else "one.sided"
designs <- list(list("conditional", 0, 0), list("conditional", 0.25, 0), list("predictive", 0, 0), list("predictive", 0.25, 0), list("predictive", 0, 0.5), list("predictive", 0.25, 0.5),
  list("EB", 0, 0), list("EB", 0, 0.5))
grid <- exp(seq(log(1e-6), log(1e6), length.out = 601))

# ---- 1. sample size for significance ----
if (part %in% c("", "sig")) for (zo in c(1.2, 1.96, 2.2, 2.5, 3, 4, 6, -2.8)) for (pw in c(0.3, 0.5, 0.8, 0.95)) for (lv in levels) for (d in designs) {
  alt <- altname(lv[2]); r <- catchR(sampleSizeSignificance(zo = zo, power = pw, level = lv[1], alternative = alt, designPrior = d[[1]], h = d[[3]], shrinkage = d[[2]]))
  rp <- if (is.finite(r$v)) catchR(powerSignificance(zo = zo, c = r$v, level = lv[1], designPrior = d[[1]], alternative = alt, h = d[[3]], shrinkage = d[[2]]))$v else NA_real_
  f <- function(c) pow.sig(c, zo, lv[1], alt, d[[1]], d[[2]], d[[3]]); o <- smallest(f, pw, grid)
  out("ALMRDSIG", list(zo, pw, lv[1], alt, d[[1]], d[[2]], d[[3]], r$v, rp, o$c, if (is.na(o$c)) NA_real_ else f(o$c), o$max, o$at, r$w, r$err))
}

# ---- 2. sample size for replication success, golden and nominal threshold ----
if (part %in% c("", "rs")) for (type in c("golden", "nominal")) for (zo in c(1.2, 1.96, 2.2, 2.5, 3, 4, 6, -2.8)) for (pw in c(0.3, 0.5, 0.8, 0.95)) for (lv in levels) for (d in designs) {
  alt <- altname(lv[2]); r <- catchR(sampleSizeReplicationSuccess(zo = zo, power = pw, level = lv[1], alternative = alt, type = type, designPrior = d[[1]], shrinkage = d[[2]], h = d[[3]]))
  rp <- if (is.finite(r$v)) catchR(powerReplicationSuccess(zo = zo, c = r$v, level = lv[1], designPrior = d[[1]], alternative = alt, type = type, shrinkage = d[[2]], h = d[[3]]))$v else NA_real_
  z <- zS(lv[1], alt, type, 1); f <- function(c) pow.rs(c, zo, lv[1], alt, d[[1]], d[[2]], d[[3]], type, z); o <- smallest(f, pw, grid)
  out("ALMRDRS", list(type, zo, pw, lv[1], alt, d[[1]], d[[2]], d[[3]], r$v, rp, o$c, if (is.na(o$c)) NA_real_ else f(o$c), o$max, o$at, r$w, r$err))
}

# ---- 3. sample size for replication success, controlled threshold (depends on c) ----
if (part %in% c("", "ctl")) { gridc <- exp(seq(log(1e-6), log(1e6), length.out = 151))
  for (lv in list(c(0.025, 1), c(0.05, 2))) { alt <- altname(lv[2]); zg <- vapply(gridc, function(c) zS.controlled(lv[1], alt, c), 0)
    for (zo in c(2.5, 3, 4)) for (pw in c(0.5, 0.8, 0.9)) for (d in designs) {
      r <- catchR(sampleSizeReplicationSuccess(zo = zo, power = pw, level = lv[1], alternative = alt, type = "controlled", designPrior = d[[1]], shrinkage = d[[2]], h = d[[3]]))
      rp <- if (is.finite(r$v)) catchR(powerReplicationSuccess(zo = zo, c = r$v, level = lv[1], designPrior = d[[1]], alternative = alt, type = "controlled", shrinkage = d[[2]], h = d[[3]]))$v else NA_real_
      f <- function(c) pow.rs(c, zo, lv[1], alt, d[[1]], d[[2]], d[[3]], "controlled")
      pre <- vapply(seq_along(gridc), function(i) pow.rs(gridc[i], zo, lv[1], alt, d[[1]], d[[2]], d[[3]], "controlled", zg[i]), 0); o <- smallest(f, pw, gridc, pre)
      out("ALMRDCTL", list("controlled", zo, pw, lv[1], alt, d[[1]], d[[2]], d[[3]], r$v, rp, o$c, if (is.na(o$c)) NA_real_ else f(o$c), o$max, o$at, r$w, r$err,
        if (is.finite(r$v)) f(r$v) else NA_real_))            # last: own power (exact threshold, with h) at the c R returns
    } } }

# ---- 4. power, threshold and smallest relative effect estimate at given c ----
if (part %in% c("", "pow")) for (zo in c(1.7, 2.2, 3, 4.5)) for (cc in c(0.25, 1, 3, 40)) for (lv in levels) for (d in designs[c(1, 3, 6, 7, 8)]) { alt <- altname(lv[2])
  ps <- catchR(powerSignificance(zo = zo, c = cc, level = lv[1], designPrior = d[[1]], alternative = alt, h = d[[3]], shrinkage = d[[2]]))$v
  pss <- catchR(powerSignificance(zo = zo, c = cc, level = lv[1], designPrior = d[[1]], alternative = alt, h = d[[3]], shrinkage = d[[2]], strict = TRUE))$v
  out("ALMRDPOW", list("significance", zo, cc, lv[1], alt, d[[1]], d[[2]], d[[3]], ps, pss, pow.sig(cc, zo, lv[1], alt, d[[1]], d[[2]], d[[3]]), lv[1], lv[1],
    catchR(effectSizeSignificance(zo = zo, c = cc, level = lv[1], alternative = alt))$v, ""))
  for (type in c("golden", "nominal", "controlled")) {
    r <- catchR(powerReplicationSuccess(zo = zo, c = cc, level = lv[1], designPrior = d[[1]], alternative = alt, type = type, shrinkage = d[[2]], h = d[[3]]))
    rs <- catchR(powerReplicationSuccess(zo = zo, c = cc, level = lv[1], designPrior = d[[1]], alternative = alt, type = type, shrinkage = d[[2]], h = d[[3]], strict = TRUE))$v
    al <- catchR(levelSceptical(level = lv[1], c = cc, alternative = alt, type = type))$v
    ef <- catchR(effectSizeReplicationSuccess(zo = zo, c = cc, level = lv[1], alternative = alt, type = type))
    out("ALMRDPOW", list(type, zo, cc, lv[1], alt, d[[1]], d[[2]], d[[3]], r$v, rs, pow.rs(cc, zo, lv[1], alt, d[[1]], d[[2]], d[[3]], type), al, plev(zS(lv[1], alt, type, cc), alt), ef$v, paste(r$err, ef$w)))
  } }

# ---- 5. controlled threshold: R's root against the exact root, and the type I error rate each gives ----
if (part %in% c("", "lev")) for (lv in c(levels, list(c(0.1, 1), c(0.2, 2), c(0.001, 1)))) for (cc in c(0.01, 0.05, 0.25, 0.5, 0.9, 0.999, 1, 1.001, 1.1, 2, 5, 20, 100, 1000)) { alt <- altname(lv[2])
  r <- catchR(levelSceptical(level = lv[1], c = cc, alternative = alt, type = "controlled")); z <- zS.controlled(lv[1], alt, cc)
  rt <- if (is.finite(r$v)) catchR(T1EpSceptical(level = r$v, c = cc, alternative = alt, type = "nominal"))$v else NA_real_
  out("ALMRDLEV", list(lv[1], alt, cc, r$v, plev(z, alt), rt, if (is.finite(r$v)) t1e(zlev(r$v, alt), cc, alt) else NA_real_, t1e(z, cc, alt), lv[1]^2, r$err))
}
# ---- 6. targets between the power for an unlimited replication (c -> Inf) and the largest power at a finite c ----
# With the predictive and EB design priors the power for replication success can rise and fall again in c, so a
# power above the limit for c -> Inf can still be reached. One target halfway between the two is tried per setting.
if (part %in% c("", "lim")) for (type in c("golden", "nominal")) for (zo in c(2, 2.2, 2.5, 3, 3.5)) for (lv in levels) for (d in designs[3:8]) { alt <- altname(lv[2])
  z <- zS(lv[1], alt, type, 1); if (abs(zo) <= z) next
  f <- function(c) pow.rs(c, zo, lv[1], alt, d[[1]], d[[2]], d[[3]], type, z); v <- vapply(grid, f, 0); q <- prior(zo, d[[1]], d[[2]], d[[3]])
  lim <- pnorm((q$m - z / sqrt(zo^2 / z^2 - 1)) / sqrt(q$H)); mx <- max(v); pw <- signif((lim + mx) / 2, 3)
  if (mx - lim < 0.004 || pw <= lv[1] || pw <= lim || pw >= mx) next
  r <- catchR(sampleSizeReplicationSuccess(zo = zo, power = pw, level = lv[1], alternative = alt, type = type, designPrior = d[[1]], shrinkage = d[[2]], h = d[[3]]))
  rp <- if (is.finite(r$v)) catchR(powerReplicationSuccess(zo = zo, c = r$v, level = lv[1], designPrior = d[[1]], alternative = alt, type = type, shrinkage = d[[2]], h = d[[3]]))$v else NA_real_
  o <- smallest(f, pw, grid, v)
  out("ALMRDLIM", list(type, zo, pw, lv[1], alt, d[[1]], d[[2]], d[[3]], r$v, rp, o$c, if (is.na(o$c)) NA_real_ else f(o$c), mx, grid[which.max(v)], r$w, r$err, lim))
}
cat("ALMRDDONE", part, "\n")
