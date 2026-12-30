# Reference for the "robust heterogeneity measures" panel of the heterogeneity page (heterogeneity/robust-het-panel.js).
# altmeta 4.4 metahet.base / metahet, and the same quantities solved to full precision in base R (true pi, the weighted
# median itself, roots polished by Newton steps), p-values from 20,000 simulations, the exact percentile bootstrap by
# enumeration of all k^k resamples for k <= 6, and a 20,000-resample bootstrap for larger k.
# Prints one JSON object per line. Run: Rscript robust-het-reference.R > out.txt; node robust-het-reference-build.mjs out.txt
# ALTMETA_SRC = the package directory (with R/ and data/) when altmeta is not installed. ALMRH_PART = 1..4 runs one part.
options(digits = 17, warn = 1)
src <- Sys.getenv("ALTMETA_SRC"); part <- Sys.getenv("ALMRH_PART")
if (nzchar(src)) {
  for (f in c("metahet.R", "metahet.base.R", "tau2.r.solver.R", "tau2.m.solver.R")) source(file.path(src, "R", f))
  for (f in c("dat.aex", "dat.hipfrac", "dat.ha", "dat.lcj", "dat.slf", "dat.adams", "dat.paige", "dat.hughes", "dat.annane")) load(file.path(src, "data", paste0(f, ".rda")))
  ver <- "4.4 (CRAN source)"
} else { suppressMessages(library(altmeta)); data(list = c("dat.aex", "dat.hipfrac", "dat.ha", "dat.lcj", "dat.slf", "dat.adams", "dat.paige", "dat.hughes", "dat.annane")); ver <- as.character(packageVersion("altmeta")) }
suppressMessages(library(metafor))
J <- function(x) {
  f <- function(v) {
    if (is.null(v)) return("null")
    if (is.list(v)) return(paste0("{", paste0('"', names(v), '":', vapply(v, f, ""), collapse = ","), "}"))
    if (is.character(v)) { s <- paste0('"', gsub('"', "'", gsub("[\r\n]+", " ", v)), '"'); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    if (is.logical(v)) { s <- ifelse(is.na(v), "null", ifelse(v, "true", "false")); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    s <- ifelse(is.finite(v), formatC(v, digits = 17, format = "g"), ifelse(is.nan(v), '"NaN"', ifelse(is.na(v), "null", ifelse(v > 0, '"Inf"', '"-Inf"'))))
    if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")
  }
  f(x)
}
out <- function(tag, x) cat(paste0(tag, " ", J(x), "\n"))
out("ALMRHINFO", list(R = R.version.string, altmeta = ver, metafor = as.character(packageVersion("metafor")), part = part))

# ---- the same quantities at full precision, written from the definitions ----
exmed <- function(y, w) { o <- order(y); y <- y[o]; w <- w[o]; cw <- cumsum(w); W <- sum(w)
  i <- which(abs(cw - W / 2) <= 1e-12 * W); if (length(i) && i[1] < length(y)) return(mean(y[c(i[1], i[1] + 1)])); y[which(cw > W / 2)[1]] }
exroot <- function(a, cc, C) {                    # sum sqrt(a + cc t) = C, t >= 0
  f <- function(t) sum(sqrt(a + cc * t)) - C
  if (f(0) >= 0) return(0)
  up <- max(1e-300, (C / sum(sqrt(cc)))^2); while (f(up) < 0) up <- up * 2
  t <- uniroot(f, c(0, up), tol = .Machine$double.xmin, maxiter = 10000)$root
  for (i in 1:3) { d <- sum(cc / (2 * sqrt(a + cc * t))); if (is.finite(d) && d > 0) t <- t - f(t) / d }
  max(t, 0)
}
exstat <- function(y, s2) { n <- length(y); w <- 1 / s2; W <- sum(w); mu <- sum(w * y) / W; med <- exmed(y, w)
  c(Q = sum(w * (y - mu)^2), Qr = sum(sqrt(w) * abs(y - mu)), Qm = sum(sqrt(w) * abs(y - med)), mean = mu, median = med) }
exact <- function(y, s2) { n <- length(y); w <- 1 / s2; W <- sum(w); S2 <- sum(w^2); s <- exstat(y, s2); Q <- s[["Q"]]; Qr <- s[["Qr"]]; Qm <- s[["Qm"]]
  list(mean = s[["mean"]], median = s[["median"]], Q = Q, tau2DL = max(0, (Q - n + 1) / (W - S2 / W)), H = sqrt(Q / (n - 1)), I2 = (Q - n + 1) / Q,
    Qr = Qr, tau2r = exroot(pmax(0, 1 - w / W), pmax(0, w - 2 * w^2 / W + w * S2 / W^2), Qr * sqrt(pi / 2)), Hr = sqrt(pi * Qr^2 / (2 * n * (n - 1))), Ir2 = (Qr^2 - 2 * n * (n - 1) / pi) / Qr^2,
    Qm = Qm, tau2m = exroot(rep(1, n), w, Qm * sqrt(pi / 2)), Hm = sqrt(pi / 2) * Qm / n, Im2 = (Qm^2 - 2 * n^2 / pi) / Qm^2) }
KEYS <- c("Q", "tau2DL", "H", "I2", "Qr", "tau2r", "Hr", "Ir2", "Qm", "tau2m", "Hm", "Im2")

# ---- data sets ----
sets <- list(); add <- function(name, y, s2) { ok <- is.finite(y) & is.finite(s2) & s2 > 0; sets[[name]] <<- list(y = as.numeric(y[ok]), s2 = as.numeric(s2[ok])) }
for (nm in c("dat.aex", "dat.hipfrac", "dat.ha", "dat.lcj", "dat.slf", "dat.adams", "dat.paige", "dat.hughes", "dat.annane")) { d <- get(nm); add(nm, d$y, d$s2) }
d <- escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); add("bcg", d$yi, d$vi)
d <- dat.normand1999; d <- escalc("SMD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = d); add("normand1999", d$yi, d$vi)
d <- dat.hackshaw1998; add("hackshaw1998", d$yi, d$vi)
d <- escalc("ZCOR", ri = ri, ni = ni, data = dat.molloy2014); add("molloy2014", d$yi, d$vi)
d <- escalc("OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.yusuf1985[dat.yusuf1985$table == "6", ]); add("yusuf1985.t6", d$yi, d$vi)
d <- dat.raudenbush1985; add("raudenbush1985", d$yi, d$vi)
d <- escalc("RD", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); add("bcg.rd", d$yi, d$vi)
set.seed(20261216)
for (i in 1:12) { k <- sample(c(3, 5, 8, 12, 20, 40), 1); s2 <- runif(k, 0.01, 0.3)^2 * sample(c(1, 4), 1); add(paste0("sim", i), round(rnorm(k, 0.2, sqrt(s2 + sample(c(0, 0.02, 0.2), 1))), 4), round(s2, 6)) }
for (i in 1:4) { k <- sample(6:15, 1); s2 <- runif(k, 0.02, 0.2)^2; y <- rnorm(k, 0, sqrt(s2)); y[1] <- y[1] + 8 * sqrt(s2[1]); add(paste0("outlier", i), round(y, 4), round(s2, 6)) }
for (i in 1:6) { k <- c(2, 2, 3, 4, 5, 6)[i]; s2 <- runif(k, 0.05, 0.4)^2; add(paste0("tiny", i), round(rnorm(k, 0, sqrt(s2 + 0.05)), 3), round(s2, 5)) }
add("equal.weights.even", c(0.1, 0.5, -0.2, 0.9, 0.3, 0.4), rep(0.04, 6)); add("equal.weights.odd", c(0.1, 0.5, -0.2, 0.9, 0.3), rep(0.04, 5))
add("two.equal", c(0.2, 0.7), c(0.05, 0.05)); add("two.close", c(0.2, 0.25), c(0.05, 0.02)); add("two.bound", c(0, 0.88), c(0.17, 0.2)); add("identical", c(0.3, 0.3, 0.3, 0.3), c(0.01, 0.02, 0.03, 0.04))
add("dominant.study", c(0.1, 0.4, 0.5, 0.6), c(1e-6, 0.04, 0.05, 0.06))
for (nm in c("bcg", "dat.aex", "sim3", "outlier1", "hackshaw1998")) { add(paste0(nm, ".thousandths"), sets[[nm]]$y / 1000, sets[[nm]]$s2 / 1e6); add(paste0(nm, ".x100"), sets[[nm]]$y * 100, sets[[nm]]$s2 * 1e4) }
add("bcg.rd.per100000", sets$bcg.rd$y * 1e5, sets$bcg.rd$s2 * 1e10)

if (part == "" || part == "1") {
  for (n in names(sets)) { s <- sets[[n]]; out("ALMRHDATA", list(set = n, y = s$y, s2 = s$s2))
    w <- character(0); r <- withCallingHandlers(tryCatch(metahet.base(s$y, s$s2), error = function(e) list(error = conditionMessage(e))), warning = function(m) { w <<- c(w, conditionMessage(m)); invokeRestart("muffleWarning") })
    names(r) <- sub("^weighted\\.mean$", "mean", sub("^weighted\\.median$", "median", sub("^tau2\\.DL$", "tau2DL", sub("^tau2\\.r$", "tau2r", sub("^tau2\\.m$", "tau2m", names(r))))))
    if (length(w)) r$warnings <- paste(unique(w), collapse = " | ")
    out("ALMRHBASE", list(set = n, k = length(s$y), altmeta = r, exact = exact(s$y, s$s2), pQ = pchisq(exstat(s$y, s$s2)[["Q"]], length(s$y) - 1, lower.tail = FALSE))) }
  # the smoothed median with a tight search, to separate the two sources of R's error
  for (n in c("bcg", "bcg.thousandths", "dat.aex.thousandths", "equal.weights.even")) { s <- sets[[n]]; w <- 1 / s$s2
    expit <- function(x) ifelse(x >= 0, 1 / (1 + exp(-x / 0.0001)), exp(x / 0.0001) / (1 + exp(x / 0.0001)))
    psi <- function(x) sum(w * (expit(x - s$y) - 0.5))
    out("ALMRHMED", list(set = n, smoothed.tight = uniroot(psi, c(min(s$y) - 0.001, max(s$y) + 0.001), tol = 1e-15)$root, exact = exmed(s$y, w))) }
}
if (part == "" || part == "2") {      # p-values under one common effect, 20,000 simulations
  set.seed(777)
  for (n in c("dat.aex", "dat.hipfrac", "dat.ha", "dat.lcj", "bcg", "normand1999", "hackshaw1998", "molloy2014", "yusuf1985.t6", "raudenbush1985", "sim1", "sim2", "sim4", "sim7", "sim9", "outlier1", "outlier2", "outlier3", "tiny1", "tiny3", "tiny5", "equal.weights.even", "two.close", "bcg.thousandths")) {
    s <- sets[[n]]; k <- length(s$y); o <- exstat(s$y, s$s2); B <- 20000; cnt <- c(Q = 0, Qr = 0, Qm = 0)
    for (b in 1:B) { st <- exstat(rnorm(k, o[["mean"]], sqrt(s$s2)), s$s2); cnt <- cnt + (st[1:3] > o[1:3]) }
    out("ALMRHP", list(set = n, B = B, pQ = (cnt[["Q"]] + 1) / (B + 1), pQr = (cnt[["Qr"]] + 1) / (B + 1), pQm = (cnt[["Qm"]] + 1) / (B + 1), pQtheory = pchisq(o[["Q"]], k - 1, lower.tail = FALSE))) }
}
qrow <- function(M, probs) { r <- list(); for (kk in KEYS) r[[kk]] <- unname(quantile(M[, kk], probs = probs, na.rm = FALSE, type = 7)); r }
if (part == "" || part == "3") {      # exact percentile bootstrap: every one of the k^k resamples
  for (n in names(sets)) { s <- sets[[n]]; k <- length(s$y); if (k > 6) next
    G <- as.matrix(expand.grid(rep(list(1:k), k))); M <- t(apply(G, 1, function(ix) unlist(exact(s$y[ix], s$s2[ix])[KEYS])))
    out("ALMRHENUM", list(set = n, k = k, resamples = nrow(G), q95 = qrow(M, c(0.025, 0.975)), q90 = qrow(M, c(0.05, 0.95)), q99 = qrow(M, c(0.005, 0.995)))) }
}
if (part == "" || part == "4") {      # larger k: 20,000 resamples, quantiles around the nominal levels; and metahet itself
  set.seed(4242)
  for (n in c("dat.aex", "dat.hipfrac", "bcg", "normand1999", "sim2", "outlier1")) { s <- sets[[n]]; k <- length(s$y); B <- 20000
    M <- t(sapply(1:B, function(b) { ix <- sample(k, replace = TRUE); unlist(exact(s$y[ix], s$s2[ix])[KEYS]) }))
    out("ALMRHBOOT", list(set = n, k = k, B = B, lowerBand = qrow(M, c(0.018, 0.032)), upperBand = qrow(M, c(0.968, 0.982)), q95 = qrow(M, c(0.025, 0.975)))) }
  for (n in c("dat.aex", "dat.hipfrac", "bcg")) { s <- sets[[n]]; set.seed(1234); r <- metahet(s$y, s$s2, n.resam = 1000)
    names(r) <- gsub("\\.", "_", names(r)); r <- lapply(r, unname); out("ALMRHMETAHET", c(list(set = n, seed = 1234, n.resam = 1000), r)) }
}
cat("ALMRHDONE\n")
