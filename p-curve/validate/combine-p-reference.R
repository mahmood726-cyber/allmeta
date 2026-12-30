# Reference values for the "Combining p-values" panel of the p-curve page (p-curve/combine-p.js).
#
# Runs metap 1.14 (with TFisher 0.2.1 for the truncated product) and poolr 1.2-0 from their CRAN source on 46 sets of
# p-values and 14 correlation matrices, and prints every statistic and p-value with 17 significant digits. Also prints
# every 7th row of poolr's lookup table mvnlookup (covariances of the transformed statistics), which the page replaces
# by a direct calculation, and the same covariances found here by nested integrate() calls.
#
# Usage (sources cloned from https://github.com/cran/<pkg>):
#   ALM_CRAN=/path/to/cran Rscript combine-p-reference.R > combine-p-reference.out
#   node combine-p-reference-build.mjs combine-p-reference.out      # writes combine-p-reference.json

src <- Sys.getenv("ALM_CRAN", "/hu/cran")
M <- new.env(parent = globalenv())   # metap
for (f in c("sumlog", "sumz", "logitp", "meanp", "meanz", "sump", "wilkinsonp", "invchisq", "invt", "votep", "two2one", "truncated")) {
  txt <- readLines(file.path(src, "metap/R", paste0(f, ".R")))
  txt <- gsub('requireNamespace("TFisher")', "TRUE", txt, fixed = TRUE)
  txt <- gsub("TFisher::", "", txt, fixed = TRUE)
  eval(parse(text = txt), envir = M)
}
for (f in c("p.tfisher.R", "p.tpm.R", "stat.tfisher.R", "stat.tpm.R")) sys.source(file.path(src, "TFisher/R", f), envir = M)
P <- new.env(parent = globalenv())   # poolr
load(file.path(src, "poolr/data/mvnlookup.rdata"), envir = P)
for (f in list.files(file.path(src, "poolr/R"), pattern = "[.]r$", full.names = TRUE)) {
  txt <- readLines(f)
  txt <- gsub('get(data(mvnlookup, package="poolr", envir = environment()))', "mvnlookup", txt, fixed = TRUE)
  eval(parse(text = txt), envir = P)
}
for (f in c("grid2ip.p", "grid2ip.ld")) load(file.path(src, "poolr/data", paste0(f, ".rdata")), envir = P)

num <- function(x) if (length(x) != 1 || is.null(x)) "null" else if (is.character(x)) paste0('"', gsub('"', "'", x), '"') else if (is.na(x)) "null" else if (is.infinite(x)) paste0('"', x, '"') else sprintf("%.17g", x)
vec <- function(x) paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")
emit <- function(tag, ...) {
  a <- list(...)
  cat(tag, " {", paste0('"', names(a), '":', vapply(a, function(v) if (length(v) == 1 && !is.list(v)) num(v) else vec(v), ""), collapse = ","), "}\n", sep = "")
}
quiet <- function(expr) {
  w <- character(0)
  v <- tryCatch(withCallingHandlers(expr, warning = function(m) { w <<- c(w, gsub("[\r\n\"]+", " ", conditionMessage(m))); invokeRestart("muffleWarning") },
                                    message = function(m) invokeRestart("muffleMessage")), error = function(m) list(error = gsub("[\r\n\"]+", " ", conditionMessage(m))))
  list(v = v, w = paste(w, collapse = " | "))
}

# ---- p-value sets -------------------------------------------------------------------------------------------------
sets <- list()
add <- function(id, p) sets[[length(sets) + 1]] <<- list(id = id, p = as.numeric(p))
set.seed(20261216)
for (k in c(2, 3, 4, 5, 8, 12, 20, 35, 60)) {
  add(paste0("unif", k), runif(k))
  add(paste0("skew", k), rbeta(k, 0.5, 2))
  add(paste0("small", k), rbeta(k, 0.2, 5))
  add(paste0("high", k), rbeta(k, 3, 1))
}
add("teachers", c(0.0029, 0.0510, 0.6310, 0.3783, 0.0034, 0.0305, 0.0340, 0.0367, 0.2644, 0.3260, 0.0721, 0.3059, 0.5187, 0.6593, 0.9641, 0.0009, 0.0484, 0.0202, 0.6160))
add("extreme", c(1e-20, 3e-9, 1e-4, 0.5, 0.2))
add("tiny", c(1e-120, 1e-80, 1e-200, 1e-15))
add("with_bounds", c(0, 0.3, 1, 0.02, 0.6, 0.11))
add("with_invalid", c(0.04, 1.2, -0.1, 0.3, 0.008, 0.5, 0.25))
add("one_valid", c(0.04, 1.5))
add("three_valid", c(0.04, 0.2, 0.7))
add("equal", rep(0.03, 6))
add("big_sum", c(runif(45, 0.3, 1)))
add("grid2ip", P$grid2ip.p)
stopifnot(length(sets) == 46)

for (s in sets) {
  p <- s$p; k <- length(p)
  w <- round(runif(k, 5, 200)); dfc <- sample(1:30, k, replace = TRUE); dft <- sample(3:60, k, replace = TRUE)
  emit("ALMSET", id = s$id, p = p, w = w, dfc = dfc, dft = dft)
  one <- function(case, expr, stat) {
    o <- quiet(expr)
    if (!is.null(o$v$error)) return(emit("ALMMETAP", set = s$id, case = case, error = o$v$error, warn = o$w))
    v <- o$v
    emit("ALMMETAP", set = s$id, case = case, stat = if (is.null(stat)) NA else as.numeric(v[[stat]]), df = if (is.null(v$df)) NA else v$df, p = as.numeric(v$p),
         nvalid = length(v$validp), extra = if (!is.null(v$critp)) v$critp else if (!is.null(v$conservativep)) v$conservativep else if (!is.null(v$pos)) v$pos * 1000 + v$neg else NA, warn = o$w)
  }
  one("sumlog", M$sumlog(p), "chisq"); one("sumlog_log", M$sumlog(p, log.p = TRUE), "chisq")
  one("sumz", M$sumz(p), "z"); one("sumz_log", M$sumz(p, log.p = TRUE), "z"); one("sumz_w", M$sumz(p, weights = w), "z")
  one("logitp", M$logitp(p), "t"); one("logitp_log", M$logitp(p, log.p = TRUE), "t")
  one("meanp", M$meanp(p), "z"); one("meanz", M$meanz(p), "z"); one("meanz_log", M$meanz(p, log.p = TRUE), "z")
  one("sump", M$sump(p), NULL)
  # the same probability from the other side: P(sum <= s) = 1 - P(sum of (1 - p) <= k - s)
  one("sump_other", { pv <- p[p >= 0 & p <= 1]; r <- M$sump(1 - pv); r$p <- 1 - r$p; r }, NULL)
  one("minimump", M$minimump(p), "pr"); one("minimump_log", M$minimump(p, log.p = TRUE), "pr"); one("maximump", M$maximump(p), "pr")
  one("wilkinsonp_2", M$wilkinsonp(p, r = 2), "pr"); one("wilkinsonp_2_a10", M$wilkinsonp(p, r = 2, alpha = 0.1), "pr"); one("wilkinsonp_99", M$wilkinsonp(p, r = 99), "pr")
  one("invchisq", M$invchisq(p, dfc), "chisq"); one("invchisq_4", M$invchisq(p, 4), "chisq"); one("invt", M$invt(p, dft), "z")
  one("votep", M$votep(p), NULL); one("votep_05", M$votep(p, alpha = 0.05), NULL); one("votep_95", M$votep(p, alpha = 95), NULL)
  for (tau in c(0.5, 0.2, 0.05)) one(paste0("truncated_", tau), M$truncated(p, ptrunc = tau), "stat")
  emit("ALMTWO", set = s$id, a = M$two2one(pmin(pmax(p, 0), 1)), b = M$two2one(pmin(pmax(p, 0), 1), invert = rep(c(TRUE, FALSE), length.out = k)),
       c = M$two2one(pmin(pmax(p, 0), 1), two = rep(c(FALSE, TRUE, TRUE), length.out = k), invert = rep(c(TRUE, FALSE), length.out = k)))
}

# ---- correlated p-values ------------------------------------------------------------------------------------------
cors <- list()
addc <- function(id, R, p) cors[[length(cors) + 1]] <<- list(id = id, R = R, p = p)
draw <- function(R, side, shift = 0.8) { z <- as.numeric(t(chol(R)) %*% rnorm(nrow(R))) + shift; if (side == 2) 2 * pnorm(-abs(z)) else pnorm(-z) }
cs <- function(k, r) { R <- matrix(r, k, k); diag(R) <- 1; R }
ar <- function(k, r) r^abs(outer(1:k, 1:k, "-"))
fac <- function(k, q) { L <- matrix(rnorm(k * q), k, q); S <- L %*% t(L) + diag(runif(k, 0.2, 1)); cov2cor(S) }
blk <- function() { R <- diag(9); R[1:3, 1:3] <- cs(3, 0.8); R[4:7, 4:7] <- cs(4, 0.45); R[8:9, 8:9] <- cs(2, -0.6); R }
addc("cs5_03", cs(5, 0.3), draw(cs(5, 0.3), 2)); addc("cs8_07", cs(8, 0.7), draw(cs(8, 0.7), 1)); addc("cs4_neg", cs(4, -0.2), draw(cs(4, -0.2), 2))
addc("ar6_07", ar(6, 0.7), draw(ar(6, 0.7), 2)); addc("ar12_09", ar(12, 0.9), draw(ar(12, 0.9), 1)); addc("ar10_neg", ar(10, -0.5), draw(ar(10, -0.5), 2))
for (i in 1:4) { k <- c(3, 7, 15, 25)[i]; R <- fac(k, c(1, 2, 3, 4)[i]); addc(paste0("factor", k), R, draw(R, 1 + i %% 2)) }
addc("blocks9", blk(), draw(blk(), 2)); addc("identity6", diag(6), runif(6)); addc("near_one", cs(4, 0.985), draw(cs(4, 0.985), 2))
addc("grid2ip", P$grid2ip.ld, P$grid2ip.p)
stopifnot(length(cors) == 14)
for (cc in cors) {
  k <- length(cc$p); R <- unname(as.matrix(cc$R))
  emit("ALMCOR", id = cc$id, k = k, p = cc$p, R = as.numeric(R))
  for (fun in c("fisher", "stouffer", "invchisq", "binomtest", "bonferroni", "tippett")) {
    f <- get(fun, envir = P)
    for (adj in c("none", "nyholt", "liji", "gao", "galwey")) {
      o <- quiet(if (adj == "none") f(cc$p) else f(cc$p, adjust = adj, R = R))
      if (!is.null(o$v$error)) emit("ALMPOOLR", set = cc$id, fun = fun, adjust = adj, side = NA, error = o$v$error)
      else emit("ALMPOOLR", set = cc$id, fun = fun, adjust = adj, side = NA, stat = as.numeric(o$v$statistic), df = if (is.null(attr(o$v$statistic, "df"))) NA else attr(o$v$statistic, "df"),
                p = o$v$p, m = if (is.null(o$v$m)) NA else o$v$m, warn = o$w)
    }
    if (fun %in% c("fisher", "stouffer", "invchisq")) for (side in 1:2) {
      target <- c(fisher = "m2lp", stouffer = "z", invchisq = "chisq1")[[fun]]
      o <- quiet({ covs <- P$mvnconv(R, side = side, target = target); ev <- min(eigen(covs, symmetric = TRUE, only.values = TRUE)$values)
                   r <- f(cc$p, adjust = "generalized", R = covs, side = side); r$mineig <- ev; r$sumcov <- sum(covs); r })
      if (!is.null(o$v$error)) emit("ALMPOOLR", set = cc$id, fun = fun, adjust = "generalized", side = side, error = o$v$error)
      else emit("ALMPOOLR", set = cc$id, fun = fun, adjust = "generalized", side = side, stat = as.numeric(o$v$statistic), df = if (is.null(attr(o$v$statistic, "df"))) NA else attr(o$v$statistic, "df"),
                p = o$v$p, m = NA, mineig = o$v$mineig, sumcov = o$v$sumcov, warn = o$w)
    }
  }
}
# ---- covariances of the transformed statistics by direct integration (independent of poolr's table) ---------------
gfun <- list(
  m2lp_1 = function(x) -2 * pnorm(x, lower.tail = FALSE, log.p = TRUE),
  m2lp_2 = function(x) -2 * (log(2) + pnorm(abs(x), lower.tail = FALSE, log.p = TRUE)),
  z_2 = function(x) ifelse(abs(x) < 0.5, -qnorm(pnorm(abs(x)) - pnorm(-abs(x)), lower.tail = FALSE), qnorm(log(2) + pnorm(abs(x), lower.tail = FALSE, log.p = TRUE), lower.tail = FALSE, log.p = TRUE)),
  chisq1_1 = function(x) qchisq(pnorm(x, lower.tail = FALSE, log.p = TRUE), 1, lower.tail = FALSE, log.p = TRUE))
gmean <- c(m2lp_1 = 2, m2lp_2 = 2, z_2 = 0, chisq1_1 = 1)
covint <- function(name, rho) {
  g <- gfun[[name]]; mu <- gmean[[name]]; s <- sqrt(1 - rho^2)
  int <- function(f, lo, hi) integrate(f, lo, hi, rel.tol = 1e-11, abs.tol = 0, subdivisions = 2000L, stop.on.error = FALSE)$value
  inner <- function(x) vapply(x, function(xx) {
    f <- function(z) (g(rho * xx + s * z) - mu) * dnorm(z)
    z0 <- -rho * xx / s
    if (z0 > -12 && z0 < 12) int(f, -12, z0) + int(f, z0, 12) else int(f, -12, 12)
  }, 0)
  outer <- function(x) (g(x) - mu) * dnorm(x) * inner(x)
  int(outer, -12, 0) + int(outer, 0, 12)
}
for (name in names(gfun)) for (rho in c(-0.953, -0.9, -0.5, 0.3, 0.7, 0.881, 0.95, 0.993)) emit("ALMCOVX", name = name, rho = rho, cov = covint(name, rho))
tab <- P$mvnlookup
emit("ALMTABLEINFO", rows = nrow(tab), names = colnames(tab), first = tab[1, 1], last = tab[nrow(tab), 1])
for (i in unique(c(seq(1, nrow(tab), by = 7), nrow(tab) - (0:12)))) emit("ALMTABLE", row = as.numeric(tab[i, ]))
cat("ALMVERSIONS {\"R\":\"", R.version.string, "\",\"metap\":\"", read.dcf(file.path(src, "metap/DESCRIPTION"))[1, "Version"], "\",\"poolr\":\"",
    read.dcf(file.path(src, "poolr/DESCRIPTION"))[1, "Version"], "\",\"TFisher\":\"", read.dcf(file.path(src, "TFisher/DESCRIPTION"))[1, "Version"], "\"}\n", sep = "")
cat("ALMEND\n")
